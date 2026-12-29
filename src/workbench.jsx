import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Sparkles,
  Workflow,
  Braces,
  Database,
  FolderOpen,
  Globe,
  Play,
  Pause,
  Plus,
  X,
  Download,
  Copy,
  Save,
  RefreshCw,
  Clock,
  Check,
  AlertCircle,
  ChevronRight,
  Command,
  FileText,
  Zap,
  Layers3,
  Search,
  Square,
  Trash2,
  Files,
  ClipboardList,
} from "lucide-react";
import { FilesStudio } from "./files-studio.jsx";
import { Intake } from "./intake.jsx";
import { request, download, Btn, Field, Modal } from "./records-ui.jsx";
import { tools, transform, formatOf } from "../shared/toolkit.js";

export const sections = [
  ["home", "Command center", Command],
  ["intake", "Intake Batch", ClipboardList],
  ["ai", "AI studio", Sparkles],
  ["automate", "Automations", Workflow],
  ["tools", "Toolbox", Braces],
  ["files", "File studio", Files],
  ["inspect", "Website inspector", Globe],
  ["apps", "Data apps", Database],
  ["library", "Output library", FolderOpen],
];
const recipes = [
  [
    "Brief a document",
    "Summarize the source into a concise executive brief. Include key facts, decisions, risks and next actions. Do not invent missing facts.",
  ],
  [
    "Extract action items",
    "Extract tasks from the source. Return a JSON array with task, owner and due_date. Use null for missing owners or dates. Output only valid JSON.",
  ],
  [
    "Structure messy information",
    "Convert the source into a JSON array of flat records with clear field names. Preserve identifiers exactly as strings. Output only valid JSON.",
  ],
  [
    "Rewrite professionally",
    "Rewrite the source clearly and professionally. Preserve all facts and intent. Return only the finished text.",
  ],
  [
    "Compare options",
    "Compare the options described in the source. Explain tradeoffs and recommend a next step based only on provided facts.",
  ],
  [
    "Website build brief",
    "Using this website inspection report as reference, write a build brief: purpose, navigation, sections, interactions, visual direction and implementation tasks. Identify unknown backend behavior. Propose original wording and design; do not claim hidden functionality was inspected.",
  ],
];
const localOperations = tools.filter((t) =>
  [
    "trim",
    "dedupe",
    "sort",
    "json-format",
    "csv-to-json",
    "json-to-csv",
  ].includes(t[0]),
);
const date = (value) => (value ? new Date(value).toLocaleString() : "—");
export function Workbench({
  page,
  navigate,
  apps,
  onImport,
  onOpenApp,
  seed,
  setSeed,
  onIntakeDirty,
}) {
  const [artifacts, setArtifacts] = useState([]),
    [flows, setFlows] = useState([]),
    [runs, setRuns] = useState([]),
    [status, setStatus] = useState(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [internal, setInternal] = useState(seed?.internal === true),
    [query, setQuery] = useState("");
  const [input, setInput] = useState(seed?.content || ""),
    [output, setOutput] = useState(""),
    [name, setName] = useState(seed?.name || ""),
    [format, setFormat] = useState(seed?.format || "text"),
    [operation, setOperation] = useState("trim"),
    [model, setModel] = useState(""),
    [instruction, setInstruction] = useState(recipes[0][1]),
    [url, setUrl] = useState(""),
    [inspection, setInspection] = useState(null);
  const [steps, setSteps] = useState([
      { type: "transform", operation: "trim" },
      { type: "transform", operation: "dedupe" },
    ]),
    [interval, setRepeatInterval] = useState(0),
    [editing, setEditing] = useState(null),
    [selectedRun, setSelectedRun] = useState(null),
    [active, setActive] = useState(null),
    [table, setTable] = useState(null),
    [chosen, setChosen] = useState([]),
    [compare, setCompare] = useState(""),
    [delivery, setDelivery] = useState(null),
    [remove, setRemove] = useState(null);
  const run = async (fn) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const refresh = async () => {
    const [a, w, r] = await Promise.all([
      request("/workbench/artifacts"),
      request("/workbench/workflows"),
      request("/workbench/runs"),
    ]);
    setArtifacts(a);
    setFlows(w);
    setRuns(r);
  };
  const loadStatus = async () => {
    try {
      const s = await request("/workbench/status");
      setStatus(s);
      const models = s.ollama?.models || [];
      setModel((old) =>
        models.includes(old) ? old : s.ollama?.defaultModel || models[0] || "",
      );
    } catch (e) {
      setError(e.message);
    }
  };
  useEffect(() => {
    refresh().catch((e) => setError(e.message));
    loadStatus();
  }, []);
  useEffect(() => {
    if (seed) {
      setInternal(seed.internal === true);
      setInput(seed.content || "");
      setName(seed.name || "");
      setFormat(seed.format || "text");
      if (seed.intakeBatch) {
        setSteps([{ type: "transform", operation: "json-format" }]);
        setEditing(null);
        setRepeatInterval(0);
      }
      setOutput("");
      setSeed(null);
    }
  }, [seed]);
  useEffect(() => {
    if (page !== "automate") return;
    const timer = setInterval(() => refresh().catch(() => {}), 4000);
    return () => clearInterval(timer);
  }, [page]);
  useEffect(() => {
    if (page === "library") refresh().catch((e) => setError(e.message));
  }, [page]);
  const carry = (
    target,
    text = output || input,
    kind = format,
    label = name,
    privateOutput = internal,
  ) => {
    if (!text) {
      setError("Add input or run a tool first.");
      return;
    }
    setSeed({
      content: text,
      format: kind,
      name: label,
      internal: privateOutput,
    });
    navigate(target);
  };
  const save = async (text = output, kind = format, label = name) => {
    if (!text) throw Error("There is no output to save.");
    await request("/workbench/artifacts", {
      name: label.trim() || "Untitled output",
      content: text,
      format: kind,
      source: page,
      internal,
    });
    await refresh();
    setNotice("Saved to your output library.");
  };
  const copy = async (text) => {
    await navigator.clipboard.writeText(text);
    setNotice("Copied to clipboard.");
  };
  const heading = (eyebrow, title, description, action) => (
    <div className="w-heading">
      <div>
        <span className="w-eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
  const inputBox = (
    <div className="w-editor">
      <div className="w-editor-top">
        <strong>Source</strong>
        <span>{input.length.toLocaleString()} characters</span>
      </div>
      <textarea
        aria-label="Source input"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Paste your text, notes, CSV, JSON or a saved output…"
        maxLength={200000}
      />
      <div className="w-editor-bottom">
        <label className="w-file">
          <Plus size={14} />
          Open text file
          <input
            type="file"
            accept=".txt,.md,.csv,.json,.html,.xml,.log"
            onChange={(e) =>
              run(async () => {
                const f = e.target.files[0];
                if (!f) return;
                if (f.size > 800000)
                  throw Error("Choose a text file below 800 KB.");
                const text = await f.text();
                if (text.length > 200000)
                  throw Error("Use a file below 200,000 characters.");
                setInput(text);
                setName(f.name.replace(/\.[^.]+$/, ""));
                setOutput("");
              })
            }
          />
        </label>
        <button
          onClick={() => {
            setInput("");
            setOutput("");
          }}
        >
          Clear
        </button>
      </div>
    </div>
  );
  const outputBox = (
    <div className="w-editor w-output">
      <div className="w-editor-top">
        <strong>Result{internal ? " · Internal source material" : ""}</strong>
        <span>
          {output
            ? `${output.length.toLocaleString()} characters`
            : "Ready when you are"}
        </span>
      </div>
      <textarea
        aria-label="Result output"
        value={output}
        onChange={(e) => setOutput(e.target.value)}
        placeholder="Your actual result appears here. Review and edit it before using it."
      />
      <div className="w-editor-bottom">
        <span>Editable output</span>
        <button disabled={!output} onClick={() => run(() => copy(output))}>
          <Copy size={14} />
          Copy
        </button>
      </div>
    </div>
  );
  const actions = output && (
    <div className="w-handoff">
      <Field label="Output name">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name this result"
        />
      </Field>
      {internal && (
        <p className="w-fine">
          Internal source material. Review before downloading, sharing or
          creating another app.
        </p>
      )}
      <Btn icon={Save} disabled={busy} onClick={() => run(() => save())}>
        Save output
      </Btn>
      <Btn icon={Sparkles} onClick={() => carry("ai")}>
        Send to AI
      </Btn>
      <Btn icon={Workflow} onClick={() => carry("automate")}>
        Use in automation
      </Btn>
      <Btn
        icon={Database}
        onClick={() => run(async () => onImport(output, format, internal))}
      >
        Create data app
      </Btn>
      <Btn
        icon={Download}
        onClick={() =>
          download(
            `${name || "atelier-output"}.${format === "markdown" ? "md" : format === "text" ? "txt" : format}`,
            output,
            "text/plain;charset=utf-8",
          )
        }
      >
        Download
      </Btn>
    </div>
  );
  const aiSettings = (
    <>
      <Field label="Local model">
        <select
          aria-label="Local model"
          value={model}
          onChange={(e) => setModel(e.target.value)}
        >
          {!model && <option value="">No local model available</option>}
          {(status?.ollama?.models || []).map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </Field>
      <p className="w-fine">
        Local models only. One task at a time; the model unloads afterward.
        Smaller models keep memory use lower.
      </p>
    </>
  );
  const saveFlow = async () => {
    if (!name.trim()) throw Error("Name this automation first.");
    const body = {
      internal,
      name,
      input,
      steps: steps.map((s) =>
        s.type === "ai" ? { ...s, model: s.model || model } : s,
      ),
      intervalMinutes: Number(interval) || null,
      enabled: false,
      ...(editing ? { version: editing.version } : {}),
    };
    const w = await request(
      "/workbench/workflows" + (editing ? "/" + editing.id : ""),
      body,
      editing ? "PUT" : "POST",
    );
    setEditing(w);
    await refresh();
    setNotice("Automation saved. Scheduling is paused until you enable it.");
    return w;
  };
  const runFlow = async (flow) => {
    setActive(flow.id);
    try {
      const r = await request(`/workbench/workflows/${flow.id}/run`, {});
      setSelectedRun(r);
      setInternal(
        (previous) => previous || r.internal === true || flow.internal === true,
      );
      setOutput(r.output || "");
      setFormat(
        flow.steps.at(-1)?.type === "ai"
          ? "markdown"
          : formatOf(flow.steps.at(-1)?.operation || ""),
      );
      if (r.status !== "succeeded") setError(r.error || `Run ${r.status}.`);
      await refresh();
    } finally {
      setActive(null);
    }
  };
  if (page === "intake")
    return (
      <Intake
        onOpenApp={onOpenApp}
        onDirtyChange={onIntakeDirty}
        handoff={(target, draft) => {
          setSeed(draft);
          navigate(target);
        }}
      />
    );
  if (page === "files")
    return (
      <FilesStudio
        handoff={(target, draft) => {
          setSeed(draft);
          navigate(target);
        }}
      />
    );
  return (
    <div className="w-workbench">
      {error && (
        <div className="w-alert" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
          <button aria-label="Dismiss error" onClick={() => setError("")}>
            <X size={16} />
          </button>
        </div>
      )}
      {notice && (
        <div className="w-alert w-success" role="status">
          <Check size={18} />
          {notice}
        </div>
      )}
      {page === "home" && (
        <>
          <div className="w-hero">
            <div className="w-hero-copy">
              <span className="w-eyebrow">
                <span className="w-live" /> YOUR LOCAL POWERHOUSE
              </span>
              <h1>
                Less busywork.
                <br />
                <span>More possibility.</span>
              </h1>
              <p>
                A serious toolkit for the work between the tools. Transform
                information, run local AI, build repeatable workflows, and turn
                the result into something useful.
              </p>
              <div className="r-actions">
                <Btn
                  primary
                  icon={ClipboardList}
                  onClick={() => navigate("intake")}
                >
                  Start Intake Batch
                </Btn>
                <Btn icon={Workflow} onClick={() => navigate("automate")}>
                  Build a workflow
                </Btn>
              </div>
              <div className="w-hero-note">
                <Shield />
                Local-first <i /> Connected by design <i /> Yours to build on
              </div>
            </div>
            <div className="w-path">
              <div className="w-path-top">
                <span>ONE CONNECTED WORKSPACE</span>
                <Zap size={16} />
              </div>
              {[
                [Braces, "01", "Shape the input", "Clean, convert, structure."],
                [
                  Sparkles,
                  "02",
                  "Add intelligence",
                  "Analyze, extract, create.",
                ],
                [
                  Workflow,
                  "03",
                  "Put it on repeat",
                  "Chain steps. Track every run.",
                ],
                [
                  ArrowUpRight,
                  "04",
                  "Make it useful",
                  "Save, organize, deliver.",
                ],
              ].map(([Icon, n, t, d]) => (
                <div className="w-path-step" key={n}>
                  <Icon size={19} />
                  <div>
                    <strong>{t}</strong>
                    <span>{d}</span>
                  </div>
                  <small>{n}</small>
                </div>
              ))}
            </div>
          </div>
          <div className="w-metrics">
            {[
              [FolderOpen, artifacts.length, "Saved outputs"],
              [Workflow, flows.length, "Automations"],
              [Database, apps.length, "Data apps"],
              [
                Sparkles,
                status?.ollama?.available ? "Online" : "Offline",
                "Local AI",
              ],
            ].map(([Icon, n, label]) => (
              <div key={label}>
                <Icon size={20} />
                <strong>{n}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
          <div className="w-section">
            <div>
              <span className="w-eyebrow">CHOOSE YOUR NEXT MOVE</span>
              <h2>Different tools. Shared momentum.</h2>
            </div>
            <span className="w-fine">
              Every result can become the next input.
            </span>
          </div>
          <div className="w-category-grid">
            {[
              [
                "intake",
                ClipboardList,
                "Intake Batch",
                "Turn project files into source-backed records, a reviewed report and a finished delivery pack.",
                "FROM FILES TO FINISHED WORK",
              ],
              [
                "ai",
                Sparkles,
                "AI studio",
                "Turn source material into briefs, action items, structured records and finished writing.",
                "LOCAL INTELLIGENCE",
              ],
              [
                "automate",
                Workflow,
                "Automations",
                "Build step-by-step recipes. Run on demand or on a visible schedule.",
                "REPEATABLE WORK",
              ],
              [
                "tools",
                Braces,
                "Toolbox",
                "Fifteen focused utilities for text, JSON, CSV, encoding and data cleanup.",
                "PRECISION TOOLS",
              ],
              [
                "inspect",
                Globe,
                "Website inspector",
                "Inspect public page structure, headings, links and colors. Create a build brief.",
                "UNDERSTAND & BUILD",
              ],
              [
                "apps",
                Database,
                "Data apps",
                "Keep records, boards, dashboards and deadlines in working applications.",
                "ORGANIZED OPERATIONS",
              ],
              [
                "files",
                Files,
                "File studio",
                "Preview batch filenames, package a clean ZIP, or combine text files into source material.",
                "PREPARE & PACKAGE",
              ],
              [
                "library",
                FolderOpen,
                "Output library",
                "Keep useful results. Reuse them in AI, workflows, data apps or downloaded files.",
                "YOUR WORK, CONNECTED",
              ],
            ].map(([id, Icon, title, desc, tag], i) => (
              <button
                className={`w-category w-c${i}`}
                key={id}
                onClick={() => navigate(id)}
              >
                <div>
                  <span className="w-category-icon">
                    <Icon size={22} />
                  </span>
                  <ArrowUpRight size={18} />
                </div>
                <small>{tag}</small>
                <h3>{title}</h3>
                <p>{desc}</p>
                <span className="w-category-link">
                  Open workspace <ArrowRight size={14} />
                </span>
              </button>
            ))}
          </div>
          <div className="w-section">
            <div>
              <span className="w-eyebrow">START WITH AN OUTCOME</span>
              <h2>Make your first connection.</h2>
            </div>
          </div>
          <div className="w-recipes">
            {[
              [
                "Notes → action plan",
                "Use AI to extract tasks, review the JSON, then turn it into a data app.",
                "ai",
              ],
              [
                "Messy list → clean report",
                "Trim, remove duplicates and sort in a saved, repeatable workflow.",
                "automate",
              ],
              [
                "Website → build brief",
                "Inspect a page, send its structure to AI, and save an original implementation brief.",
                "inspect",
              ],
            ].map(([t, d, p]) => (
              <button key={t} onClick={() => navigate(p)}>
                <ChevronRight size={18} />
                <strong>{t}</strong>
                <p>{d}</p>
              </button>
            ))}
          </div>
        </>
      )}
      {page === "tools" && (
        <>
          {heading(
            "THE TOOLBOX",
            "Small tools. Serious leverage.",
            "Clean up the input, transform the format, and send the result wherever work continues.",
          )}
          <div className="w-tool-layout">
            <aside className="w-tool-list">
              <div className="w-filter">
                <Search size={16} />
                <input
                  aria-label="Find a tool"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find a tool…"
                />
              </div>
              {["Text", "Data", "Developer"].map((group) => (
                <div key={group}>
                  <small>{group}</small>
                  {tools
                    .filter(
                      (t) =>
                        t[2] === group &&
                        t
                          .slice(1)
                          .join(" ")
                          .toLowerCase()
                          .includes(query.toLowerCase()),
                    )
                    .map((t) => (
                      <button
                        key={t[0]}
                        className={operation === t[0] ? "selected" : ""}
                        onClick={() => {
                          setOperation(t[0]);
                          setOutput("");
                          setError("");
                        }}
                      >
                        {t[1]}
                        <ChevronRight size={13} />
                      </button>
                    ))}
                </div>
              ))}
              <small>COMPARISON</small>
              <button
                className={operation === "compare" ? "selected" : ""}
                onClick={() => {
                  setOperation("compare");
                  setOutput("");
                }}
              >
                Compare two texts
                <ChevronRight size={13} />
              </button>
            </aside>
            <div>
              <div className="w-tool-title">
                <div>
                  <h2>
                    {operation === "compare"
                      ? "Compare two texts"
                      : tools.find((t) => t[0] === operation)?.[1]}
                  </h2>
                  <p>
                    {operation === "compare"
                      ? "Compare line additions and removals. Line order changes are not shown as edits."
                      : tools.find((t) => t[0] === operation)?.[3]}
                  </p>
                </div>
                <Btn
                  primary
                  icon={Play}
                  disabled={busy || !input}
                  onClick={() =>
                    run(async () => {
                      if (operation === "compare") {
                        const a = input.split("\n"),
                          b = compare.split("\n"),
                          count = (xs) =>
                            xs.reduce(
                              (m, x) => (m.set(x, (m.get(x) || 0) + 1), m),
                              new Map(),
                            ),
                          ca = count(a),
                          cb = count(b);
                        const removed = a.filter((x) => {
                            const n = cb.get(x) || 0;
                            if (n) {
                              cb.set(x, n - 1);
                              return false;
                            }
                            return true;
                          }),
                          added = b.filter((x) => {
                            const n = ca.get(x) || 0;
                            if (n) {
                              ca.set(x, n - 1);
                              return false;
                            }
                            return true;
                          });
                        setOutput(
                          JSON.stringify(
                            { identical: input === compare, added, removed },
                            null,
                            2,
                          ),
                        );
                        setFormat("json");
                      } else {
                        setOutput(transform(operation, input));
                        setFormat(formatOf(operation));
                      }
                    })
                  }
                >
                  Run tool
                </Btn>
              </div>
              <div className="w-editors">
                {inputBox}
                {operation === "compare" ? (
                  <div className="w-editor">
                    <div className="w-editor-top">
                      <strong>Comparison text</strong>
                    </div>
                    <textarea
                      aria-label="Comparison text"
                      value={compare}
                      onChange={(e) => setCompare(e.target.value)}
                      maxLength={200000}
                    />
                  </div>
                ) : (
                  outputBox
                )}
              </div>
              {operation === "compare" && output && outputBox}
              {actions}
            </div>
          </div>
        </>
      )}
      {page === "ai" && (
        <>
          {heading(
            "LOCAL INTELLIGENCE",
            "Make information work harder.",
            "Useful AI starts with a clear task and source material you can inspect.",
            <button className="w-status" onClick={loadStatus}>
              <span
                className={status?.ollama?.available ? "w-live" : "w-offline"}
              />
              {status?.ollama?.available
                ? "Ollama connected"
                : "Ollama offline"}
              <RefreshCw size={13} />
            </button>,
          )}
          <div className="w-ai-layout">
            <aside className="w-panel">
              <h3>Your task</h3>
              <div className="w-preset-grid">
                {recipes.map(([label, prompt]) => (
                  <button
                    className={prompt === instruction ? "selected" : ""}
                    key={label}
                    onClick={() => setInstruction(prompt)}
                  >
                    {label}
                    <ArrowUpRight size={13} />
                  </button>
                ))}
              </div>
              <Field label="Instructions">
                <textarea
                  rows={6}
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  maxLength={4000}
                />
              </Field>
              {aiSettings}
              <Btn
                primary
                icon={Sparkles}
                disabled={
                  busy ||
                  !model ||
                  !input ||
                  !instruction ||
                  new TextEncoder().encode(input + instruction).length > 8000
                }
                onClick={() =>
                  run(async () => {
                    const r = await request("/workbench/ai", {
                      internal,
                      model,
                      instruction,
                      input,
                    });
                    setInternal(internal || r.internal === true);
                    setOutput(r.output);
                    setFormat("markdown");
                    setNotice(
                      `Finished with ${r.model || model}. Review the result before use.`,
                    );
                  })
                }
              >
                {busy ? "Working locally…" : "Run AI task"}
              </Btn>
              <p className="w-fine">
                {new TextEncoder()
                  .encode(input + instruction)
                  .length.toLocaleString()}{" "}
                / 8,000 UTF-8 bytes. Instructions + source: up to 8,000 UTF-8
                bytes. AI can make mistakes. Results never modify your records
                automatically.
              </p>
            </aside>
            <div>
              <div className="w-context">
                <Field label="Use a data app as source">
                  <select
                    value={table?.id || ""}
                    onChange={(e) =>
                      run(async () => {
                        if (!e.target.value) {
                          setTable(null);
                          return;
                        }
                        const a = await request("/apps/" + e.target.value);
                        setTable(a);
                        setChosen(
                          a.fields.filter((f) => !f.private).map((f) => f.id),
                        );
                      })
                    }
                  >
                    <option value="">Choose a data app…</option>
                    {apps.map((a) => (
                      <option value={a.id} key={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </Field>
                {table && (
                  <>
                    <div className="w-field-picks">
                      {table.fields.map((f) => (
                        <label key={f.id}>
                          <input
                            type="checkbox"
                            checked={chosen.includes(f.id)}
                            onChange={(e) =>
                              setChosen(
                                e.target.checked
                                  ? [...chosen, f.id]
                                  : chosen.filter((id) => id !== f.id),
                              )
                            }
                          />
                          {f.label}
                          {f.private ? " · private" : ""}
                        </label>
                      ))}
                    </div>
                    <Btn
                      onClick={() =>
                        run(async () => {
                          const text = JSON.stringify(
                            table.rows.map((r) =>
                              Object.fromEntries(
                                table.fields
                                  .filter((f) => chosen.includes(f.id))
                                  .map((f) => [f.label, r.values[f.id]]),
                              ),
                            ),
                            null,
                            2,
                          );
                          if (!chosen.length)
                            throw Error("Choose at least one field.");
                          setInternal(
                            (previous) =>
                              previous ||
                              table.fields.some(
                                (f) => f.private && chosen.includes(f.id),
                              ),
                          );
                          setInput(text);
                          setOutput("");
                        })
                      }
                    >
                      Load chosen fields
                    </Btn>
                    <p className="w-fine">
                      Private fields start excluded. Review the source below
                      before running AI.
                    </p>
                  </>
                )}
              </div>
              <div className="w-editors">
                {inputBox}
                {outputBox}
              </div>
              {actions}
              {!status?.ollama?.available && (
                <div className="w-panel">
                  <h3>Connect local AI</h3>
                  <p>
                    Start Ollama on this computer and install a small text
                    model, then refresh the connection. No model downloads
                    happen automatically.
                  </p>
                  {status?.ollama?.error && <p>{status.ollama.error}</p>}
                  <Btn icon={RefreshCw} onClick={loadStatus}>
                    Check connection
                  </Btn>
                </div>
              )}
            </div>
          </div>
        </>
      )}
      {page === "automate" && (
        <>
          {heading(
            "REPEATABLE WORK",
            "Build once. Run with confidence.",
            "Chain cleanup and AI into a reusable recipe. Every run has a visible result and history.",
            <Btn icon={RefreshCw} onClick={() => run(refresh)}>
              Refresh
            </Btn>,
          )}
          <div className="w-automation-layout">
            <div>
              <div className="w-panel">
                <div className="w-section">
                  <h3>{editing ? "Edit automation" : "New automation"}</h3>
                  <button
                    className="w-link"
                    onClick={() => {
                      setEditing(null);
                      setName("");
                      setSteps([
                        { type: "transform", operation: "trim" },
                        { type: "transform", operation: "dedupe" },
                      ]);
                      setOutput("");
                    }}
                  >
                    New recipe
                  </button>
                </div>
                <Field label="Automation name">
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Clean incoming request lists"
                    maxLength={100}
                  />
                </Field>
                <div className="w-editors">
                  {inputBox}
                  <div className="w-step-stack">
                    {steps.map((step, i) => (
                      <div className="w-step" key={i}>
                        <span className="w-step-number">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <div>
                          <Field label={`Step ${i + 1} type`}>
                            <select
                              value={step.type}
                              onChange={(e) =>
                                setSteps(
                                  steps.map((s, j) =>
                                    j === i
                                      ? e.target.value === "ai"
                                        ? {
                                            type: "ai",
                                            instruction: recipes[0][1],
                                            model,
                                          }
                                        : {
                                            type: "transform",
                                            operation: "trim",
                                          }
                                      : s,
                                  ),
                                )
                              }
                            >
                              <option value="transform">
                                Transform text / data
                              </option>
                              <option value="ai">Local AI</option>
                            </select>
                          </Field>
                          {step.type === "transform" ? (
                            <Field label={`Step ${i + 1} operation`}>
                              <select
                                value={step.operation}
                                onChange={(e) =>
                                  setSteps(
                                    steps.map((s, j) =>
                                      j === i
                                        ? { ...s, operation: e.target.value }
                                        : s,
                                    ),
                                  )
                                }
                              >
                                {localOperations.map((t) => (
                                  <option value={t[0]} key={t[0]}>
                                    {t[1]}
                                  </option>
                                ))}
                              </select>
                            </Field>
                          ) : (
                            <>
                              <Field label={`Step ${i + 1} model`}>
                                <select
                                  value={step.model || model}
                                  onChange={(e) =>
                                    setSteps(
                                      steps.map((s, j) =>
                                        j === i
                                          ? { ...s, model: e.target.value }
                                          : s,
                                      ),
                                    )
                                  }
                                >
                                  <option value="">Select local model</option>
                                  {(status?.ollama?.models || []).map((m) => (
                                    <option key={m}>{m}</option>
                                  ))}
                                </select>
                              </Field>
                              <Field label={`Step ${i + 1} instructions`}>
                                <textarea
                                  rows={3}
                                  value={step.instruction}
                                  onChange={(e) =>
                                    setSteps(
                                      steps.map((s, j) =>
                                        j === i
                                          ? {
                                              ...s,
                                              instruction: e.target.value,
                                            }
                                          : s,
                                      ),
                                    )
                                  }
                                />
                              </Field>
                            </>
                          )}
                        </div>
                        <button
                          aria-label={`Remove step ${i + 1}`}
                          disabled={steps.length === 1}
                          onClick={() =>
                            setSteps(steps.filter((_, j) => j !== i))
                          }
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ))}
                    <Btn
                      icon={Plus}
                      disabled={steps.length >= 10}
                      onClick={() =>
                        setSteps([
                          ...steps,
                          { type: "transform", operation: "trim" },
                        ])
                      }
                    >
                      Add step
                    </Btn>
                    <div className="w-fine">
                      Each step receives the previous step’s output. Successful
                      runs save a library artifact.
                    </div>
                  </div>
                </div>
                <div className="w-schedule">
                  <Field label="Optional repeat interval">
                    <select
                      value={interval}
                      onChange={(e) =>
                        setRepeatInterval(Number(e.target.value))
                      }
                    >
                      <option value={0}>Manual runs only</option>
                      <option value={5}>Every 5 minutes</option>
                      <option value={15}>Every 15 minutes</option>
                      <option value={60}>Every hour</option>
                      <option value={1440}>Every day</option>
                    </select>
                  </Field>
                  <p className="w-fine">
                    Repeats the saved input while Atelier is running. Save
                    first, then explicitly enable its schedule below. Missed
                    runs are skipped.
                  </p>
                </div>
                <div className="r-actions">
                  <Btn
                    icon={Save}
                    disabled={busy || !name.trim() || active}
                    onClick={() => run(saveFlow)}
                  >
                    Save recipe
                  </Btn>
                  <Btn
                    primary
                    icon={Play}
                    disabled={busy || !name.trim() || !input || active}
                    onClick={() =>
                      run(async () => {
                        const w = await saveFlow();
                        await runFlow(w);
                      })
                    }
                  >
                    {active ? "Running…" : "Save & run"}
                  </Btn>
                  {active && (
                    <Btn
                      icon={Square}
                      onClick={() =>
                        request(`/workbench/workflows/${active}/cancel`, {})
                          .then(() => setNotice("Cancellation requested."))
                          .catch((e) => setError(e.message))
                      }
                    >
                      Cancel run
                    </Btn>
                  )}
                </div>
              </div>
              {output && (
                <>
                  {outputBox}
                  {actions}
                </>
              )}
            </div>
            <aside>
              <div className="w-panel">
                <h3>
                  Saved automations{" "}
                  <span className="w-count">{flows.length}</span>
                </h3>
                {internal && (
                  <p className="w-fine">
                    This automation stores a copy of internal intake records.
                  </p>
                )}
                {!flows.length && (
                  <p>
                    Save your first recipe to run it again without rebuilding
                    the steps.
                  </p>
                )}
                {flows.map((flow) => (
                  <div className="w-flow-card" key={flow.id}>
                    <div>
                      <strong>{flow.name}</strong>
                      {flow.internal && <small>Internal source material</small>}
                      <span
                        className={flow.enabled ? "w-badge w-green" : "w-badge"}
                      >
                        {flow.enabled ? "Scheduled" : "Paused"}
                      </span>
                    </div>
                    <p>
                      {flow.steps.length} steps ·{" "}
                      {flow.intervalMinutes
                        ? `every ${flow.intervalMinutes} min`
                        : "manual"}
                    </p>
                    {flow.pausedReason && (
                      <p className="w-error-text">{flow.pausedReason}</p>
                    )}
                    <div className="w-mini-actions">
                      <button
                        onClick={() => {
                          setInternal(flow.internal === true);
                          setEditing(flow);
                          setName(flow.name);
                          setInput(flow.input);
                          setSteps(flow.steps);
                          setRepeatInterval(flow.intervalMinutes || 0);
                          setOutput("");
                          setError("");
                        }}
                      >
                        Edit
                      </button>
                      <button
                        disabled={busy || !!active}
                        onClick={() => run(() => runFlow(flow))}
                      >
                        Run
                      </button>
                      {flow.intervalMinutes > 0 && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              await request(
                                `/workbench/workflows/${flow.id}`,
                                { ...flow, enabled: !flow.enabled },
                                "PUT",
                              );
                              await refresh();
                            })
                          }
                        >
                          {flow.enabled ? "Pause" : "Enable schedule"}
                        </button>
                      )}
                    </div>
                    <small>
                      Next run:{" "}
                      {flow.enabled ? date(flow.nextRunAt) : "not scheduled"}
                    </small>
                    <button
                      className="w-link"
                      onClick={() =>
                        setRemove({
                          kind: "workflows",
                          id: flow.id,
                          name: flow.name,
                        })
                      }
                    >
                      Delete recipe
                    </button>
                  </div>
                ))}
              </div>
              <div className="w-panel">
                <h3>Run history</h3>
                {!runs.length && (
                  <p>No runs yet. Outcomes appear here, including failures.</p>
                )}
                {runs.slice(0, 16).map((r) => (
                  <button
                    className="w-run"
                    key={r.id}
                    onClick={() => {
                      setInternal(
                        (previous) => previous || r.internal === true,
                      );
                      setSelectedRun(r);
                      setOutput(r.output || "");
                      setName(r.workflowName || r.name || "Automation result");
                    }}
                  >
                    <span className={`w-run-dot ${r.status}`} />
                    <span>
                      <strong>
                        {r.workflowName ||
                          flows.find((f) => f.id === r.workflowId)?.name ||
                          "Workflow run"}
                      </strong>
                      <small>{date(r.createdAt || r.startedAt)}</small>
                    </span>
                    <span className="w-badge">{r.status}</span>
                  </button>
                ))}
              </div>
            </aside>
          </div>
          {selectedRun && (
            <div className="w-panel">
              <div className="w-section">
                <h3>Run details · {selectedRun.status}</h3>
                <button
                  aria-label="Close run details"
                  onClick={() => setSelectedRun(null)}
                >
                  <X size={16} />
                </button>
              </div>
              {selectedRun.error && (
                <p className="w-error-text">{selectedRun.error}</p>
              )}
              <pre>{JSON.stringify(selectedRun.steps || [], null, 2)}</pre>
            </div>
          )}
        </>
      )}
      {page === "inspect" && (
        <>
          {heading(
            "UNDERSTAND & BUILD",
            "Inspect the structure. Shape your own.",
            "Turn a public website into a readable reference for a build brief or automation input.",
          )}
          <div className="w-inspect-bar">
            <Globe size={20} />
            <input
              aria-label="Website URL"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
            />
            <Btn
              primary
              icon={Search}
              disabled={busy || !url}
              onClick={() =>
                run(async () => {
                  const report = await request("/workbench/inspect", { url });
                  setInspection(report);
                  setOutput(JSON.stringify(report, null, 2));
                  setFormat("json");
                  setName(report.title || "Website inspection");
                })
              }
            >
              {busy ? "Inspecting…" : "Inspect website"}
            </Btn>
          </div>
          <p className="w-fine">
            Use pages you are authorized to inspect. This fetches public HTML
            without executing scripts or accessing private networks. It does not
            reproduce backend behavior.
          </p>
          {inspection && (
            <div className="w-panel">
              <span className="w-eyebrow">PAGE STRUCTURE</span>
              <h2>{inspection.title || "Untitled page"}</h2>
              <p>{inspection.description}</p>
              <div className="w-inspect-summary">
                <span>{inspection.headings.length} headings</span>
                <span>{inspection.links.length} links (up to 100)</span>
                <span>{inspection.forms.length} forms</span>
              </div>
              <div className="w-swatches">
                {inspection.colors.map((c) => (
                  <span key={c}>
                    <i style={{ backgroundColor: c }} />
                    {c}
                  </span>
                ))}
              </div>
              <Btn
                icon={Sparkles}
                onClick={() => {
                  setInstruction(recipes[5][1]);
                  carry("ai", inspectionSummary(inspection), "json", name);
                }}
              >
                Create AI build brief from summary
              </Btn>
              <p className="w-fine">
                The AI source uses selected headings, links, colors and a short
                text excerpt to fit a small local model. Review it in AI studio;
                the complete inspection remains in the result below.
              </p>
            </div>
          )}
          {output && (
            <>
              {outputBox}
              {actions}
            </>
          )}
        </>
      )}
      {page === "library" && (
        <>
          {heading(
            "YOUR WORK, CONNECTED",
            "Keep the useful stuff.",
            "Every saved result can become an AI source, automation input, downloadable file or data app.",
            <Btn icon={RefreshCw} onClick={() => run(refresh)}>
              Refresh
            </Btn>,
          )}
          <div className="w-filter w-library-search">
            <Search size={16} />
            <input
              aria-label="Search outputs"
              placeholder="Search saved outputs…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {!artifacts.length ? (
            <div className="w-empty">
              <FolderOpen size={32} />
              <h2>A library built from your work.</h2>
              <p>
                Run a tool, an AI task, or an automation and save its result
                here.
              </p>
              <Btn primary onClick={() => navigate("tools")}>
                Open toolbox
              </Btn>
            </div>
          ) : (
            <div className="w-library-grid">
              {artifacts
                .filter((a) =>
                  a.name.toLowerCase().includes(query.toLowerCase()),
                )
                .map((a) => (
                  <article className="w-panel" key={a.id}>
                    <div className="w-section">
                      <span className="w-artifact-icon">
                        <FileText size={19} />
                      </span>
                      <span className="w-badge">{a.format}</span>
                    </div>
                    <h3>{a.name}</h3>
                    {a.internal && (
                      <p className="w-fine">
                        <strong>Internal intake output</strong> · Review source
                        information before exporting or sharing.
                      </p>
                    )}
                    <small>{date(a.createdAt)}</small>
                    <pre>
                      {a.content.slice(0, 350)}
                      {a.content.length > 350 ? "…" : ""}
                    </pre>
                    <div className="w-mini-actions">
                      <button
                        onClick={() =>
                          carry(
                            "tools",
                            a.content,
                            a.format,
                            a.name,
                            a.internal === true,
                          )
                        }
                      >
                        Open
                      </button>
                      <button
                        onClick={() =>
                          carry(
                            "ai",
                            a.content,
                            a.format,
                            a.name,
                            a.internal === true,
                          )
                        }
                      >
                        Use in AI
                      </button>
                      <button
                        onClick={() =>
                          carry(
                            "automate",
                            a.content,
                            a.format,
                            a.name,
                            a.internal === true,
                          )
                        }
                      >
                        Automate
                      </button>
                      <button
                        onClick={() =>
                          run(async () =>
                            onImport(a.content, a.format, a.internal === true),
                          )
                        }
                      >
                        Data app
                      </button>
                      <button
                        onClick={() =>
                          download(
                            `${a.name.replace(/[^a-z0-9_-]/gi, "-")}.${a.format === "markdown" ? "md" : a.format === "text" ? "txt" : a.format}`,
                            a.content,
                            "text/plain;charset=utf-8",
                          )
                        }
                      >
                        Download
                      </button>
                      <button onClick={() => run(() => copy(a.content))}>
                        Copy
                      </button>
                      <button onClick={() => setDelivery(a)}>
                        Deliver to GitHub
                      </button>
                      <button
                        onClick={() =>
                          setRemove({
                            kind: "artifacts",
                            id: a.id,
                            name: a.name,
                          })
                        }
                      >
                        Delete
                      </button>
                    </div>
                  </article>
                ))}
            </div>
          )}
        </>
      )}
      {delivery && (
        <OutputDelivery artifact={delivery} onClose={() => setDelivery(null)} />
      )}
      {remove && (
        <Modal title="Delete saved work?" onClose={() => setRemove(null)}>
          <p>
            Delete {remove.name}? This permanently removes this saved{" "}
            {remove.kind === "workflows"
              ? "recipe and stops its current run"
              : "output"}
            . Downloads and other saved outputs remain independent.
          </p>
          <div className="r-actions">
            <Btn onClick={() => setRemove(null)}>Keep it</Btn>
            <Btn
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await request(
                    "/workbench/" + remove.kind + "/" + remove.id,
                    {},
                    "DELETE",
                  );
                  setRemove(null);
                  await refresh();
                })
              }
            >
              Delete permanently
            </Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
function Shield() {
  return <span className="w-local-mark">●</span>;
}
function inspectionSummary(report) {
  const summary = {
    url: report.url,
    title: report.title.slice(0, 200),
    description: report.description.slice(0, 300),
    headings: report.headings
      .slice(0, 12)
      .map((h) => ({ ...h, text: h.text.slice(0, 120) })),
    links: report.links
      .slice(0, 10)
      .map((l) => ({ text: l.text.slice(0, 80), url: l.url.slice(0, 200) })),
    colors: report.colors.slice(0, 12),
    textExcerpt: report.text.slice(0, 1200),
    limitations: report.limitations,
    selection: "Selected report summary, not the complete page.",
  };
  while (new TextEncoder().encode(JSON.stringify(summary)).length > 6000) {
    if (summary.links.length) summary.links.pop();
    else if (summary.headings.length) summary.headings.pop();
    else {
      summary.textExcerpt = summary.textExcerpt.slice(0, -100);
      if (!summary.textExcerpt) break;
    }
  }
  return JSON.stringify(summary, null, 2);
}

function OutputDelivery({ artifact, onClose }) {
  const [project, setProject] = useState(null),
    [repo, setRepo] = useState(""),
    [preview, setPreview] = useState(null),
    [result, setResult] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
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
  const prepare = async () => {
    if (project) return project;
    const p = await request("/workbench/package", {
      name: artifact.name,
      content: artifact.content,
      format: artifact.format,
    });
    setProject(p.projectId);
    return p.projectId;
  };
  return (
    <Modal title="Deliver this output" onClose={onClose}>
      <p>
        {artifact.internal && (
          <strong>
            Internal output: check private source information before
            sharing.{" "}
          </strong>
        )}
        Export {artifact.name} as a file package, or propose it in your own
        GitHub repository. Your content is included in readable form. Review the
        proposed change before creating a pull request.
      </p>
      <div className="r-actions">
        <Btn
          disabled={busy}
          icon={Download}
          onClick={() =>
            run(async () => {
              const id = await prepare();
              const response = await fetch("/api/projects/" + id + "/zip");
              if (!response.ok)
                throw Error("The output ZIP could not be downloaded.");
              download(
                "atelier-output.zip",
                await response.blob(),
                "application/zip",
              );
            })
          }
        >
          Download ZIP
        </Btn>
      </div>
      <Field label="GitHub repository">
        <input
          disabled={busy}
          value={repo}
          onChange={(e) => {
            setRepo(e.target.value);
            setPreview(null);
            setResult(null);
          }}
          placeholder="owner/repository"
        />
      </Field>
      <Btn
        disabled={busy || !repo}
        onClick={() =>
          run(async () => {
            const id = await prepare();
            const destination = repo.trim();
            const checked = await request(
              "/projects/" + id + "/github-preview",
              { repository: destination },
            );
            setPreview({ ...checked, repository: destination });
          })
        }
      >
        Review repository changes
      </Btn>
      {preview && (
        <>
          <div
            className={
              preview.visibility === "public" ? "w-alert" : "w-alert w-success"
            }
          >
            Destination: {preview.repository} ·{" "}
            {preview.visibility || "visibility unknown"}.{" "}
            {preview.visibility === "public"
              ? "Creating this pull request makes the output public immediately, before merge."
              : "Review the output and destination before creating the pull request."}
          </div>
          <pre className="w-delivery-preview">
            {JSON.stringify(preview, null, 2)}
          </pre>
          <p>
            The package contains a single output file. Existing files at that
            path may be replaced in the proposed branch. Review the changes
            above.
          </p>
          <Btn
            primary
            disabled={busy || !!result}
            onClick={() =>
              run(async () => {
                const id = await prepare();
                setResult(
                  await request("/projects/" + id + "/github", {
                    repository: preview.repository,
                    baseSha: preview.baseSha,
                    confirm: true,
                  }),
                );
              })
            }
          >
            Create pull request
          </Btn>
        </>
      )}
      {result && (
        <p role="status">
          <a href={result.url} target="_blank" rel="noreferrer">
            Open created pull request ↗
          </a>
        </p>
      )}
      {error && (
        <p className="w-error-text" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
