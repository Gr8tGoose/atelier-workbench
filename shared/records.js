export const FIELD_TYPES = [
  "text",
  "number",
  "date",
  "select",
  "boolean",
  "email",
  "url",
  "link",
];
export const blank = (value) =>
  value === "" || value === null || value === undefined;
export const labelOf = (field) => field.label || field.id;

// "$65,000" -> "65000". Returns null when the text is not a number.
export function plainNumber(text) {
  const m = /^(-?)\$?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)$/.exec(text);
  return m ? m[1] + m[2].replaceAll(",", "") : null;
}
// Long account or ID numbers cannot be held exactly as a JavaScript number.
export function losesPrecision(text) {
  const digits = text.replace(/^-/, "").replace(".", "").replace(/^0+/, "");
  if (text.includes(".")) return digits.replace(/0+$/, "").length > 15;
  return !Number.isSafeInteger(Number(text));
}
// Accepts YYYY-MM-DD and US M/D/YYYY (two-digit years pivot at 30, as Excel does).
export function isoDate(text) {
  let iso = text;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/.exec(text);
  if (us) {
    const [, m, d, y] = us;
    const year = y.length === 4 ? y : (Number(y) < 30 ? "20" : "19") + y;
    iso = `${year}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) &&
    Number.isFinite(Date.parse(iso)) &&
    new Date(iso).toISOString().slice(0, 10) === iso
    ? iso
    : null;
}
export function localToday(now = new Date()) {
  const two = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
export function coerce(value, field) {
  if (blank(value)) {
    if (field.required) throw new Error(`${field.label} is required.`);
    return "";
  }
  const text = String(value).trim();
  if (!text) {
    if (field.required) throw new Error(`${field.label} is required.`);
    return "";
  }
  if (text.length > 10000)
    throw new Error(`${field.label} exceeds 10,000 characters.`);
  if (field.type === "number") {
    const plain = plainNumber(text) ?? text;
    const n = Number(plain);
    if (!Number.isFinite(n)) throw new Error(`${field.label} needs a number.`);
    if (typeof value === "string" && losesPrecision(plain))
      throw new Error(
        `${field.label} has too many digits to store as a number. Use a text field.`,
      );
    return n;
  }
  if (field.type === "date") {
    const iso = isoDate(text);
    if (!iso)
      throw new Error(`${field.label} needs a valid date (YYYY-MM-DD or M/D/YYYY).`);
    return iso;
  }
  if (field.type === "boolean") {
    if (value === true || /^(true|yes|1)$/i.test(text)) return true;
    if (value === false || /^(false|no|0)$/i.test(text)) return false;
    throw new Error(`${field.label} needs true/false or yes/no.`);
  }
  if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text))
    throw new Error(`${field.label} needs an email address.`);
  if (field.type === "url" && !/^https?:\/\/\S+$/i.test(text))
    throw new Error(`${field.label} needs an http(s) URL.`);
  if (field.type === "select" && !field.options.includes(text))
    throw new Error(
      `${field.label}: choose one of ${field.options.join(", ")}.`,
    );
  return text;
}
export function validateFields(fields) {
  if (!Array.isArray(fields) || fields.length < 1 || fields.length > 24)
    throw new Error("Use 1–24 fields.");
  const ids = new Set(),
    labels = new Set();
  return fields.map((f) => {
    if (
      !f ||
      !/^[a-zA-Z][a-zA-Z0-9_-]{0,60}$/.test(f.id) ||
      ["__proto__", "constructor", "prototype"].includes(f.id) ||
      ids.has(f.id)
    )
      throw new Error("Field identifiers must be unique and safe.");
    if (
      !f.label?.trim() ||
      f.label.length > 80 ||
      labels.has(f.label.trim().toLowerCase())
    )
      throw new Error(
        "Field names must be unique and nonempty (80 characters maximum).",
      );
    if (!FIELD_TYPES.includes(f.type))
      throw new Error("Unsupported field type.");
    if (
      f.type === "link" &&
      !(typeof f.link?.app === "string" && typeof f.link?.field === "string")
    )
      throw new Error(`${f.label}: choose the table and field to link to.`);
    ids.add(f.id);
    labels.add(f.label.trim().toLowerCase());
    const options = [
      ...new Set(
        (f.options || [])
          .map(String)
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    ];
    if (
      f.type === "select" &&
      (!options.length ||
        options.length > 50 ||
        options.some((x) => x.length > 100))
    )
      throw new Error(
        "Choice fields need 1–50 options, each below 100 characters.",
      );
    return {
      id: f.id,
      label: f.label.trim(),
      type: f.type,
      required: !!f.required,
      options: f.type === "select" ? options : [],
      ...(f.private ? { private: true } : {}),
      // The column header at import time, so renamed columns still match.
      ...(f.source ? { source: String(f.source).slice(0, 80) } : {}),
      ...(f.type === "link"
        ? { link: { app: f.link.app, field: f.link.field } }
        : {}),
    };
  });
}
export function validateValues(values, fields) {
  if (!values || typeof values !== "object" || Array.isArray(values))
    throw new Error("Record values must be an object.");
  return Object.fromEntries(fields.map((f) => [f.id, coerce(values[f.id], f)]));
}
export function validateRows(rows, fields) {
  if (!Array.isArray(rows) || rows.length > 5000)
    throw new Error("An app supports up to 5,000 records.");
  const ids = new Set();
  return rows.map((r, i) => {
    if (
      !r ||
      typeof r.id !== "string" ||
      !r.id ||
      r.id.length > 80 ||
      ids.has(r.id)
    )
      throw new Error("Record identifiers must be unique.");
    ids.add(r.id);
    try {
      return { id: r.id, values: validateValues(r.values, fields) };
    } catch (e) {
      throw new Error(`Record ${i + 1}: ${e.message}`);
    }
  });
}
export function inferFields(records) {
  const names = [...new Set(records.flatMap(Object.keys))];
  return names.map((label, i) => {
    const values = records
      .map((r) => r[label])
      .filter((v) => !blank(v))
      .map((v) => String(v).trim());
    const unique = [...new Set(values)];
    let type = "text";
    if (values.length && values.every((v) => /^(true|false|yes|no)$/i.test(v)))
      type = "boolean";
    else if (
      values.length &&
      values.every((v) => {
        const n = plainNumber(v);
        return n !== null && !/^-?0\d/.test(n) && !losesPrecision(n);
      })
    )
      type = "number";
    else if (values.length && values.every((v) => isoDate(v)))
      type = "date";
    else if (
      /status|stage|priority|category/i.test(label) &&
      unique.length &&
      unique.length <= 20
    )
      type = "select";
    return {
      id: `f${i + 1}`,
      label,
      type,
      required: false,
      options: type === "select" ? unique : [],
    };
  });
}
export function matchingRows(app, view = {}, search = "") {
  let rows = app.rows.filter((r) => {
    if (
      search &&
      !Object.values(r.values)
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase())
    )
      return false;
    return (view.filters || []).every((filter) => {
      const value = r.values[filter.field],
        want = filter.value;
      if (filter.op === "empty") return blank(value);
      if (filter.op === "not-empty") return !blank(value);
      if (filter.op === "contains")
        return String(value ?? "")
          .toLowerCase()
          .includes(String(want ?? "").toLowerCase());
      if (filter.op === "eq") return String(value ?? "") === String(want ?? "");
      if (filter.op === "neq")
        return String(value ?? "") !== String(want ?? "");
      if (blank(value) || blank(want)) return false;
      if (filter.op === "gt") return Number(value) > Number(want);
      if (filter.op === "lt") return Number(value) < Number(want);
      if (filter.op === "before") return String(value) < String(want);
      if (filter.op === "after") return String(value) > String(want);
      return false;
    });
  });
  const f = app.fields.find((f) => f.id === view.sortField);
  if (f)
    rows = [...rows].sort((a, b) => {
      const x = a.values[f.id],
        y = b.values[f.id];
      if (blank(x)) return blank(y) ? 0 : 1;
      if (blank(y)) return -1;
      return (
        (f.type === "number"
          ? x - y
          : String(x).localeCompare(String(y), undefined, { numeric: true })) *
        (view.sortDirection === "desc" ? -1 : 1)
      );
    });
  return rows;
}
export function needsAttention(
  app,
  row,
  today = localToday(),
) {
  const rule = app.attention;
  if (!rule?.field || blank(row.values[rule.field])) return false;
  if (rule.kind === "below")
    return Number(row.values[rule.field]) < Number(rule.threshold);
  if (rule.kind === "overdue")
    return (
      String(row.values[rule.field]) < today &&
      !(rule.doneValues || []).includes(String(row.values[rule.statusField]))
    );
  return false;
}
// Marks a cell Atelier guarded against spreadsheet formulas. The invisible
// second character tells it apart from an apostrophe in someone's own data.
export const CSV_GUARD = "'\u200B";
export function csvText(app, rows = app.rows, fields = app.fields) {
  const quote = (v) => {
    let s = String(v ?? "");
    if (typeof v !== "number" && (/^[=+@\-\t\r]/.test(s) || s.startsWith(CSV_GUARD)))
      s = CSV_GUARD + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return [
    fields.map((f) => quote(f.label)).join(","),
    ...rows.map((r) => fields.map((f) => quote(r.values[f.id])).join(",")),
  ].join("\r\n");
}
export function publicSnapshot(app, fieldIds) {
  // Links become plain text: a copy of the app cannot reach the other table.
  const fields = app.fields
    .filter((f) => fieldIds.includes(f.id))
    .map(({ source, link, private: _private, ...f }) =>
      f.type === "link" ? { ...f, type: "text" } : f,
    );
  if (!fields.length) throw new Error("Choose at least one field to export.");
  const ids = new Set(fields.map((f) => f.id));
  const views = (app.views || []).map((v) => ({
    ...v,
    filters: (v.filters || []).filter((f) => ids.has(f.field)),
    groupField: ids.has(v.groupField) ? v.groupField : "",
    sortField: ids.has(v.sortField) ? v.sortField : "",
  }));
  const attention =
    ids.has(app.attention?.field) &&
    (!app.attention?.statusField || ids.has(app.attention.statusField))
      ? app.attention
      : null;
  return {
    id: app.id,
    name: app.name,
    description: app.description,
    fields,
    rows: app.rows.map((r) => ({
      id: r.id,
      values: Object.fromEntries(fields.map((f) => [f.id, r.values[f.id]])),
    })),
    views,
    attention,
    version: app.version,
  };
}

// Open items whose date falls between today and `days` from now, soonest first.
export function upcoming(app, days = 14, today = localToday()) {
  const [y, m, d] = today.split("-").map(Number);
  const end = localToday(new Date(y, m - 1, d + days));
  const rule = app.attention?.kind === "overdue" ? app.attention : null;
  return app.fields
    .filter((f) => f.type === "date")
    .flatMap((field) =>
      app.rows
        .filter((row) => {
          const v = row.values[field.id];
          if (blank(v) || v < today || v > end) return false;
          return !(
            rule?.field === field.id &&
            (rule.doneValues || []).includes(String(row.values[rule.statusField]))
          );
        })
        .map((row) => ({ row, field, date: row.values[field.id] })),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}
// Reminders that are safe to put in a calendar file.
export function calendarEvents(app, days = 14, today = localToday()) {
  const hidden = new Set(app.fields.filter((f) => f.private).map((f) => f.id));
  // A private status must not decide what is listed.
  const source = hidden.has(app.attention?.statusField)
    ? { ...app, attention: null }
    : app;
  return upcoming(source, days, today).filter((e) => !e.field.private);
}
// Stable event identifier without literal record or field names. Not anonymity.
function eventId(text) {
  let a = 0x811c9dc5,
    b = 0x01000193;
  for (const c of text) {
    const n = c.codePointAt(0);
    a = Math.imul(a ^ n, 0x01000193);
    b = Math.imul(b ^ n, 0x85ebca6b);
  }
  return [a, b].map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}
// All-day calendar events with an alert the day before.
export function icsText(app, events, titleOf, stamp = new Date()) {
  const esc = (s) =>
    String(s)
      .replace(/\\/g, "\\\\")
      .replace(/\r?\n|\r/g, "\\n")
      .replace(/([,;])/g, "\\$1");
  const fold = (line) => line.match(/.{1,60}/gu).join("\r\n ");
  const now = stamp.toISOString().replace(/[-:]|\.\d{3}/g, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Atelier//Reminders//EN",
    ...events.filter((e) => !e.field.private).flatMap(({ row, field, date }) => {
      const summary = esc(`${titleOf(row)} (${field.label})`);
      return [
        "BEGIN:VEVENT",
        `UID:${eventId(`${row.id}/${field.id}`)}@atelier`,
        `DTSTAMP:${now}`,
        `DTSTART;VALUE=DATE:${date.replaceAll("-", "")}`,
        fold(`SUMMARY:${summary}`),
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        fold(`DESCRIPTION:${summary}`),
        "TRIGGER:-P1D",
        "END:VALARM",
        "END:VEVENT",
      ];
    }),
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
