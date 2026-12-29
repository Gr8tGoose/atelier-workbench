import test from "node:test";
import assert from "node:assert/strict";
import { parseRecords, planMerge } from "../server/record-apps.js";
import {
  coerce,
  validateRows,
  matchingRows,
  needsAttention,
  publicSnapshot,
  csvText,
} from "../shared/records.js";
const dataset = () => {
  const d = parseRecords(
    "SKU,Item,Quantity,Status,Due date\n001,Paper,3,Open,2026-01-01\n002,Ink,12,Done,2026-01-01",
  );
  return {
    id: "test",
    name: "Inventory",
    fields: d.fields,
    rows: validateRows(d.rows, d.fields),
    views: [
      {
        id: "all",
        name: "Open",
        layout: "table",
        filters: [{ field: "f4", op: "eq", value: "Open" }],
      },
    ],
    attention: { kind: "below", field: "f3", threshold: 5 },
    version: 1,
  };
};
test("import preserves identifiers, detects types, and rejects ambiguous headers and nested data", () => {
  const a = dataset();
  assert.equal(a.fields[0].type, "text");
  assert.equal(a.rows[0].values.f1, "001");
  assert.equal(a.fields[2].type, "number");
  assert.equal(a.rows[0].values.f3, 3);
  assert.equal(a.fields[3].type, "select");
  assert.equal(a.fields[4].type, "date");
  assert.throws(() => parseRecords("Name,name\na,b"), /unique/);
  assert.throws(
    () => parseRecords('[{"info":{"nested":1}}]', "json"),
    /Nested/,
  );
  assert.throws(() => parseRecords("a,b\n1"), /Invalid Record Length/);
});
test("typed forms reject invalid dates, choices, numbers and required fields", () => {
  assert.throws(
    () => coerce("2026-02-30", { label: "Due", type: "date" }),
    /valid/,
  );
  assert.throws(
    () => coerce("free", { label: "Amount", type: "number" }),
    /number/,
  );
  assert.throws(
    () => coerce("", { label: "Owner", type: "text", required: true }),
    /required/,
  );
  assert.throws(
    () =>
      coerce("Unknown", { label: "Status", type: "select", options: ["Open"] }),
    /choose/,
  );
  assert.equal(coerce("no", { label: "Active", type: "boolean" }), false);
});
test("merge updates by key, preserves row identity and omitted fields, and never deletes omitted records", () => {
  const a = dataset(),
    p = planMerge(a, parseRecords("SKU,Quantity\n001,7\n003,4"), "f1");
  assert.equal(p.updated, 1);
  assert.equal(p.added, 1);
  assert.equal(p.retained, 1);
  assert.equal(p.rows.length, 3);
  assert.equal(p.rows[0].id, a.rows[0].id);
  assert.equal(p.rows[0].values.f2, "Paper");
  assert.equal(p.rows[0].values.f3, 7);
  assert.deepEqual(p.changes[0].differences, [
    { field: "Quantity", before: 3, after: 7 },
  ]);
});
test("merge rejects duplicate and blank matching keys, unknown columns, and invalid conversions", () => {
  const a = dataset();
  assert.throws(
    () => planMerge(a, parseRecords("SKU,Quantity\n001,7\n001,8"), "f1"),
    /unique/,
  );
  assert.throws(
    () => planMerge(a, parseRecords("SKU,Quantity\n,7"), "f1"),
    /nonempty/,
  );
  assert.throws(
    () => planMerge(a, parseRecords("SKU,Extra\n001,7"), "f1"),
    /Unrecognized/,
  );
  assert.throws(
    () => planMerge(a, parseRecords("SKU,Quantity\n001,no"), "f1"),
    /number/,
  );
  const numeric = {
    ...a,
    fields: a.fields.map((f) => (f.id === "f1" ? { ...f, type: "number" } : f)),
    rows: a.rows.map((r, i) => ({ ...r, values: { ...r.values, f1: i + 1 } })),
  };
  const p = planMerge(numeric, parseRecords("SKU,Quantity\n01,7"), "f1");
  assert.equal(p.updated, 1);
  assert.equal(p.added, 0);
});
test("saved filters, numeric sorting, and attention operate on typed records", () => {
  const a = dataset();
  assert.equal(matchingRows(a, a.views[0]).length, 1);
  assert.equal(
    matchingRows(a, { filters: [{ field: "f3", op: "gt", value: "4" }] })[0]
      .values.f2,
    "Ink",
  );
  assert.equal(
    matchingRows(a, { sortField: "f3", sortDirection: "desc" })[0].values.f3,
    12,
  );
  assert.equal(matchingRows(a, {}, "paper").length, 1);
  assert.equal(needsAttention(a, a.rows[0]), true);
  a.attention = {
    kind: "overdue",
    field: "f5",
    statusField: "f4",
    doneValues: ["Done"],
  };
  assert.equal(needsAttention(a, a.rows[1], "2026-12-01"), false);
  assert.equal(needsAttention(a, a.rows[0], "2026-12-01"), true);
});
test("snapshot excludes private fields, filters and rule references; CSV neutralizes formulas", () => {
  const a = dataset();
  a.rows[0].values.f2 = '=HYPERLINK("evil")';
  a.rows[1].values.f2 = "-1+1";
  const p = publicSnapshot(a, ["f1", "f2"]);
  assert.deepEqual(Object.keys(p.rows[0].values), ["f1", "f2"]);
  assert.equal(p.views[0].filters.length, 0);
  assert.equal(p.attention, null);
  assert.equal(p.history, undefined);
  assert.match(csvText(a), /"'\u200B=HYPERLINK/);
  assert.match(csvText(a), /"'\u200B-1\+1"/);
});
test("space-padded headers keep their data and whitespace does not bypass required validation", () => {
  const d = parseRecords('[{" SKU ":"001"," Name ":"Paper"}]', "json");
  assert.equal(d.fields[0].label, "SKU");
  assert.equal(d.rows[0].values.f1, "001");
  assert.throws(
    () => parseRecords('[{"Name":"A"," Name ":"B"}]', "json"),
    /unique/,
  );
  assert.throws(
    () => coerce("   ", { label: "Name", type: "text", required: true }),
    /required/,
  );
  assert.equal(coerce("   ", { label: "Amount", type: "number" }), "");
});
