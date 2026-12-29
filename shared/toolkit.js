import { CSV_GUARD } from "./records.js";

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
const unguard = (v) =>
  v.startsWith(CSV_GUARD) ? v.slice(CSV_GUARD.length) : v;
export function readCSV(source) {
  // Excel writes a byte-order mark, sometimes in front of a quoted header.
  const text = source.replace(/^\uFEFF/, "");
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
      // A blank line is not a record; ",," and "" are.
      if (c !== "," && !row.length && !cell && !closed) continue;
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
  const headers = rows.shift().map(unguard);
  if (
    headers.some((x) => !x.trim()) ||
    new Set(headers).size !== headers.length
  )
    throw Error("CSV headers must be nonempty and unique.");
  return rows.map((r, i) => {
    if (r.length !== headers.length)
      throw Error(
        `CSV row ${i + 2} has ${r.length} cells; expected ${headers.length}.`,
      );
    return Object.fromEntries(headers.map((h, j) => [h, unguard(r[j])]));
  });
}
// Same reversible formula guard as app exports. Real numbers are left alone.
const guard = (v) => {
  const s = String(v ?? "");
  return typeof v !== "number" &&
    (/^[=+\-@\t\r\n]/.test(s) || s.startsWith(CSV_GUARD))
    ? CSV_GUARD + s
    : s;
};
export function writeCSV(data) {
  if (
    !Array.isArray(data) ||
    !data.length ||
    data.some((r) => !r || Array.isArray(r) || typeof r !== "object")
  )
    throw Error("Use a nonempty JSON array of flat records.");
  const headers = [...new Set(data.flatMap(Object.keys))];
  if (!headers.length) throw Error("These records have no fields.");
  const quote = (v) => {
    if (v && typeof v === "object")
      throw Error("Nested values need to be flattened before CSV export.");
    return '"' + guard(v).replaceAll('"', '""') + '"';
  };
  return [
    headers,
    ...data.map((r) => headers.map((h) => (Object.hasOwn(r, h) ? r[h] : ""))),
  ]
    .map((r) => r.map(quote).join(","))
    .join("\r\n");
}
// JSON is re-laid out from its own tokens, so numbers, key order and repeated
// keys come through exactly as written.
const tokens = (input) => {
  try {
    JSON.parse(input);
  } catch (e) {
    throw Error("Input is not valid JSON: " + e.message);
  }
  return input.match(/"(?:[^"\\]+|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g);
};
function layout(input, indent) {
  const list = tokens(input);
  let out = "",
    depth = 0;
  const line = () => (indent ? "\n" + "  ".repeat(depth) : "");
  list.forEach((t, i) => {
    if (t === "{" || t === "[") {
      if (++depth > 100) throw Error("JSON is nested more than 100 levels.");
      out += t + (list[i + 1] === "}" || list[i + 1] === "]" ? "" : line());
    } else if (t === "}" || t === "]") {
      depth--;
      out += (list[i - 1] === "{" || list[i - 1] === "[" ? "" : line()) + t;
    } else if (t === ",") out += t + line();
    else if (t === ":") out += indent ? ": " : ":";
    else out += t;
  });
  return out;
}
const decimal = (s) => {
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(s);
  if (!m) return null;
  const digits = (m[2] + (m[3] || "")).replace(/^0+/, "");
  let end = digits.length;
  while (digits[end - 1] === "0") end--;
  if (!end) return "0";
  const exponent =
    Number(m[4] || 0) - (m[3]?.length || 0) + digits.length - end;
  return `${m[1]}${digits.slice(0, end)}e${exponent}`;
};
// Parses only when nothing would be rounded or overwritten.
export function parseExact(input) {
  const list = tokens(input);
  const open = [];
  list.forEach((t, i) => {
    if (t === "{") open.push(new Set());
    else if (t === "[") open.push(null);
    else if (t === "}" || t === "]") open.pop();
    else if (t[0] === '"' && list[i + 1] === ":") {
      const key = JSON.parse(t);
      if (open.at(-1).has(key))
        throw Error(`JSON repeats the key "${key.slice(0, 60)}".`);
      open.at(-1).add(key);
    } else if (/^-?\d/.test(t) && decimal(t) !== decimal(String(Number(t))))
      throw Error(
        `The number ${t.slice(0, 40)} would be rounded. Put it in quotes to keep it exact.`,
      );
  });
  return JSON.parse(input);
}
export function transform(operation, input) {
  if (typeof input !== "string" || input.length > 200000)
    throw Error("Use text below 200,000 characters.");
  const lines = input.split(/\r?\n/);
  const rows = input.replace(/(\r?\n)+$/, "").split(/\r?\n/);
  switch (operation) {
    case "trim":
      return lines
        .map((s) => s.trim())
        .filter(Boolean)
        .join("\n");
    case "dedupe":
      return [...new Set(rows)].join("\n");
    case "sort":
      return rows
        .sort((a, b) =>
          a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }),
        )
        .join("\n");
    case "json-format":
      return layout(input, true);
    case "json-minify":
      return layout(input, false);
    case "csv-to-json":
      return JSON.stringify(readCSV(input), null, 2);
    case "json-to-csv":
      return writeCSV(parseExact(input));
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
      if (!input.isWellFormed())
        throw Error("The text contains a broken Unicode character.");
      return btoa(
        Array.from(new TextEncoder().encode(input), (b) =>
          String.fromCharCode(b),
        ).join(""),
      );
    case "base64-decode":
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        Uint8Array.from(atob(input.trim()), (c) => c.charCodeAt(0)),
      );
    case "slug":
      return lines
        .map((s) =>
          s
            .normalize("NFKD")
            .replace(/[\u0300-\u036f]/g, "")
            .normalize("NFC")
            .toLowerCase()
            .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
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
