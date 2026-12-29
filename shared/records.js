export const FIELD_TYPES = [
  "text",
  "number",
  "date",
  "select",
  "boolean",
  "email",
  "url",
];
export const blank = (value) =>
  value === "" || value === null || value === undefined;
export const labelOf = (field) => field.label || field.id;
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
    const n = Number(text);
    if (!Number.isFinite(n)) throw new Error(`${field.label} needs a number.`);
    return n;
  }
  if (field.type === "date") {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(text) ||
      !Number.isFinite(Date.parse(text)) ||
      new Date(text).toISOString().slice(0, 10) !== text
    )
      throw new Error(`${field.label} needs a valid YYYY-MM-DD date.`);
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
      values.every(
        (v) =>
          /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v) && Number.isFinite(Number(v)),
      )
    )
      type = "number";
    else if (
      values.length &&
      values.every(
        (v) =>
          /^\d{4}-\d{2}-\d{2}$/.test(v) &&
          Number.isFinite(Date.parse(v)) &&
          new Date(v).toISOString().slice(0, 10) === v,
      )
    )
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
  today = new Date().toISOString().slice(0, 10),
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
export function csvText(app, rows = app.rows, fields = app.fields) {
  const quote = (v) => {
    let s = String(v ?? "");
    if (typeof v !== "number" && /^[=+@\-\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return [
    fields.map((f) => quote(f.label)).join(","),
    ...rows.map((r) => fields.map((f) => quote(r.values[f.id])).join(",")),
  ].join("\r\n");
}
export function publicSnapshot(app, fieldIds) {
  const fields = app.fields.filter((f) => fieldIds.includes(f.id));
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
