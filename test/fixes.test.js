import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseRecords, planMerge } from "../server/record-apps.js";
import { previewDelivery, publishProject } from "../server/github.js";
import { validateRows, csvText, needsAttention, localToday } from "../shared/records.js";

const load = (input, format) => {
  const d = parseRecords(input, format);
  return { ...d, rows: validateRows(d.rows, d.fields) };
};
const values = (app) => app.rows.map((r) => Object.values(r.values));

test("long identifiers stay exact", () => {
  const a = load("Account\n1234567890123456789\n9007199254740993");
  assert.equal(a.fields[0].type, "text");
  assert.deepEqual(values(a), [["1234567890123456789"], ["9007199254740993"]]);
  assert.throws(() => load('[{"id":9007199254740993}]', "json"), /quotes/);
});
test("Excel dates and currency import as dates and numbers", () => {
  const a = load('Due,Salary,Zip\n12/31/2026,"$65,000",02134\n1/5/27,"-$1,200.50",49503');
  assert.deepEqual(a.fields.map((f) => f.type), ["date", "number", "text"]);
  assert.deepEqual(values(a), [["2026-12-31", 65000, "02134"], ["2027-01-05", -1200.5, "49503"]]);
});
test("Atelier's own CSV round-trips without changes", () => {
  const a = load("ID,Phone,Notes\n1,+1 616 555 0100,- call back\n2,x,'=literal");
  assert.equal(planMerge(a, parseRecords(csvText(a)), "f1").updated, 0);
});
test("a key missing from a JSON record keeps the existing value", () => {
  const a = load("ID,Phone,Notes\n1,555,a\n2,666,b");
  const plan = planMerge(a, parseRecords('[{"ID":1,"Notes":"new"},{"ID":2,"Phone":"777"}]', "json"), "f1");
  assert.deepEqual(plan.rows.map((r) => Object.values(r.values)), [[1, 555, "new"], [2, 777, "b"]]);
});
test("something due today is not overdue", () => {
  const app = { attention: { kind: "overdue", field: "d" } };
  assert.equal(needsAttention(app, { values: { d: localToday() } }), false);
});
test("republishing deletes leftover data files after showing them", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "atelier-gh-"));
  const log = path.join(dir, "log");
  const seed = Buffer.from('<script id="atelier-seed"></script>').toString("base64");
  writeFileSync(path.join(dir, "gh"), `#!/usr/bin/env node
const fs = require("node:fs");
const url = process.argv[3];
const post = process.argv.includes("POST");
const body = post ? fs.readFileSync(0, "utf8") : "";
if (post) fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify([url, JSON.parse(body)]) + "\\n");
let out = { sha: "new", html_url: "u" };
if (url === "user") out = { login: "me" };
else if (url === "repos/me/app") out = { permissions: { push: true }, default_branch: "main" };
else if (url.includes("/git/ref/")) out = { object: { sha: "base" } };
else if (url.includes("/git/commits/")) out = { tree: { sha: "t" } };
else if (url.includes("/contents?")) out = ["index.html", "data-1.js", "data-2.js", "records.csv", "mine.js"].map((name) => ({ name, type: "file" }));
else if (url.includes("/contents/")) out = { type: "file", content: "${seed}" };
console.log(JSON.stringify(out));
`);
  chmodSync(path.join(dir, "gh"), 0o755);
  const old = process.env.PATH;
  process.env.PATH = dir + path.delimiter + old;
  try {
    const files = { "index.html": '<script id="atelier-seed"></script>', "data-1.js": "x" };
    const preview = await previewDelivery(files, "me/app");
    assert.deepEqual(preview.changes.filter((c) => c.status === "removed").map((c) => c.name), ["data-2.js", "records.csv"]);
    await publishProject({ files, repository: "me/app", baseSha: "base" });
    const tree = readFileSync(log, "utf8").trim().split("\n").map(JSON.parse).find(([u]) => u.endsWith("/git/trees"))[1].tree;
    assert.deepEqual(tree.filter((e) => e.sha === null).map((e) => e.path), ["data-2.js", "records.csv"]);
  } finally {
    process.env.PATH = old;
    rmSync(dir, { recursive: true, force: true });
  }
});
