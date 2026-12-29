import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import JSZip from "jszip";
const dir = mkdtempSync(path.join(tmpdir(), "atelier-api-"));
const port = 4496;
let child;
const request = async (route, body, method = "POST", headers = {}) => {
  const r = await fetch(
    `http://127.0.0.1:${port}/api${route}`,
    body === undefined
      ? { headers }
      : {
          method,
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify(body),
        },
  );
  return { status: r.status, data: await r.json() };
};
before(async () => {
  child = spawn(process.execPath, ["server/index.js"], {
    env: { ...process.env, PORT: String(port), ATELIER_DATA_DIR: dir },
    stdio: ["ignore", "ignore", "pipe"],
  });
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      ready = (await request("/health")).data.ok;
    } catch {}
    if (ready) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.ok(ready, "Server did not start");
});
after(async () => {
  if (child && child.exitCode === null) {
    child.kill();
    await new Promise((r) => child.once("exit", r));
  }
  rmSync(dir, { recursive: true, force: true });
});
test("cross-origin mutation is blocked and the old workbench routes are gone", async () => {
  assert.equal(
    (
      await request("/apps/analyze", { input: "a\n1" }, "POST", {
        Origin: "https://other.example",
      })
    ).status,
    403,
  );
  for (const route of ["workflows", "request", "generate", "tools/ai"]) {
    const r = await fetch(`http://127.0.0.1:${port}/api/${route}`, {
      method: "POST",
    });
    assert.equal(r.status, 404, route);
  }
});
test("record apps persist typed edits, reject stale saves, and restore checkpoints", async () => {
  const analyzed = (
    await request("/apps/analyze", {
      input: "ID,Title,Status,Value\n001,First,Open,10\n002,Second,Done,20",
      format: "csv",
    })
  ).data;
  const a = (
    await request("/apps", {
      ...analyzed,
      name: "Operations",
      views: [{ id: "all", name: "All records", layout: "table", filters: [] }],
    })
  ).data;
  assert.equal(a.version, 1);
  assert.equal(a.rows[0].values.f4, 10);
  assert.equal(a.rows[0].values.f1, "001");
  const changed = structuredClone(a.rows);
  changed[0].values.f4 = 15;
  const b = await request(
    `/apps/${a.id}`,
    { version: a.version, rows: changed, label: "Edited amount" },
    "PUT",
  );
  assert.equal(b.status, 200);
  assert.equal(b.data.version, 2);
  assert.equal(b.data.history[0].label, "Edited amount");
  assert.equal(b.data.history[0].state, undefined);
  assert.equal(
    (await request(`/apps/${a.id}`, { version: 1, rows: a.rows }, "PUT"))
      .status,
    409,
  );
  assert.equal(
    (
      await request(
        `/apps/${a.id}`,
        {
          version: 2,
          rows: [
            {
              ...changed[0],
              values: { ...changed[0].values, f4: "not a number" },
            },
          ],
        },
        "PUT",
      )
    ).status,
    400,
  );
  const restored = (
    await request(`/apps/${a.id}/restore`, {
      version: 2,
      checkpoint: b.data.history[0].id,
    })
  ).data;
  assert.equal(restored.rows[0].values.f4, 10);
  assert.equal(restored.version, 3);
  assert.equal(restored.history.length, 2);
  const reload = (await request(`/apps/${a.id}`)).data;
  assert.equal(reload.rows[0].values.f4, 10);
});
test("reviewed imports preserve rows, apply once, and stop if app changes after preview", async () => {
  const d = (
    await request("/apps/analyze", {
      input: "ID,Title,Value\n001,First,10\n002,Second,20",
    })
  ).data;
  const a = (await request("/apps", { ...d, name: "Import check" })).data;
  const preview = (
    await request(`/apps/${a.id}/merge-preview`, {
      version: 1,
      input: "ID,Value\n001,99\n003,30",
      keyField: "f1",
    })
  ).data;
  assert.equal(preview.added, 1);
  assert.equal(preview.updated, 1);
  assert.equal(preview.retained, 1);
  assert.equal((await request(`/apps/${a.id}`)).data.rows[0].values.f3, 10);
  const b = (await request(`/apps/${a.id}/merge`, { planId: preview.planId }))
    .data;
  assert.equal(b.rows.length, 3);
  assert.equal(b.rows[0].values.f3, 99);
  assert.equal(b.rows[0].values.f2, "First");
  assert.equal(b.rows[0].id, a.rows[0].id);
  assert.equal(
    (await request(`/apps/${a.id}/merge`, { planId: preview.planId })).status,
    400,
  );
  const pending = (
    await request(`/apps/${a.id}/merge-preview`, {
      version: b.version,
      input: "ID,Value\n001,88",
      keyField: "f1",
    })
  ).data;
  await request(
    `/apps/${a.id}`,
    { version: b.version, name: "Changed after preview" },
    "PUT",
  );
  assert.equal(
    (await request(`/apps/${a.id}/merge`, { planId: pending.planId })).status,
    409,
  );
});
test("delivery includes runnable assets and only chosen records and fields; backup restore is independent", async () => {
  const d = (
    await request("/apps/analyze", {
      input:
        "ID,Name,Private note\n001,Public name,CONFIDENTIAL_MARKER_1\n002,Other,CONFIDENTIAL_MARKER_2",
    })
  ).data;
  const a = (await request("/apps", { ...d, name: "Export check" })).data;
  const delivery = (
    await request(`/apps/${a.id}/deliver`, {
      version: a.version,
      fields: ["f1", "f2"],
      rowIds: [a.rows[0].id],
    })
  ).data;
  assert.equal(delivery.recordCount, 1);
  assert.equal(delivery.fieldCount, 2);
  const p = (await request(`/projects/${delivery.projectId}`)).data;
  assert.ok(p.files["app.js"].length > 100000);
  assert.match(p.files["index.html"], /atelier-seed/);
  assert.match(p.files["README.md"], /No build/);
  assert.ok(
    Object.values(p.files).every(
      (text) => !text.includes("CONFIDENTIAL_MARKER"),
    ),
  );
  assert.ok(!p.files["index.html"].includes("Other"));
  assert.ok(!p.files["records.csv"].includes("Private note"));
  assert.equal(
    (
      await request(`/apps/${a.id}/deliver`, {
        version: a.version,
        fields: [],
        rowIds: [],
      })
    ).status,
    400,
  );
  const response = await fetch(
    `http://127.0.0.1:${port}/api/apps/${a.id}/backup`,
  );
  const backup = await response.json();
  const restored = (await request("/apps/restore-backup", backup)).data;
  assert.notEqual(restored.id, a.id);
  assert.equal(restored.rows.length, 2);
  assert.equal(restored.rows[0].values.f3, "CONFIDENTIAL_MARKER_1");
});
