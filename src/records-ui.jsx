import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  Search,
  Download,
  Upload,
  LayoutList,
  Columns3,
  ChartNoAxesCombined,
  SlidersHorizontal,
  Settings2,
  History,
  Check,
  X,
  Trash2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GitBranch,
  AlertCircle,
  Copy,
  CheckCircle2,
  Save,
  ArrowUpRight,
  Database,
  Filter,
  RotateCcw,
} from "lucide-react";
import {
  blank,
  FIELD_TYPES,
  matchingRows,
  needsAttention,
  csvText,
  validateValues,
  validateRows,
  validateFields,
} from "../shared/records.js";
import "./records.css";
import { Calendar, Reminders, RecordDetails, toBase64 } from "./extras.jsx";

export async function request(route, body, method = "POST") {
  const r = await fetch(
    "/api" + route,
    body === undefined
      ? {}
      : {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  return data;
}
export function download(name, text, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Btn({ children, icon: Icon, primary = false, ...props }) {
  return (
    <button className={`r-btn ${primary ? "r-primary" : ""}`} {...props}>
      {Icon && <Icon size={16} />} {children}
    </button>
  );
}
export function Modal({ title, children, onClose, wide = false }) {
  useEffect(() => {
    const key = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", key);
    const el = document.querySelector('[role="dialog"]');
    const prev = document.activeElement;
    el?.focus();
    return () => {
      document.removeEventListener("keydown", key);
      prev?.focus?.();
    };
  }, []);
  return (
    <div
      className="r-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`r-modal ${wide ? "r-wide" : ""}`}
        onKeyDown={(e) => {
          if (e.key !== "Tab") return;
          const nodes = [
            ...e.currentTarget.querySelectorAll(
              "button:not(:disabled),input,select,textarea,a[href]",
            ),
          ];
          if (
            e.shiftKey &&
            (document.activeElement === nodes[0] ||
              document.activeElement === e.currentTarget)
          ) {
            e.preventDefault();
            nodes.at(-1)?.focus();
          } else if (!e.shiftKey && document.activeElement === nodes.at(-1)) {
            e.preventDefault();
            nodes[0]?.focus();
          }
        }}
      >
        <header>
          <div>
            <span className="r-kicker">ATELIER / WORKSPACE</span>
            <h2>{title}</h2>
          </div>
          <button
            className="r-icon"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
export function SheetPicker({ sheets, value, onChange, disabled }) {
  if (!sheets.length) return null;
  return (
    <Field label="Sheet to import">
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {sheets.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </Field>
  );
}
export function Field({ label, children, hint }) {
  return (
    <label className="r-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
function ValueInput({ field, value, onChange, choices }) {
  const props = {
    "aria-label": field.label,
    value: blank(value) ? "" : String(value),
    onChange: (e) => onChange(e.target.value),
    required: field.required,
  };
  if (field.type === "link")
    return (
      <select {...props}>
        <option value="">Choose…</option>
        {[...new Set([...(choices || []), ...(blank(value) ? [] : [String(value)])])].map(
          (x) => (
            <option key={x}>{x}</option>
          ),
        )}
      </select>
    );
  if (field.type === "select" || field.type === "boolean")
    return (
      <select {...props}>
        <option value="">Choose…</option>
        {(field.type === "boolean" ? ["true", "false"] : field.options).map(
          (x) => (
            <option key={x}>{x}</option>
          ),
        )}
      </select>
    );
  if (field.type === "text") return <input {...props} maxLength={10000} />;
  return (
    <input
      {...props}
      type={
        field.type === "number"
          ? "number"
          : field.type === "date"
            ? "date"
            : field.type === "email"
              ? "email"
              : "url"
      }
      step={field.type === "number" ? "any" : undefined}
    />
  );
}
function Display({ field, value }) {
  if (blank(value)) return <span className="r-muted">—</span>;
  if (field.type === "select")
    return (
      <span
        className="r-chip"
        data-color={field.options.indexOf(String(value)) % 5}
      >
        {String(value)}
      </span>
    );
  if (field.type === "boolean")
    return (
      <span className={value ? "r-yes" : "r-muted"}>
        {value ? "Yes" : "No"}
      </span>
    );
  if (field.type === "number")
    return (
      <span className="r-number">
        {Number(value).toLocaleString(undefined, { maximumFractionDigits: 8 })}
      </span>
    );
  if (field.type === "url")
    return (
      <a
        href={String(value)}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => e.stopPropagation()}
      >
        Open link <ArrowUpRight size={12} />
      </a>
    );
  return <span title={String(value)}>{String(value)}</span>;
}
export function Workspace({
  app,
  onSave,
  onBack,
  onDeliver,
  offline = false,
  role = "admin",
}) {
  const admin = role === "admin",
    canEdit = role !== "viewer",
    canAdd = canEdit && app.canAddRecords !== false;
  const [csvPrivate, setCsvPrivate] = useState(false);
  const hasPrivate = app.fields.some((f) => f.private);
  const [choices, setChoices] = useState({});
  const [viewId, setViewId] = useState(app.views[0]?.id),
    [view, setView] = useState(
      app.views[0] || { layout: "table", filters: [] },
    ),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(0),
    [filterOpen, setFilterOpen] = useState(false),
    [attentionOnly, setAttentionOnly] = useState(false),
    [selected, setSelected] = useState([]),
    [editor, setEditor] = useState(null),
    [modal, setModal] = useState(""),
    [error, setError] = useState(""),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [bulkField, setBulkField] = useState(""),
    [bulkValue, setBulkValue] = useState("");
  const rows = useMemo(
    () =>
      matchingRows(app, view, query).filter(
        (r) => !attentionOnly || needsAttention(app, r),
      ),
    [app, view, query, attentionOnly],
  );
  useEffect(() => {
    if (offline) return;
    for (const f of app.fields.filter((f) => f.type === "link"))
      request(`/apps/${app.id}/options?field=${encodeURIComponent(f.id)}`)
        .then((list) => setChoices((c) => ({ ...c, [f.id]: list })))
        .catch(() => {});
  }, [app.id, app.version]);
  const attention = app.rows.filter((r) => needsAttention(app, r)).length;
  const savedView = app.views.find((v) => v.id === viewId);
  const dirty = JSON.stringify(view) !== JSON.stringify(savedView);
  useEffect(() => {
    setPage(0);
    setSelected([]);
  }, [query, view, attentionOnly]);
  useEffect(() => {
    if (!app.views.some((v) => v.id === viewId)) {
      setViewId(app.views[0]?.id);
      setView(app.views[0]);
    }
  }, [app.version]);
  const exportCsv = (withPrivate) =>
    download(
      `${app.name}.csv`,
      "\ufeff" +
        csvText(app, rows, app.fields.filter((f) => withPrivate || !f.private)),
      "text/csv",
    );
  const run = async (fn) => {
    setError("");
    setNote("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const save = async (next, label) => {
    await onSave({ ...app, ...next }, label);
    setNote(offline ? "Saved in this browser." : "Saved to your workspace.");
  };
  const openView = (v) => {
    setViewId(v.id);
    setView(v);
    setAttentionOnly(false);
  };
  const sort = (id) =>
    setView({
      ...view,
      sortField: id,
      sortDirection:
        view.sortField === id && view.sortDirection === "asc" ? "desc" : "asc",
    });
  const edit = (r) =>
    setEditor({
      id: r?.id || "",
      values: r
        ? { ...r.values }
        : Object.fromEntries(app.fields.map((f) => [f.id, ""])),
    });
  const move = (id, value) =>
    run(() =>
      save(
        {
          rows: app.rows.map((r) =>
            r.id === id
              ? { ...r, values: { ...r.values, [view.groupField]: value } }
              : r,
          ),
        },
        "Moved record on board",
      ),
    );
  const titleField =
    app.fields.find((f) =>
      /^(task|name|title|item|company|request)$/i.test(f.label),
    ) ||
    app.fields.find((f) => f.type === "text") ||
    app.fields[0];
  const groupField = app.fields.find((f) => f.id === view.groupField);
  const titleOf = (r) => String(r.values[titleField.id] || "Untitled record");
  const dateFields = app.fields.filter((f) => f.type === "date");
  const calendarField =
    dateFields.find((f) => f.id === view.groupField) || dateFields[0];
  const groupOptions =
    groupField?.type === "select"
      ? [...groupField.options, ""]
      : [...new Set(rows.map((r) => String(r.values[view.groupField] ?? "")))];
  const current = rows.slice(page * 50, (page + 1) * 50);
  return (
    <div className={`r-workspace ${offline ? "r-offline" : ""}`}>
      <div className="r-app-title">
        <div>
          <button className="r-back" onClick={onBack} hidden={!onBack}>
            <ArrowLeft size={14} /> Your apps
          </button>
          <span className="r-kicker">
            {offline ? "YOUR INDEPENDENT APP" : "DATA → A WORKING APP"}
          </span>
          <h1>{app.name}</h1>
          <p>
            {app.description ||
              "One place to find, update, and act on your records."}
          </p>
        </div>
        <div className="r-actions">
          {admin && <Btn
            icon={Download}
            onClick={() => {
              download(
                "atelier-backup.json",
                JSON.stringify(
                  { format: "atelier-app", schemaVersion: 1, app },
                  null,
                  2,
                ),
              );
              setNote("Backup downloaded. It includes all records and fields.");
            }}
          >
            Full backup
          </Btn>}
          {!offline && admin && (
            <Btn icon={Upload} onClick={() => setModal("merge")}>
              Update from file
            </Btn>
          )}
          {admin && <Btn icon={Settings2} onClick={() => setModal("settings")}>
            App settings
          </Btn>}
          {!offline && admin && (
            <Btn
              icon={ArrowUpRight}
              primary
              onClick={() => onDeliver(app, rows)}
            >
              Export app
            </Btn>
          )}
        </div>
      </div>
      <div className="r-context">
        <span>
          <span className="r-dot" />{" "}
          {offline ? "Saved in this browser" : "Saved on this computer"}
        </span>
        <span>{app.rows.length.toLocaleString()} records</span>
        <span>{app.fields.length} fields</span>
        {!offline && admin && (
          <button onClick={() => setModal("history")}>
            <History size={13} /> History & undo
          </button>
        )}
      </div>
      {error && (
        <div className="r-notice r-error" role="alert">
          <AlertCircle size={17} />
          <span>{error}</span>
          <button aria-label="Dismiss error" onClick={() => setError("")}>
            <X size={15} />
          </button>
          {/another tab/.test(error) && (
            <Btn onClick={() => location.reload()}>Reload app</Btn>
          )}
        </div>
      )}
      {note && (
        <div className="r-notice" role="status">
          <CheckCircle2 size={16} />
          {note}
          <button aria-label="Dismiss notification" onClick={() => setNote("")}>
            <X size={15} />
          </button>
        </div>
      )}
      <Reminders
        app={app}
        titleOf={titleOf}
        onOpen={edit}
        onDownload={(text) => download("reminders.ics", text, "text/calendar")}
        exportTitleOf={(r) =>
          String((!titleField.private && r.values[titleField.id]) || "Reminder")
        }
      />
      <section className="r-data-panel">
        <div className="r-viewbar">
          <div className="r-tabs" role="tablist" aria-label="Saved views">
            {app.views.map((v) => (
              <button
                role="tab"
                aria-selected={v.id === viewId}
                key={v.id}
                className={v.id === viewId ? "active" : ""}
                onClick={() => openView(v)}
              >
                {v.layout === "board" ? (
                  <Columns3 size={15} />
                ) : v.layout === "dashboard" ? (
                  <ChartNoAxesCombined size={15} />
                ) : (
                  <LayoutList size={15} />
                )}{" "}
                {v.name}
              </button>
            ))}
            {admin && <button
              aria-label="Save as new view"
              disabled={app.views.length >= 20}
              onClick={() => setModal("view")}
            >
              <Plus size={17} />
            </button>}
          </div>
          <div className="r-layouts" aria-label="View layout">
            {[
              ["table", "Table", LayoutList],
              ["board", "Board", Columns3],
              ["dashboard", "Dashboard", ChartNoAxesCombined],
              ...(dateFields.length ? [["calendar", "Calendar", History]] : []),
            ].map(([id, label, Icon]) => (
              <button
                key={id}
                aria-label={label + " layout"}
                aria-pressed={view.layout === id}
                className={view.layout === id ? "active" : ""}
                onClick={() =>
                  setView({
                    ...view,
                    layout: id,
                    groupField:
                      id === "calendar"
                        ? calendarField.id
                        : view.layout === "calendar"
                          ? app.fields.find((f) => f.type === "select")?.id || ""
                          : view.groupField ||
                            app.fields.find((f) => f.type === "select")?.id ||
                            "",
                  })
                }
              >
                <Icon size={16} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="r-toolbar">
          <div className="r-search">
            <Search size={16} />
            <input
              aria-label="Search records"
              placeholder="Search every field…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button aria-label="Clear search" onClick={() => setQuery("")}>
                <X size={14} />
              </button>
            )}
          </div>
          <Btn icon={Filter} onClick={() => setFilterOpen(!filterOpen)}>
            Filters {view.filters.length > 0 && `(${view.filters.length})`}
          </Btn>
          {app.attention && (
            <button
              className={`r-attention ${attentionOnly ? "active" : ""}`}
              aria-pressed={attentionOnly}
              onClick={() => setAttentionOnly(!attentionOnly)}
            >
              <AlertCircle size={15} /> {attention} need attention
            </button>
          )}
          <div className="r-toolbar-end">
            <Btn
              icon={Download}
              onClick={() => {
                if (!hasPrivate) return exportCsv(false);
                setCsvPrivate(false);
                setModal("csv");
              }}
            >
              Export {rows.length} rows
            </Btn>
            {canAdd && <Btn
              icon={Plus}
              primary
              disabled={busy || app.rows.length >= 5000}
              onClick={() => edit()}
            >
              Add record
            </Btn>}
          </div>
        </div>
        {(filterOpen || dirty) && (
          <div className="r-view-options">
            {filterOpen && (
              <>
                <div className="r-filter-stack">
                  {view.filters.map((f, i) => (
                    <div className="r-filter" key={i}>
                      <span>{i ? "AND" : "WHERE"}</span>
                      <select
                        aria-label={`Filter ${i + 1} field`}
                        value={f.field}
                        onChange={(e) =>
                          setView({
                            ...view,
                            filters: view.filters.map((x, j) =>
                              i === j ? { ...x, field: e.target.value } : x,
                            ),
                          })
                        }
                      >
                        {app.fields.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={`Filter ${i + 1} operator`}
                        value={f.op}
                        onChange={(e) =>
                          setView({
                            ...view,
                            filters: view.filters.map((x, j) =>
                              i === j ? { ...x, op: e.target.value } : x,
                            ),
                          })
                        }
                      >
                        {[
                          ["contains", "contains"],
                          ["eq", "equals"],
                          ["neq", "does not equal"],
                          ["empty", "is empty"],
                          ["not-empty", "is not empty"],
                          ["gt", "greater than"],
                          ["lt", "less than"],
                          ["before", "before date"],
                          ["after", "after date"],
                        ].map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                      {!["empty", "not-empty"].includes(f.op) && (
                        <input
                          aria-label={`Filter ${i + 1} value`}
                          value={f.value || ""}
                          onChange={(e) =>
                            setView({
                              ...view,
                              filters: view.filters.map((x, j) =>
                                i === j ? { ...x, value: e.target.value } : x,
                              ),
                            })
                          }
                        />
                      )}
                      <button
                        className="r-icon"
                        aria-label={`Remove filter ${i + 1}`}
                        onClick={() =>
                          setView({
                            ...view,
                            filters: view.filters.filter((_, j) => j !== i),
                          })
                        }
                      >
                        <X size={15} />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="r-actions">
                  <Btn
                    icon={Plus}
                    disabled={view.filters.length >= 12}
                    onClick={() =>
                      setView({
                        ...view,
                        filters: [
                          ...view.filters,
                          {
                            field: app.fields[0].id,
                            op: "contains",
                            value: "",
                          },
                        ],
                      })
                    }
                  >
                    Add filter
                  </Btn>
                  <Field label="Sort by">
                    <select
                      value={view.sortField || ""}
                      onChange={(e) =>
                        setView({ ...view, sortField: e.target.value })
                      }
                    >
                      <option value="">Original order</option>
                      {app.fields.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Direction">
                    <select
                      value={view.sortDirection || "asc"}
                      onChange={(e) =>
                        setView({ ...view, sortDirection: e.target.value })
                      }
                    >
                      <option value="asc">Ascending</option>
                      <option value="desc">Descending</option>
                    </select>
                  </Field>
                </div>
              </>
            )}
            {dirty && admin && (
              <div className="r-view-save">
                <span>
                  View changes aren’t saved yet. Search and attention toggles
                  are temporary.
                </span>
                <Btn
                  disabled={busy}
                  onClick={() => {
                    setView(savedView);
                  }}
                >
                  Discard
                </Btn>
                <Btn
                  icon={Save}
                  primary
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const v = { ...view };
                      await save(
                        {
                          views: app.views.map((x) =>
                            x.id === viewId ? v : x,
                          ),
                        },
                        "Saved view",
                      );
                    })
                  }
                >
                  Save view
                </Btn>
                <Btn onClick={() => setModal("view")}>Save as…</Btn>
              </div>
            )}
          </div>
        )}
        {canEdit && selected.length > 0 && (
          <div className="r-bulk">
            <b>{selected.length} selected</b>
            <select
              aria-label="Bulk edit field"
              value={bulkField}
              onChange={(e) => {
                setBulkField(e.target.value);
                setBulkValue("");
              }}
            >
              <option value="">Choose field to update</option>
              {app.fields.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
            {bulkField && (
              <ValueInput
                field={app.fields.find((f) => f.id === bulkField)}
                value={bulkValue}
                onChange={setBulkValue}
                choices={choices[bulkField]}
              />
            )}
            <Btn disabled={!bulkField || busy} onClick={() => setModal("bulk")}>
              Apply to selected
            </Btn>
            <button
              className="r-danger"
              disabled={busy}
              onClick={() => setModal("delete")}
            >
              Delete selected
            </button>
            <button onClick={() => setSelected([])}>Clear</button>
          </div>
        )}
        {view.layout === "table" && (
          <>
            <div className="r-table-scroll">
              <table className="r-table">
                <thead>
                  <tr>
                    <th className="r-check">
                      <input
                        type="checkbox"
                        aria-label="Select all matching records"
                        checked={
                          rows.length > 0 &&
                          rows.every((r) => selected.includes(r.id))
                        }
                        onChange={(e) =>
                          setSelected(
                            e.target.checked ? rows.map((r) => r.id) : [],
                          )
                        }
                      />
                    </th>
                    {app.fields.map((f) => (
                      <th key={f.id}>
                        <button onClick={() => sort(f.id)}>
                          {f.label}
                          <small>{f.type}</small>
                          {view.sortField === f.id &&
                            (view.sortDirection === "desc" ? (
                              <ChevronDown size={12} />
                            ) : (
                              <ChevronUp size={12} />
                            ))}
                        </button>
                      </th>
                    ))}
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {current.map((r) => (
                    <tr
                      key={r.id}
                      className={selected.includes(r.id) ? "selected" : ""}
                    >
                      <td className="r-check">
                        <input
                          type="checkbox"
                          aria-label={`Select ${r.values[titleField.id] || "record"}`}
                          checked={selected.includes(r.id)}
                          onChange={(e) =>
                            setSelected(
                              e.target.checked
                                ? [...selected, r.id]
                                : selected.filter((id) => id !== r.id),
                            )
                          }
                        />
                      </td>
                      {app.fields.map((f, i) => (
                        <td key={f.id}>
                          {i === 0 ? (
                            <button
                              className="r-record-name"
                              onClick={() => edit(r)}
                            >
                              {needsAttention(app, r) && (
                                <span
                                  className="r-warning-dot"
                                  title="Needs attention"
                                />
                              )}
                              <Display field={f} value={r.values[f.id]} />
                            </button>
                          ) : (
                            <Display field={f} value={r.values[f.id]} />
                          )}
                        </td>
                      ))}
                      <td>
                        <button className="r-edit-link" onClick={() => edit(r)}>
                          Edit <ArrowUpRight size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!rows.length && (
              <div className="r-empty">
                <Database size={24} />
                <h3>
                  {app.rows.length
                    ? "No records match this view"
                    : "Ready for your first record"}
                </h3>
                <p>
                  {app.rows.length
                    ? "Clear your search or adjust the filters."
                    : "Add a record or import a spreadsheet update to start using this app."}
                </p>
                {!app.rows.length && canAdd && (
                  <Btn primary icon={Plus} onClick={() => edit()}>
                    Add record
                  </Btn>
                )}
              </div>
            )}
            <div className="r-pagination">
              <span>
                {rows.length
                  ? `${page * 50 + 1}–${Math.min((page + 1) * 50, rows.length)} of ${rows.length.toLocaleString()}`
                  : "0 records"}
                {rows.length !== app.rows.length &&
                  ` · ${app.rows.length} total`}
              </span>
              <Btn disabled={page === 0} onClick={() => setPage(page - 1)}>
                Previous
              </Btn>
              <Btn
                disabled={(page + 1) * 50 >= rows.length}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Btn>
            </div>
          </>
        )}
        {view.layout === "board" && (
          <div className="r-board-wrap">
            <Field label="Group board by a choice field">
              <select
                value={view.groupField || ""}
                onChange={(e) =>
                  setView({ ...view, groupField: e.target.value })
                }
              >
                <option value="">Choose a field…</option>
                {app.fields
                  .filter((f) => f.type === "select")
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
              </select>
            </Field>
            {groupField?.type === "select" ? (
              <>
                <p className="r-muted">
                  Drag a card to change its {groupField.label.toLowerCase()}, or
                  use Edit. Up to 200 cards shown; filters apply to all records.
                </p>
                <div className="r-board">
                  {groupOptions.map((value, i) => (
                    <section
                      className="r-board-column"
                      key={value}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const id = e.dataTransfer.getData(
                          "text/atelier-record",
                        );
                        if (canEdit && !busy && app.rows.some((r) => r.id === id))
                          move(id, value);
                      }}
                    >
                      <header>
                        <span className="r-chip" data-color={i % 5}>
                          {value || "Unassigned"}
                        </span>
                        <b>
                          {
                            rows.filter(
                              (r) =>
                                String(r.values[view.groupField] ?? "") ===
                                value,
                            ).length
                          }
                        </b>
                      </header>
                      {rows
                        .slice(0, 200)
                        .filter(
                          (r) =>
                            String(r.values[view.groupField] ?? "") === value,
                        )
                        .map((r) => (
                          <button
                            className="r-board-card"
                            key={r.id}
                            draggable={!busy && canEdit}
                            onDragStart={(e) =>
                              e.dataTransfer.setData(
                                "text/atelier-record",
                                r.id,
                              )
                            }
                            onClick={() => edit(r)}
                          >
                            <strong>
                              {String(
                                r.values[titleField.id] || "Untitled record",
                              )}
                            </strong>
                            {app.fields
                              .filter(
                                (f) =>
                                  f.id !== titleField.id &&
                                  f.id !== view.groupField,
                              )
                              .slice(0, 3)
                              .map((f) => (
                                <span key={f.id}>
                                  <small>{f.label}</small>
                                  <Display field={f} value={r.values[f.id]} />
                                </span>
                              ))}
                            {needsAttention(app, r) && (
                              <em>
                                <AlertCircle size={12} /> Needs attention
                              </em>
                            )}
                          </button>
                        ))}
                    </section>
                  ))}
                </div>
              </>
            ) : (
              <div className="r-empty">
                <Columns3 size={26} />
                <h3>A board needs a choice field</h3>
                <p>
                  Add a Status or Stage field with choices in App settings, then
                  choose it here.
                </p>
                <Btn onClick={() => setModal("settings")}>Configure fields</Btn>
              </div>
            )}
          </div>
        )}
        {view.layout === "calendar" && calendarField && (
          <div className="r-cal-wrap">
            <Field label="Date field">
              <select
                value={calendarField.id}
                onChange={(e) => setView({ ...view, groupField: e.target.value })}
              >
                {dateFields.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </Field>
            <Calendar
              app={app}
              rows={rows}
              field={calendarField}
              titleOf={titleOf}
              onOpen={edit}
            />
          </div>
        )}
        {view.layout === "dashboard" && (
          <div className="r-dashboard">
            <div className="r-metrics">
              <div>
                <span>Matching records</span>
                <strong>{rows.length.toLocaleString()}</strong>
                <small>Current filters and search</small>
              </div>
              <div>
                <span>Needs attention</span>
                <strong>
                  {rows.filter((r) => needsAttention(app, r)).length}
                </strong>
                <small>
                  {app.attention
                    ? "Based on your attention rule"
                    : "Set an attention rule in App settings"}
                </small>
              </div>
              {app.fields
                .filter((f) => f.type === "number")
                .slice(0, 3)
                .map((f) => (
                  <div key={f.id}>
                    <span>Total {f.label}</span>
                    <strong>
                      {rows
                        .reduce((n, r) => n + Number(r.values[f.id] || 0), 0)
                        .toLocaleString(undefined, {
                          maximumFractionDigits: 2,
                        })}
                    </strong>
                    <small>
                      {rows.filter((r) => !blank(r.values[f.id])).length} values
                      included
                    </small>
                  </div>
                ))}
            </div>
            <div className="r-chart">
              <Field label="Break down by">
                <select
                  value={view.groupField || ""}
                  onChange={(e) =>
                    setView({ ...view, groupField: e.target.value })
                  }
                >
                  <option value="">Choose field…</option>
                  {app.fields
                    .filter((f) => f.type !== "number" && f.type !== "url")
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                </select>
              </Field>
              {view.groupField ? (
                <>
                  <h3>Records by {groupField?.label}</h3>
                  {Object.entries(
                    rows.reduce((groups, r) => {
                      const value =
                        String(r.values[view.groupField] ?? "") || "Unassigned";
                      groups[value] = (groups[value] || 0) + 1;
                      return groups;
                    }, Object.create(null)),
                  )
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 20)
                    .map(([label, count]) => (
                      <div className="r-bar" key={label}>
                        <span title={label}>{label}</span>
                        <div>
                          <i
                            style={{
                              width:
                                Math.max(
                                  2,
                                  (count / Math.max(1, rows.length)) * 100,
                                ) + "%",
                            }}
                          />
                        </div>
                        <b>{count}</b>
                      </div>
                    ))}
                  {!rows.length && <p>No matching records.</p>}
                  <p className="r-muted">
                    Top 20 groups. Bars show share of matching records.
                  </p>
                </>
              ) : (
                <p className="r-muted">
                  Choose a field to see where your work is concentrated.
                </p>
              )}
            </div>
          </div>
        )}
      </section>
      <p className="r-footnote">
        {offline
          ? "Independent snapshot · Each browser keeps its own changes · Download backups regularly"
          : "Your source of truth lives here. Update records in the app, review spreadsheet imports, and export a working copy when ready."}
      </p>
      {editor && (
        <Modal
          title={!canEdit ? "Record" : editor.id ? "Edit record" : "Add record"}
          onClose={() => !busy && setEditor(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!canEdit) return;
              run(async () => {
                const record = {
                  id: editor.id || crypto.randomUUID(),
                  values: validateValues(editor.values, app.fields),
                };
                await save(
                  {
                    rows: editor.id
                      ? app.rows.map((r) => (r.id === editor.id ? record : r))
                      : [...app.rows, record],
                  },
                  editor.id ? "Updated record" : "Added record",
                );
                setEditor(null);
              });
            }}
          >
            <div className="r-form-grid">
              {app.fields.map((f) => (
                <Field key={f.id} label={f.label + (f.required ? " *" : "")}>
                  <ValueInput
                    field={f}
                    choices={choices[f.id]}
                    value={editor.values[f.id]}
                    onChange={(v) =>
                      setEditor({
                        ...editor,
                        values: { ...editor.values, [f.id]: v },
                      })
                    }
                  />
                </Field>
              ))}
            </div>
            <div className="r-dialog-actions">
              {canEdit && editor.id && (
                <Btn
                  type="button"
                  icon={Copy}
                  disabled={busy}
                  onClick={() => setEditor({ ...editor, id: "" })}
                >
                  Duplicate
                </Btn>
              )}
              <Btn
                type="button"
                disabled={busy}
                onClick={() => setEditor(null)}
              >
                Cancel
              </Btn>
              {canEdit && <Btn primary disabled={busy} type="submit">
                {busy ? "Saving…" : "Save record"}
              </Btn>}
            </div>
            {error && (
              <p className="r-error-text" role="alert">
                {error}
              </p>
            )}
          </form>
          {!offline && editor.id && (
            <RecordDetails app={app} recordId={editor.id} request={request} />
          )}
        </Modal>
      )}
      {modal === "view" && (
        <NameDialog
          title="Save a new view"
          initial={view.name + " copy"}
          onClose={() => setModal("")}
          error={error}
          busy={busy}
          onSubmit={(name) =>
            run(async () => {
              const v = { ...view, name, id: crypto.randomUUID() };
              await save({ views: [...app.views, v] }, "Created view");
              setView(v);
              setViewId(v.id);
              setModal("");
            })
          }
        />
      )}
      {modal === "csv" && (
        <Modal title="Export CSV" onClose={() => setModal("")}>
          <p>Private fields are left out unless you include them.</p>
          <label>
            <input
              type="checkbox"
              checked={csvPrivate}
              onChange={(e) => setCsvPrivate(e.target.checked)}
            />{" "}
            Include private fields:{" "}
            {app.fields.filter((f) => f.private).map((f) => f.label).join(", ")}
          </label>
          <Btn
            primary
            disabled={!csvPrivate && app.fields.every((f) => f.private)}
            onClick={() => {
              exportCsv(csvPrivate);
              setModal("");
            }}
          >
            Download CSV
          </Btn>
        </Modal>
      )}
      {modal === "bulk" && (
        <Modal title="Update selected records?" onClose={() => setModal("")}>
          <p>
            This sets <b>{app.fields.find((f) => f.id === bulkField)?.label}</b>{" "}
            to <b>{String(bulkValue) || "(empty)"}</b> on {selected.length}{" "}
            records.
          </p>
          <p>
            {offline
              ? "Download a backup first if you need to undo this change."
              : "A checkpoint is saved automatically for undo."}
          </p>
          <div className="r-dialog-actions">
            <Btn onClick={() => setModal("")}>Cancel</Btn>
            <Btn
              primary
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await save(
                    {
                      rows: app.rows.map((r) =>
                        selected.includes(r.id)
                          ? {
                              ...r,
                              values: { ...r.values, [bulkField]: bulkValue },
                            }
                          : r,
                      ),
                    },
                    `Updated ${selected.length} records`,
                  );
                  setSelected([]);
                  setModal("");
                })
              }
            >
              Update {selected.length} records
            </Btn>
          </div>
          {error && (
            <p role="alert" className="r-error-text">
              {error}
            </p>
          )}
        </Modal>
      )}
      {modal === "delete" && (
        <Modal title="Delete selected records?" onClose={() => setModal("")}>
          <p>
            Remove {selected.length} records from this app.{" "}
            {offline
              ? "Keep a backup first; this copy has no server history."
              : "You can undo this from History & undo."}
          </p>
          <div className="r-dialog-actions">
            <Btn onClick={() => setModal("")}>Cancel</Btn>
            <Btn
              primary
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await save(
                    { rows: app.rows.filter((r) => !selected.includes(r.id)) },
                    `Deleted ${selected.length} records`,
                  );
                  setSelected([]);
                  setModal("");
                })
              }
            >
              Delete {selected.length} records
            </Btn>
          </div>
        </Modal>
      )}
      {modal === "settings" && (
        <Settings
          app={app}
          busy={busy}
          error={error}
          offline={offline}
          onClose={() => setModal("")}
          onSave={(next) =>
            run(async () => {
              validateFields(next.fields);
              validateRows(
                app.rows.map((r) => ({
                  ...r,
                  values: Object.fromEntries(
                    next.fields.map((f) => [f.id, r.values[f.id] ?? ""]),
                  ),
                })),
                next.fields,
              );
              await save(
                {
                  ...next,
                  rows: app.rows.map((r) => ({
                    ...r,
                    values: Object.fromEntries(
                      next.fields.map((f) => [f.id, r.values[f.id] ?? ""]),
                    ),
                  })),
                },
                "Updated app settings",
              );
              setModal("");
            })
          }
        />
      )}
      {modal === "history" && (
        <Modal title="History & undo" onClose={() => setModal("")}>
          <p>
            Every saved change keeps a checkpoint. Restore any of the last 20
            states; the current state becomes an undo checkpoint too.
          </p>
          <div className="r-history">
            {(app.history || []).map((h) => (
              <div key={h.id}>
                <div>
                  <b>{h.label}</b>
                  <small>
                    {new Date(h.at).toLocaleString()} · {h.count} records before
                    change
                  </small>
                </div>
                <Btn
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const restored = await request(
                        `/apps/${app.id}/restore`,
                        { version: app.version, checkpoint: h.id },
                      );
                      await onSave(restored, "", true);
                      setView(restored.views[0]);
                      setViewId(restored.views[0].id);
                      setNote("Checkpoint restored.");
                      setModal("");
                    })
                  }
                >
                  Restore
                </Btn>
              </div>
            ))}
            {!app.history?.length && (
              <p>
                No changes yet. Add or edit a record to create the first
                checkpoint.
              </p>
            )}
          </div>
          {error && (
            <p role="alert" className="r-error-text">
              {error}
            </p>
          )}
        </Modal>
      )}
      {modal === "merge" && (
        <Merge
          app={app}
          onClose={() => setModal("")}
          onDone={async (a) => {
            await onSave(a, "", true);
            setModal("");
            setNote(
              "Spreadsheet update applied. Previous state is in History & undo.",
            );
          }}
        />
      )}
    </div>
  );
}
function NameDialog({ title, initial, onClose, onSubmit, busy, error }) {
  const [name, setName] = useState(initial);
  return (
    <Modal title={title} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(name);
        }}
      >
        <Field label="View name">
          <input
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <p>
          Includes layout, filters, grouping, and sorting. Search is temporary.
        </p>
        <div className="r-dialog-actions">
          <Btn type="button" onClick={onClose}>
            Cancel
          </Btn>
          <Btn primary disabled={busy || !name.trim()} type="submit">
            Save view
          </Btn>
        </div>
        {error && (
          <p className="r-error-text" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
function Settings({ app, onClose, onSave, busy, error, offline }) {
  const [tables, setTables] = useState([]);
  useEffect(() => {
    if (offline) return;
    request("/apps")
      .then((list) => Promise.all(list.map((a) => request(`/apps/${a.id}`))))
      .then(setTables)
      .catch(() => {});
  }, []);
  const [name, setName] = useState(app.name),
    [description, setDescription] = useState(app.description),
    [fields, setFields] = useState(structuredClone(app.fields)),
    [optionEdits, setOptionEdits] = useState({}),
    [rule, setRule] = useState(
      app.attention || {
        kind: "",
        field: "",
        threshold: 5,
        statusField: "",
        doneValues: [],
      },
    );
  const update = (i, p) =>
    setFields(fields.map((f, j) => (i === j ? { ...f, ...p } : f)));
  return (
    <Modal title="Shape your app" onClose={onClose} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            name,
            description,
            fields: fields.map((f) =>
              optionEdits[f.id] !== undefined
                ? {
                    ...f,
                    options: optionEdits[f.id].split(",").map((x) => x.trim()),
                  }
                : f,
            ),
            attention: rule.kind ? rule : null,
          });
        }}
      >
        <div className="r-form-grid">
          <Field label="App name">
            <input
              value={name}
              maxLength={100}
              required
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Purpose">
            <input
              value={description}
              maxLength={500}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
        </div>
        <h3>Fields & validation</h3>
        <p>
          Change labels or types, add fields, and require important values. Type
          changes apply to every record; invalid conversions stop the save.
        </p>
        <div className="r-field-config">
          {fields.map((f, i) => (
            <div key={f.id}>
              <input
                aria-label={`Field ${i + 1} name`}
                value={f.label}
                maxLength={80}
                required
                onChange={(e) => update(i, { label: e.target.value })}
              />
              <select
                aria-label={`Field ${i + 1} type`}
                value={f.type}
                onChange={(e) =>
                  update(i, {
                    type: e.target.value,
                    options:
                      e.target.value === "select"
                        ? [
                            ...new Set(
                              app.rows
                                .map((r) => String(r.values[f.id] ?? ""))
                                .filter(Boolean),
                            ),
                          ].slice(0, 50).length
                          ? [
                              ...new Set(
                                app.rows
                                  .map((r) => String(r.values[f.id] ?? ""))
                                  .filter(Boolean),
                              ),
                            ].slice(0, 50)
                          : ["To do", "In progress", "Done"]
                        : [],
                  })
                }
              >
                {FIELD_TYPES.filter((t) => !offline || t !== "link").map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <label className="r-check-label">
                <input
                  type="checkbox"
                  checked={f.required}
                  onChange={(e) => update(i, { required: e.target.checked })}
                />{" "}
                Required
              </label>
              {!offline && (
                <label className="r-check-label">
                  <input
                    type="checkbox"
                    checked={!!f.private}
                    disabled={!!f.inheritedPrivate}
                    onChange={(e) => update(i, { private: e.target.checked })}
                  />{" "}
                  {f.inheritedPrivate ? "Private (from linked field)" : "Private"}
                </label>
              )}
              {f.type === "link" && (
                <select
                  aria-label={`${f.label} links to`}
                  required
                  value={f.link ? `${f.link.app}|${f.link.field}` : ""}
                  onChange={(e) => {
                    const [target, field] = e.target.value.split("|");
                    update(i, { link: { app: target, field } });
                  }}
                >
                  <option value="">Link to table and field…</option>
                  {tables
                    .filter((t) => t.id !== app.id)
                    .flatMap((t) =>
                      t.fields
                        .filter((x) => !x.private && x.type !== "link")
                        .map((x) => (
                          <option key={t.id + x.id} value={`${t.id}|${x.id}`}>
                            {t.name} → {x.label}
                          </option>
                        )),
                    )}
                </select>
              )}
              {f.type === "select" && (
                <input
                  className="r-options-input"
                  aria-label={`${f.label} choices`}
                  value={optionEdits[f.id] ?? f.options.join(", ")}
                  placeholder="Choices, separated by commas"
                  onChange={(e) =>
                    setOptionEdits({ ...optionEdits, [f.id]: e.target.value })
                  }
                />
              )}
            </div>
          ))}
        </div>
        <Btn
          type="button"
          icon={Plus}
          disabled={fields.length >= 24}
          onClick={() =>
            setFields([
              ...fields,
              {
                id: "field_" + crypto.randomUUID().slice(0, 8),
                label: "New field " + (fields.length + 1),
                type: "text",
                options: [],
                required: false,
              },
            ])
          }
        >
          Add field
        </Btn>
        <div className="r-rule">
          <h3>Make important records stand out</h3>
          <p>
            Mark overdue work or inventory below a threshold. The attention
            counter, table, and dashboard use this rule.
          </p>
          <div className="r-form-grid">
            <Field label="Attention rule">
              <select
                value={rule.kind}
                onChange={(e) =>
                  setRule({ ...rule, kind: e.target.value, field: "" })
                }
              >
                <option value="">No rule</option>
                <option value="overdue">Date is overdue</option>
                <option value="below">Number is below a threshold</option>
              </select>
            </Field>
            {rule.kind && (
              <Field
                label={
                  rule.kind === "overdue" ? "Due date field" : "Number field"
                }
              >
                <select
                  required
                  value={rule.field}
                  onChange={(e) => setRule({ ...rule, field: e.target.value })}
                >
                  <option value="">Choose field…</option>
                  {fields
                    .filter(
                      (f) =>
                        f.type ===
                        (rule.kind === "overdue" ? "date" : "number"),
                    )
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                </select>
              </Field>
            )}
            {rule.kind === "below" && (
              <Field label="Threshold">
                <input
                  type="number"
                  step="any"
                  required
                  value={rule.threshold}
                  onChange={(e) =>
                    setRule({ ...rule, threshold: e.target.value })
                  }
                />
              </Field>
            )}
            {rule.kind === "overdue" && (
              <Field label="Completion status field (optional)">
                <select
                  value={rule.statusField || ""}
                  onChange={(e) =>
                    setRule({
                      ...rule,
                      statusField: e.target.value,
                      doneValues: [],
                    })
                  }
                >
                  <option value="">All dated records</option>
                  {fields
                    .filter((f) => f.type === "select")
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                </select>
              </Field>
            )}
          </div>
          {rule.kind === "overdue" && rule.statusField && (
            <fieldset>
              <legend>Completed statuses to exclude</legend>
              {fields
                .find((f) => f.id === rule.statusField)
                ?.options.map((x) => (
                  <label className="r-check-label" key={x}>
                    <input
                      type="checkbox"
                      checked={rule.doneValues.includes(x)}
                      onChange={(e) =>
                        setRule({
                          ...rule,
                          doneValues: e.target.checked
                            ? [...rule.doneValues, x]
                            : rule.doneValues.filter((v) => v !== x),
                        })
                      }
                    />
                    {x}
                  </label>
                ))}
            </fieldset>
          )}
        </div>
        <div className="r-dialog-actions">
          <Btn type="button" disabled={busy} onClick={onClose}>
            Cancel
          </Btn>
          <Btn primary type="submit" disabled={busy}>
            Save app settings
          </Btn>
        </div>
        {error && (
          <p className="r-error-text" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
function Merge({ app, onClose, onDone }) {
  const [input, setInput] = useState(""),
    [format, setFormat] = useState("csv"),
    [key, setKey] = useState(app.fields[0].id),
    [plan, setPlan] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [showAll, setShowAll] = useState(false),
    [dateOrder, setDateOrder] = useState("mdy"),
    [sheet, setSheet] = useState(""),
    [sheets, setSheets] = useState([]);
  const run = async (fn) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Update from a spreadsheet"
      onClose={() => !busy && onClose()}
      wide
    >
      <p>
        Match by a unique ID, SKU, or email. Existing records keep their IDs;
        omitted columns and records are retained. Matching column names ignore
        case. Preview before applying.
      </p>
      <Field label="Updated Excel, CSV or JSON file">
        <input
          type="file"
          accept=".csv,.json,.xlsx,text/csv,application/json"
          onChange={(e) =>
            run(async () => {
              const f = e.target.files[0];
              if (!f) return;
              // Drop the previous file first, so a failure cannot apply it.
              setPlan(null);
              setInput("");
              setSheets([]);
              setSheet("");
              if (f.size > 5_000_000)
                throw new Error("File must be below 5 MB.");
              const excel = /\.xlsx$/i.test(f.name);
              const content = excel ? await toBase64(f) : await f.text();
              setFormat(excel ? "xlsx" : /\.json$/i.test(f.name) ? "json" : "csv");
              if (excel) {
                const found = await request("/apps/sheets", { input: content });
                setSheets(found.sheets);
                setSheet(found.sheet);
              }
              setInput(content);
            })
          }
        />
      </Field>
      {format === "xlsx" && (
        <SheetPicker
          sheets={sheets}
          value={sheet}
          disabled={busy}
          onChange={(name) => {
            setSheet(name);
            setPlan(null);
            setError("");
          }}
        />
      )}
      <Field label="Or paste CSV">
        <textarea
          value={format === "xlsx" ? "" : input}
          placeholder={format === "xlsx" ? "Excel file selected" : ""}
          rows={5}
          onChange={(e) => {
            setInput(e.target.value);
            if (format === "xlsx") setFormat("csv");
            setPlan(null);
          }}
        />
      </Field>
      <div className="r-form-grid">
        <Field label="File format">
          <select
            value={format}
            onChange={(e) => {
              setFormat(e.target.value);
              setPlan(null);
            }}
          >
            <option value="csv">CSV</option>
            <option value="json">JSON records</option>
            {format === "xlsx" && <option value="xlsx">Excel</option>}
          </select>
        </Field>
        <Field label="Slash dates are">
          <select
            value={dateOrder}
            onChange={(e) => {
              setDateOrder(e.target.value);
              setPlan(null);
            }}
          >
            <option value="mdy">Month/Day/Year</option>
            <option value="dmy">Day/Month/Year</option>
          </select>
        </Field>
        <Field label="Match records by">
          <select
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setPlan(null);
            }}
          >
            {app.fields.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Btn
        disabled={busy || !input}
        primary
        onClick={() =>
          run(async () => {
            setPlan(null);
            setPlan(
              await request(`/apps/${app.id}/merge-preview`, {
                sheet,
                version: app.version,
                input,
                format,
                keyField: key,
                dateOrder,
              }),
            );
          })
        }
      >
        Preview changes
      </Btn>
      {plan && (
        <section className="r-import-review">
          <div className="r-import-counts">
            <b>
              {plan.added}
              <span>new</span>
            </b>
            <b>
              {plan.updated}
              <span>updated</span>
            </b>
            <b>
              {plan.unchanged}
              <span>unchanged</span>
            </b>
            <b>
              {plan.retained}
              <span>retained</span>
            </b>
          </div>
          <div className="r-change-list">
            {plan.changes.slice(0, showAll ? undefined : 50).map((c, i) => (
              <div key={i}>
                <strong>
                  {c.key} <span className="r-chip">{c.kind}</span>
                </strong>
                {c.differences.map((d) => (
                  <p key={d.field}>
                    <b>{d.field}</b>
                    <del>{String(d.before) || "(empty)"}</del>
                    <ArrowRight size={12} />
                    <span>{String(d.after) || "(empty)"}</span>
                  </p>
                ))}
              </div>
            ))}
          </div>
          <p>
            Showing{" "}
            {showAll ? plan.totalChanges : Math.min(50, plan.totalChanges)} of{" "}
            {plan.totalChanges} changed records. Nothing is deleted. A checkpoint is saved before
            applying.
          </p>
          {plan.totalChanges > 50 && !showAll && (
            <Btn onClick={() => setShowAll(true)}>Show all changes</Btn>
          )}
          {plan.cleared > 0 && (
            <p className="r-error-text" role="alert">
              This update will erase {plan.cleared} existing values.
            </p>
          )}
          <Btn
            primary
            disabled={busy || !plan.totalChanges}
            onClick={() =>
              run(async () =>
                onDone(
                  await request(`/apps/${app.id}/merge`, {
                    planId: plan.planId,
                  }),
                ),
              )
            }
          >
            Apply {plan.added + plan.updated} changes
          </Btn>
        </section>
      )}
      {error && (
        <p role="alert" className="r-error-text">
          {error}
        </p>
      )}
    </Modal>
  );
}
