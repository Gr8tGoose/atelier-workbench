import test from "node:test";
import assert from "node:assert/strict";
import { dataApp, projectHealth } from "../server/project-tools.js";
test("data app packages real records, functional scripts, and independent run instructions", () => {
  const f = dataApp("Catalog", '[{"id":1,"name":"Example"}]');
  assert.ok(f["app.js"].includes("showModal"));
  assert.equal(JSON.parse(f["records.json"])[0].id, 1);
  assert.match(f["README.md"], /localStorage/);
});
test("data app refuses invalid or unbounded record shapes", () => {
  assert.throws(() => dataApp("X", "[]"));
  assert.throws(() => dataApp("X", "[1]"));
  assert.throws(() =>
    dataApp(
      "X",
      JSON.stringify([
        Object.fromEntries(Array.from({ length: 25 }, (_, i) => ["f" + i, 1])),
      ]),
    ),
  );
});
test("project health catches missing assets, invalid scripts, and unlabeled controls", async () => {
  const r = await projectHealth({
    "index.html":
      '<html><head><title>App</title></head><body><img src="missing.png"><button></button></body></html>',
    "app.js": "const = invalid;",
  });
  assert.ok(
    r.findings.some((f) => f.severity === "error" && f.file === "app.js"),
  );
  assert.ok(
    r.findings.some((f) => f.message.includes("matching project file")),
  );
  assert.ok(r.findings.some((f) => f.message.includes("alt")));
  assert.ok(r.findings.some((f) => f.message.includes("accessible")));
});
test("syntax checking does not execute project code", async () => {
  const r = await projectHealth({
    "index.html":
      '<title>X</title><meta name="viewport" content="width=device-width">',
    "app.js": "throw new Error('This must not execute');",
  });
  assert.equal(r.findings.length, 0);
});
