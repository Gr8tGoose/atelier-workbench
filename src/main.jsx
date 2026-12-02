import React, { useState, useEffect, useCallback, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ArrowRight,
  Plus,
  Search,
  LayoutDashboard,
  Layers3,
  Braces,
  Workflow,
  Plug,
  Activity,
  BookOpen,
  ChevronRight,
  ChevronDown,
  Download,
  Play,
  Check,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Globe,
  FileCode2,
  FileText,
  GitBranch,
  Copy,
  RotateCcw,
  Save,
  X,
  Command,
  Terminal,
  Upload,
  ShieldCheck,
  ExternalLink,
  PanelLeftClose,
  Clock,
  Trash2,
  Code2,
  Sparkles,
  MousePointer2,
  Settings2,
} from "lucide-react";
import "./style.css";
const api = async (path, body, method = "POST") => {
  const r = await fetch(
    `/api${path}`,
    body === undefined
      ? {}
      : {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
};
const fmt = (d) =>
  new Date(d).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const NAV = [
  ["overview", "Overview", LayoutDashboard],
  ["workbench", "Workbench", Braces],
  ["studio", "Build Studio", Layers3],
  ["connections", "Connections", Plug],
  ["automations", "Automations", Workflow],
  ["runs", "Runs & activity", Activity],
];
const TOOLS = [
  {
    id: "transform",
    mode: "clean-csv",
    title: "Clean a dataset",
    category: "DATA",
    icon: Braces,
    description: "Trim whitespace. Remove duplicate rows. Export clean CSV.",
    color: "peach",
  },
  {
    id: "reconcile",
    title: "Reconcile records",
    category: "DATA",
    icon: GitBranch,
    description: "Match two files and expose differences with an explicit key.",
    color: "lilac",
  },
  {
    id: "extract",
    title: "Read a document",
    category: "DOCUMENTS",
    icon: FileText,
    description: "Extract PDF text or inspect a text document.",
    color: "sage",
  },
  {
    id: "compare",
    title: "Compare documents",
    category: "DOCUMENTS",
    icon: Layers3,
    description: "See additions and removals in a line-by-line comparison.",
    color: "rose",
  },
  {
    id: "transform",
    mode: "format-json",
    title: "JSON workbench",
    category: "DEVELOPER",
    icon: Code2,
    description: "Validate and format JSON. Convert records into CSV.",
    color: "lilac",
  },
  {
    id: "schema",
    title: "Infer a schema",
    category: "DEVELOPER",
    icon: Braces,
    description: "Turn a JSON sample into a reviewable JSON Schema.",
    color: "peach",
  },
  {
    id: "ai",
    title: "Ask your local model",
    category: "INTELLIGENCE",
    icon: Sparkles,
    description: "Analyze information using an installed Ollama model.",
    color: "sage",
  },
];
const HELP = [
  {
    title: "Your first five minutes",
    tag: "START HERE",
    target: "overview",
    steps: [
      "Atelier runs on your own computer. Open Workbench to transform a file, or Build Studio to create a project.",
      "Tools produce real downloadable artifacts. Projects hold editable source files. Workflows join tools into repeatable jobs.",
      "Open Connections to see whether GitHub CLI and Ollama are available. Neither is needed for deterministic file tools.",
      "Use Runs & activity to inspect completed work and errors. Everything stays in the local workspace database unless you explicitly fetch or publish externally.",
    ],
  },
  {
    title: "Reconstruct a public interface",
    tag: "BUILD STUDIO",
    target: "studio",
    steps: [
      "Choose Reconstruct in Build Studio and enter a public HTTP(S) URL you are authorized to inspect.",
      "Atelier extracts the page title, headings, navigation, stylesheet colors and fonts, then creates editable HTML/CSS files.",
      "Inspect the findings. This captures server-rendered markup, not the original JavaScript, private API, authentication, or backend. JavaScript-only sites may produce an incomplete shell.",
      "Open the preview, edit the files, and save a checkpoint. External images and fonts may still need the internet.",
      "Review reuse rights before delivering the project. ZIP and GitHub export include project files only.",
    ],
  },
  {
    title: "Edit, preview, and restore a project",
    tag: "BUILD STUDIO",
    target: "studio",
    steps: [
      "Create a project and give it a name. It starts with a functioning static site, not a screenshot.",
      "Choose a file and edit its contents. Preview refreshes from the current editor state. Unsaved edits are marked.",
      "Save checkpoint to persist all files. Earlier saves are available in Checkpoints. Restoring creates another checkpoint so the current version is preserved.",
      "The preview is sandboxed: scripts can run inside it, but access to the parent app, network APIs, and form submissions is blocked.",
      "Use Download ZIP to run the exported project independently. Local JavaScript modules require an HTTP server, as explained in its README.",
    ],
  },
  {
    title: "Clean and reconcile CSV files",
    tag: "WORKBENCH",
    target: "workbench",
    steps: [
      "Choose Clean a dataset. Paste CSV with a header row or upload a UTF-8 CSV file.",
      "Run the tool. Exact duplicate rows are removed and surrounding whitespace is trimmed. It does not guess which conflicting record is correct.",
      "For comparison, choose Reconcile records and supply two CSVs with a shared unique column, such as record_id.",
      "Enter the match key exactly as it appears in both headers. Blank or duplicate keys stop the operation rather than silently selecting a record.",
      "Download the difference report: changed fields, records found only on the left, and records found only on the right.",
    ],
  },
  {
    title: "Build a repeatable automation",
    tag: "AUTOMATIONS",
    target: "automations",
    steps: [
      "Name the workflow and supply its input. This input is stored locally with the workflow.",
      "Add ordered steps: clean CSV, format JSON, convert JSON to CSV, inspect a URL, ask local AI, or create a Markdown report.",
      "Each step receives the previous step’s text output. Keep compatible formats together; an AI step may change the data format.",
      "Choose manual execution or an interval. Scheduled jobs run only while the local server is running.",
      "Open Runs to inspect each checkpoint. Resume a failed run to retry unfinished steps without repeating completed steps. Successful completed steps are preserved after a server restart.",
      "Host-local webhook URLs can trigger a workflow. They are not publicly exposed inbound endpoints. Keep their keys private.",
    ],
  },
  {
    title: "Deliver to your own GitHub repository",
    tag: "DELIVERY",
    target: "studio",
    steps: [
      "Install GitHub CLI and run gh auth login on the host computer. Atelier uses that installation’s account; it has no shared developer credential.",
      "Open a project and save your edits. Select Send to GitHub and review the files.",
      "Enter owner/repository. You can choose an existing repository with write access or explicitly create one under the connected account. New repositories default to private.",
      "Delivery creates a new branch and pull request. Existing unrelated files are preserved; matching paths are proposed changes. Default branches are never overwritten or automatically merged.",
      "Review the pull request and run its checks before merging. Possible credentials and unsafe file paths block exports. The scanner is a safeguard, not a guarantee—review the contents yourself.",
    ],
  },
  {
    title: "Connect a model or an API",
    tag: "CONNECTIONS",
    target: "connections",
    steps: [
      "Run Ollama locally and install a model appropriate for your computer. Select that model in Connections. Atelier does not automatically download models.",
      "Local AI requests use a 4,096-token context, a small batch, and unload the model after each request. Quality and memory needs depend on the model.",
      "For an API, save its base URL and optionally paste an OpenAPI JSON specification to list operations.",
      "Use the request console to execute a request. Private and loopback destinations are blocked; write methods require explicit approval in the console.",
      "Bearer credentials are referenced by ATELIER_SECRET_* environment variables on the host. Credentials are never embedded into exported projects.",
    ],
  },
  {
    title: "Build an app from records",
    tag: "BUILD STUDIO",
    target: "studio",
    steps: [
      "Choose Build a data app in Build Studio and paste a JSON array of records. Use up to 5,000 records and 24 fields.",
      "The generated project includes a searchable table, record editing form, counts, and JSON export.",
      "The app stores edits in browser localStorage when it is available. It is not a shared server database. Edited values are saved as text.",
      "Initial records are included in the exported source. Review the data before publishing it.",
      "Save a checkpoint, inspect the preview, run project checks, and download or deliver the source.",
    ],
  },
  {
    title: "Refine a page with visual edits",
    tag: "BUILD STUDIO",
    target: "studio",
    steps: [
      "Open a project and enable Visual edit above its preview.",
      "Click a visible element. Its selector and tag appear in the editing strip. You can change leaf text, text color, and fill color.",
      "Choose Apply to update index.html. Save a checkpoint to persist the edit.",
      "Elements created by JavaScript may not exist in the source HTML. Edit their generating code instead.",
      "Check project finds syntax errors, missing relative files, missing titles or viewport tags, and some basic accessible-name issues. It is not a comprehensive audit.",
    ],
  },
  {
    title: "Privacy, permissions, and current limits",
    tag: "IMPORTANT",
    target: "connections",
    steps: [
      "This release is a local, single-operator application. It has no multi-user authentication or team permission model. Do not expose its server directly to the internet.",
      "Uploaded files, tool results, prompts, projects, and run history are stored in the local data directory. It is excluded from Git. Protect the host and backups.",
      "Website inspections and API calls contact the URL you supply. Website previews may load remote images, fonts, and styles. Local AI uses your local Ollama service.",
      "PDF extraction reads a text layer; scanned image-only PDFs need a separate OCR tool. Schema inference describes a sample and is not a complete data contract.",
      "Arbitrary server code execution, automatic browser recording, cloud deployment, and model evaluation are not included in this release. Edit code in Build Studio and deploy exported projects using your preferred host.",
    ],
  },
];
function Button({ children, icon: Icon, secondary = false, ...props }) {
  return (
    <button className={secondary ? "button secondary" : "button"} {...props}>
      {Icon && <Icon size={15} />} {children}
    </button>
  );
}
function Badge({ children, tone = "" }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
function Empty({ icon: Icon = Layers3, title, children, action }) {
  return (
    <div className="empty">
      <div className="empty-symbol">
        <Icon size={26} />
      </div>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
function Field({ label, children, hint }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
function App() {
  const [page, setPage] = useState("overview"),
    [data, setData] = useState({
      projects: [],
      workflows: [],
      runs: [],
      connections: [],
      activity: [],
      settings: {},
    }),
    [error, setError] = useState(""),
    [toast, setToast] = useState(""),
    [busy, setBusy] = useState(""),
    [tool, setTool] = useState(null),
    [project, setProject] = useState(null),
    [help, setHelp] = useState(""),
    [menu, setMenu] = useState(false);
  const refresh = useCallback(async () => {
    try {
      setData(await api("/state"));
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    refresh();
    const i = setInterval(refresh, 4000);
    return () => clearInterval(i);
  }, [refresh]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  const action = async (label, fn) => {
    setBusy(label);
    setError("");
    try {
      return await fn();
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setBusy("");
      await refresh();
    }
  };
  const go = (p) => {
    setPage(p);
    setMenu(false);
    setError("");
  };
  const openProject = async (p) => {
    setProject(await api(`/projects/${p.id}`));
    go("studio");
  };
  const openTool = (t) => {
    setTool(t);
    go("workbench");
  };
  return (
    <div className={`app ${menu ? "nav-open" : ""}`}>
      <aside className="sidebar">
        <a
          className="wordmark"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            go("overview");
          }}
        >
          <span className="brand-mark">a</span> atelier
          <span className="wordmark-dot">.</span>
        </a>
        <div className="workspace-label">
          <span className="workspace-avatar">W</span>
          <div>
            Personal workspace<small>LOCAL INSTALLATION</small>
          </div>
          <ChevronDown size={14} />
        </div>
        <p className="nav-caption">YOUR WORKSPACE</p>
        <nav>
          {NAV.map(([id, title, Icon]) => (
            <button
              key={id}
              className={page === id ? "active" : ""}
              onClick={() => go(id)}
            >
              <Icon size={18} />
              {title}
              {id === "runs" &&
                data.runs.some((r) => r.status === "running") && (
                  <span className="nav-live" />
                )}
              {page === id && <ChevronRight size={13} />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-note">
            <ShieldCheck size={17} />
            <div>
              Your workspace. Your control.
              <small>Files stay on this host.</small>
            </div>
          </div>
          <button
            className={page === "help" ? "active" : ""}
            onClick={() => go("help")}
          >
            <BookOpen size={18} />
            Help & tutorials
            <ArrowUpRight size={13} />
          </button>
          <span className="edition">
            ATELIER / COMMUNITY EDITION <b>0.1</b>
          </span>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div>
            <button
              className="menu-button"
              aria-label="Toggle navigation"
              onClick={() => setMenu(!menu)}
            >
              <Layers3 size={20} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={12} />
            <b>
              {page === "help"
                ? "Help & tutorials"
                : NAV.find((n) => n[0] === page)?.[1]}
            </b>
          </div>
          <div>
            <span className="local-indicator">
              <i />
              Local workspace
            </span>
            <button className="help-button" onClick={() => go("help")}>
              <BookOpen size={16} />
              <span>Quick guide</span>
            </button>
            <span className="avatar">W</span>
          </div>
        </header>
        <div className="page-wrap">
          {error && (
            <div className="error" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
              <button onClick={() => setError("")} aria-label="Dismiss error">
                <X size={16} />
              </button>
            </div>
          )}
          {page === "overview" && (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">THE OPERATIONS WORKBENCH</p>
                  <h1>Good work starts here.</h1>
                  <p>From scattered inputs to something finished.</p>
                </div>
                <Button
                  icon={Plus}
                  onClick={() => {
                    setProject(null);
                    go("studio");
                  }}
                >
                  New project
                </Button>
              </div>
              <section className="hero">
                <div className="hero-copy">
                  <span className="hero-kicker">
                    <span /> ONE WORKSPACE. MANY POSSIBILITIES.
                  </span>
                  <h2>
                    Bring the pieces.
                    <br />
                    <em>Compose the outcome.</em>
                  </h2>
                  <p>
                    Transform data, rebuild interfaces, connect services,
                    <br className="desktop" /> and turn a useful process into
                    repeatable work.
                  </p>
                  <button onClick={() => go("studio")}>
                    Enter Build Studio <ArrowRight size={17} />
                  </button>
                </div>
                <div className="hero-art" aria-hidden="true">
                  <div className="art-ring ring-one" />
                  <div className="art-ring ring-two" />
                  <div className="art-card card-back">
                    <Braces size={26} />
                    <span>INFORMATION</span>
                    <i />
                    <i />
                  </div>
                  <div className="art-card card-middle">
                    <Workflow size={26} />
                    <span>COMPOSITION</span>
                    <div className="mini-flow">
                      <b />
                      <b />
                      <b />
                    </div>
                  </div>
                  <div className="art-card card-front">
                    <Check size={28} />
                    <span>SOMETHING FINISHED</span>
                    <div className="art-progress" />
                  </div>
                  <span className="art-caption">
                    INPUT → INTENTION → OUTPUT
                  </span>
                </div>
              </section>
              <section className="stats-row">
                {[
                  [data.projects.length, "Projects in your workspace", Layers3],
                  [data.workflows.length, "Reusable automations", Workflow],
                  [
                    data.runs.filter((r) => r.status === "completed").length,
                    "Completed runs",
                    CheckCircle2,
                  ],
                  [data.connections.length, "Saved API connections", Plug],
                ].map(([n, l, Icon]) => (
                  <div key={l}>
                    <Icon size={18} />
                    <strong>{String(n).padStart(2, "0")}</strong>
                    <span>{l}</span>
                  </div>
                ))}
              </section>
              <Section
                title="Make your next move"
                subtitle="Purposeful tools. Real outputs."
              />
              <div className="launch-grid">
                {[
                  {
                    title: "Shape an idea into an app",
                    desc: "Inspect a website, edit its source, and deliver a working project.",
                    icon: Layers3,
                    color: "lilac",
                    to: "studio",
                  },
                  {
                    title: "Make the data make sense",
                    desc: "Clean, compare, reconcile, and extract what matters.",
                    icon: Braces,
                    color: "peach",
                    to: "workbench",
                  },
                  {
                    title: "Make good work repeatable",
                    desc: "Compose steps, schedule runs, and inspect every result.",
                    icon: Workflow,
                    color: "sage",
                    to: "automations",
                  },
                ].map((c) => (
                  <button
                    className="launch-card"
                    onClick={() => go(c.to)}
                    key={c.title}
                  >
                    <span className={`tile-icon ${c.color}`}>
                      <c.icon size={22} />
                    </span>
                    <ArrowUpRight className="card-arrow" size={18} />
                    <h3>{c.title}</h3>
                    <p>{c.desc}</p>
                  </button>
                ))}
              </div>
              <Section
                title="Recent work"
                subtitle="Your latest changes, in one place."
                action={
                  <button className="text-button" onClick={() => go("runs")}>
                    View activity <ArrowRight size={14} />
                  </button>
                }
              />
              {data.activity.length ? (
                <div className="activity-list">
                  {data.activity.slice(0, 5).map((a) => (
                    <div key={a.id}>
                      <span className="activity-icon">
                        <Activity size={15} />
                      </span>
                      <b>{a.label}</b>
                      <Badge tone={a.result === "success" ? "success" : ""}>
                        {a.result}
                      </Badge>
                      <time>{fmt(a.createdAt)}</time>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="quiet-empty">
                  <span className="small-orbit">↗</span>Your first finished
                  task will appear here.
                  <button onClick={() => go("help")}>
                    Take the quick tour <ArrowRight size={14} />
                  </button>
                </div>
              )}
            </>
          )}
          {page === "workbench" && (
            <Workbench
              selected={tool}
              setSelected={setTool}
              action={action}
              busy={busy}
              notify={setToast}
              help={() => {
                setHelp("CSV");
                go("help");
              }}
            />
          )}
          {page === "studio" && (
            <Studio
              data={data}
              project={project}
              setProject={setProject}
              openProject={openProject}
              action={action}
              busy={busy}
              notify={setToast}
              help={() => {
                setHelp("project");
                go("help");
              }}
            />
          )}
          {page === "connections" && (
            <Connections
              data={data}
              action={action}
              busy={busy}
              notify={setToast}
            />
          )}
          {page === "automations" && (
            <Automations
              data={data}
              action={action}
              busy={busy}
              notify={setToast}
              showRuns={() => go("runs")}
            />
          )}
          {page === "runs" && <Runs data={data} action={action} />}
          {page === "help" && <Help query={help} setQuery={setHelp} go={go} />}
          <footer className="page-footer">
            <span>ATELIER — WORK, COMPOSED.</span>
            <span>Local-first. Open by design.</span>
            <button onClick={() => go("help")}>
              Documentation <ArrowUpRight size={12} />
            </button>
          </footer>
        </div>
      </div>
      {busy && (
        <div className="working" role="status">
          <Loader2 className="spin" size={16} />
          {busy}
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} />
          {toast}
        </div>
      )}
    </div>
  );
}
function Section({ title, subtitle, action }) {
  return (
    <div className="section-heading">
      <div>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
function Workbench({ selected, setSelected, action, busy, notify, help }) {
  const [input, setInput] = useState(""),
    [right, setRight] = useState(""),
    [key, setKey] = useState(""),
    [mode, setMode] = useState("format-json"),
    [result, setResult] = useState(null),
    [pdf, setPdf] = useState(null),
    [search, setSearch] = useState("");
  const choose = (t) => {
    setSelected(t);
    setResult(null);
    setInput("");
    setRight("");
    setPdf(null);
    setMode(t.mode || "format-json");
  };
  const upload = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 8_000_000) {
      notify("Choose a file below 8 MB.");
      return;
    }
    if (selected.id === "extract" && f.type === "application/pdf") {
      const bytes = new Uint8Array(await f.arrayBuffer());
      let binary = "";
      for (const b of bytes) binary += String.fromCharCode(b);
      setPdf(btoa(binary));
      setInput(`PDF selected: ${f.name}`);
    } else {
      setPdf(null);
      setInput(await f.text());
    }
  };
  const run = () =>
    action(`Running ${selected.title.toLowerCase()}…`, async () => {
      const out = await api(`/tools/${selected.id}`, {
        input,
        left: input,
        right,
        key,
        mode: selected.mode === "clean-csv" ? "clean-csv" : mode,
        ...(pdf ? { pdf } : {}),
      });
      setResult(out);
    });
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">THE EVERYDAY, ELEVATED</p>
          <h1>
            Workbench<span>.</span>
          </h1>
          <p>Small tools that carry their weight.</p>
        </div>
        <button className="help-button bordered" onClick={help}>
          <BookOpen size={16} />
          How it works
        </button>
      </div>
      {!selected ? (
        <>
          <div className="toolbar">
            <div className="search">
              <Search size={16} />
              <input
                placeholder="Find a tool…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Badge>{TOOLS.length} WORKING TOOLS</Badge>
          </div>
          <div className="tool-grid">
            {TOOLS.filter((t) =>
              (t.title + t.description + t.category)
                .toLowerCase()
                .includes(search.toLowerCase()),
            ).map((t) => (
              <button
                className="tool-card"
                onClick={() => choose(t)}
                key={t.title}
              >
                <span className={`tile-icon ${t.color}`}>
                  <t.icon size={23} />
                </span>
                <span className="tool-category">{t.category}</span>
                <h3>{t.title}</h3>
                <p>{t.description}</p>
                <span className="tool-open">
                  Open tool <ArrowUpRight size={15} />
                </span>
              </button>
            ))}
          </div>
          <div className="info-strip">
            <ShieldCheck size={18} />
            <span>
              Deterministic tools run on this host. Only “Ask your local model”
              uses AI.
            </span>
          </div>
        </>
      ) : (
        <>
          <button className="back-link" onClick={() => setSelected(null)}>
            ← All tools
          </button>
          <div className="tool-workspace">
            <div className="input-panel">
              <Section title={selected.title} subtitle={selected.description} />
              {selected.id === "transform" && selected.mode !== "clean-csv" && (
                <Field label="Operation">
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                  >
                    <option value="format-json">Validate & format JSON</option>
                    <option value="json-to-csv">JSON records → CSV</option>
                  </select>
                </Field>
              )}
              <div className="input-label">
                <span>
                  {["reconcile", "compare"].includes(selected.id)
                    ? "SOURCE A"
                    : "INPUT"}
                </span>
                <label className="upload-link">
                  <Upload size={13} />
                  Upload {selected.id === "extract" ? "PDF / text" : "file"}
                  <input
                    type="file"
                    onChange={upload}
                    accept={
                      selected.id === "extract"
                        ? ".pdf,.txt,.md"
                        : ".csv,.json,.txt,.md"
                    }
                  />
                </label>
              </div>
              <textarea
                className="code-input"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  setPdf(null);
                }}
                placeholder={
                  selected.id === "reconcile"
                    ? "record_id,name,status\n1,Example,active"
                    : selected.id === "ai"
                      ? "Describe the task and include the information to analyze…"
                      : "Paste your source here…"
                }
              />
              {["reconcile", "compare"].includes(selected.id) && (
                <>
                  <div className="input-label">
                    <span>SOURCE B</span>
                  </div>
                  <textarea
                    className="code-input short"
                    value={right}
                    onChange={(e) => setRight(e.target.value)}
                    placeholder="Paste the second source…"
                  />
                </>
              )}
              {selected.id === "reconcile" && (
                <Field
                  label="Unique match key"
                  hint="Exact header name. Duplicate or blank keys will stop matching."
                >
                  <input
                    value={key}
                    onChange={(e) => setKey(e.target.value)}
                    placeholder="record_id"
                  />
                </Field>
              )}
              <Button icon={Play} disabled={!input || !!busy} onClick={run}>
                Run tool
              </Button>
            </div>
            <div className="output-panel">
              <div className="panel-bar">
                <span>OUTPUT</span>
                {result && (
                  <div>
                    <button
                      onClick={() => {
                        navigator.clipboard
                          .writeText(result.text)
                          .then(() => notify("Output copied."))
                          .catch(() =>
                            notify(
                              "Clipboard unavailable; select and copy the output.",
                            ),
                          );
                      }}
                      aria-label="Copy output"
                    >
                      <Copy size={15} />
                    </button>
                    <a
                      href={`/api/artifacts/${result.id}`}
                      aria-label="Download output"
                    >
                      <Download size={16} />
                    </a>
                  </div>
                )}
              </div>
              {result ? (
                <>
                  <div className="result-summary">
                    <CheckCircle2 size={17} />
                    {result.summary}
                  </div>
                  <pre>{result.text}</pre>
                </>
              ) : (
                <Empty icon={Braces} title="Clarity, on the other side.">
                  Run the tool to inspect and download the result.
                </Empty>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
function previewDocument(files) {
  let html =
    files["index.html"] ||
    "<h1>Add an index.html file to preview this project.</h1>";
  html = html.replace(
    /<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi,
    (all, name) =>
      files[name] !== undefined
        ? `<style>${files[name].replace(/<\/style/gi, "<\\/style")}</style>`
        : all,
  );
  html = html.replace(
    /<script\b[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi,
    (all, name) =>
      files[name] !== undefined
        ? `<script>${files[name].replace(/<\/script/gi, "<\\/script")}</script>`
        : "",
  );
  const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https:; img-src https: data:; font-src https: data:; connect-src 'none'; form-action 'none'; base-uri 'none'">`;
  return html.includes("<head>")
    ? html.replace("<head>", "<head>" + policy)
    : policy + html;
}
function Studio({
  data,
  project,
  setProject,
  openProject,
  action,
  busy,
  notify,
  help,
}) {
  const [tab, setTab] = useState("projects"),
    [name, setName] = useState(""),
    [url, setUrl] = useState(""),
    [prompt, setPrompt] = useState(""),
    [files, setFiles] = useState({}),
    [active, setActive] = useState("index.html"),
    [view, setView] = useState("split"),
    [github, setGithub] = useState(false),
    [repo, setRepo] = useState(""),
    [newRepo, setNewRepo] = useState(false),
    [publicRepo, setPublicRepo] = useState(false),
    [approve, setApprove] = useState(false),
    [delivery, setDelivery] = useState(null),
    [history, setHistory] = useState(false),
    [newFile, setNewFile] = useState(""),
    [review, setReview] = useState(null),
    [visual, setVisual] = useState(false),
    [selection, setSelection] = useState(null),
    [visualText, setVisualText] = useState(""),
    [visualColor, setVisualColor] = useState("#432b4d"),
    [visualBackground, setVisualBackground] = useState("#fffefa"),
    [health, setHealth] = useState(null);
  const previewRef = useRef(null);
  useEffect(() => {
    setFiles(project?.files || {});
    setActive("index.html");
    setDelivery(null);
    setGithub(false);
    setApprove(false);
  }, [project]);
  useEffect(() => {
    setReview(null);
    setApprove(false);
  }, [repo, newRepo, publicRepo, project]);
  useEffect(() => {
    const receive = (e) => {
      if (
        e.source === previewRef.current?.contentWindow &&
        e.data?.kind === "atelier-element" &&
        typeof e.data.selector === "string"
      ) {
        setSelection(e.data);
        setVisualText(e.data.text || "");
      }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);
  const changed =
    JSON.stringify(files) !== JSON.stringify(project?.files || {});
  const save = async () => {
    const p = await api(`/projects/${project.id}`, { files }, "PUT");
    setProject(p);
    notify("Checkpoint saved.");
    return p;
  };
  const create = () =>
    action("Creating project…", async () => {
      const p = await api("/projects", { name: name || "Untitled project" });
      setProject(p);
      setTab("projects");
    });
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">FROM REFERENCE TO REALITY</p>
          <h1>
            Build Studio<span>.</span>
          </h1>
          <p>Inspect. Shape. Preview. Deliver.</p>
        </div>
        <button className="help-button bordered" onClick={help}>
          <BookOpen size={16} />
          Studio guide
        </button>
      </div>
      {!project ? (
        <>
          <div className="segmented">
            {["projects", "reconstruct", "generate", "data"].map((t) => (
              <button
                key={t}
                className={tab === t ? "active" : ""}
                onClick={() => setTab(t)}
              >
                {t === "projects"
                  ? "Your projects"
                  : t === "reconstruct"
                    ? "Reconstruct a website"
                    : t === "data"
                      ? "Build a data app"
                      : "Generate with local AI"}
              </button>
            ))}
          </div>
          {tab === "projects" ? (
            <>
              <div className="create-row">
                <input
                  aria-label="Project name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Name your next project…"
                />
                <Button icon={Plus} onClick={create} disabled={!!busy}>
                  Create project
                </Button>
              </div>
              {data.projects.length ? (
                <div className="project-grid">
                  {data.projects.map((p, i) => (
                    <button
                      className="project-card"
                      onClick={() => openProject(p)}
                      key={p.id}
                    >
                      <div className={`project-cover cover-${i % 3}`}>
                        <span>{p.name.slice(0, 1).toUpperCase()}</span>
                        <div className="cover-lines">
                          <i />
                          <i />
                          <i />
                        </div>
                        <ArrowUpRight size={20} />
                      </div>
                      <div className="project-info">
                        <h3>{p.name}</h3>
                        <p>
                          {Object.keys(p.files).length} files · {p.versions}{" "}
                          checkpoints
                        </p>
                        <time>Edited {fmt(p.updatedAt)}</time>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <Empty title="Your next project belongs here.">
                  Start with a working blank project, reconstruct a public page,
                  or generate an app using your local model.
                </Empty>
              )}
            </>
          ) : tab === "reconstruct" ? (
            <div className="feature-panel">
              <div className="feature-art lilac">
                <Globe size={48} />
                <span>OBSERVE → RECONSTRUCT → REFINE</span>
              </div>
              <div>
                <Badge>PUBLIC INTERFACE INSPECTION</Badge>
                <h2>
                  A reference.
                  <br />A new starting point.
                </h2>
                <p>
                  Extract visible markup, headings, navigation, colors, and
                  styles into an editable project. Original private code and
                  backend behavior remain unknown.
                </p>
                <Field label="Public website URL">
                  <input
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://example.com"
                  />
                </Field>
                <p className="fine-print">
                  Use public pages you are authorized to inspect. Review asset
                  and design rights before publishing a recreation.
                </p>
                <Button
                  icon={Globe}
                  disabled={!url || !!busy}
                  onClick={() =>
                    action("Inspecting the public page…", async () =>
                      setProject(await api("/inspect", { url })),
                    )
                  }
                >
                  Inspect & create project
                </Button>
              </div>
            </div>
          ) : tab === "data" ? (
            <DataBuilder action={action} busy={busy} setProject={setProject} />
          ) : (
            <div className="feature-panel">
              <div className="feature-art peach">
                <Sparkles size={48} />
                <span>INTENTION → SOURCE CODE</span>
              </div>
              <div>
                <Badge>YOUR LOCAL MODEL</Badge>
                <h2>
                  Give the idea
                  <br />
                  somewhere to start.
                </h2>
                <p>
                  Generate editable static HTML, CSS, and JavaScript using the
                  model selected in Connections. Model quality varies; inspect
                  and test the result.
                </p>
                <Field label="What should the app do?">
                  <textarea
                    rows={5}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="A recipe organizer with search, categories, and local saving…"
                  />
                </Field>
                <Button
                  icon={Sparkles}
                  disabled={!prompt || !!busy}
                  onClick={() =>
                    action(
                      "Generating a project with the local model…",
                      async () =>
                        setProject(await api("/generate", { prompt })),
                    )
                  }
                >
                  Generate project
                </Button>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="project-toolbar">
            <div>
              <button
                className="back-link"
                onClick={() => {
                  if (
                    !changed ||
                    confirm("Discard unsaved edits and return to projects?")
                  )
                    setProject(null);
                }}
              >
                ← Projects
              </button>
              <h3>{project.name}</h3>
              {changed && <Badge tone="warning">UNSAVED</Badge>}
            </div>
            <div>
              <button
                className="icon-text"
                onClick={() => setHistory(!history)}
              >
                <Clock size={15} />
                Checkpoints
              </button>
              <Button
                secondary
                icon={Save}
                disabled={!changed || !!busy}
                onClick={() => action("Saving checkpoint…", save)}
              >
                Save
              </Button>
              <a
                className={`button secondary ${changed ? "disabled-link" : ""}`}
                href={changed ? undefined : `/api/projects/${project.id}/zip`}
                onClick={(e) => {
                  if (changed) {
                    e.preventDefault();
                    notify("Save your changes before downloading.");
                  }
                }}
              >
                <Download size={15} />
                ZIP
              </a>
              <Button
                icon={GitBranch}
                onClick={() => {
                  if (changed) {
                    notify("Save your changes before delivery.");
                    return;
                  }
                  setGithub(true);
                }}
              >
                Send to GitHub
              </Button>
            </div>
          </div>
          {project.inspection && (
            <details className="inspection">
              <summary>
                <Globe size={15} />
                Inspection findings · {project.inspection.headings.length}{" "}
                headings · {project.inspection.links.length} navigation links
                <span>Observed public markup</span>
              </summary>
              <div>
                <p>{project.inspection.limitations.join(" ")}</p>
                <div className="swatches">
                  {project.inspection.colors.map((c) => (
                    <span key={c}>
                      <i style={{ background: c }} />
                      {c}
                    </span>
                  ))}
                </div>
                <p>
                  {project.inspection.fonts.join(" · ") ||
                    "No font-family declarations extracted."}
                </p>
                <div className="findings-grid">
                  <pre>
                    {project.inspection.headings
                      .map((h) => `${h.level}: ${h.text}`)
                      .join("\n")}
                  </pre>
                  <pre>
                    {project.inspection.links
                      .slice(0, 12)
                      .map((l) => `${l.text} → ${l.href}`)
                      .join("\n")}
                  </pre>
                </div>
              </div>
            </details>
          )}
          {history && (
            <div className="checkpoint-list">
              <b>Saved checkpoints</b>
              {project.versions?.length ? (
                project.versions.map((v) => (
                  <div key={v.id}>
                    <span>{fmt(v.createdAt)}</span>
                    <button
                      onClick={() =>
                        action("Restoring checkpoint…", async () => {
                          setProject(
                            await api(`/projects/${project.id}/restore`, {
                              version: v.id,
                            }),
                          );
                          notify("Checkpoint restored.");
                        })
                      }
                    >
                      <RotateCcw size={13} />
                      Restore
                    </button>
                  </div>
                ))
              ) : (
                <p>Save a change to create your first checkpoint.</p>
              )}
            </div>
          )}
          <div className="studio-tools">
            <button
              className={visual ? "selected" : ""}
              onClick={() => {
                setVisual(!visual);
                setSelection(null);
              }}
            >
              <MousePointer2 size={15} />
              Visual edit
            </button>
            <button
              onClick={() =>
                action("Checking project health…", async () =>
                  setHealth(
                    await api(`/projects/${project.id}/health`, { files }),
                  ),
                )
              }
            >
              <ShieldCheck size={15} />
              Check project
            </button>
            <span>Edits stay local until you deliver.</span>
          </div>
          {visual && (
            <div className="visual-panel">
              <MousePointer2 size={19} />
              <div>
                <b>
                  {selection
                    ? `Selected: ${selection.tag}`
                    : "Select an element in the preview"}
                </b>
                <p>
                  {selection
                    ? selection.selector
                    : "Click an element to edit leaf text and colors. Script-created elements may require code edits."}
                </p>
              </div>
              {selection && (
                <>
                  <input
                    aria-label="Selected element text"
                    value={visualText}
                    disabled={!selection.leaf}
                    onChange={(e) => setVisualText(e.target.value)}
                  />
                  <label>
                    Text
                    <input
                      type="color"
                      value={visualColor}
                      onChange={(e) => setVisualColor(e.target.value)}
                    />
                  </label>
                  <label>
                    Fill
                    <input
                      type="color"
                      value={visualBackground}
                      onChange={(e) => setVisualBackground(e.target.value)}
                    />
                  </label>
                  <Button
                    secondary
                    onClick={() => {
                      const doc = new DOMParser().parseFromString(
                        files["index.html"],
                        "text/html",
                      );
                      const element = doc.querySelector(selection.selector);
                      if (!element) {
                        notify(
                          "This element was created by a script. Edit its source code instead.",
                        );
                        return;
                      }
                      if (selection.leaf) element.textContent = visualText;
                      element.style.color = visualColor;
                      element.style.backgroundColor = visualBackground;
                      setFiles({
                        ...files,
                        "index.html":
                          "<!doctype html>\n" + doc.documentElement.outerHTML,
                      });
                      notify(
                        "Visual change applied. Save a checkpoint to keep it.",
                      );
                    }}
                  >
                    Apply
                  </Button>
                </>
              )}
            </div>
          )}
          {health && (
            <div className="health-panel">
              <div>
                <ShieldCheck size={17} />
                <b>{health.checkedFiles} files checked</b>
                <span>{health.summary}</span>
                <button
                  onClick={() => setHealth(null)}
                  aria-label="Close health results"
                >
                  <X size={15} />
                </button>
              </div>
              {health.findings.map((f, i) => (
                <p key={i}>
                  <Badge tone={f.severity === "error" ? "warning" : ""}>
                    {f.severity}
                  </Badge>
                  <code>{f.file}</code>
                  {f.message}
                </p>
              ))}
            </div>
          )}
          <div className="editor-shell">
            <aside className="file-tree">
              <span className="panel-caption">PROJECT FILES</span>
              {Object.keys(files).map((f) => (
                <button
                  className={active === f ? "active" : ""}
                  key={f}
                  onClick={() => setActive(f)}
                >
                  <FileCode2 size={14} />
                  {f}
                </button>
              ))}
              <div className="add-file">
                <input
                  aria-label="New file path"
                  placeholder="new-file.js"
                  value={newFile}
                  onChange={(e) => setNewFile(e.target.value)}
                />
                <button
                  aria-label="Add file"
                  onClick={() => {
                    if (!newFile || files[newFile] !== undefined) return;
                    setFiles({ ...files, [newFile]: "" });
                    setActive(newFile);
                    setNewFile("");
                  }}
                >
                  <Plus size={15} />
                </button>
              </div>
            </aside>
            <div className="editor-main">
              <div className="editor-bar">
                <span>
                  <Code2 size={14} />
                  {active}
                </span>
                <div className="view-toggle">
                  {["split", "code", "preview"].map((v) => (
                    <button
                      className={view === v ? "active" : ""}
                      onClick={() => setView(v)}
                      key={v}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>
              <div className={`editor-content ${view}`}>
                {view !== "preview" && (
                  <textarea
                    aria-label={`${active} source code`}
                    className="source-editor"
                    spellCheck={false}
                    value={files[active] || ""}
                    onChange={(e) =>
                      setFiles({ ...files, [active]: e.target.value })
                    }
                  />
                )}
                {view !== "code" && (
                  <ProjectPreview
                    files={files}
                    visual={visual}
                    frameRef={previewRef}
                  />
                )}
              </div>
              <div className="editor-status">
                <ShieldCheck size={12} />
                Isolated preview · network APIs and form submissions blocked
                <span>{Object.keys(files).length} files</span>
              </div>
            </div>
          </div>
          {github && (
            <div className="modal-backdrop">
              <div className="dialog">
                <button
                  className="dialog-close"
                  onClick={() => setGithub(false)}
                  aria-label="Close delivery"
                >
                  <X size={20} />
                </button>
                <span className="tile-icon lilac">
                  <GitBranch size={24} />
                </span>
                <h2>
                  From your workspace.
                  <br />
                  To your repository.
                </h2>
                <p>
                  Delivery creates a branch and pull request using the GitHub
                  account connected on this host. Review every file before
                  publishing.
                </p>
                <Field label="Destination">
                  <input
                    value={repo}
                    onChange={(e) => {
                      setRepo(e.target.value);
                      setApprove(false);
                    }}
                    placeholder="owner/repository"
                  />
                </Field>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={newRepo}
                    onChange={(e) => setNewRepo(e.target.checked)}
                  />
                  Create a new repository
                </label>
                {newRepo && (
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={publicRepo}
                      onChange={(e) => setPublicRepo(e.target.checked)}
                    />
                    Make the new repository public (default: private)
                  </label>
                )}
                <div className="delivery-files">
                  {Object.entries(project.files).map(([f, v]) => (
                    <div key={f}>
                      <FileCode2 size={14} />
                      <span>{f}</span>
                      <small>{v.length.toLocaleString()} characters</small>
                    </div>
                  ))}
                </div>
                <p className="fine-print">
                  Matching paths in an existing repository become proposed
                  changes. Unrelated files are preserved. Nothing is
                  automatically merged.
                </p>
                <>
                  {!newRepo && (
                    <>
                      <Button
                        secondary
                        disabled={!repo || !!busy}
                        onClick={() =>
                          action(
                            "Comparing against the destination repository…",
                            async () =>
                              setReview(
                                await api(
                                  `/projects/${project.id}/github-preview`,
                                  { repository: repo },
                                ),
                              ),
                          )
                        }
                      >
                        Review repository diff
                      </Button>
                      {review && (
                        <div className="delivery-diff">
                          {review.changes.map((c) => (
                            <details key={c.name}>
                              <summary>
                                {c.status} · {c.name}
                              </summary>
                              <pre>{c.diff}</pre>
                            </details>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                  <label className="check-row">
                    <input
                      type="checkbox"
                      disabled={!newRepo && !review}
                      checked={approve}
                      onChange={(e) => setApprove(e.target.checked)}
                    />
                    I reviewed these files and approve delivery to this
                    destination.
                  </label>
                </>
                <Button
                  icon={GitBranch}
                  disabled={!approve || !repo || !!busy}
                  onClick={() =>
                    action(
                      "Delivering to your GitHub repository…",
                      async () => {
                        const out = await api(
                          `/projects/${project.id}/github`,
                          {
                            repository: repo,
                            newRepository: newRepo,
                            visibility: publicRepo ? "public" : "private",
                            baseSha: review?.baseSha,
                            confirm: true,
                          },
                        );
                        setDelivery(out);
                        notify("Pull request created.");
                      },
                    )
                  }
                >
                  Create delivery pull request
                </Button>
                {delivery && (
                  <a
                    className="success-link"
                    href={delivery.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open your pull request <ExternalLink size={15} />
                  </a>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
function Connections({ data, action, busy, notify }) {
  const [status, setStatus] = useState(null),
    [model, setModel] = useState(data.settings.model || ""),
    [name, setName] = useState(""),
    [base, setBase] = useState(""),
    [spec, setSpec] = useState(""),
    [url, setUrl] = useState(""),
    [method, setMethod] = useState("GET"),
    [body, setBody] = useState(""),
    [secret, setSecret] = useState(""),
    [approval, setApproval] = useState(false),
    [result, setResult] = useState(null);
  useEffect(() => {
    api("/connections/status")
      .then(setStatus)
      .catch(() => {});
  }, []);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">THE RIGHT TOOLS, WITHIN REACH</p>
          <h1>
            Connections<span>.</span>
          </h1>
          <p>Use your accounts, your models, and your services.</p>
        </div>
        <Button
          secondary
          icon={RotateCcw}
          onClick={() =>
            action("Checking connections…", async () =>
              setStatus(await api("/connections/status")),
            )
          }
        >
          Refresh status
        </Button>
      </div>
      <div className="connection-grid">
        <div className="connection-card">
          <span className="tile-icon lilac">
            <GitBranch size={24} />
          </span>
          <Badge tone={status?.github.connected ? "success" : ""}>
            {status?.github.connected ? "CONNECTED" : "NOT CONNECTED"}
          </Badge>
          <h3>GitHub</h3>
          <p>
            {status?.github.connected
              ? `Using the host account: ${status.github.login}`
              : "Publish source to your own repositories through GitHub CLI."}
          </p>
          <code>gh auth login</code>
          <small>
            Credentials remain in your host’s GitHub CLI credential store.
          </small>
        </div>
        <div className="connection-card">
          <span className="tile-icon sage">
            <Sparkles size={24} />
          </span>
          <Badge tone={status?.ollama.connected ? "success" : ""}>
            {status?.ollama.connected ? "AVAILABLE" : "NOT AVAILABLE"}
          </Badge>
          <h3>Local intelligence</h3>
          <p>Connect to Ollama on this computer. No automatic downloads.</p>
          <select
            aria-label="Installed local model"
            value={model}
            onChange={(e) => setModel(e.target.value)}
          >
            <option value="">Select an installed model</option>
            {status?.ollama.models.map((m) => (
              <option key={m.name} value={m.name}>
                {m.name} · {(m.size / 1e9).toFixed(1)} GB
              </option>
            ))}
          </select>
          <Button
            secondary
            disabled={!model || !!busy}
            onClick={() =>
              action("Saving model selection…", async () => {
                await api("/settings", { model }, "PUT");
                notify("Local model selected.");
              })
            }
          >
            Save model
          </Button>
          <small>
            Requests unload the model afterward. Choose one your hardware
            supports.
          </small>
        </div>
      </div>
      <Section
        title="API connections"
        subtitle="Save a base URL. Import operations from an OpenAPI JSON specification."
      />
      <div className="api-grid">
        <div className="surface padded">
          <Field label="Connection name">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Public product catalog"
            />
          </Field>
          <Field label="Base URL">
            <input
              value={base}
              onChange={(e) => setBase(e.target.value)}
              placeholder="https://api.example.com"
            />
          </Field>
          <Field label="OpenAPI JSON (optional)">
            <textarea
              className="code-input short"
              value={spec}
              onChange={(e) => setSpec(e.target.value)}
              placeholder='{"openapi":"3.0.0","paths":{…}}'
            />
          </Field>
          <Button
            icon={Plus}
            disabled={!base || !!busy}
            onClick={() =>
              action("Saving API connection…", async () => {
                await api("/connections", { name, url: base, openapi: spec });
                setName("");
                setBase("");
                setSpec("");
                notify("API connection saved.");
              })
            }
          >
            Save connection
          </Button>
        </div>
        <div className="surface padded">
          {data.connections.length ? (
            data.connections.map((c) => (
              <div className="saved-connection" key={c.id}>
                <h3>
                  <Plug size={17} />
                  {c.name}
                </h3>
                <p>{c.url}</p>
                {c.operations.length ? (
                  c.operations.map((op, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        setMethod(op.method);
                        setUrl(new URL(op.path, c.url).href);
                        setApproval(false);
                      }}
                    >
                      <Badge>{op.method}</Badge>
                      {op.path}
                      <ArrowUpRight size={13} />
                    </button>
                  ))
                ) : (
                  <button
                    className="text-button"
                    onClick={() => {
                      setUrl(c.url);
                      setMethod("GET");
                    }}
                  >
                    Use in request console <ArrowRight size={14} />
                  </button>
                )}
              </div>
            ))
          ) : (
            <Empty icon={Plug} title="Make a useful connection.">
              Saved API destinations and imported operations appear here.
            </Empty>
          )}
        </div>
      </div>
      <Section
        title="Request console"
        subtitle="Inspect a real response. Write requests need explicit approval."
      />
      <div className="surface padded">
        <div className="request-row">
          <select
            aria-label="Request method"
            value={method}
            onChange={(e) => {
              setMethod(e.target.value);
              setApproval(false);
            }}
          >
            {["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <input
            aria-label="Request URL"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setApproval(false);
            }}
            placeholder="https://api.example.com/items"
          />
        </div>
        {method !== "GET" && (
          <Field label="JSON body">
            <textarea
              className="code-input short"
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                setApproval(false);
              }}
            />
          </Field>
        )}
        <Field
          label="Bearer secret environment variable (optional)"
          hint="Set this on the server host. Paste the variable name here, not the credential."
        >
          <input
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder="ATELIER_SECRET_CATALOG"
          />
        </Field>
        {method !== "GET" && (
          <label className="check-row">
            <input
              type="checkbox"
              checked={approval}
              onChange={(e) => setApproval(e.target.checked)}
            />
            I approve this {method} request and its body for the specified
            destination.
          </label>
        )}
        <Button
          icon={Play}
          disabled={!url || !!busy || (method !== "GET" && !approval)}
          onClick={() =>
            action("Sending API request…", async () =>
              setResult(
                await api("/request", {
                  url,
                  method,
                  body,
                  secretName: secret,
                  confirm: approval,
                }),
              ),
            )
          }
        >
          Send request
        </Button>
        {result && (
          <div className="console-result">
            <Badge tone={result.status < 400 ? "success" : "warning"}>
              HTTP {result.status}
            </Badge>
            <a href={`/api/artifacts/${result.id}`}>Download response</a>
            <pre>{result.text}</pre>
          </div>
        )}
      </div>
    </>
  );
}
const STEP_LABELS = {
  "clean-csv": "Clean CSV",
  "format-json": "Format JSON",
  "json-to-csv": "JSON → CSV",
  inspect: "Inspect public URL",
  ai: "Local AI task",
  report: "Markdown report",
};
function Automations({ data, action, busy, notify, showRuns }) {
  const [editing, setEditing] = useState(false),
    [name, setName] = useState(""),
    [input, setInput] = useState(""),
    [steps, setSteps] = useState([{ type: "clean-csv" }, { type: "report" }]),
    [schedule, setSchedule] = useState("0"),
    [hook, setHook] = useState(null);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">GOOD WORK, ON REPEAT</p>
          <h1>
            Automations<span>.</span>
          </h1>
          <p>Composable steps. Checkpointed execution. Nothing hidden.</p>
        </div>
        <Button icon={Plus} onClick={() => setEditing(!editing)}>
          {editing ? "Close builder" : "Build a workflow"}
        </Button>
      </div>
      {editing && (
        <div className="workflow-builder">
          <div className="builder-title">
            <span className="tile-icon sage">
              <Workflow size={23} />
            </span>
            <div>
              <h3>Compose the process</h3>
              <p>Each step receives the previous step’s text output.</p>
            </div>
          </div>
          <div className="builder-grid">
            <div>
              <Field label="Workflow name">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Weekly catalog cleanup"
                />
              </Field>
              <Field
                label="Starting input"
                hint="This input is saved locally with the workflow."
              >
                <textarea
                  className="code-input"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Paste CSV, JSON, a URL, or text—matching your first step."
                />
              </Field>
              <Field label="Trigger">
                <select
                  value={schedule}
                  onChange={(e) => setSchedule(e.target.value)}
                >
                  <option value="0">Manual / host-local webhook</option>
                  <option value="5">Every five minutes</option>
                  <option value="60">Every hour</option>
                  <option value="1440">Every day</option>
                </select>
              </Field>
              <p className="fine-print">
                Scheduled runs require the Atelier server to be running.
              </p>
            </div>
            <div className="steps">
              {steps.map((s, i) => (
                <div className="step" key={i}>
                  <span className="step-number">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div>
                    <select
                      aria-label={`Step ${i + 1} type`}
                      value={s.type}
                      onChange={(e) =>
                        setSteps(
                          steps.map((v, j) =>
                            j === i ? { type: e.target.value } : v,
                          ),
                        )
                      }
                    >
                      {Object.entries(STEP_LABELS).map(([v, l]) => (
                        <option value={v} key={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                    {s.type === "ai" && (
                      <textarea
                        rows={2}
                        value={s.prompt || ""}
                        onChange={(e) =>
                          setSteps(
                            steps.map((v, j) =>
                              j === i ? { ...v, prompt: e.target.value } : v,
                            ),
                          )
                        }
                        placeholder="Instructions for this AI step…"
                      />
                    )}
                    <small>
                      {s.type === "report"
                        ? "Wrap input in a dated Markdown report."
                        : s.type === "inspect"
                          ? "Input must be one public URL."
                          : s.type === "ai"
                            ? "Requires a selected local model."
                            : "Input must match the selected format."}
                    </small>
                  </div>
                  <button
                    aria-label={`Remove step ${i + 1}`}
                    onClick={() => setSteps(steps.filter((_, j) => i !== j))}
                  >
                    <X size={14} />
                  </button>
                  {i > 0 && (
                    <button
                      aria-label={`Move step ${i + 1} up`}
                      onClick={() => {
                        const next = [...steps];
                        [next[i - 1], next[i]] = [next[i], next[i - 1]];
                        setSteps(next);
                      }}
                    >
                      ↑
                    </button>
                  )}
                </div>
              ))}
              <button
                className="add-step"
                onClick={() => setSteps([...steps, { type: "report" }])}
              >
                <Plus size={15} />
                Add a step
              </button>
              <Button
                icon={Save}
                disabled={!name || !input || !steps.length || !!busy}
                onClick={() =>
                  action("Saving workflow…", async () => {
                    await api("/workflows", {
                      name,
                      input,
                      steps,
                      scheduleMinutes: Number(schedule),
                    });
                    setEditing(false);
                    notify("Workflow saved. Run it when you are ready.");
                  })
                }
              >
                Save workflow
              </Button>
            </div>
          </div>
        </div>
      )}
      {data.workflows.length ? (
        <div className="workflow-list">
          {data.workflows.map((w) => (
            <div className="workflow-card" key={w.id}>
              <span className="tile-icon sage">
                <Workflow size={21} />
              </span>
              <div>
                <h3>{w.name}</h3>
                <p>{w.steps.map((s) => STEP_LABELS[s.type]).join(" → ")}</p>
                <small>
                  <Clock size={12} />
                  {w.paused
                    ? "Schedule paused"
                    : w.scheduleMinutes
                      ? `Every ${w.scheduleMinutes} minutes`
                      : "Manual trigger"}{" "}
                  · {w.steps.length} steps
                </small>
              </div>
              <div className="workflow-actions">
                <button
                  className="icon-text"
                  onClick={() =>
                    action("Preparing host-local webhook…", async () =>
                      setHook(await api(`/workflows/${w.id}/webhook-key`, {})),
                    )
                  }
                >
                  <Plug size={14} />
                  Webhook
                </button>
                {w.scheduleMinutes > 0 && (
                  <button
                    className="icon-text"
                    onClick={() =>
                      action("Updating schedule…", () =>
                        api(`/workflows/${w.id}/toggle`, {}),
                      )
                    }
                  >
                    {w.paused ? "Enable" : "Pause"}
                  </button>
                )}
                <Button
                  secondary
                  icon={Play}
                  disabled={!!busy}
                  onClick={() =>
                    action("Queueing workflow…", async () => {
                      await api(`/workflows/${w.id}/run`, {});
                      notify("Workflow queued.");
                      showRuns();
                    })
                  }
                >
                  Run now
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        !editing && (
          <Empty
            icon={Workflow}
            title="Make a process worth repeating."
            action={
              <Button icon={Plus} onClick={() => setEditing(true)}>
                Build your first workflow
              </Button>
            }
          >
            Start with a few reliable steps. Every run will keep its own trace.
          </Empty>
        )
      )}
      {hook && (
        <div className="info-strip">
          <Plug size={18} />
          <div>
            <b>Host-local webhook</b>
            <code>
              {location.origin}
              {hook.path}
            </code>
            <p>{hook.note}</p>
          </div>
          <button onClick={() => setHook(null)} aria-label="Hide webhook">
            <X size={16} />
          </button>
        </div>
      )}
      <div className="bottom-note">
        <ShieldCheck size={18} />
        <span>
          Completed steps are preserved. Failed runs can resume from the
          unfinished step.
        </span>
        <a href="/api/export-workspace">
          Export workflow definitions <Download size={13} />
        </a>
      </div>
    </>
  );
}
function Runs({ data, action }) {
  const [selected, setSelected] = useState(null);
  const current = data.runs.find((r) => r.id === selected);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">THE WORK, IN FULL VIEW</p>
          <h1>
            Runs & activity<span>.</span>
          </h1>
          <p>See what happened. Understand what needs attention.</p>
        </div>
        <Badge>
          {
            data.runs.filter((r) => ["running", "queued"].includes(r.status))
              .length
          }{" "}
          ACTIVE RUNS
        </Badge>
      </div>
      {data.runs.length ? (
        <div className="surface">
          <table>
            <thead>
              <tr>
                <th>WORKFLOW</th>
                <th>STATUS</th>
                <th>PROGRESS</th>
                <th>STARTED</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.runs.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => setSelected(r.id)}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") setSelected(r.id);
                  }}
                >
                  <td>
                    <b>{r.name}</b>
                    <small>{r.id.slice(0, 8)}</small>
                  </td>
                  <td>
                    <Badge
                      tone={
                        r.status === "completed"
                          ? "success"
                          : r.status === "failed"
                            ? "warning"
                            : ""
                      }
                    >
                      {r.status === "running" && (
                        <Loader2 size={10} className="spin" />
                      )}
                      {r.status}
                    </Badge>
                  </td>
                  <td>
                    {r.steps.filter((s) => s.status === "completed").length} /{" "}
                    {r.steps.length} steps
                  </td>
                  <td>{fmt(r.createdAt)}</td>
                  <td>
                    <ChevronRight size={15} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty icon={Activity} title="A clear view of every run.">
          Run a workflow to see its steps, outputs, timings, and errors here.
        </Empty>
      )}
      {current && (
        <div className="trace surface padded">
          <div className="section-heading">
            <div>
              <h2>{current.name}</h2>
              <p>Execution trace · {current.id.slice(0, 8)}</p>
            </div>
            <button onClick={() => setSelected(null)} aria-label="Close trace">
              <X size={18} />
            </button>
          </div>
          {current.steps.map((s, i) => (
            <details
              className="trace-step"
              key={i}
              open={s.status === "failed"}
            >
              <summary>
                <span className="step-number">{i + 1}</span>
                <b>{STEP_LABELS[s.type]}</b>
                <Badge
                  tone={
                    s.status === "completed"
                      ? "success"
                      : s.status === "failed"
                        ? "warning"
                        : ""
                  }
                >
                  {s.status}
                </Badge>
              </summary>
              {s.error && <p className="inline-error">{s.error}</p>}
              {s.output && <pre>{s.output}</pre>}
            </details>
          ))}
          {current.error && (
            <div className="error">
              <AlertCircle size={16} />
              {current.error}
            </div>
          )}
          {current.status === "failed" && (
            <Button
              secondary
              icon={RotateCcw}
              onClick={() =>
                action("Resuming unfinished steps…", () =>
                  api(`/runs/${current.id}/retry`, {}),
                )
              }
            >
              Resume failed run
            </Button>
          )}
          {current.artifact && (
            <a className="button" href={`/api/artifacts/${current.artifact}`}>
              <Download size={15} />
              Download result
            </a>
          )}
        </div>
      )}
      <Section
        title="Workspace activity"
        subtitle="Tools, saves, deliveries, and completed executions."
      />
      <div className="activity-list">
        {data.activity.length ? (
          data.activity.map((a) => (
            <div key={a.id}>
              <span className="activity-icon">
                <Activity size={15} />
              </span>
              <b>{a.label}</b>
              <Badge tone={a.result === "success" ? "success" : ""}>
                {a.result}
              </Badge>
              <time>{fmt(a.createdAt)}</time>
            </div>
          ))
        ) : (
          <p className="fine-print">No activity yet.</p>
        )}
      </div>
    </>
  );
}
function Help({ query, setQuery, go }) {
  const [open, setOpen] = useState(null);
  const list = HELP.filter((h) =>
    (h.title + h.tag + h.steps.join(" "))
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">A LITTLE GUIDANCE GOES A LONG WAY</p>
          <h1>
            Make yourself at home<span>.</span>
          </h1>
          <p>Practical tutorials, honest limits, and answers you can use.</p>
        </div>
        <span className="tile-icon lilac">
          <BookOpen size={28} />
        </span>
      </div>
      <div className="help-search">
        <Search size={20} />
        <input
          aria-label="Search help"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="What would you like to do?"
        />
        <kbd>GUIDES / TUTORIALS</kbd>
      </div>
      <div className="help-grid">
        {list.map((h) => (
          <article
            className={`help-card ${open === h.title ? "expanded" : ""}`}
            key={h.title}
          >
            <button onClick={() => setOpen(open === h.title ? null : h.title)}>
              <span>{h.tag}</span>
              <h3>{h.title}</h3>
              <ChevronDown size={18} />
            </button>
            {open === h.title && (
              <>
                <ol>
                  {h.steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
                <button
                  className="text-button tutorial-link"
                  onClick={() => go(h.target)}
                >
                  Open {h.target === "studio" ? "Build Studio" : h.target}{" "}
                  <ArrowUpRight size={15} />
                </button>
              </>
            )}
          </article>
        ))}
      </div>
      {!list.length && (
        <Empty icon={Search} title="No matching guides.">
          Try “CSV”, “GitHub”, “website”, “model”, or “workflow”.
        </Empty>
      )}
      <div className="help-bottom">
        <ShieldCheck size={22} />
        <div>
          <h3>Know what you’re running.</h3>
          <p>
            Atelier is a local, single-operator application. Public hosting with
            multiple users requires authentication, tenant isolation, secret
            management, and additional infrastructure.
          </p>
        </div>
      </div>
    </>
  );
}

function ProjectPreview({ files, visual, frameRef }) {
  const [url, setUrl] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      api("/previews", {
        html: previewDocument(files) + (visual ? VISUAL_SCRIPT : ""),
      })
        .then((r) => {
          if (active) {
            setUrl(r.url);
            setError("");
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [files, visual]);
  return error ? (
    <div className="preview-message">{error}</div>
  ) : url ? (
    <iframe
      ref={frameRef}
      title="Isolated project preview"
      sandbox="allow-scripts"
      src={url}
    />
  ) : (
    <div className="preview-message">
      <Loader2 size={20} className="spin" />
      Preparing isolated preview…
    </div>
  );
}
const VISUAL_SCRIPT = `<script>document.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();const el=e.target;if(!el||!el.tagName)return;let parts=[],n=el;while(n&&n.tagName&&n.tagName.toLowerCase()!=='html'){let p=n.tagName.toLowerCase();if(n.id){p+='#'+CSS.escape(n.id);parts.unshift(p);break;}const siblings=n.parentElement?Array.from(n.parentElement.children).filter(x=>x.tagName===n.tagName):[];if(siblings.length>1)p+=':nth-of-type('+(siblings.indexOf(n)+1)+')';parts.unshift(p);n=n.parentElement;}el.style.outline='2px solid #d85b3d';parent.postMessage({kind:'atelier-element',selector:parts.join(' > '),tag:el.tagName.toLowerCase(),leaf:el.children.length===0,text:el.children.length?'':el.textContent.slice(0,3000)},'*');},true);</script>`;
function DataBuilder({ action, busy, setProject }) {
  const [name, setName] = useState(""),
    [input, setInput] = useState("");
  return (
    <div className="feature-panel">
      <div className="feature-art sage">
        <Braces size={48} />
        <span>RECORDS → A WORKING APPLICATION</span>
      </div>
      <div>
        <Badge>PORTABLE DATA APPLICATION</Badge>
        <h2>
          Your data.
          <br />A proper interface.
        </h2>
        <p>
          Create a searchable, editable records app with a dashboard and JSON
          export. Data and edits stay in the browser. Review initial records
          before publishing.
        </p>
        <Field label="App name">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Catalog workspace"
          />
        </Field>
        <Field label="JSON records">
          <textarea
            className="code-input short"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder='[{"record_id":"1","name":"Item","status":"Available"}]'
          />
        </Field>
        <Button
          icon={Layers3}
          disabled={!input || !!busy}
          onClick={() =>
            action("Building a working data app…", async () =>
              setProject(await api("/data-app", { name, input })),
            )
          }
        >
          Build data app
        </Button>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
