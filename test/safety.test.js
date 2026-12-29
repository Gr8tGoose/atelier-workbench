import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { safeFiles } from "../server/github.js";
import { openStore } from "../server/store.js";

test("exports reject path traversal, environment files, and recognizable tokens", () => {
  assert.throws(() => safeFiles({ "../x": "a" }));
  assert.throws(() => safeFiles({ ".env": "a" }));
  assert.throws(() => safeFiles({ "a.js": "ghp_" + "a".repeat(30) }));
});
test("SQLite workspace records survive reopening", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "atelier-store-"));
  const first = openStore(dir);
  first.save("apps", { id: "1", name: "Kept" });
  first.db.close();
  const second = openStore(dir);
  assert.equal(second.get("apps", "1").name, "Kept");
  second.db.close();
  rmSync(dir, { recursive: true, force: true });
});
