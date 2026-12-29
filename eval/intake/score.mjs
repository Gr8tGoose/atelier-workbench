// Scoring only. Comparison is exact apart from whitespace.
const squash = (s) => String(s ?? "").normalize("NFC").replace(/\s+/g, " ").trim();

export function scoreField(expected, proposed) {
  const value = squash(proposed?.value);
  const candidates = (proposed?.candidates || []).map((c) => squash(c.value));
  const offered = value ? [value] : candidates;
  if (expected?.blank === true) return offered.length ? "wrong" : "blank";
  if (Array.isArray(expected?.conflict)) {
    const want = expected.conflict.map(squash);
    if (!offered.length) return "missed";
    // Picking one side of a disagreement is wrong, even if it is a real value.
    return !value &&
      candidates.length === want.length &&
      want.every((w) => candidates.includes(w))
      ? "correct"
      : "wrong";
  }
  if (typeof expected?.value !== "string" || !squash(expected.value))
    throw new Error("Unknown expected answer.");
  if (value) return value === squash(expected.value) ? "correct" : "wrong";
  return candidates.length ? "wrong" : "missed";
}

// A case passes only when it ran to review, produced exactly one record and
// every field is right. Anything unscored counts against it.
export function scoreCase(spec, expected, batch) {
  const problems = [];
  if (batch?.status !== "awaiting-review")
    problems.push(`Batch ended as ${batch?.status || "nothing"}.`);
  if (batch?.records?.length !== 1)
    problems.push(`Expected 1 record, got ${batch?.records?.length ?? 0}.`);
  if ((batch?.warnings || []).some((w) => /could not read/i.test(w)))
    problems.push("The model could not read a section.");
  if (batch?.progress && batch.progress.done !== batch.progress.total)
    problems.push("Not every section was processed.");
  if (!expected) problems.push("No expected answers for this case.");
  const record = batch?.records?.[0];
  const fields = spec.fields.map((f) => {
    const want = expected?.[f.id];
    const got = record?.values?.[f.id];
    let result = "unscored";
    if (want && got) result = scoreField(want, got);
    else problems.push(`${f.label}: not scored.`);
    return {
      id: f.id,
      label: f.label,
      expected: want ?? null,
      proposed: got?.value ?? null,
      candidates: got?.candidates || [],
      origin: got?.origin ?? null,
      evidence: got?.evidence ?? null,
      result,
    };
  });
  const pass =
    !problems.length &&
    fields.length > 0 &&
    fields.every((f) => f.result === "correct" || f.result === "blank");
  return { fields, problems, pass };
}

export function totals(cases, expectedCases) {
  const count = { fields: 0, proposed: 0, correct: 0, missed: 0, wrong: 0, blank: 0, unscored: 0 };
  for (const c of cases)
    for (const f of c.fields || []) {
      count.fields++;
      count[f.result]++;
      if (f.proposed || f.candidates?.length) count.proposed++;
    }
  return {
    ...count,
    cases: cases.length,
    casesExpected: expectedCases,
    casesPassed: cases.filter((c) => c.pass).length,
    pass:
      expectedCases > 0 &&
      cases.length === expectedCases &&
      cases.every((c) => c.pass),
  };
}
