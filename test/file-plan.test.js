import test from "node:test";
import assert from "node:assert/strict";
import { planFiles, decodeTextFile } from "../shared/file-plan.js";
test("file plans preserve extensions, detect collisions and reject paths", () => {
  const files = [
    { name: "Report One.TXT", size: 10 },
    { name: "Report Two.md", size: 12 },
  ];
  assert.equal(
    planFiles(files, {
      prefix: "job-",
      numbered: true,
      lowercase: true,
      find: " ",
      replace: "-",
    })[0].name,
    "job-001-report-one.TXT",
  );
  assert.equal(files[0].name, "Report One.TXT");
  assert.throws(() =>
    planFiles([
      { name: "a.txt", size: 1 },
      { name: "A.txt", size: 1 },
    ]),
  );
  assert.throws(() => planFiles(files, { prefix: "../" }));
  assert.throws(() => planFiles([{ name: "x", size: 25000001 }]));
});
test("file batches reject Unicode collisions, nonportable names and broken encoding", () => {
  assert.throws(() =>
    planFiles([
      { name: "caf\u00e9.txt", size: 1 },
      { name: "cafe\u0301.txt", size: 1 },
    ]),
  );
  for (const name of ["CON.txt", "a?.txt", "中".repeat(150) + ".txt"])
    assert.throws(() => planFiles([{ name, size: 1 }]));
  assert.throws(
    () => decodeTextFile(Uint8Array.of(99, 97, 102, 233), "latin.txt"),
    /latin.txt.*UTF-8/,
  );
  assert.equal(
    decodeTextFile(new TextEncoder().encode("café"), "unicode.txt"),
    "café",
  );
});
