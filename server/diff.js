export function compareText({ left, right }) {
  const a = left.split("\n"),
    b = right.split("\n");
  if (a.length * b.length > 4_000_000)
    throw new Error(
      "Use documents below 2,000 lines each for this comparison.",
    );
  const table = Array.from(
    { length: a.length + 1 },
    () => new Uint32Array(b.length + 1),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i][j] =
        a[i] === b[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
  let i = 0,
    j = 0;
  const lines = [];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push("  " + a[i++]);
      j++;
    } else if (
      j < b.length &&
      (i === a.length || table[i][j + 1] >= table[i + 1][j])
    )
      lines.push("+ " + b[j++]);
    else lines.push("- " + a[i++]);
  }
  return {
    text: lines.join("\n"),
    filename: "comparison.diff",
    mime: "text/plain",
    summary: `${lines.filter((l) => l.startsWith("+ ")).length} added lines; ${lines.filter((l) => l.startsWith("- ")).length} removed lines.`,
  };
}
