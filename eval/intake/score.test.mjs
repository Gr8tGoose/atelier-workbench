// node --test eval/intake/score.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scoreField, scoreCase, totals } from "./score.mjs";
import { checkBaseUrl } from "../../scripts/evaluate-intake.mjs";

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));

test("each answer can be found in its own document, and only there", () => {
  const { cases } = read("./cases.json");
  const expected = read("./expected.json");
  assert.ok(cases.length <= 6);
  assert.ok(cases.reduce((n, c) => n + c.pages.length, 0) <= 12);
  for (const c of cases) {
    const text = c.pages.flat().join("\n");
    assert.ok(Buffer.byteLength(text) < 2800, c.id);
    assert.deepEqual(Object.keys(expected[c.id]), c.fields.map((f) => f.id));
    for (const e of Object.values(expected[c.id]))
      for (const value of e.conflict || (e.value ? [e.value] : []))
        assert.ok(text.includes(value), `${c.id}: ${value}`);
  }
});

test("nothing wrong, absent or unfinished can pass", () => {
  assert.equal(scoreField({ value: "A" }, { value: "A" }), "correct");
  assert.equal(scoreField({ value: "A" }, { value: "a" }), "wrong");
  assert.equal(scoreField({ value: "A" }, { value: "" }), "missed");
  assert.equal(scoreField({ blank: true }, { value: "" }), "blank");
  assert.equal(scoreField({ blank: true }, { value: "A" }), "wrong");
  assert.equal(scoreField({ blank: true }, { value: "", candidates: [{ value: "A" }] }), "wrong");
  const both = { conflict: ["A", "B"] };
  assert.equal(scoreField(both, { value: "", candidates: [{ value: "B" }, { value: "A" }] }), "correct");
  assert.equal(scoreField(both, { value: "A" }), "wrong");
  assert.equal(scoreField(both, { value: "" }), "missed");
  assert.throws(() => scoreField({}, { value: "" }));

  const spec = { fields: [{ id: "f1", label: "X" }] };
  const want = { f1: { blank: true } };
  const good = { status: "awaiting-review", records: [{ values: { f1: { value: "" } } }], warnings: [] };
  assert.equal(scoreCase(spec, want, good).pass, true);
  for (const bad of [
    undefined,
    { ...good, status: "failed" },
    { ...good, records: [] },
    { ...good, records: [{ values: {} }] },
    { ...good, warnings: ["x: the model could not read section 1"] },
    { ...good, progress: { done: 0, total: 1 } },
  ])
    assert.equal(scoreCase(spec, want, bad).pass, false);
  assert.equal(scoreCase(spec, undefined, good).pass, false);
  assert.equal(totals([], 0).pass, false);
  assert.equal(totals([{ pass: true, fields: [] }], 2).pass, false);
});

test("the runner only talks to a named local, temporary address", () => {
  assert.equal(checkBaseUrl("http://127.0.0.1:4799/"), "http://127.0.0.1:4799");
  for (const bad of [undefined, "http://127.0.0.1:4391", "http://localhost:4391", "http://example.com:80", "https://127.0.0.1:4799", "http://127.0.0.1"])
    assert.throws(() => checkBaseUrl(bad), bad);
});
