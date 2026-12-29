import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseImport } from "../server/record-apps.js";
import { icsText, upcoming, validateRows } from "../shared/records.js";

async function start(port, env = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "atelier-f-"));
  const origin = `http://127.0.0.1:${port}`;
  if (env.ATELIER_SHARED)
    for (const role of ["admin", "editor", "viewer"])
      spawnSync(process.execPath, ["server/add-user.js", role, role], {
        env: { ...process.env, ATELIER_DATA_DIR: dir, ATELIER_PASSWORD: "test-password-123" },
      });
  const child = spawn(process.execPath, ["server/index.js"], {
    env: { ...process.env, ...env, PORT: String(port), ATELIER_DATA_DIR: dir },
    stdio: "ignore",
  });
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(origin + "/api/health")).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 50));
  }
  const call = async (route, body, method, cookie, from = origin) => {
    const r = await fetch(origin + "/api" + route, {
      method: method || (body ? "POST" : "GET"),
      headers: { "Content-Type": "application/json", Origin: from, ...(cookie ? { Cookie: cookie } : {}) },
      body: body && JSON.stringify(body),
    });
    return { status: r.status, data: await r.json(), cookie: r.headers.get("set-cookie") };
  };
  const stop = async () => {
    child.kill();
    await new Promise((r) => child.once("exit", r));
    rmSync(dir, { recursive: true, force: true });
  };
  return { call, stop };
}
const text = (id, label, extra = {}) => ({ id, label, type: "text", ...extra });

// A two-row workbook: Name, Start (real Excel date), Pay.
const XLSX = async () => {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const x = '<?xml version="1.0" encoding="UTF-8"?>';
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const s = (ref, v) => `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
  zip.file("[Content_Types].xml", `${x}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>`);
  zip.file("_rels/.rels", `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file("xl/workbook.xml", `${x}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets><sheet name="People" sheetId="1" r:id="r1"/></sheets></workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`);
  zip.file("xl/styles.xml", `${x}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>`);
  zip.file("xl/worksheets/sheet1.xml", `${x}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1">${s("A1", "Name")}${s("B1", "Start")}${s("C1", "Pay")}</row><row r="2">${s("A2", "Sam")}<c r="B2" s="1"><v>46387</v></c><c r="C2"><v>65000</v></c></row></sheetData></worksheet>`);
  return zip.generateAsync({ type: "base64" });
};

test("Excel workbooks and day-first dates import", async () => {
  const d = await parseImport(await XLSX(), "xlsx");
  assert.deepEqual(d.sheets, ["People"]);
  assert.deepEqual(d.fields.map((f) => f.type), ["text", "date", "number"]);
  assert.deepEqual(Object.values(validateRows(d.rows, d.fields)[0].values), ["Sam", "2026-12-31", 65000]);
  const eu = await parseImport("Due\n5/1/2027", "csv", { dateOrder: "dmy" });
  assert.equal(validateRows(eu.rows, eu.fields)[0].values.f1, "2027-01-05");
});

test("reminders list open items and produce a calendar file", () => {
  const app = {
    fields: [{ id: "d", label: "Due", type: "date" }],
    rows: [{ id: "a", values: { d: "2027-01-02" } }, { id: "b", values: { d: "2027-03-01" } }],
  };
  const due = upcoming(app, 14, "2026-12-29");
  assert.deepEqual(due.map((e) => e.row.id), ["a"]);
  const ics = icsText(app, due, () => "Renew; badge,\nnow");
  assert.match(ics, /DTSTART;VALUE=DATE:20270102/);
  assert.ok(ics.includes("Renew\\; badge\\,\\nnow"));
});

test("skipped and renamed columns, links, change log and export privacy", async () => {
  const { call, stop } = await start(4611);
  try {
    const roles = (await call("/apps", { name: "Roles", fields: [text("f1", "Role")], rows: [{ id: "r", values: { f1: "Tech" } }] })).data;
    const link = { id: "f2", label: "Applied for", type: "link", link: { app: roles.id, field: "f1" } };
    const fields = [text("f1", "Candidate", { source: "Name" }), link, text("f3", "Pay", { private: true })];
    const bad = await call("/apps", { name: "Bad", fields, rows: [{ id: "c", values: { f1: "Sam", f2: "Nope" } }] });
    assert.equal(bad.status, 400);
    let people = (await call("/apps", { name: "People", fields, skipped: ["Junk"], rows: [{ id: "c", values: { f1: "Sam", f2: "Tech", f3: "9" } }] })).data;
    const plan = await call(`/apps/${people.id}/merge-preview`, { version: 1, input: "Name,Junk\nSam,x", keyField: "f1" });
    assert.equal(plan.status, 200);
    assert.equal(plan.data.updated, 0);
    assert.equal((await call(`/apps/${roles.id}/links?record=r`)).data[0].title, "Sam");
    await call(`/apps/${roles.id}`, { version: 1, rows: [{ id: "r", values: { f1: "Technician" } }] }, "PUT");
    people = (await call(`/apps/${people.id}`)).data;
    assert.equal(people.rows[0].values.f2, "Technician");
    const log = (await call(`/apps/${people.id}/log?record=c`)).data;
    assert.equal(log[0].changes[0].after, "Technician");
    assert.equal(log[1].action, "added");
    const blocked = await call(`/apps/${people.id}/deliver`, { version: people.version, fields: ["f1", "f3"] });
    assert.equal(blocked.status, 400);
  } finally {
    await stop();
  }
});

test("shared mode enforces sign-in, roles and private fields", async () => {
  const { call, stop } = await start(4612, { ATELIER_SHARED: "1" });
  try {
    assert.equal((await call("/apps")).status, 401);
    assert.equal((await call("/login", { name: "admin", password: "wrong-password" })).status, 401);
    const login = async (name) => {
      const r = await call("/login", { name, password: "test-password-123" });
      assert.equal(r.status, 200);
      assert.match(r.cookie, /HttpOnly; SameSite=Strict/);
      return r.cookie.split(";")[0];
    };
    const admin = await login("admin"), editor = await login("editor"), viewer = await login("viewer");
    const a = (await call("/apps", { name: "Staff", fields: [text("f1", "Name"), text("f2", "Pay", { private: true })], rows: [{ id: "x", values: { f1: "Sam", f2: "SECRET-PAY" } }] }, "POST", admin)).data;
    await call(`/apps/${a.id}`, { version: 1, rows: [{ id: "x", values: { f1: "Sam", f2: "SECRET-TWO" } }] }, "PUT", admin);
    for (const who of [editor, viewer])
      for (const route of ["/apps", `/apps/${a.id}`, `/apps/${a.id}/log?record=x`, `/apps/${a.id}/links?record=x`])
        assert.ok(!JSON.stringify((await call(route, undefined, "GET", who)).data).includes("SECRET"), route);
    for (const route of [`/apps/${a.id}/backup`, "/projects/none", "/connections/status"])
      assert.equal((await call(route, undefined, "GET", editor)).status, 403, route);
    assert.equal((await call("/apps", { name: "No" }, "POST", editor)).status, 403);
    assert.equal((await call(`/apps/${a.id}`, { version: 2, rows: [] }, "PUT", viewer)).status, 403);
    const saved = await call(`/apps/${a.id}`, { version: 2, name: "Hijacked", fields: [], rows: [{ id: "x", values: { f1: "Samantha", f2: "overwrite" } }] }, "PUT", editor);
    assert.equal(saved.status, 200);
    assert.ok(!JSON.stringify(saved.data).includes("SECRET"));
    const after = (await call(`/apps/${a.id}`, undefined, "GET", admin)).data;
    assert.equal(after.name, "Staff");
    assert.deepEqual(after.rows[0].values, { f1: "Samantha", f2: "SECRET-TWO" });
    assert.equal((await call(`/apps/${a.id}`, { version: 3, rows: [] }, "PUT", editor, "https://evil.example")).status, 403);
    await call("/logout", {}, "POST", editor);
    assert.equal((await call("/apps", undefined, "GET", editor)).status, 401);
    for (let i = 0; i < 5; i++) await call("/login", { name: "viewer", password: "nope-nope-nope" });
    assert.equal((await call("/login", { name: "viewer", password: "test-password-123" })).status, 429);
  } finally {
    await stop();
  }
});
