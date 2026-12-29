import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { parse } from "csv-parse/sync";
import {
  validateFields,
  validateRows,
  inferFields,
  blank,
  publicSnapshot,
  csvText,
  coerce,
} from "../shared/records.js";
import { safeFiles } from "./github.js";

const pack = (state) =>
  gzipSync(JSON.stringify(state), { level: 1 }).toString("base64");
// Checkpoints written by earlier versions hold an uncompressed `state`.
const unpack = (h) =>
  h.state || JSON.parse(gunzipSync(Buffer.from(h.packed, "base64")));
export function parseRecords(input, format = "csv") {
  if (typeof input !== "string" || input.length > 5_000_000)
    throw new Error("Import a CSV or JSON file below 5 MB.");
  let records;
  if (format === "json") records = JSON.parse(input);
  else {
    const matrix = parse(input, {
      bom: true,
      skip_empty_lines: true,
      trim: true,
    });
    if (!matrix.length) throw new Error("Your CSV is empty.");
    const names = matrix.shift();
    if (
      names.some((x) => !x) ||
      new Set(names.map((x) => x.toLowerCase())).size !== names.length
    )
      throw new Error("CSV headers must be nonempty and unique.");
    records = matrix.map((row) =>
      Object.fromEntries(names.map((name, i) => [
        name,
        // Undo the formula guard that csvText adds, so exports round-trip.
        (row[i] ?? "").replace(/^'(?='*[=+@\-])/, ""),
      ]),),
    );
  }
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
  const fields = validateFields(inferFields(records));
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
  const mapFields = incoming.fields.map((f) => ({
    source: f.id,
    target: app.fields.find(
      (x) => x.label.toLowerCase() === f.label.toLowerCase(),
    )?.id,
    label: f.label,
  }));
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
      !["table", "board", "dashboard"].includes(v.layout)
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
  const exposed = (a) => ({
    ...a,
    history: (a.history || []).map(({ state, packed, ...h }) => h),
  });
  const version = (a, expected) => {
    if (a.version !== expected) {
      const e = new Error(
        "This app changed in another tab. Reload the app before saving. Your pending changes have not been applied.",
      );
      e.status = 409;
      throw e;
    }
  };
  const save = (before, next, label) => {
    configCheck(next);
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
        }),
      },
      ...(before.history || []).map(({ state, ...h }) =>
        state ? { ...h, packed: pack(state) } : h,
      ),
    ].slice(0, 20);
    next.version = before.version + 1;
    store.save("apps", next);
    audit("app", `${label} · ${next.name}`);
    return exposed(next);
  };
  server.get(
    "/api/apps",
    route(async (_req, res) =>
      res.json(
        store.list("apps").map((a) => ({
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
      res.json(parseRecords(req.body.input, req.body.format)),
    ),
  );
  server.post(
    "/api/apps",
    route(async (req, res) => {
      const a = configCheck({
        id: randomUUID(),
        name: req.body.name,
        description: req.body.description,
        fields: req.body.fields,
        rows: req.body.rows || [],
        views: req.body.views || [
          { id: "all", name: "All records", layout: "table", filters: [] },
        ],
        attention: req.body.attention || null,
        version: 1,
        history: [],
        createdAt: new Date().toISOString(),
      });
      store.save("apps", a);
      audit("app", `Created ${a.name}`);
      res.json(exposed(a));
    }),
  );
  server.get(
    "/api/apps/:id",
    route(async (req, res) => res.json(exposed(read(req.params.id)))),
  );
  server.put(
    "/api/apps/:id",
    route(async (req, res) => {
      const a = read(req.params.id);
      version(a, req.body.version);
      const next = {
        ...a,
        ...Object.fromEntries(
          ["name", "description", "fields", "rows", "views", "attention"]
            .filter((k) => Object.hasOwn(req.body, k))
            .map((k) => [k, req.body[k]]),
        ),
      };
      res.json(
        save(a, next, String(req.body.label || "Saved changes").slice(0, 100)),
      );
    }),
  );
  server.post(
    "/api/apps/:id/restore",
    route(async (req, res) => {
      const a = read(req.params.id);
      version(a, req.body.version);
      const h = a.history.find((h) => h.id === req.body.checkpoint);
      if (!h) throw new Error("Checkpoint unavailable.");
      res.json(save(a, { ...a, ...unpack(h) }, `Restored ${h.label}`));
    }),
  );
  server.post(
    "/api/apps/:id/merge-preview",
    route(async (req, res) => {
      const a = read(req.params.id);
      version(a, req.body.version);
      const plan = planMerge(
        a,
        parseRecords(req.body.input, req.body.format),
        req.body.keyField,
      );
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
        app: publicSnapshot(
          read(req.params.id),
          read(req.params.id).fields.map((f) => f.id),
        ),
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
      store.save("apps", a);
      audit("app", `Restored backup · ${a.name}`);
      res.json(exposed(a));
    }),
  );
  server.post(
    "/api/apps/:id/deliver",
    route(async (req, res) => {
      const a = read(req.params.id);
      version(a, req.body.version);
      if (!Array.isArray(req.body.fields))
        throw new Error("Choose export fields.");
      const snapshot = publicSnapshot(a, req.body.fields);
      snapshot.id = a.id;
      snapshot.publishedAt = new Date().toISOString();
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
      const csv = csvText(snapshot);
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
}
