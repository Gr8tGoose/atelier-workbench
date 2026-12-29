import test from "node:test";
import assert from "node:assert/strict";
import { planFiles } from "../shared/file-plan.js";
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
