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
test("temporary previews enforce sandbox and network restrictions", async () => {
  const created = await request("/previews", { html: "<h1>Preview check</h1>" });
  assert.equal(created.status, 200);
  const response = await fetch(`http://127.0.0.1:${port}${created.data.url}`);
  assert.match(response.headers.get("content-security-policy"), /sandbox allow-scripts/);
  assert.match(response.headers.get("content-security-policy"), /connect-src 'none'/);
  assert.equal(await response.text(), "<h1>Preview check</h1>");
});
test("project create, edit, restore, and ZIP delivery preserve files", async () => {
  const p = (await request("/projects", { name: "API check" })).data;
  const original = p.files["index.html"];
  const saved = (
    await request(
      `/projects/${p.id}`,
      { files: { ...p.files, "index.html": "<h1>Changed</h1>" } },
      "PUT",
    )
  ).data;
  assert.equal(saved.versions.length, 1);
  const restored = (
    await request(`/projects/${p.id}/restore`, {
      version: saved.versions[0].id,
    })
  ).data;
  assert.equal(restored.files["index.html"], original);
  const r = await fetch(`http://127.0.0.1:${port}/api/projects/${p.id}/zip`);
  const zip = await JSZip.loadAsync(await r.arrayBuffer());
  assert.equal(await zip.file("index.html").async("string"), original);
  assert.ok(!Object.keys(zip.files).some((f) => f.includes(".env")));
});
test("tool errors remain explicit and cross-origin mutation is blocked", async () => {
  assert.equal(
    (await request("/tools/transform", { input: "{bad", mode: "format-json" }))
      .status,
    400,
  );
  assert.equal(
    (
      await request("/projects", { name: "Untrusted" }, "POST", {
        Origin: "https://other.example",
      })
    ).status,
    403,
  );
});
test("public request console blocks private requests and unapproved writes", async () => {
  assert.equal(
    (await request("/request", { url: "http://127.0.0.1:4496/api/state" }))
      .status,
    400,
  );
  assert.equal(
    (
      await request("/request", {
        url: "https://example.com",
        method: "DELETE",
      })
    ).status,
    400,
  );
});
test("workflow executes real steps and saves a downloadable artifact", async () => {
  const w = (
    await request("/workflows", {
      name: "Clean records",
      input: "id,name\n1,North\n1,North\n2,East",
      steps: [{ type: "clean-csv" }, { type: "report" }],
    })
  ).data;
  const queued = (await request(`/workflows/${w.id}/run`, {})).data;
  let run;
  for (let i = 0; i < 60; i++) {
    run = (await request("/state")).data.runs.find((r) => r.id === queued.id);
    if (["completed", "failed"].includes(run.status)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(run.status, "completed", run.error);
  assert.equal(run.steps[0].output.split("\n").filter(Boolean).length, 3);
  assert.ok(run.artifact);
});
test("failed runs retain completed checkpoints when resumed", async () => {
  const w = (
    await request("/workflows", {
      name: "Checkpoint test",
      input: "id\n1\n1",
      steps: [{ type: "clean-csv" }, { type: "format-json" }],
    })
  ).data;
  const queued = (await request(`/workflows/${w.id}/run`, {})).data;
  let r;
  for (let i = 0; i < 60; i++) {
    r = (await request("/state")).data.runs.find((v) => v.id === queued.id);
    if (r.status === "failed") break;
    await new Promise((done) => setTimeout(done, 100));
  }
  assert.equal(r.status, "failed");
  const started = r.steps[0].startedAt;
  const retried = (await request(`/runs/${r.id}/retry`, {})).data;
  assert.equal(retried.steps[0].status, "completed");
  assert.equal(retried.steps[0].startedAt, started);
  assert.equal(retried.steps[1].status, "pending");
});
test("data app endpoint creates a portable project and health report", async () => {
  const p = (
    await request("/data-app", {
      name: "Catalog",
      input: '[{"id":"1","name":"North"}]',
    })
  ).data;
  assert.ok(p.files["records.json"]);
  const health = (await request(`/projects/${p.id}/health`, {})).data;
  assert.equal(health.findings.filter((f) => f.severity === "error").length, 0);
});
