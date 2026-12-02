import test from "node:test";
import assert from "node:assert/strict";
import {
  transform,
  reconcile,
  compareText,
  schemaFrom,
  csvRows,
} from "../server/tools.js";
import { isPrivate, publicRequest } from "../server/network.js";
import { safeFiles } from "../server/github.js";
import { openStore } from "../server/store.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
test("CSV cleanup preserves quoted commas and deduplicates exact records", () => {
  const r = transform({
    input: 'id,name\n1," North, South "\n1," North, South "\n2,East',
    mode: "clean-csv",
  });
  const rows = csvRows(r.text);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, "North, South");
});
test("ambiguous headers and malformed rows are rejected", () => {
  assert.throws(() => csvRows("id,id\n1,2"), /unique/);
  assert.throws(() => csvRows("id,name\n1,2,3"));
});
test("reconciliation reports field changes and missing records", () => {
  const r = reconcile({
    left: "id,name\n1,North\n2,West",
    right: "id,name\n1,South\n3,East",
    key: "id",
  });
  assert.deepEqual(
    r.details.map((x) => x.status),
    ["changed", "left_only", "right_only"],
  );
  assert.equal(r.details[0].field, "name");
});
test("duplicate and blank match keys stop reconciliation", () => {
  assert.throws(
    () => reconcile({ left: "id,x\n1,a\n1,b", right: "id,x\n1,a", key: "id" }),
    /duplicate/,
  );
  assert.throws(
    () => reconcile({ left: "id,x\n,a", right: "id,x\n1,a", key: "id" }),
    /Blank/,
  );
});
test("JSON-to-CSV includes fields introduced in later rows", () => {
  const r = transform({
    input: '[{"id":1},{"id":2,"name":"X"}]',
    mode: "json-to-csv",
  });
  assert.deepEqual(Object.keys(csvRows(r.text)[0]), ["id", "name"]);
});
test("text comparison preserves unchanged context and identifies changes", () => {
  const r = compareText({
    left: "one\ntwo\nthree",
    right: "one\nchanged\nthree",
  });
  assert.match(r.text, /  one/);
  assert.match(r.text, /- two/);
  assert.match(r.text, /\+ changed/);
});
test("schema inference distinguishes objects, arrays, integers, and null", () => {
  assert.equal(schemaFrom({ n: 1 }).properties.n.type, "integer");
  assert.equal(schemaFrom([true]).items.type, "boolean");
  assert.equal(schemaFrom(null).type, "null");
});
test("private-address checks cover IPv4, mapped IPv6, link local, and local IPv6", () => {
  for (const ip of [
    "127.0.0.1",
    "10.4.2.1",
    "172.20.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "::1",
    "::ffff:127.0.0.1",
    "fd00::5",
    "fe80::1",
  ])
    assert.equal(isPrivate(ip), true, ip);
  assert.equal(isPrivate("93.184.216.34"), false);
});
test("network client refuses local destinations before connecting", async () => {
  await assert.rejects(
    () => publicRequest("http://127.0.0.1:4391/api/state"),
    /blocked/,
  );
  await assert.rejects(() => publicRequest("file:///etc/passwd"), /HTTP/);
});
test("exports reject path traversal, environment files, and recognizable tokens", () => {
  assert.throws(() => safeFiles({ "../secret": "x" }));
  assert.throws(() => safeFiles({ ".env": "secret=x" }));
  assert.throws(
    () => safeFiles({ "a.js": "ghp_" + "a".repeat(30) }),
    /credential/,
  );
  assert.deepEqual(safeFiles({ "index.html": "<h1>Fine</h1>" }), {
    "index.html": "<h1>Fine</h1>",
  });
});
test("SQLite workspace records survive reopening without shared global data", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "atelier-store-"));
  try {
    let s = openStore(dir);
    s.save("projects", { id: "one", name: "Example" });
    s.db.close();
    s = openStore(dir);
    assert.equal(s.get("projects", "one").name, "Example");
    assert.equal(s.list("runs").length, 0);
    s.db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
