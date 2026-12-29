import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  FileText,
  Files,
  Upload,
  Plus,
  X,
  Play,
  Square,
  Check,
  CheckCircle2,
  AlertTriangle,
  Download,
  Database,
  FolderOpen,
  Save,
  Search,
  Sparkles,
  Workflow,
  RefreshCw,
  ChevronRight,
  Package,
  BookOpen,
  Link2,
  ArchiveRestore,
} from "lucide-react";
import { request, download, Btn, Field, Modal } from "./records-ui.jsx";
import { toBase64 } from "./extras.jsx";
import { readCSV } from "../shared/toolkit.js";
import "./intake.css";

const defaultDraft =
  "Hello,\n\nWe reviewed these files for {{project}}:\n{{files}}\n\nStill needed:\n{{missing}}\n\nThank you.";
const templates = [
  {
    name: "Project brief",
    description: "Turn source documents into a consistent project register.",
    labels: ["Project", "Owner", "Due date", "Action"],
  },
  {
    name: "Contact intake",
    description:
      "Collect exact names and contact information from source material.",
    labels: ["Name", "Company", "Email", "Phone"],
  },
  {
    name: "Request intake",
    description: "Organize requests, responsible people and dates.",
    labels: ["Request", "Requested by", "Due date", "Priority"],
  },
];
const fieldsFor = (labels) =>
  labels.map((label, i) => ({ id: "f" + (i + 1), label, required: false }));
const stamp = (value) => (value ? new Date(value).toLocaleString() : "");
const formatSize = (value) =>
  value >= 1000000
    ? (value / 1000000).toFixed(1) + " MB"
    : Math.max(1, Math.ceil(value / 1000)) + " KB";
const activeBatch = (b) => b?.status === "running";
const valuesJSON = (b) =>
  JSON.stringify(
    (b?.records || [])
      .filter((r) => r.include !== false)
      .map((r) =>
        Object.fromEntries(
          b.fields.map((f) => [f.label, r.values[f.id]?.value ?? ""]),
        ),
      ),
    null,
    2,
  );

async function downloadURL(url, name) {
  const response = await fetch(url);
  if (!response.ok) {
    let error;
    try {
      error = (await response.json()).error;
    } catch {}
    throw Error(error || "The download could not be prepared.");
  }
  download(name, await response.blob(), "application/zip");
}

export function Intake({ onOpenApp, handoff, onDirtyChange }) {
  const [projects, setProjects] = useState([]),
    [detail, setDetail] = useState(null),
    [batch, setBatch] = useState(null),
    [page, setPage] = useState("sources"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [newName, setNewName] = useState(""),
    [showNew, setShowNew] = useState(false),
    [loading, setLoading] = useState(true),
    [status, setStatus] = useState(null),
    [model, setModel] = useState(""),
    [limits, setLimits] = useState(null);
  const [batchName, setBatchName] = useState(""),
    [fields, setFields] = useState(fieldsFor(templates[0].labels)),
    [columns, setColumns] = useState({}),
    [headers, setHeaders] = useState({}),
    [draft, setDraft] = useState(defaultDraft),
    [selectedSource, setSelectedSource] = useState(null),
    [sourceText, setSourceText] = useState(null),
    [sourceQuery, setSourceQuery] = useState(""),
    [selectedRecord, setSelectedRecord] = useState(null),
    [recordValues, setRecordValues] = useState({}),
    [recordInclude, setRecordInclude] = useState(true),
    [reviewDirty, setReviewDirty] = useState(false),
    [showFinish, setShowFinish] = useState(false),
    [acknowledge, setAcknowledge] = useState(false),
    [createDataApp, setCreateDataApp] = useState(true),
    [appName, setAppName] = useState(""),
    [originals, setOriginals] = useState([]),
    [aiPart, setAiPart] = useState(0),
    [recipeName, setRecipeName] = useState(""),
    [showRecipe, setShowRecipe] = useState(false),
    [sourceName, setSourceName] = useState(""),
    [uploadMessage, setUploadMessage] = useState("");
  const selectedId = useRef(null),
    stopUpload = useRef(false),
    polling = useRef(false),
    restoring = useRef(false);
  const project = detail?.project,
    sources = detail?.sources || [],
    included = sources.filter((s) => !s.excluded && s.status !== "unsupported"),
    csvSources = included.filter((s) => /\.csv$/i.test(s.name)),
    hasAI = included.some((s) => !/\.csv$/i.test(s.name));
  const csvColumns = [...new Set(Object.values(headers).flat())];
  const run = async (fn) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      return await fn();
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setBusy(false);
      setUploadMessage("");
    }
  };
  useEffect(() => {
    onDirtyChange?.(reviewDirty);
    const protect = (event) => {
      if (reviewDirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", protect);
    return () => {
      window.removeEventListener("beforeunload", protect);
      onDirtyChange?.(false);
    };
  }, [reviewDirty, onDirtyChange]);
  const refresh = async () => {
    setProjects(await request("/intake/projects"));
  };
  const loadDetail = async (id) => {
    const next = await request("/intake/projects/" + id);
    if (selectedId.current === id) setDetail(next);
    return next;
  };
  const loadBatch = async (id, move = false) => {
    const next = await request("/intake/batches/" + id);
    setBatch(next);
    setOriginals([]);
    setAiPart(0);
    if (move) {
      setSelectedSource(null);
      setSourceText(null);
      setSourceQuery("");
      setPage(next.status === "completed" ? "deliver" : "review");
    }
    return next;
  };
  const selectProject = async (id) => {
    selectedId.current = id;
    setFields(fieldsFor(templates[0].labels));
    setDraft(defaultDraft);
    setColumns({});
    setRecipeName("");
    setSourceQuery("");
    setRecordValues({});
    setCreateDataApp(true);
    setAcknowledge(false);
    setDetail(null);
    setBatch(null);
    setSelectedRecord(null);
    setSelectedSource(null);
    setSourceText(null);
    setReviewDirty(false);
    setHeaders({});
    setPage("sources");
    const d = await loadDetail(id);
    if (selectedId.current === id) {
      setBatchName(d.project.name + " intake");
      setAppName(d.project.name + " records");
      setOriginals([]);
      if (d.batches?.length) await loadBatch(d.batches[0].id, false);
      await loadHeaders(d.sources || []);
    }
  };
  const loadHeaders = async (list) => {
    const found = {};
    for (const source of list.filter(
      (s) => /\.csv$/i.test(s.name) && s.status !== "unsupported",
    )) {
      try {
        const text = await request("/intake/sources/" + source.id + "/text");
        const raw = text.pages.flatMap((p) => p.lines).join("\n");
        const rows = readCSV(raw);
        found[source.id] = Object.keys(rows[0] || {});
      } catch {
        /* Server import validation remains authoritative. */
      }
    }
    setHeaders(found);
  };
  const showSource = async (id, evidence) => {
    setSelectedSource(id);
    setSourceText(null);
    const source = sources.find((s) => s.id === id);
    setSourceName(source?.exportName || source?.name || "");
    try {
      const text = await request("/intake/sources/" + id + "/text");
      setSourceText({ ...text, focus: evidence });
    } catch (e) {
      setSourceText({ pages: [], error: e.message });
      throw e;
    }
  };
  const readRecord = (record) => {
    setSelectedSource(null);
    setSourceText(null);
    setSourceQuery("");
    setSelectedRecord(record.id);
    setRecordValues(
      Object.fromEntries(
        (batch?.fields || []).map((f) => [
          f.id,
          record.values[f.id]?.value ?? "",
        ]),
      ),
    );
    setRecordInclude(record.include !== false);
    setReviewDirty(false);
  };
  useEffect(() => {
    Promise.all([
      refresh(),
      request("/intake/limits").then(setLimits),
      request("/workbench/status").then((s) => {
        setStatus(s);
        // Model choice is explicit: the smallest model is not necessarily
        // accurate enough for document extraction. CSV needs no model.
      }),
    ])
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!activeBatch(batch)) return;
    const id = batch.id;
    const timer = setInterval(async () => {
      if (polling.current) return;
      polling.current = true;
      try {
        const next = await request("/intake/batches/" + id);
        setBatch((old) => (old?.id === id ? next : old));
      } catch (e) {
        setError(e.message);
      } finally {
        polling.current = false;
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [batch?.id, batch?.status]);
  useEffect(() => {
    if (!batch || reviewDirty) return;
    const record =
      batch.records?.find((r) => r.id === selectedRecord) || batch.records?.[0];
    if (record) {
      setSelectedRecord(record.id);
      setRecordValues(
        Object.fromEntries(
          batch.fields.map((f) => [f.id, record.values[f.id]?.value ?? ""]),
        ),
      );
      setRecordInclude(record.include !== false);
    } else setSelectedRecord(null);
  }, [batch?.id, batch?.version, selectedRecord]);
  const upload = async (files) => {
    if (!project || !files.length) return;
    const supported = /\.(txt|md|log|csv|pdf)$/i;
    for (const file of files) {
      if (!supported.test(file.name))
        throw Error(
          `${file.name}: choose TXT, MD, LOG, CSV or a text-based PDF.`,
        );
      if (file.size > 5000000)
        throw Error(`${file.name} exceeds the 5 MB file limit.`);
    }
    if (files.length + sources.length > 25)
      throw Error("A project supports up to 25 source files.");
    if (
      files.reduce((n, f) => n + f.size, 0) +
        sources.reduce((n, s) => n + (s.size || 0), 0) >
      25000000
    )
      throw Error("This project would exceed 25 MB of originals.");
    const id = project.id;
    stopUpload.current = false;
    const failed = [];
    let done = 0,
      duplicates = 0;
    for (const [i, file] of files.entries()) {
      if (stopUpload.current) break;
      setUploadMessage(`Reading ${i + 1} of ${files.length}: ${file.name}`);
      try {
        const result = await request(`/intake/projects/${id}/sources`, {
          name: file.name,
          content: await toBase64(file),
        });
        if (result.duplicate) duplicates++;
        done++;
      } catch (e) {
        failed.push(`${file.name}: ${e.message}`);
      }
      await loadDetail(id);
    }
    const d = await loadDetail(id);
    await loadHeaders(d.sources);
    await refresh();
    setNotice(
      `${done} file${done === 1 ? "" : "s"} processed${duplicates ? ` · ${duplicates} already present` : ""}. Originals are preserved.`,
    );
    if (failed.length) setError(failed.join("\n"));
  };
  const createBatch = async () => {
    if (!fields.length || fields.some((f) => !f.label.trim()))
      throw Error("Give every requested field a name.");
    if (
      new Set(fields.map((f) => f.label.trim().toLowerCase())).size !==
      fields.length
    )
      throw Error("Field names must be unique.");
    if (!included.length) throw Error("Add at least one supported source.");
    if (hasAI && !model)
      throw Error("Choose an installed local model for document extraction.");
    const b = await request(`/intake/projects/${project.id}/batches`, {
      name: batchName.trim() || project.name + " intake",
      sourceIds: included.map((s) => s.id),
      fields,
      columns: Object.fromEntries(
        Object.entries(columns).filter(([, value]) => value),
      ),
      model: hasAI ? model : undefined,
      draftTemplate: draft,
    });
    setBatch(b);
    setSelectedRecord(null);
    setReviewDirty(false);
    setPage("review");
    await request(`/intake/batches/${b.id}/run`, {});
    await loadBatch(b.id);
    await loadDetail(project.id);
  };
  const saveRecord = async () => {
    if (!batch || !selectedRecord) return;
    const next = await request(
      `/intake/batches/${batch.id}/records/${selectedRecord}`,
      {
        version: batch.version,
        values: Object.fromEntries(
          Object.entries(recordValues).filter(
            ([id, value]) => value !== (selected?.values[id]?.value ?? ""),
          ),
        ),
        include: recordInclude,
      },
      "PUT",
    );
    setReviewDirty(false);
    setBatch(next.batch || next);
  };
  const selected = batch?.records?.find((r) => r.id === selectedRecord);
  const missing = (batch?.records || [])
    .filter((r) => r.include !== false)
    .flatMap((r) =>
      (batch.fields || [])
        .filter(
          (f) => f.required && !String(r.values[f.id]?.value || "").trim(),
        )
        .map((f) => ({ record: r.label || r.id, field: f.label })),
    );
  const reviewedRows = (batch?.records || []).filter(
      (r) => r.include !== false,
    ),
    warnings = batch?.warnings || [],
    rejected = batch?.rejected || [];
  const reviewedJSON = useMemo(() => valuesJSON(batch), [batch]);
  const { rows, aiParts } = useMemo(() => {
    const aiParts = [];
    let partRows = [],
      first = 1;
    const rows = JSON.parse(reviewedJSON);
    for (const row of rows) {
      if (
        partRows.length &&
        new TextEncoder().encode(JSON.stringify([...partRows, row], null, 2))
          .length > 5000
      ) {
        aiParts.push({
          content: JSON.stringify(partRows, null, 2),
          first,
          last: first + partRows.length - 1,
        });
        first += partRows.length;
        partRows = [];
      }
      partRows.push(row);
    }
    if (partRows.length)
      aiParts.push({
        content: JSON.stringify(partRows, null, 2),
        first,
        last: first + partRows.length - 1,
      });
    return { rows, aiParts };
  }, [reviewedJSON]);
  const aiSelection =
    aiParts[Math.min(aiPart, Math.max(0, aiParts.length - 1))];
  const aiOversized =
    aiSelection && new TextEncoder().encode(aiSelection.content).length > 5000;
  const finalize = async () => {
    const result = await request(`/intake/batches/${batch.id}/finalize`, {
      version: batch.version,
      acknowledge,
      createApp: createDataApp ? { name: appName.trim() } : undefined,
    });
    setBatch(result.batch || result);
    setShowFinish(false);
    setPage("deliver");
    setOriginals([]);
    await loadDetail(project.id);
    await refresh();
    setNotice("Review finalized. Your delivery pack is ready.");
  };
  const saveOutputs = async () => {
    await request(`/intake/batches/${batch.id}/outputs`, {
      kinds: ["report", "actions", "draft"],
    });
    setNotice(
      "Reviewed report, actions and draft saved as internal outputs in the library. Review them before sharing.",
    );
  };
  const exportBatch = () =>
    downloadURL(
      `/api/intake/batches/${batch.id}/export?originals=${originals.map(encodeURIComponent).join(",")}`,
      "atelier-intake-pack.zip",
    );
  const resetRecipe = () => {
    setBatch(null);
    setSelectedRecord(null);
    setReviewDirty(false);
    setPage("recipe");
  };
  const restoreProject = async (file) => {
    if (!file) return;
    if (file.size > 40000000)
      throw Error("Choose an Intake backup below 40 MB.");
    restoring.current = true;
    try {
      const r = await fetch("/api/intake/restore", {
        method: "POST",
        headers: { "Content-Type": "application/zip" },
        body: file,
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || "Restore failed.");
      await refresh();
      await selectProject(data.project?.id || data.id);
      setNotice("Backup restored as a separate project.");
    } finally {
      restoring.current = false;
    }
  };

  return (
    <div className="ib-workspace">
      <div className="w-heading">
        <div>
          <span className="w-eyebrow">
            <Package size={13} /> INTAKE BATCH
          </span>
          <h1>
            {project ? project.name : "From scattered files to finished work."}
          </h1>
          <p>
            {project
              ? "Your sources, extraction, decisions and deliverables stay together."
              : "Bring in documents, extract with evidence, review the result, and deliver a useful project pack."}
          </p>
        </div>
        <div className="r-actions">
          {project && (
            <Btn
              icon={ArrowLeft}
              disabled={busy || reviewDirty}
              onClick={() => {
                selectedId.current = null;
                setDetail(null);
                setBatch(null);
                refresh().catch((e) => setError(e.message));
              }}
            >
              All projects
            </Btn>
          )}
          <Btn
            icon={Plus}
            disabled={busy || reviewDirty}
            onClick={() => {
              setNewName("");
              setShowNew(true);
            }}
          >
            New project
          </Btn>
        </div>
      </div>
      {error && (
        <div className="w-alert" role="alert">
          <AlertTriangle size={18} />
          <span>{error}</span>
          <button
            aria-label="Dismiss intake error"
            onClick={() => setError("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {notice && (
        <div className="w-alert w-success" role="status">
          <Check size={17} />
          {notice}
        </div>
      )}
      {!project && !detail && (
        <>
          <div className="ib-intro">
            <div>
              <span className="w-eyebrow">ONE REVIEWED PATH</span>
              <h2>Files in. Clarity out.</h2>
              <p>
                Original files stay intact. Every extracted value carries its
                source. You decide what becomes a record and what leaves the
                workspace.
              </p>
              <div className="ib-journey">
                {[
                  [Files, "Add sources"],
                  [Sparkles, "Extract"],
                  [CheckCircle2, "Review"],
                  [Package, "Deliver"],
                ].map(([Icon, label], i) => (
                  <React.Fragment key={label}>
                    {i > 0 && <ChevronRight size={13} />}
                    <span>
                      <Icon size={17} />
                      {label}
                    </span>
                  </React.Fragment>
                ))}
              </div>
            </div>
            <div className="ib-intro-facts">
              <span>
                <FileText size={17} />
                Text, CSV & text-based PDFs
              </span>
              <span>
                <FolderOpen size={17} />
                25 files · 5 MB each · 25 MB total
              </span>
              <span>
                <Database size={17} />
                Creates real data apps after review
              </span>
              <span>
                <Link2 size={17} />
                Reuses your existing AI and library
              </span>
            </div>
          </div>
          <div className="w-section">
            <div>
              <span className="w-eyebrow">PERSISTENT PROJECTS</span>
              <h2>Pick up where you left off.</h2>
            </div>
            <label className="ib-restore">
              <ArchiveRestore size={15} />
              {busy ? "Working…" : "Restore project backup"}
              <input
                aria-label="Restore intake project backup"
                type="file"
                accept=".zip"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files[0];
                  e.target.value = "";
                  run(() => restoreProject(file));
                }}
              />
            </label>
          </div>
          {loading ? (
            <div className="w-panel">Loading projects…</div>
          ) : projects.length ? (
            <div className="ib-project-grid">
              {projects.map((p) => (
                <button
                  key={p.id}
                  className="ib-project-card"
                  disabled={busy}
                  onClick={() => run(() => selectProject(p.id))}
                >
                  <span className="ib-project-symbol">
                    <FolderOpen size={22} />
                  </span>
                  <ArrowUpRight size={17} />
                  <h3>{p.name}</h3>
                  <p>Sources, recipes and reviewed batches</p>
                  <small>Updated {stamp(p.updatedAt || p.createdAt)}</small>
                </button>
              ))}
            </div>
          ) : (
            <div className="w-empty">
              <FolderOpen size={32} />
              <h2>Your first project starts with real files.</h2>
              <p>
                Create a project, add your sources, and choose the information
                you need.
              </p>
              <Btn primary icon={Plus} onClick={() => setShowNew(true)}>
                Create a project
              </Btn>
            </div>
          )}
        </>
      )}
      {project && (
        <>
          <div className="ib-project-meta">
            <span>
              <FolderOpen size={15} />
              {sources.length} original sources
            </span>
            <span>{detail.batches?.length || 0} saved batches</span>
            <Btn
              icon={Download}
              disabled={busy}
              onClick={() =>
                run(() =>
                  downloadURL(
                    `/api/intake/projects/${project.id}/backup`,
                    "atelier-project-backup.zip",
                  ),
                )
              }
            >
              Back up project
            </Btn>
          </div>
          <p className="w-fine">
            Project backups contain original sources, recipes and batch reviews.
            Created data apps and library outputs need a full installation data
            backup.
          </p>
          <nav className="ib-stages" aria-label="Intake stages">
            {[
              ["sources", "Sources", Files],
              ["recipe", "Recipe", Workflow],
              ["review", "Review", CheckCircle2],
              ["deliver", "Deliver", Package],
            ].map(([id, label, Icon], i) => (
              <button
                key={id}
                className={page === id ? "active" : ""}
                disabled={
                  busy ||
                  (id === "review" && !batch) ||
                  (id === "deliver" && batch?.status !== "completed")
                }
                onClick={() => {
                  if (reviewDirty) {
                    setError(
                      "Save or discard your review edits before changing stages.",
                    );
                    return;
                  }
                  setPage(id);
                }}
              >
                <b>{String(i + 1).padStart(2, "0")}</b>
                <Icon size={16} />
                {label}
                {id === "review" && batch && (
                  <span className="w-badge">{batch.status}</span>
                )}
              </button>
            ))}
          </nav>
          {page === "sources" && (
            <>
              <div className="ib-source-layout">
                <div>
                  <label className="ib-upload">
                    <Upload size={25} />
                    <strong>{uploadMessage || "Add source files"}</strong>
                    <span>
                      TXT, MD, CSV, text-based PDF · one file is processed at a
                      time
                    </span>
                    <input
                      aria-label="Add intake source files"
                      type="file"
                      accept=".txt,.md,.log,.csv,.pdf"
                      multiple
                      disabled={busy || sources.length >= 25}
                      onChange={(e) => {
                        const files = [...e.target.files];
                        e.target.value = "";
                        run(() => upload(files));
                      }}
                    />
                  </label>
                  {busy && uploadMessage && (
                    <Btn
                      icon={Square}
                      onClick={() => {
                        stopUpload.current = true;
                        setNotice("Stopping after the current file finishes.");
                      }}
                    >
                      Stop after this file
                    </Btn>
                  )}
                  <div className="ib-source-list">
                    {sources.map((source) => (
                      <div
                        className={`ib-source-row ${source.id === selectedSource ? "selected" : ""}`}
                        key={source.id}
                      >
                        <button
                          disabled={busy}
                          onClick={() => run(() => showSource(source.id))}
                        >
                          <FileText size={19} />
                          <span>
                            <strong>{source.name}</strong>
                            <small>
                              {formatSize(source.size || 0)} ·{" "}
                              {source.status || "ready"}
                              {source.excluded ? " · excluded" : ""}
                            </small>
                          </span>
                        </button>
                        <label>
                          <input
                            type="checkbox"
                            aria-label={`Include ${source.name}`}
                            checked={
                              !source.excluded &&
                              source.status !== "unsupported"
                            }
                            disabled={
                              busy ||
                              activeBatch(batch) ||
                              source.status === "unsupported"
                            }
                            onChange={(e) =>
                              run(async () => {
                                await request(
                                  "/intake/sources/" + source.id,
                                  {
                                    revision: source.revision,
                                    excluded: !e.target.checked,
                                  },
                                  "PUT",
                                );
                                await loadDetail(project.id);
                              })
                            }
                          />
                          Use
                        </label>
                      </div>
                    ))}
                  </div>
                  {!sources.length && (
                    <p className="w-fine">
                      Files are stored locally as originals. No content is sent
                      to AI during upload.
                    </p>
                  )}
                  {sources.some((s) => s.status === "unsupported") && (
                    <div className="w-alert">
                      <AlertTriangle size={16} />
                      <span>
                        Some sources have no supported text. They are preserved,
                        but cannot be extracted in this release. Scans need OCR
                        before import.
                      </span>
                    </div>
                  )}
                </div>
                <SourcePanel
                  sources={sources}
                  sourceId={selectedSource}
                  text={sourceText}
                  query={sourceQuery}
                  setQuery={setSourceQuery}
                  name={sourceName}
                  setName={setSourceName}
                  busy={busy}
                  onRename={() =>
                    run(async () => {
                      const s = sources.find((s) => s.id === selectedSource);
                      await request(
                        "/intake/sources/" + s.id,
                        { revision: s.revision, exportName: sourceName },
                        "PUT",
                      );
                      await loadDetail(project.id);
                      setNotice(
                        "Delivery filename saved. The original is unchanged.",
                      );
                    })
                  }
                />
              </div>
              <div className="ib-bottom-actions">
                <span>
                  {included.length} supported source
                  {included.length === 1 ? "" : "s"} selected
                </span>
                <Btn
                  primary
                  icon={ArrowRight}
                  disabled={busy || !included.length || activeBatch(batch)}
                  onClick={resetRecipe}
                >
                  Choose extraction recipe
                </Btn>
              </div>
            </>
          )}
          {page === "recipe" && (
            <>
              <div className="ib-recipe-grid">
                <div className="w-panel">
                  <span className="w-eyebrow">DEFINE THE OUTCOME</span>
                  <h2>Ask for the information you need.</h2>
                  <Field label="Batch name">
                    <input
                      value={batchName}
                      onChange={(e) => setBatchName(e.target.value)}
                      maxLength={100}
                    />
                  </Field>
                  <div className="ib-template-list">
                    {templates.map((t) => (
                      <button
                        key={t.name}
                        onClick={() => {
                          setFields(fieldsFor(t.labels));
                          setColumns({});
                        }}
                      >
                        <strong>{t.name}</strong>
                        <span>{t.description}</span>
                      </button>
                    ))}
                    {csvColumns.length > 0 && (
                      <button
                        onClick={() => {
                          const headers = csvColumns.slice(0, 12);
                          const used = new Set(["source file"]);
                          const next = fieldsFor(
                            headers.map((header) => {
                              let label = header.trim().slice(0, 70),
                                suffix = 1;
                              while (used.has(label.toLowerCase()))
                                label =
                                  header.trim().slice(0, 60) +
                                  " (imported " +
                                  suffix++ +
                                  ")";
                              used.add(label.toLowerCase());
                              return label;
                            }),
                          );
                          setFields(next);
                          setColumns(
                            Object.fromEntries(
                              next.map((f, i) => [f.id, headers[i]]),
                            ),
                          );
                        }}
                      >
                        <strong>Use CSV columns</strong>
                        <span>
                          Map the exact imported headers, preserving text and
                          IDs.
                        </span>
                      </button>
                    )}
                  </div>
                  {(detail.recipes || []).length > 0 && (
                    <Field label="Saved project recipe">
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          const recipe = detail.recipes.find(
                            (r) => r.id === e.target.value,
                          );
                          if (recipe) {
                            setFields(recipe.fields);
                            setDraft(recipe.draftTemplate || "");
                            setColumns({});
                            setRecipeName(recipe.name);
                          }
                        }}
                      >
                        <option value="">Choose a saved recipe…</option>
                        {detail.recipes.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                  <Field label="Draft reply template">
                    <textarea
                      rows={5}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      maxLength={4000}
                    />
                  </Field>
                  <p className="w-fine">
                    The template is included as an editable draft. Nothing is
                    emailed or sent.
                  </p>
                  <Btn
                    icon={Save}
                    disabled={busy}
                    onClick={() => {
                      setRecipeName(batchName || "Intake recipe");
                      setShowRecipe(true);
                    }}
                  >
                    Save reusable recipe
                  </Btn>
                </div>
                <div className="w-panel">
                  <div className="w-section">
                    <h3>
                      Requested fields{" "}
                      <span className="w-count">{fields.length}/12</span>
                    </h3>
                    <Btn
                      icon={Plus}
                      disabled={fields.length >= 12}
                      onClick={() =>
                        setFields([
                          ...fields,
                          {
                            id:
                              "f" +
                              crypto
                                .randomUUID()
                                .replaceAll("-", "")
                                .slice(0, 12),
                            label: "",
                            required: false,
                          },
                        ])
                      }
                    >
                      Add field
                    </Btn>
                  </div>
                  <div className="ib-schema">
                    {fields.map((field, i) => (
                      <div className="ib-schema-row" key={field.id}>
                        <span>{String(i + 1).padStart(2, "0")}</span>
                        <div>
                          <Field label={`Field ${i + 1} name`}>
                            <input
                              value={field.label}
                              onChange={(e) =>
                                setFields(
                                  fields.map((f) =>
                                    f.id === field.id
                                      ? { ...f, label: e.target.value }
                                      : f,
                                  ),
                                )
                              }
                              maxLength={60}
                            />
                          </Field>
                          {csvColumns.length > 0 && (
                            <Field
                              label={`CSV column for ${field.label || "field " + (i + 1)}`}
                            >
                              <select
                                value={columns[field.id] || ""}
                                onChange={(e) =>
                                  setColumns({
                                    ...columns,
                                    [field.id]: e.target.value,
                                  })
                                }
                              >
                                <option value="">
                                  Match field name automatically
                                </option>
                                {csvColumns.map((h) => (
                                  <option key={h}>{h}</option>
                                ))}
                              </select>
                            </Field>
                          )}
                        </div>
                        <label className="ib-required">
                          <input
                            type="checkbox"
                            checked={!!field.required}
                            onChange={(e) =>
                              setFields(
                                fields.map((f) =>
                                  f.id === field.id
                                    ? { ...f, required: e.target.checked }
                                    : f,
                                ),
                              )
                            }
                          />
                          Required
                        </label>
                        <button
                          aria-label={`Remove requested field ${i + 1}`}
                          disabled={fields.length === 1}
                          onClick={() =>
                            setFields(fields.filter((f) => f.id !== field.id))
                          }
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="ib-model">
                    <Field label="Local extraction model">
                      <select
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        disabled={!hasAI}
                      >
                        <option value="">
                          {hasAI
                            ? "Choose an installed model"
                            : "Not needed for CSV-only intake"}
                        </option>
                        {(status?.ollama?.models || []).map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                      </select>
                    </Field>
                    <p className="w-fine">
                      CSV columns are mapped directly. Choose an installed model
                      for documents; smaller models may misassign names or miss
                      facts. Extraction uses bounded sections and evidence
                      checks. Review every value and blank against the source.
                      Quoted evidence does not guarantee correct interpretation.
                    </p>
                    {hasAI && !status?.ollama?.available && (
                      <div className="w-alert">
                        Ollama is offline. Start it, then refresh this workspace
                        to extract documents.
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div className="ib-bottom-actions">
                <span>
                  {included.length} sources · originals preserved · no external
                  sends
                </span>
                <Btn
                  primary
                  icon={Play}
                  disabled={
                    busy ||
                    !included.length ||
                    fields.some((f) => !f.label.trim()) ||
                    (hasAI && !model)
                  }
                  onClick={() => run(createBatch)}
                >
                  Create & run batch
                </Btn>
              </div>
            </>
          )}
          {page === "review" && batch && (
            <>
              <div className="ib-run-bar">
                <div>
                  <span className={`ib-state ${batch.status}`}>
                    {batch.status}
                  </span>
                  <h2>{batch.name}</h2>
                  <p>
                    {batch.progress?.done || 0} of {batch.progress?.total || 0}{" "}
                    sections processed · {batch.records?.length || 0} proposed
                    records
                  </p>
                </div>
                <div className="r-actions">
                  {activeBatch(batch) ? (
                    <Btn
                      icon={Square}
                      onClick={() =>
                        run(async () => {
                          await request(
                            `/intake/batches/${batch.id}/cancel`,
                            {},
                          );
                          await loadBatch(batch.id);
                        })
                      }
                    >
                      Cancel extraction
                    </Btn>
                  ) : batch.status !== "completed" &&
                    batch.status !== "awaiting-review" ? (
                    <Btn
                      primary
                      icon={Play}
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await request(`/intake/batches/${batch.id}/run`, {});
                          await loadBatch(batch.id);
                        })
                      }
                    >
                      Resume batch
                    </Btn>
                  ) : null}
                  <Btn
                    icon={RefreshCw}
                    disabled={busy || reviewDirty}
                    onClick={() => run(() => loadBatch(batch.id))}
                  >
                    Refresh
                  </Btn>
                </div>
              </div>
              {activeBatch(batch) && (
                <div
                  className="ib-progress"
                  role="progressbar"
                  aria-label="Extraction progress"
                  aria-valuenow={batch.progress?.done || 0}
                  aria-valuemin={0}
                  aria-valuemax={batch.progress?.total || 1}
                >
                  <span
                    style={{
                      width:
                        Math.max(
                          3,
                          (100 * (batch.progress?.done || 0)) /
                            Math.max(1, batch.progress?.total || 1),
                        ) + "%",
                    }}
                  />
                </div>
              )}
              {batch.error && (
                <div className="w-alert" role="alert">
                  <AlertTriangle size={18} />
                  {batch.error}
                </div>
              )}
              {(warnings.length > 0 || rejected.length > 0) && (
                <details className="ib-warning-list">
                  <summary>
                    <AlertTriangle size={16} />
                    {warnings.length} warnings · {rejected.length} rejected
                    proposals
                  </summary>
                  {warnings.map((w, i) => (
                    <p key={i}>
                      {typeof w === "string" ? w : JSON.stringify(w)}
                    </p>
                  ))}
                  {rejected.map((r, i) => (
                    <pre key={i}>{JSON.stringify(r, null, 2)}</pre>
                  ))}
                </details>
              )}
              {!batch.records?.length ? (
                <div className="w-panel">
                  <h3>
                    {activeBatch(batch)
                      ? "Reading your sources…"
                      : "No records to review yet."}
                  </h3>
                  <p>
                    {activeBatch(batch)
                      ? "The server checkpoints completed sections. Keep this page open to follow progress, or return later."
                      : "Review the extraction error or source warnings. No placeholder records are created."}
                  </p>
                </div>
              ) : (
                <div className="ib-review-layout">
                  <aside className="ib-record-list">
                    <h3>Proposed records</h3>
                    {batch.records.map((r) => (
                      <button
                        className={r.id === selectedRecord ? "selected" : ""}
                        key={r.id}
                        disabled={reviewDirty || busy}
                        onClick={() => readRecord(r)}
                      >
                        <FileText size={16} />
                        <span>
                          <strong>
                            {r.label ||
                              sources.find((s) => s.id === r.sourceId)?.name ||
                              "Source record"}
                          </strong>
                          <small>
                            {r.include === false
                              ? "Excluded"
                              : `${batch.fields.filter((f) => !r.values[f.id]?.value).length} empty fields`}
                            {r.row ? " · row " + r.row : ""}
                          </small>
                        </span>
                        <ChevronRight size={13} />
                      </button>
                    ))}
                  </aside>
                  <div className="ib-review-editor">
                    {selected && (
                      <>
                        <div className="w-section">
                          <div>
                            <span className="w-eyebrow">
                              REVIEW AGAINST THE ORIGINAL
                            </span>
                            <h3>{selected.label || "Record"}</h3>
                          </div>
                          <label>
                            <input
                              type="checkbox"
                              checked={recordInclude}
                              disabled={
                                batch.status === "completed" ||
                                activeBatch(batch)
                              }
                              onChange={(e) => {
                                setRecordInclude(e.target.checked);
                                setReviewDirty(true);
                              }}
                            />
                            Include record
                          </label>
                        </div>
                        <div className="ib-review-fields">
                          {batch.fields.map((field) => {
                            const cell = selected.values[field.id] || {},
                              evidence = cell.evidence;
                            return (
                              <div className="ib-review-field" key={field.id}>
                                <div>
                                  <Field
                                    label={
                                      field.label + (field.required ? " *" : "")
                                    }
                                  >
                                    <textarea
                                      rows={2}
                                      value={recordValues[field.id] ?? ""}
                                      disabled={
                                        batch.status === "completed" ||
                                        activeBatch(batch)
                                      }
                                      onChange={(e) => {
                                        setRecordValues({
                                          ...recordValues,
                                          [field.id]: e.target.value,
                                        });
                                        setReviewDirty(true);
                                      }}
                                    />
                                  </Field>
                                  <span
                                    className={`ib-origin ${cell.origin || "missing"}`}
                                  >
                                    {cell.origin === "manual"
                                      ? "Manually entered"
                                      : cell.origin === "ai"
                                        ? "AI · source matched"
                                        : cell.origin === "csv"
                                          ? "Exact CSV value"
                                          : cell.candidates?.length
                                            ? "Conflicting values · choose one"
                                            : "Not found"}
                                  </span>
                                </div>
                                <div className="ib-evidence">
                                  {cell.candidates?.length > 0 && (
                                    <div className="ib-candidates">
                                      <strong>
                                        Source candidates · choose and save
                                      </strong>
                                      {cell.candidates.map(
                                        (candidate, index) => (
                                          <div key={index}>
                                            <blockquote>
                                              {candidate.value}
                                            </blockquote>
                                            <small>
                                              Page {candidate.evidence?.page} ·
                                              line {candidate.evidence?.line}:{" "}
                                              {candidate.evidence?.quote}
                                            </small>
                                            <button
                                              disabled={
                                                busy ||
                                                batch.status !==
                                                  "awaiting-review"
                                              }
                                              onClick={() => {
                                                setRecordValues({
                                                  ...recordValues,
                                                  [field.id]: candidate.value,
                                                });
                                                setReviewDirty(true);
                                                run(() =>
                                                  showSource(
                                                    selected.sourceId,
                                                    candidate.evidence,
                                                  ),
                                                );
                                              }}
                                            >
                                              Choose this value
                                            </button>
                                          </div>
                                        ),
                                      )}
                                    </div>
                                  )}
                                  {evidence ? (
                                    <>
                                      <div>
                                        <Link2 size={13} />
                                        {evidence.page
                                          ? "Page " + evidence.page
                                          : evidence.row
                                            ? "Row " + evidence.row
                                            : "Source"}
                                        {evidence.line
                                          ? " · line " + evidence.line
                                          : ""}
                                        {evidence.column
                                          ? " · " + evidence.column
                                          : ""}
                                      </div>
                                      <blockquote>{evidence.quote}</blockquote>
                                      <button
                                        disabled={busy}
                                        onClick={() =>
                                          run(() =>
                                            showSource(
                                              selected.sourceId,
                                              evidence,
                                            ),
                                          )
                                        }
                                      >
                                        View source <ArrowUpRight size={12} />
                                      </button>
                                    </>
                                  ) : (
                                    <p>
                                      No matching source evidence. A new value
                                      will be labeled as manually provided.
                                    </p>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        {reviewDirty && (
                          <div className="ib-review-save">
                            <span>Unsaved review changes</span>
                            <Btn
                              disabled={busy}
                              onClick={() => readRecord(selected)}
                            >
                              Discard changes
                            </Btn>
                            <Btn
                              primary
                              icon={Save}
                              disabled={busy}
                              onClick={() => run(saveRecord)}
                            >
                              Save review changes
                            </Btn>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
              {sourceText && selectedSource && (
                <SourcePanel
                  sources={sources}
                  sourceId={selectedSource}
                  text={sourceText}
                  query={sourceQuery}
                  setQuery={setSourceQuery}
                  busy={busy}
                  compact
                />
              )}
              <div className="ib-bottom-actions">
                <span>
                  {reviewedRows.length} included · {missing.length} required
                  fields missing ·{" "}
                  {reviewDirty ? "unsaved edits" : "review before finalizing"}
                </span>
                <Btn
                  primary
                  icon={CheckCircle2}
                  disabled={
                    busy ||
                    reviewDirty ||
                    activeBatch(batch) ||
                    !reviewedRows.length ||
                    missing.length > 0 ||
                    batch.status === "completed" ||
                    !["awaiting-review"].includes(batch.status)
                  }
                  onClick={() => {
                    setAcknowledge(false);
                    setShowFinish(true);
                  }}
                >
                  Finalize reviewed batch
                </Btn>
              </div>
              {missing.length > 0 && (
                <p className="w-fine">
                  Fill required values or exclude the affected records before
                  finalizing. Required fields cannot be bypassed.
                </p>
              )}
            </>
          )}
          {page === "deliver" && batch?.status === "completed" && (
            <>
              <div className="ib-complete">
                <CheckCircle2 size={30} />
                <div>
                  <span className="w-eyebrow">REVIEW COMPLETE</span>
                  <h2>Your work is ready to use.</h2>
                  <p>
                    {reviewedRows.length} reviewed records · {batch.name}
                  </p>
                </div>
                {batch.finalized?.appId && (
                  <Btn
                    primary
                    icon={Database}
                    onClick={() => onOpenApp(batch.finalized?.appId)}
                  >
                    Open data app
                  </Btn>
                )}
              </div>
              <div className="ib-delivery-grid">
                <div className="w-panel">
                  <h3>Prepare the delivery pack</h3>
                  <p>
                    The ZIP includes the reviewed records, report, action list,
                    editable draft reply and manifest. Add original source
                    copies only when you choose them below.
                  </p>
                  <div className="ib-original-picks">
                    {sources
                      .filter((s) =>
                        (batch.sources || []).some(
                          (entry) => entry.sourceId === s.id,
                        ),
                      )
                      .map((s) => (
                        <label key={s.id}>
                          <input
                            type="checkbox"
                            checked={originals.includes(s.id)}
                            onChange={(e) =>
                              setOriginals(
                                e.target.checked
                                  ? [...originals, s.id]
                                  : originals.filter((id) => id !== s.id),
                              )
                            }
                          />
                          <span>
                            {s.exportName || s.name}
                            <small>Original source copy</small>
                          </span>
                        </label>
                      ))}
                  </div>
                  <Btn
                    primary
                    icon={Download}
                    disabled={busy}
                    onClick={() => run(exportBatch)}
                  >
                    Download delivery ZIP
                  </Btn>
                  <p className="w-fine">
                    Selected originals and reports may contain private
                    information. Review the pack before sharing. No email is
                    sent.
                  </p>
                </div>
                <div className="w-panel">
                  <h3>Keep the work moving</h3>
                  <p>
                    Use the reviewed result in the tools you already have. The
                    finalized batch stays saved with its source evidence.
                  </p>
                  <div className="ib-handoffs">
                    <Btn
                      icon={FolderOpen}
                      disabled={busy}
                      onClick={() => run(saveOutputs)}
                    >
                      Save report, actions & draft to library
                    </Btn>
                    {batch.finalized?.appId && (
                      <Btn
                        icon={Database}
                        onClick={() => onOpenApp(batch.finalized?.appId)}
                      >
                        Open linked data app
                      </Btn>
                    )}
                    <Field label="Records to send to AI">
                      <select
                        value={Math.min(
                          aiPart,
                          Math.max(0, aiParts.length - 1),
                        )}
                        onChange={(e) => setAiPart(Number(e.target.value))}
                      >
                        {aiParts.map((part, i) => (
                          <option key={i} value={i}>
                            Records {part.first}–{part.last} of {rows.length}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <p className="w-fine">
                      AI handoff uses whole records in small parts. Process each
                      part separately.{" "}
                      {aiOversized
                        ? "This record alone exceeds the local AI limit; shorten a copy or use the downloaded JSON."
                        : "Automation and the delivery pack use all included records."}
                    </p>
                    <Btn
                      icon={Sparkles}
                      disabled={!aiSelection || aiOversized}
                      onClick={() =>
                        handoff("ai", {
                          content: aiSelection.content,
                          format: "json",
                          name: batch.name + " reviewed records",
                          intakeBatch: true,
                          internal: true,
                        })
                      }
                    >
                      Send reviewed records to AI
                    </Btn>
                    <Btn
                      icon={Workflow}
                      disabled={reviewedJSON.length > 200000}
                      onClick={() =>
                        handoff("automate", {
                          content: reviewedJSON,
                          format: "json",
                          name: batch.name + " reviewed records",
                          intakeBatch: true,
                          internal: true,
                        })
                      }
                    >
                      Use reviewed records in an automation
                    </Btn>
                    <p className="w-fine">
                      Automations store a copy of their input and support up to
                      200,000 characters. Larger batches can be exported as
                      JSON.
                    </p>
                    <Btn
                      icon={ArrowRight}
                      onClick={() => handoff("library", null)}
                    >
                      Open output library
                    </Btn>
                  </div>
                </div>
              </div>
              <div className="w-panel">
                <h3>Reviewed records</h3>
                <pre className="ib-record-json">{reviewedJSON}</pre>
                <div className="r-actions">
                  <Btn
                    icon={Download}
                    onClick={() =>
                      download("reviewed-records.json", valuesJSON(batch))
                    }
                  >
                    Download JSON
                  </Btn>
                  <Btn icon={BookOpen} onClick={() => setPage("review")}>
                    Inspect evidence
                  </Btn>
                  <Btn icon={Plus} onClick={resetRecipe}>
                    Start another batch
                  </Btn>
                </div>
              </div>
            </>
          )}
          {(detail.batches || []).length > 0 && (
            <details className="ib-history">
              <summary>
                <Workflow size={15} /> Project batch history ·{" "}
                {detail.batches.length}
              </summary>
              {detail.batches.map((b) => (
                <button
                  key={b.id}
                  disabled={busy || reviewDirty}
                  onClick={() => run(() => loadBatch(b.id, true))}
                >
                  <span>
                    <strong>{b.name}</strong>
                    <small>{stamp(b.createdAt)}</small>
                  </span>
                  <span className="w-badge">{b.status}</span>
                  <ChevronRight size={14} />
                </button>
              ))}
            </details>
          )}
        </>
      )}
      {showNew && (
        <Modal
          title="Create an intake project"
          onClose={() => !busy && setShowNew(false)}
        >
          {error && (
            <p className="w-alert" role="alert">
              {error}
            </p>
          )}
          <p>
            Keep source files, extraction recipes, reviews and delivery packs
            together.
          </p>
          <Field label="Project name">
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Website refresh"
              maxLength={100}
            />
          </Field>
          <div className="r-actions">
            <Btn disabled={busy} onClick={() => setShowNew(false)}>
              Cancel
            </Btn>
            <Btn
              primary
              icon={Plus}
              disabled={busy || !newName.trim()}
              onClick={() =>
                run(async () => {
                  const p = await request("/intake/projects", {
                    name: newName.trim(),
                  });
                  await refresh();
                  await selectProject(p.project?.id || p.id);
                  setShowNew(false);
                })
              }
            >
              Create project
            </Btn>
          </div>
        </Modal>
      )}
      {showRecipe && (
        <Modal
          title="Save an intake recipe"
          onClose={() => !busy && setShowRecipe(false)}
        >
          {error && (
            <p className="w-alert" role="alert">
              {error}
            </p>
          )}
          <Field label="Recipe name">
            <input
              value={recipeName}
              onChange={(e) => setRecipeName(e.target.value)}
              maxLength={100}
            />
          </Field>
          <p>
            Save requested fields and the draft template. Source files and
            extracted values are not part of the recipe.
          </p>
          <Btn
            primary
            disabled={busy || !recipeName.trim()}
            onClick={() =>
              run(async () => {
                await request(`/intake/projects/${project.id}/recipes`, {
                  name: recipeName,
                  fields,
                  draftTemplate: draft,
                });
                await loadDetail(project.id);
                setShowRecipe(false);
                setNotice("Reusable recipe saved.");
              })
            }
          >
            Save recipe
          </Btn>
        </Modal>
      )}
      {showFinish && (
        <Modal
          title="Finalize your reviewed batch"
          onClose={() => !busy && setShowFinish(false)}
        >
          {error && (
            <p className="w-alert" role="alert">
              {error}
            </p>
          )}
          <p>
            You are accepting {reviewedRows.length} records. Check the values
            and their evidence before finalizing. AI interpretation can still be
            wrong when a quote matches.
          </p>
          <label className="ib-check">
            <input
              type="checkbox"
              checked={createDataApp}
              onChange={(e) => setCreateDataApp(e.target.checked)}
            />
            Create a working data app from these records
          </label>
          {createDataApp && (
            <Field label="New data app name">
              <input
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                maxLength={100}
              />
            </Field>
          )}
          <p className="w-fine">
            {createDataApp
              ? "New data-app fields start private. An administrator can change field visibility in its settings."
              : "This closes the batch without a linked data app. To create one later, run a new batch."}
          </p>
          <label className="ib-check">
            <input
              type="checkbox"
              checked={acknowledge}
              onChange={(e) => setAcknowledge(e.target.checked)}
            />
            I reviewed the included records, source evidence, missing optional
            values and warnings.
          </label>
          <div className="r-actions">
            <Btn disabled={busy} onClick={() => setShowFinish(false)}>
              Back to review
            </Btn>
            <Btn
              primary
              icon={CheckCircle2}
              disabled={
                busy || !acknowledge || (createDataApp && !appName.trim())
              }
              onClick={() => run(finalize)}
            >
              Finalize & prepare delivery
            </Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}

function SourcePanel({
  sources,
  sourceId,
  text,
  query,
  setQuery,
  name,
  setName,
  busy,
  onRename,
  compact = false,
}) {
  const source = sources.find((s) => s.id === sourceId);
  const panelRef = useRef(null);
  useEffect(() => {
    const panel = panelRef.current;
    const match = panel?.querySelector(".ib-source-line.match");
    if (panel && match)
      panel.scrollTop = Math.max(0, match.offsetTop - panel.offsetTop - 30);
  }, [text]);
  return (
    <div className={"ib-source-panel w-panel" + (compact ? " compact" : "")}>
      <div className="w-section">
        <h3>{source ? source.name : "Inspect an original source"}</h3>
        {source && (
          <a
            className="r-btn"
            href={"/api/intake/sources/" + source.id + "/file"}
            target="_blank"
            rel="noreferrer"
          >
            <Download size={14} />
            Original
          </a>
        )}
      </div>
      {!source ? (
        <div className="ib-source-placeholder">
          <BookOpen size={27} />
          <p>
            Select a file to inspect its extracted text and line references.
          </p>
        </div>
      ) : (
        <>
          {!compact && (
            <>
              <Field label="Name in delivery pack">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={180}
                />
              </Field>
              <Btn
                icon={Save}
                disabled={
                  busy ||
                  !name.trim() ||
                  name === (source.exportName || source.name)
                }
                onClick={onRename}
              >
                Save delivery filename
              </Btn>
              <p className="w-fine">
                Only the exported copy is renamed. The stored original stays
                intact.
              </p>
            </>
          )}
          {source.problem && <p className="w-alert">{source.problem}</p>}
          <div className="w-filter">
            <Search size={15} />
            <input
              aria-label="Search source text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find text in this source…"
            />
          </div>
          {!text ? (
            <p>Loading source text…</p>
          ) : !text.pages?.length ? (
            <p className="w-error-text">
              {text.error ||
                source.problem ||
                "No supported text was extracted from this source."}
            </p>
          ) : (
            <div className="ib-source-pages" ref={panelRef}>
              {text.focus?.row && (
                <p className="w-fine">
                  CSV record {text.focus.row} · column {text.focus.column}. Row
                  numbers refer to parsed records; quoted multiline cells may
                  span several text lines.
                </p>
              )}
              {text.pages.map((page, i) => (
                <section key={i}>
                  <h4>Page {page.page || i + 1}</h4>
                  {page.lines.map((line, j) => (
                    <div
                      className={
                        "ib-source-line" +
                        ((query &&
                          line.toLowerCase().includes(query.toLowerCase())) ||
                        (text.focus?.page === (page.page || i + 1) &&
                          j + 1 >= text.focus.line &&
                          j + 1 <= (text.focus.endLine || text.focus.line))
                          ? " match"
                          : "")
                      }
                      key={j}
                    >
                      <span>{j + 1}</span>
                      <p>{line || " "}</p>
                    </div>
                  ))}
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
