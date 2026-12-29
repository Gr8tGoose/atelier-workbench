import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { parse } from "csv-parse/sync";
import readWorkbook from "read-excel-file/node";
import {
  validateFields,
  validateRows,
  inferFields,
  blank,
  publicSnapshot,
  csvText,
  coerce,
  isoDate,
  CSV_GUARD,
} from "../shared/records.js";
import { safeFiles } from "./github.js";
import { visibleApp } from "./auth.js";
import { guardPrivacy, ownPrivacy } from "./privacy.js";

const pack = (state) =>
  gzipSync(JSON.stringify(state), { level: 1 }).toString("base64");
// Checkpoints written by earlier versions hold an uncompressed `state`.
const unpack = (h) =>
  h.state || JSON.parse(gunzipSync(Buffer.from(h.packed, "base64")));
function fromMatrix(matrix) {
  if (!matrix.length) throw new Error("Your file is empty.");
  const names = matrix.shift().map((x) => String(x ?? "").trim());
  if (
    names.some((x) => !x) ||
    new Set(names.map((x) => x.toLowerCase())).size !== names.length
  )
    throw new Error("Column headers must be nonempty and unique.");
  return matrix.map((row) =>
    Object.fromEntries(names.map((name, i) => [name, row[i] ?? ""])),
  );
}
async function openWorkbook(input) {
  if (typeof input !== "string" || input.length > 7_000_000)
    throw new Error("Import an Excel file below 5 MB.");
  try {
    return await readWorkbook(Buffer.from(input, "base64"));
  } catch {
    throw new Error("That file could not be read as an .xlsx workbook.");
  }
}
// The first sheet with a header and at least one more row; covers are skipped.
const defaultSheet = (sheets) =>
  sheets.find(
    (s) =>
      s.data.filter((row) => row.some((v) => String(v ?? "").trim())).length > 1,
  ) || sheets[0];
// Sheet names, offered before any sheet's contents are validated.
export async function listSheets(input) {
  const sheets = await openWorkbook(input);
  return {
    sheets: sheets.map((s) => s.sheet),
    sheet: defaultSheet(sheets)?.sheet,
  };
}
// Reads an .xlsx sheet (sent as base64) or passes CSV/JSON to parseRecords.
export async function parseImport(input, format, options = {}) {
  if (format !== "xlsx") return parseRecords(input, format, options);
  const sheets = await openWorkbook(input);
  const chosen = options.sheet
    ? sheets.find((s) => s.sheet === options.sheet)
    : defaultSheet(sheets);
  if (!chosen) throw new Error("Sheet not found.");
  const cell = (v) => {
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (Number.isInteger(v) && !Number.isSafeInteger(v))
      throw new Error("A number is too long. Format that column as text.");
    return v === null ? "" : String(v).trim();
  };
  const matrix = chosen.data
    .map((row) => row.map(cell))
    .filter((row) => row.some((v) => v !== ""));
  // Ignore trailing columns that have neither a header nor any data.
  const width = Math.max(
    0,
    ...matrix.map((row) => row.findLastIndex((v) => v !== "") + 1),
  );
  return {
    ...parseRecords(
      JSON.stringify(fromMatrix(matrix.map((row) => row.slice(0, width)))),
      "json",
      { ...options, limit: 20_000_000 },
    ),
    sheets: sheets.map((s) => s.sheet),
    sheet: chosen.sheet,
  };
}
export function parseRecords(input, format = "csv", options = {}) {
  if (typeof input !== "string" || input.length > (options.limit || 5_000_000))
    throw new Error("Import a CSV or JSON file below 5 MB.");
  let records;
  if (format === "json") records = JSON.parse(input);
  else
    records = fromMatrix(
      // Undo only the guard that csvText adds, in headers and values.
      parse(input, { bom: true, skip_empty_lines: true, trim: true }).map((row) =>
        row.map((v) =>
          v.startsWith(CSV_GUARD) ? v.slice(CSV_GUARD.length) : v,
        ),
      ),
    );
  if (
    !Array.isArray(records) ||
    !records.length ||
    records.length > 5000 ||
    records.some((r) => !r || typeof r !== "object" || Array.isArray(r))
  )
    throw new Error(
      "Import 1–5,000 records as CSV rows or a JSON array of objects.",
    );
  if (
    records.some((r) =>
      Object.values(r).some((v) => v !== null && typeof v === "object"),
    )
  )
    throw new Error(
      "Nested objects are not supported. Flatten JSON records before importing.",
    );
  if (
    format === "json" &&
    records.some((r) =>
      Object.values(r).some(
        (v) => Number.isInteger(v) && !Number.isSafeInteger(v),
      ),
    )
  )
    throw new Error(
      "A number is too long to read exactly. Put long IDs in quotes in the JSON file.",
    );
  records = records.map((record) => {
    const entries = Object.entries(record).map(([name, value]) => [
      name.trim(),
      value,
    ]);
    const names = entries.map(([name]) => name.toLowerCase());
    if (names.some((name) => !name) || new Set(names).size !== names.length)
      throw new Error(
        "Field names must be nonempty and unique after trimming spaces.",
      );
    return Object.fromEntries(entries);
  });
  if (options.dateOrder === "dmy")
    for (const record of records)
      for (const [name, value] of Object.entries(record)) {
        const m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4}|\d{2})$/.exec(value);
        if (m) record[name] = isoDate(`${m[2]}/${m[1]}/${m[3]}`) || value;
      }
  const fields = validateFields(inferFields(records)).map((f) => ({
    ...f,
    source: f.label,
  }));
  const rows = records.map((r) => ({
    id: randomUUID(),
    // A key missing from a JSON record stays missing, so merges keep the old value.
    values: Object.fromEntries(
      fields
        .filter((f) => Object.hasOwn(r, f.label))
        .map((f) => [f.id, r[f.label] ?? ""]),
    ),
  }));
  return {
    fields,
    rows,
    recordCount: rows.length,
    emptyCells: rows.reduce(
      (n, r) => n + fields.filter((f) => blank(r.values[f.id])).length,
      0,
    ),
  };
}
export function planMerge(app, incoming, keyField) {
  const field = app.fields.find((f) => f.id === keyField);
  if (!field) throw new Error("Choose a unique matching field.");
  const same = (a, b) => a?.toLowerCase() === b.toLowerCase();
  const skipped = app.skipped || [];
  const mapFields = incoming.fields
    .map((f) => ({
      source: f.id,
      target: (
        app.fields.find((x) => same(x.label, f.label)) ||
        app.fields.find((x) => same(x.source, f.label))
      )?.id,
      label: f.label,
    }))
    .filter((f) => f.target || !skipped.some((x) => same(x, f.label)));
  if (new Set(mapFields.map((f) => f.target)).size !== mapFields.length)
    throw new Error("Two incoming columns match the same field.");
  if (mapFields.some((f) => !f.target))
    throw new Error(
      "Unrecognized columns: " +
        mapFields
          .filter((f) => !f.target)
          .map((f) => f.label)
          .join(", ") +
        ". Add matching fields in App settings first.",
    );
  const keyMap = mapFields.find((f) => f.target === keyField);
  if (!keyMap)
    throw new Error(`The incoming file needs a ${field.label} column.`);
  const index = new Map();
  for (const r of app.rows) {
    const key = String(r.values[keyField] ?? "").trim();
    if (!key || index.has(key))
      throw new Error(
        `Existing ${field.label} values must be nonempty and unique.`,
      );
    index.set(key, r);
  }
  const seen = new Set(),
    rows = app.rows.map((r) => structuredClone(r)),
    positions = new Map(rows.map((r, i) => [r.id, i]));
  let added = 0,
    updated = 0,
    unchanged = 0;
  const changes = [];
  for (const incomingRow of incoming.rows) {
    const key = String(coerce(incomingRow.values[keyMap.source], field)).trim();
    if (!key || seen.has(key))
      throw new Error(
        `Incoming ${field.label} values must be nonempty and unique.`,
      );
    seen.add(key);
    const existing = index.get(key);
    const merged = {
      id: existing?.id || randomUUID(),
      values: {
        ...(existing?.values ||
          Object.fromEntries(app.fields.map((f) => [f.id, ""]))),
        ...Object.fromEntries(
          mapFields
            .filter((f) => Object.hasOwn(incomingRow.values, f.source))
            .map((f) => [f.target, incomingRow.values[f.source]]),
        ),
      },
    };
    const checked = validateRows([merged], app.fields)[0];
    const differences = app.fields
      .filter(
        (f) =>
          String(existing?.values[f.id] ?? "") !==
          String(checked.values[f.id] ?? ""),
      )
      .map((f) => ({
        field: f.label,
        before: existing?.values[f.id] ?? "",
        after: checked.values[f.id],
      }));
    if (!existing) {
      added++;
      rows.push(checked);
      changes.push({ key, kind: "added", differences });
    } else if (differences.length) {
      updated++;
      rows[positions.get(existing.id)] = checked;
      changes.push({ key, kind: "updated", differences });
    } else unchanged++;
  }
  validateRows(rows, app.fields);
  return {
    rows,
    added,
    updated,
    unchanged,
    retained: app.rows.filter((r) => !seen.has(String(r.values[keyField])))
      .length,
    changes,
  };
}
function configCheck(app) {
  if (typeof app.name !== "string" || !app.name.trim() || app.name.length > 100)
    throw new Error("Give your app a name (1–100 characters).");
  app.name = app.name.trim();
  app.description = String(app.description || "").slice(0, 500);
  app.fields = validateFields(app.fields);
  app.rows = validateRows(app.rows, app.fields);
  const ids = new Set(app.fields.map((f) => f.id));
  if (!Array.isArray(app.views) || app.views.length > 20)
    throw new Error("Use up to 20 saved views.");
  const viewIds = new Set();
  app.views = app.views.map((v) => {
    if (
      !v.id ||
      viewIds.has(v.id) ||
      typeof v.name !== "string" ||
      !v.name.trim() ||
      v.name.length > 80 ||
      !["table", "board", "dashboard", "calendar"].includes(v.layout)
    )
      throw new Error(
        "Views need unique identifiers, names, and a supported layout.",
      );
    viewIds.add(v.id);
    if (!Array.isArray(v.filters) || v.filters.length > 12)
      throw new Error("Use up to 12 filters.");
    if (
      v.filters.some(
        (f) =>
          !ids.has(f.field) ||
          ![
            "empty",
            "not-empty",
            "contains",
            "eq",
            "neq",
            "gt",
            "lt",
            "before",
            "after",
          ].includes(f.op),
      )
    )
      throw new Error("A filter references an invalid field or operation.");
    if (
      (v.groupField && !ids.has(v.groupField)) ||
      (v.sortField && !ids.has(v.sortField))
    )
      throw new Error("A view references a missing field.");
    return {
      id: v.id,
      name: v.name.trim(),
      layout: v.layout,
      filters: v.filters.map((f) => ({
        field: f.field,
        op: f.op,
        value: String(f.value ?? "").slice(0, 10000),
      })),
      groupField: v.groupField || "",
      sortField: v.sortField || "",
      sortDirection: v.sortDirection === "desc" ? "desc" : "asc",
    };
  });
  app.skipped = (Array.isArray(app.skipped) ? app.skipped : [])
    .map((x) => String(x).slice(0, 80))
    .slice(0, 100);
  if (app.attention) {
    const rule = app.attention,
      f = app.fields.find((f) => f.id === rule.field);
    if (
      !f ||
      !["below", "overdue"].includes(rule.kind) ||
      (rule.kind === "below" &&
        (f.type !== "number" || !Number.isFinite(Number(rule.threshold)))) ||
      (rule.kind === "overdue" && f.type !== "date")
    )
      throw new Error(
        "Attention rules need a number threshold or a due date field.",
      );
    const status = app.fields.find((f) => f.id === rule.statusField);
    if (rule.statusField && status?.type !== "select")
      throw new Error("Completion status needs a choice field.");
    app.attention = {
      kind: rule.kind,
      field: rule.field,
      threshold: Number(rule.threshold) || 0,
      statusField: rule.statusField || "",
      doneValues: (rule.doneValues || []).map(String).slice(0, 50),
    };
  }
  return app;
}
export function registerRecordApps(
  server,
  { store, root, createProject, audit },
) {
  const route = (fn) => async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };
  const read = (id) => {
    const a = store.get("apps", id);
    if (!a) throw new Error("App not found.");
    return a;
  };
  const guard = (a) => guardPrivacy(a, store);
  const exposed = (a) => ({
    ...guard(a),
    history: (a.history || []).map(({ state, packed, ...h }) => h),
  });
  const roleOf = (req) => req.user?.role || "admin";
  const who = (req) => req.user?.name || "local";
  const keyText = (v) => String(v ?? "").trim();
  // New or changed link values must exist in the linked table.
  const checkLinks = (before, next) => {
    for (const f of next.fields.filter((f) => f.type === "link")) {
      const target = f.link.app === next.id ? next : store.get("apps", f.link.app);
      const key = target?.fields.find((x) => x.id === f.link.field);
      const had = before?.fields.find((x) => x.id === f.id);
      const unchanged =
        had?.type === "link" &&
        had.link.app === f.link.app &&
        had.link.field === f.link.field;
      if (
        !unchanged &&
        (!key || key.type === "link" || guard(target).fields.find((x) => x.id === key.id).private)
      )
        throw new Error(`${f.label}: link to an existing, non-private field.`);
      const known = new Set(target?.rows.map((r) => keyText(r.values[f.link.field])));
      if (!unchanged) {
        const all = target.rows.map((r) => keyText(r.values[f.link.field])).filter(Boolean);
        if (new Set(all).size !== all.length)
          throw new Error(`${f.label}: ${key.label} must be unique in ${target.name}.`);
      }
      const old = new Map(
        (unchanged ? before.rows : []).map((r) => [r.id, keyText(r.values[f.id])]),
      );
      for (const r of next.rows) {
        const value = keyText(r.values[f.id]);
        if (value && value !== old.get(r.id) && !known.has(value))
          throw new Error(`${f.label}: "${value}" is not in the linked table.`);
      }
    }
  };
  // What changed, per record, newest first.
  const logChanges = (before, next, by) => {
    const at = new Date().toISOString(),
      old = new Map(before.rows.map((r) => [r.id, r])),
      entries = [];
    const was_ = guard(before).fields, now_ = guard(next).fields;
    const fields = [...now_, ...was_.filter((f) => !now_.some((x) => x.id === f.id))];
    const secret = new Set([...was_, ...now_].filter((f) => f.private).map((f) => f.id));
    for (const r of next.rows) {
      const was = old.get(r.id);
      old.delete(r.id);
      const changes = fields
        .filter((f) => String(was?.values[f.id] ?? "") !== String(r.values[f.id] ?? ""))
        .map((f) => ({ field: f.id, label: f.label, private: secret.has(f.id), before: was?.values[f.id] ?? "", after: r.values[f.id] ?? "" }));
      if (!was) entries.push({ record: r.id, at, by, action: "added", changes });
      else if (changes.length) entries.push({ record: r.id, at, by, action: "updated", changes });
    }
    for (const id of old.keys()) entries.push({ record: id, at, by, action: "deleted", changes: [] });
    if (!entries.length) return;
    const log = store.get("logs", next.id) || { id: next.id, entries: [] };
    log.entries = [...entries, ...log.entries].slice(0, 5000);
    store.save("logs", log);
  };
  // Every link field, in any table, that points at this one.
  const linksTo = (next) =>
    [...store.list("apps").filter((a) => a.id !== next.id), next].flatMap((other) =>
      other.fields
        .filter((f) => f.type === "link" && f.link.app === next.id)
        .map((f) => ({ other, f })),
    );
  const keyValues = (app, field) => app.rows.map((r) => keyText(r.values[field]));
  // A column that others link to must stay present, unambiguous and filled in,
  // and each linked value must stay with the record it already points at.
  // `next` must still hold this table's own links as the client sent them.
  const checkReferenced = (before, next, restoring = false) => {
    for (const { other, f } of linksTo(next)) {
      // A restored self-link is checked against its own state by verifyRestore.
      if (restoring && other.id === next.id) continue;
      const key = next.fields.find((x) => x.id === f.link.field);
      const from = `"${f.label}" in ${other.name}`;
      if (!key || key.type === "link")
        throw new Error(`${from} links to a field here, so it cannot be removed or turned into a link.`);
      const filled = keyValues(next, key.id).filter(Boolean);
      if (new Set(filled).size !== filled.length)
        throw new Error(`${key.label} must stay unique because ${from} links to it.`);
      const owners = new Map();
      for (const r of before.rows) {
        const value = keyText(r.values[key.id]);
        if (value) owners.set(value, [...(owners.get(value) || []), r.id]);
      }
      const byId = new Map(next.rows.map((r) => [r.id, keyText(r.values[key.id])]));
      for (const value of new Set(keyValues(other, f.id).filter(Boolean))) {
        const ids = owners.get(value);
        if (!ids) continue;
        // Older data may hold duplicates; then one of them has to keep the value.
        if (ids.length > 1 ? ids.some((id) => byId.get(id) === value) : byId.get(ids[0]))
          continue;
        throw new Error(
          ids.length === 1 && byId.has(ids[0])
            ? `${key.label} cannot be cleared while ${from} is linked to it.`
            : `${from} is still linked to a record you are removing. Reassign or clear those links first.`,
        );
      }
    }
  };
  // Which record each linked value points at, saved with a checkpoint.
  const linkRefs = (app, targets) =>
    Object.fromEntries(
      app.fields
        .filter((f) => f.type === "link")
        .map((f) => {
          const target =
            targets[f.link.app] ||
            (f.link.app === app.id ? app : store.get("apps", f.link.app));
          const ids = new Map(
            (target?.rows || []).map((r) => [keyText(r.values[f.link.field]), r.id]),
          );
          return [
            f.id,
            Object.fromEntries(
              app.rows
                .map((r) => keyText(r.values[f.id]))
                .filter((v) => v && ids.has(v))
                .map((v) => [v, ids.get(v)]),
            ),
          ];
        }),
    );
  // A restored link must resolve, and to the same record when that was recorded.
  const verifyRestore = (next, refs) => {
    for (const f of next.fields.filter((f) => f.type === "link")) {
      const target = f.link.app === next.id ? next : store.get("apps", f.link.app);
      const key = target?.fields.find((x) => x.id === f.link.field);
      if (!key || key.type === "link")
        throw new Error(`Cannot restore: the link "${f.label}" has no table or field to point at.`);
      for (const r of next.rows) {
        const value = keyText(r.values[f.id]);
        if (!value) continue;
        const found = target.rows.filter((x) => keyText(x.values[key.id]) === value);
        if (found.length !== 1)
          throw new Error(
            `Cannot restore: link "${f.label}" value "${value}" does not match one record in ${target.name}.`,
          );
        if (refs && refs[f.id]?.[value] !== found[0].id)
          throw new Error(
            `Cannot restore: link "${f.label}" value "${value}" now belongs to a different record in ${target.name}.`,
          );
      }
    }
  };
  // Old key value -> new key value, matched by record so swaps stay correct.
  const renames = (before, next, field) => {
    const olds = keyValues(before, field);
    const byId = new Map(next.rows.map((r) => [r.id, keyText(r.values[field])]));
    return new Map(
      before.rows
        .map((r) => [keyText(r.values[field]), byId.get(r.id)])
        .filter(
          ([was, now]) =>
            was && now && was !== now && olds.indexOf(was) === olds.lastIndexOf(was),
        ),
    );
  };
  const rewrite = (app, rows, before, next) => {
    for (const f of app.fields.filter((f) => f.type === "link" && f.link.app === next.id)) {
      const map = renames(before, next, f.link.field);
      // Leave untouched tables alone: no new version or checkpoint.
      if (rows.some((r) => map.has(keyText(r.values[f.id]))))
        rows = rows.map((r) =>
          map.has(keyText(r.values[f.id]))
            ? { ...r, values: { ...r.values, [f.id]: map.get(keyText(r.values[f.id])) } }
            : r,
        );
    }
    return rows;
  };
  // Renaming a key value carries through to the tables that link to it.
  const carryRenames = (before, next, by) => {
    for (const other of store.list("apps")) {
      if (other.id === next.id) continue;
      const rows = rewrite(other, other.rows, before, next);
      // The checkpoint records links as they were before this table changed.
      if (rows !== other.rows)
        save(other, { ...other, rows }, "Linked record renamed", by, false, {
          [next.id]: before,
        });
    }
  };
  // All writes in one save, cascades included, succeed or fail together.
  const atomically = (fn) => {
    store.db.exec("SAVEPOINT app_save");
    try {
      const result = fn();
      store.db.exec("RELEASE app_save");
      return result;
    } catch (e) {
      store.db.exec("ROLLBACK TO app_save; RELEASE app_save");
      throw e;
    }
  };
  const version = (a, expected) => {
    if (a.version !== expected) {
      const e = new Error(
        "This app changed in another tab. Reload the app before saving. Your pending changes have not been applied.",
      );
      e.status = 409;
      throw e;
    }
  };
  const save = (...args) => atomically(() => write(...args));
  const write = (before, next, label, by = "local", restoring = false, targets = {}) => {
    configCheck(next);
    checkReferenced(before, next, restoring);
    // A table that links to itself is renamed along with its own keys.
    if (!restoring) {
      next.rows = rewrite(next, next.rows, before, next);
      checkLinks(before, next);
    }
    next.history = [
      {
        id: randomUUID(),
        label,
        at: new Date().toISOString(),
        count: before.rows.length,
        packed: pack({
          name: before.name,
          description: before.description,
          fields: before.fields,
          rows: before.rows,
          views: before.views,
          attention: before.attention,
          refs: linkRefs(before, targets),
        }),
      },
      ...(before.history || []).map(({ state, ...h }) =>
        state ? { ...h, packed: pack(state) } : h,
      ),
    ].slice(0, 20);
    next.version = before.version + 1;
    store.save("apps", next);
    logChanges(before, next, by);
    carryRenames(before, next, by);
    audit("app", `${label} · ${next.name}`);
    return exposed(next);
  };
  server.get(
    "/api/apps",
    route(async (req, res) =>
      res.json(
        store.list("apps").map((a) => visibleApp(guard(a), roleOf(req))).filter(Boolean).map((a) => ({
          id: a.id,
          name: a.name,
          description: a.description,
          recordCount: a.rows.length,
          fieldCount: a.fields.length,
          updatedAt: a.updatedAt,
          version: a.version,
        })),
      ),
    ),
  );
  server.post(
    "/api/apps/analyze",
    route(async (req, res) =>
      res.json(
        await parseImport(req.body.input, req.body.format, {
          sheet: req.body.sheet,
          dateOrder: req.body.dateOrder,
        }),
      ),
    ),
  );
  server.post(
    "/api/apps/sheets",
    route(async (req, res) => res.json(await listSheets(req.body.input))),
  );
  const createApp = (body, by = "local") => {
    const a = configCheck({
      id: randomUUID(),
      name: body.name,
      description: body.description,
      fields: body.fields,
      rows: body.rows || [],
      views: body.views || [
        { id: "all", name: "All records", layout: "table", filters: [] },
      ],
      attention: body.attention || null,
      skipped: body.skipped,
      version: 1,
      history: [],
      createdAt: new Date().toISOString(),
    });
    checkLinks(null, a);
    store.save("apps", a);
    logChanges({ fields: a.fields, rows: [] }, a, by);
    audit("app", `Created ${a.name}`);
    return exposed(a);
  };
  server.post(
    "/api/apps",
    route(async (req, res) => res.json(createApp(req.body, who(req)))),
  );
  server.get(
    "/api/apps/:id",
    route(async (req, res) => {
      const shown = visibleApp(exposed(read(req.params.id)), roleOf(req));
      if (!shown)
        return res.status(403).json({ error: "Your role cannot see any field in this app." });
      res.json(shown);
    }),
  );
  server.get(
    "/api/apps/:id/log",
    route(async (req, res) => {
      read(req.params.id);
      const admin = roleOf(req) === "admin";
      const hidden = new Set(
        guard(read(req.params.id)).fields.filter((f) => f.private).map((f) => f.id),
      );
      res.json(
        (store.get("logs", req.params.id)?.entries || [])
          .filter((e) => e.record === req.query.record)
          .slice(0, 100)
          .map((e) => ({
            ...e,
            changes: e.changes.filter((c) => admin || (!c.private && !hidden.has(c.field))),
          })),
      );
    }),
  );
  // Values a link field on this app may take.
  server.get(
    "/api/apps/:id/options",
    route(async (req, res) => {
      const f = guard(read(req.params.id)).fields.find(
        (f) => f.id === req.query.field && f.type === "link",
      );
      if (!f) throw new Error("Not a link field.");
      if (f.private && roleOf(req) !== "admin") return res.json([]);
      const target = guard(read(f.link.app));
      const key = target.fields.find((x) => x.id === f.link.field);
      if (!key || (key.private && roleOf(req) !== "admin")) return res.json([]);
      res.json(
        [...new Set(target.rows.map((r) => keyText(r.values[key.id])).filter(Boolean))].sort(),
      );
    }),
  );
  // Records elsewhere that point at one record of this app.
  server.get(
    "/api/apps/:id/links",
    route(async (req, res) => {
      const a = guard(read(req.params.id));
      const record = a.rows.find((r) => r.id === req.query.record);
      if (!record) return res.json([]);
      const admin = roleOf(req) === "admin";
      const found = [];
      for (const other of store.list("apps").map(guard))
        for (const f of other.fields) {
          if (f.type !== "link" || f.link.app !== a.id || (f.private && !admin)) continue;
          const key = a.fields.find((x) => x.id === f.link.field);
          const value = keyText(record.values[f.link.field]);
          if (!value || !key || (key.private && !admin)) continue;
          const title = other.fields.find((x) => x.id !== f.id && (admin || !x.private));
          for (const r of other.rows.filter((r) => keyText(r.values[f.id]) === value))
            found.push({
              app: other.name,
              field: f.label,
              title: String(r.values[title?.id] ?? "") || value,
            });
        }
      res.json(found.slice(0, 100));
    }),
  );
  server.put(
    "/api/apps/:id",
    route(async (req, res) => {
      const a = read(req.params.id);
      version(a, req.body.version);
      const editor = roleOf(req) === "editor";
      const allowed = editor
        ? ["rows"]
        : ["name", "description", "fields", "rows", "views", "attention"];
      const shown = guard(a).fields;
      if (editor && shown.every((f) => f.private))
        return res.status(403).json({ error: "Your role cannot see any field in this app." });
      const next = {
        ...a,
        ...Object.fromEntries(
          allowed
            .filter((k) => Object.hasOwn(req.body, k))
            .map((k) => [k, req.body[k]]),
        ),
      };
      if (Array.isArray(req.body.fields) && !editor)
        next.fields = req.body.fields.map(ownPrivacy);
      if (editor && Array.isArray(next.rows)) {
        // Editors never receive private values, so put the stored ones back.
        const stored = new Map(a.rows.map((r) => [r.id, r.values]));
        const hidden = shown.filter((f) => f.private);
        if (
          hidden.some((f) => f.required) &&
          next.rows.some((r) => !stored.has(r?.id))
        )
          return res.status(403).json({
            error: "Only an admin can add records here, because a required field is private.",
          });
        next.rows = next.rows.map((r) => ({
          ...r,
          values: {
            ...r?.values,
            ...Object.fromEntries(
              hidden.map((f) => [f.id, stored.get(r?.id)?.[f.id] ?? ""]),
            ),
          },
        }));
      }
      const saved = save(
        a,
        next,
        String(req.body.label || "Saved changes").slice(0, 100),
        who(req),
      );
      res.json(visibleApp(saved, roleOf(req)));
    }),
  );
  server.post(
    "/api/apps/:id/restore",
    route(async (req, res) => {
      const a = read(req.params.id);
      version(a, req.body.version);
      const h = a.history.find((h) => h.id === req.body.checkpoint);
      if (!h) throw new Error("Checkpoint unavailable.");
      const { refs, ...state } = unpack(h);
      const next = configCheck({ ...a, ...state });
      verifyRestore(next, refs);
      res.json(save(a, next, `Restored ${h.label}`, who(req), true));
    }),
  );
  server.post(
    "/api/apps/:id/merge-preview",
    route(async (req, res) => {
      const a = read(req.params.id);
      version(a, req.body.version);
      const plan = planMerge(
        a,
        await parseImport(req.body.input, req.body.format, {
          dateOrder: req.body.dateOrder,
          sheet: req.body.sheet,
        }),
        req.body.keyField,
      );
      checkReferenced(a, { ...a, rows: plan.rows });
      const id = randomUUID();
      store.save("mergePlans", {
        id,
        appId: a.id,
        version: a.version,
        rows: plan.rows,
        created: Date.now(),
      });
      for (const old of store.list("mergePlans").slice(20))
        store.remove("mergePlans", old.id);
      res.json({
        ...plan,
        rows: undefined,
        cleared: plan.changes.reduce(
          (n, c) =>
            n +
            c.differences.filter((d) => !blank(d.before) && blank(d.after))
              .length,
          0,
        ),
        totalChanges: plan.changes.length,
        planId: id,
      });
    }),
  );
  server.post(
    "/api/apps/:id/merge",
    route(async (req, res) => {
      const a = read(req.params.id),
        p = store.get("mergePlans", req.body.planId);
      if (!p || p.appId !== a.id || Date.now() - p.created > 3600000)
        throw new Error("Import preview expired. Preview the file again.");
      version(a, p.version);
      const updated = save(
        a,
        { ...a, rows: p.rows },
        "Imported spreadsheet update",
        who(req),
      );
      store.remove("mergePlans", p.id);
      res.json(updated);
    }),
  );
  server.get(
    "/api/apps/:id/backup",
    route(async (req, res) =>
      res.attachment("atelier-backup.json").json({
        format: "atelier-app",
        schemaVersion: 1,
        app: (({ history, ...a }) => a)(read(req.params.id)),
      }),
    ),
  );
  server.post(
    "/api/apps/restore-backup",
    route(async (req, res) => {
      const b = req.body;
      if (b.format !== "atelier-app" || b.schemaVersion !== 1 || !b.app)
        throw new Error("Choose an Atelier app backup.");
      const a = configCheck({
        ...b.app,
        id: randomUUID(),
        version: 1,
        history: [],
        createdAt: new Date().toISOString(),
      });
      // Links may point at tables that do not exist in this workspace.
      // The raw fields still say which "private" flags were only inherited.
      a.fields = a.fields.map((f, i) => {
        // The restored copy links to itself, not to the app it was copied from.
        if (f.type === "link" && f.link.app === b.app.id)
          f = { ...f, link: { ...f.link, app: a.id } };
        if (f.type === "link" && f.link.app !== a.id && !store.get("apps", f.link.app))
          // Its source is unknown, so the copied values stay private.
          return { id: f.id, label: f.label, type: "text", required: f.required, options: [], private: true };
        const own = validateFields([ownPrivacy(b.app.fields[i])])[0];
        return f.type === "link" ? { ...own, link: f.link } : own;
      });
      verifyRestore(a);
      store.save("apps", a);
      audit("app", `Restored backup · ${a.name}`);
      res.json(exposed(a));
    }),
  );
  server.post(
    "/api/apps/:id/deliver",
    route(async (req, res) => {
      const a = guard(read(req.params.id));
      version(a, req.body.version);
      if (!Array.isArray(req.body.fields))
        throw new Error("Choose export fields.");
      const snapshot = publicSnapshot(a, req.body.fields);
      snapshot.id = a.id;
      snapshot.publishedAt = new Date().toISOString();
      if (
        req.body.includePrivate !== true &&
        a.fields.some((f) => f.private && req.body.fields.includes(f.id))
      )
        throw new Error("Confirm that you want private fields in this export.");
      // Keep the mark, so the exported app's own CSV leaves these out by default.
      snapshot.fields = snapshot.fields.map((f) =>
        a.fields.find((x) => x.id === f.id).private ? { ...f, private: true } : f,
      );
      if (req.body.rowIds !== undefined) {
        if (
          !Array.isArray(req.body.rowIds) ||
          req.body.rowIds.some((id) => !a.rows.some((r) => r.id === id))
        )
          throw new Error("Export references unknown records.");
        const ids = new Set(req.body.rowIds);
        snapshot.rows = snapshot.rows.filter((r) => ids.has(r.id));
      }
      const js = readFileSync(
        path.join(root, "dist-export/atelier-runtime.js"),
        "utf8",
      );
      const css = readFileSync(
        path.join(root, "dist-export/atelier-runtime.css"),
        "utf8",
      );
      const title = a.name.replace(/[<>&"]/g, "");
      const chunks = [];
      let chunk = [],
        length = 0;
      for (const row of snapshot.rows) {
        const text = JSON.stringify(row);
        if (length + text.length > 450000 && chunk.length) {
          chunks.push(chunk);
          chunk = [];
          length = 0;
        }
        chunk.push(row);
        length += text.length;
      }
      if (chunk.length) chunks.push(chunk);
      const dataFiles = Object.fromEntries(
        chunks.map((rows, i) => [
          `data-${i + 1}.js`,
          `window.__atelierRows=(window.__atelierRows||[]).concat(${JSON.stringify(rows).replaceAll("<", "\\u003c")});`,
        ]),
      );
      const csv = "\ufeff" + csvText(snapshot);
      const files = safeFiles({
        "index.html": `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="stylesheet" href="style.css"></head><body><div id="root"></div><script id="atelier-seed" type="application/json">${JSON.stringify({ ...snapshot, rows: [] }).replaceAll("<", "\\u003c")}</script>${Object.keys(
          dataFiles,
        )
          .map((name) => `<script src="${name}"></script>`)
          .join("")}<script src="app.js"></script></body></html>`,
        ...dataFiles,
        "app.js": js,
        "style.css": css,
        ...(csv.length < 1000000 ? { "records.csv": csv } : {}),
        "README.md": `# ${a.name}\n\nA standalone app exported from Atelier. Open index.html in a browser or host these files on any static host, including GitHub Pages. No build, account or API key required.\n\nIncludes ${snapshot.rows.length} records and ${snapshot.fields.length} fields. All included data is readable by anyone receiving the files. This is a snapshot, not a connection to the original workspace. Edits persist in this browser's localStorage; use Backup regularly. Browser storage varies under file:// URLs; a static host is recommended for reliable persistence. Each visitor has an independent copy. No multi-user synchronization. CSV exports neutralize spreadsheet formula prefixes.\n`,
      });
      const project = createProject(a.name, files, {
        source: "record-app",
        appId: a.id,
      });
      for (const old of store
        .list("projects")
        .filter((p) => p.source === "record-app" && p.appId === a.id)
        .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
        .slice(3))
        store.remove("projects", old.id);
      audit("app", `Exported app snapshot · ${a.name}`);
      res.json({
        projectId: project.id,
        files: Object.keys(files),
        recordCount: snapshot.rows.length,
        fieldCount: snapshot.fields.length,
      });
    }),
  );
  return { createApp };
}
