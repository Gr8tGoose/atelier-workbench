import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseRecords, planMerge, parseImport, listSheets } from "../server/record-apps.js";
import { csvText, validateRows, calendarEvents, upcoming, icsText } from "../shared/records.js";
import { openStore } from "../server/store.js";

async function start(port, shared) {
  const dir = mkdtempSync(path.join(tmpdir(), "atelier-i-"));
  const origin = `http://127.0.0.1:${port}`;
  const env = { ...process.env, ATELIER_DATA_DIR: dir, PORT: String(port), ...(shared ? { ATELIER_SHARED: "1" } : {}) };
  if (shared)
    for (const role of ["admin", "editor", "viewer"])
      spawnSync(process.execPath, ["server/add-user.js", role, role], { env: { ...env, ATELIER_PASSWORD: "test-password-123" } });
  const child = spawn(process.execPath, ["server/index.js"], { env, stdio: "ignore" });
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(origin + "/api/health")).ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 50));
  }
  const call = async (route, body, method, cookie) => {
    const r = await fetch(origin + "/api" + route, {
      method: method || (body ? "POST" : "GET"),
      headers: { "Content-Type": "application/json", Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
      body: body && JSON.stringify(body),
    });
    return { status: r.status, data: await r.json(), cookie: r.headers.get("set-cookie") };
  };
  const login = async (name) => (await call("/login", { name, password: "test-password-123" })).cookie.split(";")[0];
  const stop = async () => {
    child.kill();
    await new Promise((r) => child.once("exit", r));
    rmSync(dir, { recursive: true, force: true });
  };
  return { call, login, stop, dir };
}
const text = (id, label, extra = {}) => ({ id, label, type: "text", ...extra });
const linkTo = (app, extra = {}) => ({ id: "l", label: "Ref", type: "link", link: { app, field: "k" }, ...extra });

test("making a linked source field private protects the copies", async () => {
  const { call, login, stop } = await start(4621, true);
  try {
    const admin = await login("admin"), viewer = await login("viewer"), editor = await login("editor");
    const a = (await call("/apps", { name: "A", fields: [text("k", "Key"), text("n", "Note")], rows: [{ id: "1", values: { k: "SECRET-KEY", n: "x" } }] }, "POST", admin)).data;
    const b = (await call("/apps", { name: "B", fields: [text("t", "Title"), linkTo(a.id)], rows: [{ id: "2", values: { t: "child", l: "SECRET-KEY" } }] }, "POST", admin)).data;
    await call(`/apps/${a.id}`, { version: 1, fields: [text("k", "Key", { private: true }), text("n", "Note")] }, "PUT", admin);
    for (const route of ["/apps", `/apps/${b.id}`, `/apps/${b.id}/log?record=2`, `/apps/${a.id}/links?record=1`, `/apps/${b.id}/options?field=l`])
      assert.ok(!JSON.stringify((await call(route, undefined, "GET", viewer)).data).includes("SECRET"), route);
    const shown = (await call(`/apps/${b.id}`, undefined, "GET", admin)).data;
    assert.equal(shown.fields[1].inheritedPrivate, true);
    assert.equal((await call(`/apps/${b.id}/deliver`, { version: 1, fields: ["t", "l"] }, "POST", admin)).status, 400);
    const saved = await call(`/apps/${b.id}`, { version: 1, rows: [{ id: "2", values: { t: "edited" } }] }, "PUT", editor);
    assert.equal(saved.status, 200);
    // Saving the flagged fields back must not make the inherited flag permanent.
    await call(`/apps/${b.id}`, { version: 2, fields: shown.fields }, "PUT", admin);
    await call(`/apps/${a.id}`, { version: 2, fields: [text("k", "Key"), text("n", "Note")] }, "PUT", admin);
    const after = (await call(`/apps/${b.id}`, undefined, "GET", viewer)).data;
    assert.equal(after.rows[0].values.l, "SECRET-KEY");
  } finally { await stop(); }
});

test("referenced keys stay unique and cascades are all or nothing", async () => {
  const { call, stop } = await start(4622);
  try {
    const rows = [{ id: "1", values: { k: "A" } }, { id: "2", values: { k: "B" } }];
    const a = (await call("/apps", { name: "Parent", fields: [text("k", "Key")], rows })).data;
    const b = (await call("/apps", { name: "Child", fields: [linkTo(a.id)], rows: [{ id: "c", values: { l: "A" } }, { id: "d", values: { l: "B" } }] })).data;
    const put = (next, version = 1) => call(`/apps/${a.id}`, { version, ...next }, "PUT");
    assert.equal((await put({ rows: [{ id: "1", values: { k: "B" } }, rows[1]] })).status, 400);
    assert.equal((await put({ rows: [{ id: "1", values: { k: "" } }, rows[1]] })).status, 400);
    assert.equal((await put({ fields: [text("z", "Other")], rows: [] })).status, 400);
    assert.equal((await call(`/apps/${b.id}`)).data.rows[0].values.l, "A");
    assert.equal((await call(`/apps/${a.id}`)).data.version, 1);
    // Swapping two keys keeps each child pointed at the same record.
    assert.equal((await put({ rows: [{ id: "1", values: { k: "B" } }, { id: "2", values: { k: "A" } }] })).status, 200);
    assert.deepEqual((await call(`/apps/${b.id}`)).data.rows.map((r) => r.values.l), ["B", "A"]);
  } finally { await stop(); }
});

test("CSV guards are reversible and never eat source apostrophes", () => {
  const load = (input) => { const d = parseRecords(input); return { ...d, rows: validateRows(d.rows, d.fields) }; };
  assert.deepEqual(Object.values(load("Notes\n'=literal").rows[0].values), ["'=literal"]);
  const a = load("ID,@handle,Notes\n1,@sam,'=literal\n2,=1+1,-x");
  const back = load(csvText(a));
  assert.deepEqual(back.fields.map((f) => f.label), ["ID", "@handle", "Notes"]);
  assert.deepEqual(back.rows.map((r) => r.values), a.rows.map((r) => r.values));
  assert.equal(planMerge(a, parseRecords(csvText(a)), "f1").updated, 0);
});

test("roles cope with all-private apps and required private fields", async () => {
  const { call, login, stop } = await start(4623, true);
  try {
    const admin = await login("admin"), viewer = await login("viewer"), editor = await login("editor");
    const hidden = (await call("/apps", { name: "Hidden", fields: [text("k", "Key", { private: true })], rows: [] }, "POST", admin)).data;
    const req = (await call("/apps", { name: "Req", fields: [text("n", "Name"), text("p", "Pay", { private: true, required: true })], rows: [{ id: "1", values: { n: "Sam", p: "9" } }] }, "POST", admin)).data;
    const list = await call("/apps", undefined, "GET", viewer);
    assert.equal(list.status, 200);
    assert.deepEqual(list.data.map((a) => a.name), ["Req"]);
    assert.equal((await call(`/apps/${hidden.id}`, undefined, "GET", viewer)).status, 403);
    assert.equal((await call(`/apps/${req.id}`, undefined, "GET", editor)).data.canAddRecords, false);
    const add = await call(`/apps/${req.id}`, { version: 1, rows: [{ id: "1", values: { n: "Sam" } }, { id: "new", values: { n: "Pat" } }] }, "PUT", editor);
    assert.equal(add.status, 403);
    assert.match(add.data.error, /admin/);
    assert.equal((await call(`/apps/${req.id}`, { version: 1, rows: [{ id: "1", values: { n: "Samuel" } }] }, "PUT", editor)).status, 200);
  } finally { await stop(); }
});

const parentAndChild = async (call) => {
  const rows = [{ id: "a", values: { k: "A" } }, { id: "b", values: { k: "B" } }];
  const p = (await call("/apps", { name: "Parent", fields: [text("k", "Key")], rows })).data;
  const c = (await call("/apps", { name: "Child", fields: [linkTo(p.id)], rows: [{ id: "c", values: { l: "A" } }] })).data;
  return { p, c, rows };
};

test("referenced records cannot be deleted or swapped for a new identity", async () => {
  const { call, stop } = await start(4624);
  try {
    const { p, c, rows } = await parentAndChild(call);
    const put = (next) => call(`/apps/${p.id}`, { version: 1, rows: next }, "PUT");
    const gone = await put([rows[1]]);
    assert.equal(gone.status, 400);
    assert.match(gone.data.error, /linked/i);
    assert.equal((await put([{ id: "new", values: { k: "A" } }, rows[1]])).status, 400);
    assert.equal((await call(`/apps/${p.id}`)).data.version, 1);
    // Unlinked records can still be deleted, and linked ones renamed.
    assert.equal((await put([{ id: "a", values: { k: "C" } }])).status, 200);
    assert.equal((await call(`/apps/${c.id}`)).data.rows[0].values.l, "C");
  } finally { await stop(); }
});

test("restores that would orphan or re-point a link are refused", async () => {
  const { call, stop } = await start(4625);
  try {
    const { p, c } = await parentAndChild(call);
    await call(`/apps/${p.id}`, { version: 1, rows: [{ id: "a", values: { k: "C" } }, { id: "b", values: { k: "B" } }] }, "PUT");
    const renamed = (await call(`/apps/${c.id}`)).data;
    const restore = () =>
      call(`/apps/${c.id}/restore`, { version: renamed.version, checkpoint: renamed.history[0].id });
    const orphan = await restore();
    assert.equal(orphan.status, 400);
    assert.match(orphan.data.error, /link/i);
    // "A" now exists again, but on a different record.
    await call(`/apps/${p.id}`, { version: 2, rows: [{ id: "a", values: { k: "C" } }, { id: "b", values: { k: "A" } }] }, "PUT");
    assert.equal((await restore()).status, 400);
    const after = (await call(`/apps/${c.id}`)).data;
    assert.equal(after.version, renamed.version);
    assert.equal(after.history.length, renamed.history.length);
    // A backup with a value the linked table does not hold is refused too.
    const backup = (await call(`/apps/${c.id}/backup`)).data;
    backup.app.rows[0].values.l = "Nope";
    assert.equal((await call("/apps/restore-backup", backup)).status, 400);
  } finally { await stop(); }
});

test("a failed dependent save rolls back the parent write and its log", async () => {
  const { call, stop, dir } = await start(4626);
  try {
    const { p, c } = await parentAndChild(call);
    // Corrupt the child so its cascaded save fails after the parent was written.
    const store = openStore(dir);
    const child = store.get("apps", c.id);
    child.views = [{ id: "v", name: "Broken", layout: "table", filters: [], sortField: "missing" }];
    store.save("apps", child);
    const snapshot = () =>
      JSON.stringify([store.get("apps", p.id), store.get("apps", c.id), store.get("logs", p.id), store.get("logs", c.id), store.list("activity")]);
    const before = snapshot();
    const result = await call(`/apps/${p.id}`, { version: 1, rows: [{ id: "a", values: { k: "C" } }, { id: "b", values: { k: "B" } }] }, "PUT");
    assert.equal(result.status, 400);
    assert.match(result.data.error, /view references/i);
    assert.equal(snapshot(), before);
    store.db.close();
  } finally { await stop(); }
});

test("calendar downloads carry nothing from private fields", () => {
  const app = {
    fields: [
      { id: "secretfield", label: "Private medical follow-up", type: "date", private: true },
      { id: "d", label: "Review", type: "date" },
    ],
    rows: [{ id: "employee-4471", values: { secretfield: "2027-01-03", d: "2027-01-05" } }],
  };
  for (const events of [calendarEvents(app, 14, "2026-12-29"), upcoming(app, 14, "2026-12-29")]) {
    const ics = icsText(app, events, () => "Reminder");
    assert.match(ics, /20270105/);
    for (const leak of ["medical", "20270103", "secretfield", "employee-4471"])
      assert.ok(!ics.includes(leak), leak);
  }
});

test("a blank cover sheet does not block Excel imports or updates", async () => {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pkg = "http://schemas.openxmlformats.org/package/2006";
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const s = (ref, v) => `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
  const sheet = (rows) => `<worksheet xmlns="${main}"><sheetData>${rows}</sheetData></worksheet>`;
  zip.file("[Content_Types].xml", `<Types xmlns="${pkg}/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/></Types>`);
  zip.file("_rels/.rels", `<Relationships xmlns="${pkg}/relationships"><Relationship Id="r1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file("xl/workbook.xml", `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Cover" sheetId="1" r:id="r1"/><sheet name="Records" sheetId="2" r:id="r2"/></sheets></workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<Relationships xmlns="${pkg}/relationships"><Relationship Id="r1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Type="${rel}/worksheet" Target="worksheets/sheet2.xml"/></Relationships>`);
  zip.file("xl/worksheets/sheet1.xml", sheet(""));
  zip.file("xl/worksheets/sheet2.xml", sheet(`<row r="1">${s("A1", "Name")}</row><row r="2">${s("A2", "Fixture")}</row>`));
  const input = await zip.generateAsync({ type: "base64" });
  assert.deepEqual(await listSheets(input), { sheets: ["Cover", "Records"], sheet: "Records" });
  assert.equal((await parseImport(input, "xlsx")).sheet, "Records");
  await assert.rejects(parseImport(input, "xlsx", { sheet: "Cover" }), /empty/);
  const { call, stop } = await start(4627);
  try {
    const a = (await call("/apps", { name: "N", fields: [text("f1", "Name")], rows: [] })).data;
    const preview = (sheetName) =>
      call(`/apps/${a.id}/merge-preview`, { version: 1, input, format: "xlsx", keyField: "f1", sheet: sheetName });
    assert.equal((await preview("Records")).data.added, 1);
    assert.equal((await preview("Cover")).status, 400);
  } finally { await stop(); }
});
