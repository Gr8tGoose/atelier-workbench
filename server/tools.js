import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import * as cheerio from "./html.js";
import { publicRequest } from "./network.js";
export function csvRows(text) {
  return parse(text, {
    columns: (headers) => {
      if (headers.some((h) => !h) || new Set(headers).size !== headers.length)
        throw new Error("CSV headers must be nonempty and unique.");
      return headers;
    },
    skip_empty_lines: true,
    bom: true,
    trim: true,
  });
}
export function transform({ input, mode = "clean-csv" }) {
  if (mode === "format-json") {
    const value = JSON.parse(input);
    return {
      text: JSON.stringify(value, null, 2),
      filename: "formatted.json",
      mime: "application/json",
      summary: "JSON parsed and formatted successfully.",
    };
  }
  if (mode === "json-to-csv") {
    const rows = JSON.parse(input);
    if (
      !Array.isArray(rows) ||
      !rows.every((r) => r && typeof r === "object" && !Array.isArray(r))
    )
      throw new Error("Provide a JSON array of objects.");
    const keys = [...new Set(rows.flatMap(Object.keys))];
    const flat = rows.map((r) =>
      Object.fromEntries(
        keys.map((k) => [
          k,
          typeof r[k] === "object" ? JSON.stringify(r[k]) : (r[k] ?? ""),
        ]),
      ),
    );
    return {
      text: stringify(flat, { header: true, columns: keys }),
      filename: "converted.csv",
      mime: "text/csv",
      summary: `Converted ${rows.length} records across ${keys.length} columns.`,
    };
  }
  const rows = csvRows(input),
    seen = new Set(),
    clean = [];
  for (const row of rows) {
    const normalized = Object.fromEntries(
      Object.entries(row).map(([k, v]) => [k.trim(), String(v).trim()]),
    );
    const key = JSON.stringify(normalized);
    if (!seen.has(key)) {
      seen.add(key);
      clean.push(normalized);
    }
  }
  return {
    text: clean.length ? stringify(clean, { header: true }) : "",
    filename: "cleaned.csv",
    mime: "text/csv",
    summary: `${rows.length} input rows → ${clean.length} unique rows. ${rows.length - clean.length} exact duplicates removed. Whitespace trimmed.`,
  };
}
export function reconcile({ left, right, key }) {
  const a = csvRows(left),
    b = csvRows(right);
  if (!key || ![...a, ...b].every((row) => Object.hasOwn(row, key)))
    throw new Error("The match key must exist in both files.");
  function index(rows) {
    const map = new Map(),
      duplicates = [];
    for (const r of rows) {
      if (!r[key])
        throw new Error(
          "Blank match keys must be resolved before reconciliation.",
        );
      if (map.has(r[key])) duplicates.push(r[key]);
      else map.set(r[key], r);
    }
    return { map, duplicates };
  }
  const ai = index(a),
    bi = index(b);
  if (ai.duplicates.length || bi.duplicates.length)
    throw new Error(
      `Ambiguous duplicate keys. Left: ${ai.duplicates.join(", ") || "none"}. Right: ${bi.duplicates.join(", ") || "none"}. Resolve them before matching.`,
    );
  const result = [];
  for (const [id, row] of ai.map) {
    const other = bi.map.get(id);
    if (!other)
      result.push({
        key: id,
        status: "left_only",
        field: "",
        left: JSON.stringify(row),
        right: "",
      });
    else
      for (const field of new Set([
        ...Object.keys(row),
        ...Object.keys(other),
      ])) {
        if ((row[field] ?? "") !== (other[field] ?? ""))
          result.push({
            key: id,
            status: "changed",
            field,
            left: row[field] ?? "",
            right: other[field] ?? "",
          });
      }
  }
  for (const [id, row] of bi.map)
    if (!ai.map.has(id))
      result.push({
        key: id,
        status: "right_only",
        field: "",
        left: "",
        right: JSON.stringify(row),
      });
  return {
    text: stringify(result, {
      header: true,
      columns: ["key", "status", "field", "left", "right"],
    }),
    filename: "reconciliation.csv",
    mime: "text/csv",
    summary: `Compared ${a.length} and ${b.length} records. Found ${result.length} field differences or unmatched records.`,
    details: result,
  };
}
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
export function schemaFrom(value) {
  if (value === null) return { type: "null" };
  if (Array.isArray(value))
    return { type: "array", items: value.length ? schemaFrom(value[0]) : {} };
  if (typeof value === "object")
    return {
      type: "object",
      properties: Object.fromEntries(
        Object.entries(value).map(([k, v]) => [k, schemaFrom(v)]),
      ),
      required: Object.keys(value),
    };
  return {
    type:
      typeof value === "number"
        ? Number.isInteger(value)
          ? "integer"
          : "number"
        : typeof value,
  };
}
export async function inspectSite(url) {
  const response = await publicRequest(url);
  if (response.status >= 400)
    throw new Error(`Website returned HTTP ${response.status}.`);
  if (!String(response.headers["content-type"] ?? "").includes("html"))
    throw new Error("This URL did not return an HTML page.");
  const $ = cheerio.load(response.text);
  const title = $("title").text().trim() || new URL(response.url).hostname;
  const links = $("a[href]")
    .map((_, e) => ({
      text: $(e).text().trim().slice(0, 100),
      href: $(e).attr("href"),
    }))
    .get()
    .filter((l) => l.text)
    .slice(0, 40);
  const forms = $("form").length;
  const headings = $("h1,h2,h3")
    .map((_, e) => ({ level: e.tagName, text: $(e).text().trim() }))
    .get()
    .slice(0, 50);
  let css = $("style")
    .map((_, e) => $(e).text())
    .get()
    .join("\n");
  let styleCount = 0;
  for (const el of $('link[rel="stylesheet"]').toArray().slice(0, 4)) {
    try {
      const asset = new URL($(el).attr("href"), response.url);
      const r = await publicRequest(asset.href, { maxBytes: 500000 });
      if (r.status === 200) {
        css +=
          "\n" +
          r.text.replace(/url\((['"]?)(.*?)\1\)/g, (m, q, p) => {
            try {
              return `url("${new URL(p, asset).href}")`;
            } catch {
              return m;
            }
          });
        styleCount++;
      }
    } catch {}
  }
  const colors = [...new Set(css.match(/#[a-fA-F0-9]{3,8}\b/g) || [])].slice(
    0,
    16,
  );
  const fonts = [
    ...new Set(
      [...css.matchAll(/font-family\s*:\s*([^;}]+)/g)].map((m) => m[1].trim()),
    ),
  ].slice(0, 8);
  $("script,iframe,object,embed,base,meta[http-equiv],link,style").remove();
  $("*").each((_, el) => {
    for (const name of Object.keys(el.attribs || {})) {
      if (
        /^on/i.test(name) ||
        ["srcdoc", "nonce", "integrity", "crossorigin"].includes(name)
      )
        $(el).removeAttr(name);
    }
    for (const attr of ["src", "href", "poster"]) {
      const v = $(el).attr(attr);
      if (v) {
        try {
          const resolved = new URL(v, response.url);
          if (["https:", "http:", "data:"].includes(resolved.protocol))
            $(el).attr(attr, resolved.href);
          else $(el).removeAttr(attr);
        } catch {
          $(el).removeAttr(attr);
        }
      }
    }
    $(el).removeAttr("srcset");
  });
  $("form").removeAttr("action");
  $("button").attr("type", "button");
  const body = $("body").html() || "";
  const html = `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title.replace(/[<>&"]/g, "")}</title><link rel="stylesheet" href="style.css"></head><body>${body}</body></html>`;
  return {
    title,
    url: response.url,
    headings,
    links,
    forms,
    colors,
    fonts,
    stylesheets: styleCount,
    limitations: [
      "Observed public server-rendered HTML and CSS only.",
      "Original JavaScript, private APIs, authentication, and backend logic are not reconstructed.",
      "Remote images and fonts may require a network connection and permission to reuse.",
    ],
    files: {
      "index.html": html,
      "style.css": css,
      "README.md": `# ${title}\n\nInterface reconstruction from ${response.url}.\n\nObserved public markup and CSS. Review rights before publishing. Interactive behavior and backend services need implementation. Remote assets remain remote.\n\nServe with python3 -m http.server 8080.\n`,
    },
  };
}
