export const tools = [
  ["trim", "Clean whitespace", "Text", "Trim lines and remove empty rows."],
  [
    "dedupe",
    "Remove duplicates",
    "Text",
    "Keep the first occurrence of every line.",
  ],
  ["sort", "Sort lines", "Text", "Natural, case-insensitive line ordering."],
  [
    "json-format",
    "Format JSON",
    "Developer",
    "Validate and pretty-print structured data.",
  ],
  [
    "json-minify",
    "Minify JSON",
    "Developer",
    "Validate JSON and remove formatting.",
  ],
  [
    "csv-to-json",
    "CSV → JSON",
    "Data",
    "Parse quoted cells into exact text values.",
  ],
  [
    "json-to-csv",
    "JSON → CSV",
    "Data",
    "Convert flat records into spreadsheet-safe CSV.",
  ],
  [
    "extract-emails",
    "Extract email addresses",
    "Text",
    "Collect unique email addresses from text.",
  ],
  [
    "url-encode",
    "Encode URL component",
    "Developer",
    "Encode Unicode and reserved characters.",
  ],
  [
    "url-decode",
    "Decode URL component",
    "Developer",
    "Decode an encoded URL component.",
  ],
  [
    "base64-encode",
    "Encode Base64",
    "Developer",
    "Encode UTF-8 text, including Unicode.",
  ],
  [
    "base64-decode",
    "Decode Base64",
    "Developer",
    "Decode Base64 back to UTF-8 text.",
  ],
  [
    "slug",
    "Create URL slugs",
    "Text",
    "Turn each line into a readable URL identifier.",
  ],
  [
    "stats",
    "Analyze text",
    "Text",
    "Count words, lines, characters and reading time.",
  ],
];
export function readCSV(text) {
  const rows = [];
  let row = [],
    cell = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += c;
    } else if (c === '"') {
      if (cell || closed) throw Error("Unexpected quote in CSV.");
      quoted = true;
    } else if (c === "," || c === "\n" || c === "\r") {
      row.push(cell);
      cell = "";
      closed = false;
      if (c !== ",") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        rows.push(row);
        row = [];
      }
    } else {
      if (closed) throw Error("Unexpected text after a quoted CSV cell.");
      cell += c;
    }
  }
  if (quoted) throw Error("A quoted CSV cell was not closed.");
  if (cell || row.length || closed) rows.push([...row, cell]);
  if (!rows.length) throw Error("The CSV is empty.");
  const headers = rows
    .shift()
    .map((x, i) => (i === 0 ? x.replace(/^\uFEFF/, "") : x));
  if (
    headers.some((x) => !x.trim()) ||
    new Set(headers).size !== headers.length
  )
    throw Error("CSV headers must be nonempty and unique.");
  return rows
    .filter((r) => r.some((x) => x !== ""))
    .map((r, i) => {
      if (r.length !== headers.length)
        throw Error(
          `CSV row ${i + 2} has ${r.length} cells; expected ${headers.length}.`,
        );
      return Object.fromEntries(headers.map((h, j) => [h, r[j]]));
    });
}
const guard = (value) =>
  /^[=+\-@\t\r\n]/.test(value) ? "'\u200B" + value : value;
export function writeCSV(data) {
  if (
    !Array.isArray(data) ||
    !data.length ||
    data.some((r) => !r || Array.isArray(r) || typeof r !== "object")
  )
    throw Error("Use a nonempty JSON array of flat records.");
  const headers = [...new Set(data.flatMap(Object.keys))];
  const quote = (v) => {
    if (v && typeof v === "object")
      throw Error("Nested values need to be flattened before CSV export.");
    return '"' + guard(String(v ?? "")).replaceAll('"', '""') + '"';
  };
  return [headers, ...data.map((r) => headers.map((h) => r[h] ?? ""))]
    .map((r) => r.map(quote).join(","))
    .join("\r\n");
}
export function transform(operation, input) {
  if (typeof input !== "string" || input.length > 200000)
    throw Error("Use text below 200,000 characters.");
  const lines = input.split(/\r?\n/);
  switch (operation) {
    case "trim":
      return lines
        .map((s) => s.trim())
        .filter(Boolean)
        .join("\n");
    case "dedupe":
      return [...new Set(lines)].join("\n");
    case "sort":
      return lines
        .sort((a, b) =>
          a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }),
        )
        .join("\n");
    case "json-format":
      return JSON.stringify(JSON.parse(input), null, 2);
    case "json-minify":
      return JSON.stringify(JSON.parse(input));
    case "csv-to-json":
      return JSON.stringify(readCSV(input), null, 2);
    case "json-to-csv":
      return writeCSV(JSON.parse(input));
    case "extract-emails":
      return [
        ...new Set(
          input.match(
            /[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?\.[a-zA-Z]{2,}/g,
          ) || [],
        ),
      ].join("\n");
    case "url-encode":
      return encodeURIComponent(input);
    case "url-decode":
      return decodeURIComponent(input);
    case "base64-encode":
      return btoa(
        Array.from(new TextEncoder().encode(input), (b) =>
          String.fromCharCode(b),
        ).join(""),
      );
    case "base64-decode":
      return new TextDecoder("utf-8", { fatal: true }).decode(
        Uint8Array.from(atob(input.trim()), (c) => c.charCodeAt(0)),
      );
    case "slug":
      return lines
        .map((s) =>
          s
            .normalize("NFKD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, ""),
        )
        .join("\n");
    case "stats": {
      const words = input.trim() ? input.trim().split(/\s+/).length : 0;
      return JSON.stringify(
        {
          characters: [...input].length,
          words,
          lines: input ? lines.length : 0,
          readingMinutes: Math.ceil(words / 200),
        },
        null,
        2,
      );
    }
    default:
      throw Error("Choose a supported tool.");
  }
}
export const formatOf = (operation) =>
  (operation.includes("json") && operation !== "json-to-csv") ||
  operation === "stats"
    ? "json"
    : operation === "json-to-csv"
      ? "csv"
      : "text";
