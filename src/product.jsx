import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Plus,
  Upload,
  Database,
  BookOpen,
  Layers3,
  FileSpreadsheet,
  CheckCircle2,
  GitBranch,
  ShieldCheck,
  Search,
  Download,
  Columns3,
  LayoutList,
  ChartNoAxesCombined,
  AlertCircle,
  ArrowLeft,
  Check,
  X,
  Settings2,
} from "lucide-react";
import {
  Workspace,
  Btn,
  Modal,
  Field,
  request,
  SheetPicker,
} from "./records-ui.jsx";
import {
  FIELD_TYPES,
  validateRows,
  validateFields,
  blank,
} from "../shared/records.js";
import { Login, toBase64 } from "./extras.jsx";
import { Workbench, sections } from "./workbench.jsx";
import "./workbench.css";

const templates = [
  {
    name: "Project tracker",
    description:
      "Keep deliverables, owners, deadlines, and status in one place.",
    icon: Columns3,
    fields: [
      ["Task", "text"],
      ["Owner", "text"],
      ["Status", "select", ["To do", "In progress", "Blocked", "Done"]],
      ["Due date", "date"],
      ["Estimate", "number"],
    ],
    rule: "overdue",
  },
  {
    name: "Inventory manager",
    description: "Track stock levels and surface items that need replenishing.",
    icon: Database,
    fields: [
      ["SKU", "text"],
      ["Item", "text"],
      ["Category", "select", ["Supplies", "Equipment", "Other"]],
      ["Quantity", "number"],
      ["Unit cost", "number"],
      ["Supplier", "text"],
    ],
    rule: "below",
  },
  {
    name: "Client pipeline",
    description: "Organize opportunities, next actions, and pipeline value.",
    icon: ChartNoAxesCombined,
    fields: [
      ["Company", "text"],
      ["Contact", "text"],
      ["Email", "email"],
      ["Stage", "select", ["Lead", "Contacted", "Proposal", "Won", "Lost"]],
      ["Value", "number"],
      ["Next action", "text"],
      ["Follow-up", "date"],
    ],
    rule: "overdue",
  },
  {
    name: "Applicant tracker",
    description: "Follow candidates from application to offer.",
    icon: Columns3,
    fields: [
      ["Name", "text"],
      ["Role", "text"],
      [
        "Stage",
        "select",
        ["Applied", "Phone screen", "Interview", "Offer", "Hired", "Declined"],
      ],
      ["Email", "email"],
      ["Phone", "text", null, true],
      ["Desired pay", "number", null, true],
      ["Interview notes", "text", null, true],
      ["Next step date", "date"],
    ],
    rule: "overdue",
  },
  {
    name: "Onboarding checklist",
    description: "Every new-hire task, its owner and its due date.",
    icon: CheckCircle2,
    fields: [
      ["Task", "text"],
      ["New hire", "text"],
      ["Owner", "text"],
      ["Status", "select", ["Not started", "In progress", "Done"]],
      ["Due date", "date"],
      ["Notes", "text", null, true],
    ],
    rule: "overdue",
  },
  {
    name: "Certification expirations",
    description: "See which credentials expire and who needs to renew.",
    icon: ShieldCheck,
    fields: [
      ["Name", "text"],
      ["Certification", "text"],
      ["Status", "select", ["Active", "Renewal in progress", "Not required"]],
      ["Expires", "date"],
      ["Credential number", "text", null, true],
    ],
    rule: "overdue",
  },
];
function initialTemplate(t) {
  const fields = t.fields.map(([label, type, options, hidden], i) => ({
    private: !!hidden,
    id: "f" + (i + 1),
    label,
    type,
    options: options || [],
    required: i === 0,
  }));
  const date = fields.find((f) => f.type === "date"),
    number = fields.find((f) => f.label === "Quantity"),
    status = fields.find(
      (f) => f.type === "select" && /Status|Stage/.test(f.label),
    );
  return {
    fields,
    rows: [],
    name: t.name,
    description: t.description,
    attention:
      t.rule === "below"
        ? {
            kind: "below",
            field: number.id,
            threshold: 5,
            statusField: "",
            doneValues: [],
          }
        : {
            kind: "overdue",
            field: date.id,
            statusField: status.id,
            doneValues: status.options.filter((x) =>
              [
                "Done",
                "Won",
                "Lost",
                "Hired",
                "Declined",
                "Not required",
              ].includes(x),
            ),
          },
    views: [
      { id: "all", name: "All records", layout: "table", filters: [] },
      ...(status
        ? [
            {
              id: "board",
              name: "By " + status.label.toLowerCase(),
              layout: "board",
              groupField: status.id,
              filters: [],
            },
          ]
        : []),
      {
        id: "summary",
        name: "Dashboard",
        layout: "dashboard",
        groupField:
          (status || fields.find((f) => f.type === "select"))?.id || "",
        filters: [],
      },
    ],
  };
}
const guides = [
  [
    "Run an Intake Batch",
    "Create an intake project and add UTF-8 text, CSV or text-based PDF files. Originals stay preserved. Preview delivery names, choose requested fields or a saved recipe, then run extraction. CSV values are mapped directly; documents use local AI with checked source quotes. Review values beside page/line evidence, correct mistakes and fill required fields or exclude records. Finalize explicitly to create a real data app and prepare a report, action list and draft reply. Download a ZIP with original copies only when selected. Save outputs to the library or send reviewed records into AI and automations. No messages are sent automatically. Scans need OCR before import; this release does not pretend to read images. Back up the whole intake project to preserve its sources and state.",
  ],
  [
    "Resolve evidence and missing values",
    "AI extraction can be wrong even when its quote is real. Check the source beside each field. Conflicting values appear as choices: choose one, inspect its evidence, then save the review. Manual corrections are clearly labeled. Required blanks block finalization until filled or the record is excluded. Cancelled or interrupted batches can resume completed sections. Restore always creates a separate project and requires a fresh review; approval is never trusted from a ZIP.",
  ],
  [
    "Deliver and reuse an intake result",
    "Finalize with Create a working data app selected to keep a linked table. Intake fields start as private text so exact IDs and dates survive; change field types or visibility deliberately in App settings. Saving report, actions and draft puts real internal outputs in the library. Download delivery ZIP to choose which originals leave the workspace. AI handoff divides large results into selectable whole-record parts; automation receives the full reviewed input within its 200,000-character limit and stores that copy. Project backups preserve sources, recipes and reviews, but created apps and library outputs require backing up the full installation data directory while Atelier is stopped.",
  ],
  [
    "Prepare files in bulk",
    "File studio accepts up to 100 files and 25 MB per batch. Choose a prefix, literal find/replace, numbering or lowercase names, then review the new names. Download renamed ZIP creates a package without changing the originals. Repeated names and unsafe paths block packaging. Combine supported text files with headings, then review them in Toolbox or AI. Combining text is limited to 200 KB and AI has its own smaller context limit.",
  ],
  [
    "The connected workbench",
    "Start in Command center. Use Toolbox to clean or convert source material, AI studio to summarize or structure it, and Automations to repeat those steps. Save useful results in the Output library. Every output can be sent to AI, used as workflow input, downloaded, or reviewed as a new data app. Categories share your work rather than keeping separate copies of each task.",
  ],
  [
    "Use local AI",
    "Start Ollama on this computer and install a small model. AI studio lists installed local models only. Choose a task, inspect the source, then run. Models unload after each task and one inference runs at a time. AI results are editable and never automatically change records. To use data-app records, choose the app and fields, load them, and review before running. Private fields are initially excluded. Local AI needs the local Ollama service; there are no fake or demo answers.",
  ],
  [
    "Build and schedule automations",
    "Give your recipe a name and source input. Add up to ten transform or local-AI steps. Each step uses the previous result. Save & run executes the recipe and records the outcome. Successful output is saved in the library. Choose an interval, save, then explicitly enable its schedule from Saved automations. Schedules repeat the saved input while Atelier is running; missed runs are skipped. Three consecutive scheduled failures pause the recipe. Pause stops future scheduling; cancel stops a current run. Editing a saved recipe pauses scheduling until you enable it again.",
  ],
  [
    "Inspect a website and create a brief",
    "Website inspector reads public HTML and shows titles, headings, links, forms, inline colors and text. It does not execute JavaScript, inspect private networks, fetch external styles, or discover backend behavior. Send the report to AI to create an original build brief. Use sites you are authorized to inspect. No output is executed as code.",
  ],
  [
    "From spreadsheet to app",
    "Import a CSV exported from Excel or Google Sheets, or a JSON array of records. Review the detected field types and sample rows. IDs with leading zeros stay text. Dates use YYYY-MM-DD or US M/D/YYYY. Resolve invalid values before creating the app. Exact duplicate removal is optional. Your file is processed on this computer.",
  ],
  [
    "Run your daily work",
    "Search every field, edit a record, add a new one, or select matching records for bulk updates. Use Table for details, Board for status changes, and Dashboard for totals and group counts. The app saves changes to its local database. A save failure is shown; the form stays open so you can correct it.",
  ],
  [
    "Build views for a specific job",
    "Open Filters and combine conditions such as Status equals Blocked or Quantity less than 5. Set a sort order and choose a layout. Save view updates or use Save as to create a named view. Search and the attention toggle are temporary and are not included in saved views.",
  ],
  [
    "Keep updated spreadsheets in sync",
    "Use Update from file. Choose a unique matching field such as ID, SKU, or Email. Both existing and incoming values must be nonempty and unique. Column names map by name, ignoring case. Preview additions and field-by-field edits, then apply. Omitted records and columns are retained. This is a reviewed import, not a live connection to your spreadsheet.",
  ],
  [
    "Know what needs attention",
    "In App settings, configure a number below a threshold (stock below 5, for example), or an overdue date. For dates, choose completion statuses to exclude. The counter and dashboard use the same rule. Dates are compared with today on this computer.",
  ],
  [
    "Undo changes and keep backups",
    "History & undo holds the previous 20 states for record edits, bulk updates, imports, settings, and view changes. Restore creates another checkpoint, so you can undo the restore too. Backup downloads all fields and records. On Your apps, Restore backup creates a separate app; it does not overwrite existing work. Backups include your data—store them appropriately.",
  ],
  [
    "Deliver a working app",
    "Export app packages an independent, working copy. Choose the included fields and whether to include all or currently matching records. Download the ZIP or send the source to your own GitHub repository through a reviewed pull request. Unzip and open index.html, or host the files on a static host such as GitHub Pages. No build or AI account is needed.",
  ],
  [
    "Understand the limits before sharing",
    "Data apps support up to 5,000 records and 24 fields. Exported data apps are independent browser copies, without live synchronization. Included fields are readable in exported files. Shared mode has basic roles, but AI, automations and inspection are admin-only; it has not had a comprehensive security review. Old exports and backups may still contain private data. This is a local workbench, not yet a commercial multi-tenant service.",
  ],
];
export default function Product() {
  const [session, setSession] = useState(null);
  useEffect(() => {
    request("/session")
      .then(setSession)
      .catch(() => setSession({ shared: false }));
  }, []);
  if (!session) return <div className="r-shell">Loading…</div>;
  if (session.shared && !session.user)
    return (
      <Login
        request={request}
        onDone={(user) => setSession({ shared: true, user })}
      />
    );
  return <Studio session={session} />;
}
function Studio({ session }) {
  const role = session.shared ? session.user.role : "admin",
    admin = role === "admin";
  const [page, rawSetPage] = useState(() =>
      location.hash.startsWith("#app/")
        ? "apps"
        : sections.some((s) => "#" + s[0] === location.hash)
          ? location.hash.slice(1)
          : admin
            ? "home"
            : "apps",
    ),
    [apps, setApps] = useState([]),
    [app, setApp] = useState(null),
    [create, setCreate] = useState(false),
    [preset, setPreset] = useState(null),
    [delivery, setDelivery] = useState(null),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [loading, setLoading] = useState(true),
    [restore, setRestore] = useState(false);
  const [seed, setSeed] = useState(null),
    [importSeed, setImportSeed] = useState(null);
  const [intakeDirty, setIntakeDirty] = useState(false);
  const setPage = (next) => {
    if (intakeDirty && next !== page) {
      setError(
        "Save or discard your intake review changes before leaving this workspace.",
      );
      return;
    }
    rawSetPage(next);
  };
  const navigate = (next) => {
    if (intakeDirty && next !== page) {
      setError(
        "Save or discard your intake review changes before leaving this workspace.",
      );
      return;
    }
    setPage(next);
    setApp(null);
    setError("");
    if (next === "apps") refresh();
  };
  const importOutput = (content, format, internal = false) => {
    if (content.length > 200000)
      throw Error("Use an output below 200,000 characters.");
    let next = format;
    if (!["json", "csv"].includes(next)) {
      try {
        const parsed = JSON.parse(content);
        if (!Array.isArray(parsed)) throw Error();
        next = "json";
      } catch {
        throw Error(
          "Create a JSON array of flat records or a CSV first. Use AI to structure text into records, then review it.",
        );
      }
    }
    if (next === "json" && !Array.isArray(JSON.parse(content)))
      throw Error("Data apps need a JSON array of flat records.");
    setImportSeed({ input: content, format: next, internal });
    setPreset(null);
    setCreate(true);
  };
  const refresh = async () => {
    try {
      setApps(await request("/apps"));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    refresh();
    const hash = location.hash;
    if (hash.startsWith("#app/")) open(decodeURIComponent(hash.slice(5)));
    else if (hash === "#help") setPage("help");
  }, []);
  useEffect(() => {
    history.replaceState(
      null,
      "",
      page === "help"
        ? "#help"
        : app
          ? "#app/" + encodeURIComponent(app.id)
          : "#" + page,
    );
  }, [page, app?.id]);
  const open = async (id) => {
    try {
      setApp(await request(`/apps/${id}`));
      setPage("apps");
      setError("");
    } catch (e) {
      setError(e.message);
    }
  };
  const saved = async (next, label, already = false) => {
    const a = already
      ? next
      : await request(`/apps/${app.id}`, { ...next, label }, "PUT");
    setApp(a);
    return a;
  };
  const createDone = (a) => {
    setCreate(false);
    setImportSeed(null);
    setPreset(null);
    setApp(a);
    setPage("apps");
    refresh();
  };
  return (
    <div className="r-shell">
      <aside className="r-rail">
        <a
          href="#"
          className="r-brand"
          onClick={(e) => {
            e.preventDefault();
            setApp(null);
            setPage(admin ? "home" : "apps");
            refresh();
          }}
        >
          <span>a</span>atelier<span className="r-brand-dot">.</span>
        </a>
        <div className="r-product-label">THE CONNECTED WORKBENCH</div>
        <nav>
          {admin &&
            sections
              .filter((s) => s[0] !== "apps")
              .map(([id, label, Icon]) => (
                <button
                  key={id}
                  className={page === id ? "active" : ""}
                  onClick={() => navigate(id)}
                >
                  <Icon size={18} />
                  {label}
                </button>
              ))}
          <button
            className={page === "apps" ? "active" : ""}
            onClick={() => {
              setPage("apps");
              setApp(null);
              refresh();
            }}
          >
            <Layers3 size={18} />
            Data apps
          </button>
          {admin && (
            <button
              onClick={() => {
                if (intakeDirty) {
                  setError("Save or discard your intake review changes first.");
                  return;
                }
                setPreset(null);
                setCreate(true);
              }}
            >
              <Plus size={18} />
              Create an app
            </button>
          )}
          <button
            className={page === "help" ? "active" : ""}
            onClick={() => setPage("help")}
          >
            <BookOpen size={18} />
            Help & tutorials
          </button>
        </nav>
        <div className="r-rail-bottom">
          <ShieldCheck size={20} />
          {session.shared && (
            <button
              className="r-btn"
              onClick={async () => {
                await request("/logout", {});
                location.reload();
              }}
            >
              Sign out {session.user.name}
            </button>
          )}
          <strong>More power. Less friction.</strong>
          <p>AI, tools, data and automation. One connected workspace.</p>
          <span>
            <i className="r-dot" />{" "}
            {session.shared ? "SHARED WORKSPACE" : "LOCAL WORKSPACE"} · 0.6.1
          </span>
        </div>
      </aside>
      <main className="r-main">
        <header className="r-topbar">
          <span>
            <b>Atelier</b>
            <span>/</span>
            {page === "help"
              ? "Help & tutorials"
              : app
                ? app.name
                : sections.find((s) => s[0] === page)?.[1] || "Data apps"}
          </span>
          <button onClick={() => setPage("help")}>
            <BookOpen size={15} />
            Quick guide
          </button>
        </header>
        <div className="r-page">
          {error && (
            <div className="r-notice r-error" role="alert">
              <AlertCircle size={16} />
              {error}
              <button onClick={() => setError("")} aria-label="Dismiss error">
                <X size={15} />
              </button>
            </div>
          )}
          {admin && page !== "apps" && page !== "help" ? (
            <Workbench
              page={page}
              onIntakeDirty={setIntakeDirty}
              navigate={navigate}
              apps={apps}
              onImport={importOutput}
              onOpenApp={async (id) => {
                await refresh();
                await open(id);
              }}
              seed={seed}
              setSeed={setSeed}
            />
          ) : page === "help" ? (
            <>
              <div className="r-heading">
                <span className="r-kicker">MAKE SOMETHING PEOPLE CAN USE</span>
                <h1>Put the whole workbench to work.</h1>
                <p>
                  Practical tutorials for AI, tools, automations, data apps and
                  delivery.
                </p>
              </div>
              <div className="r-search r-help-search">
                <Search size={17} />
                <input
                  aria-label="Search tutorials"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search tutorials…"
                />
              </div>
              <div className="r-guides">
                {guides
                  .filter((g) =>
                    g.join(" ").toLowerCase().includes(search.toLowerCase()),
                  )
                  .map(([title, text], i) => (
                    <details key={title}>
                      <summary>
                        <span>{String(i + 1).padStart(2, "0")}</span>
                        <h3>{title}</h3>
                        <Plus size={17} />
                      </summary>
                      <p>{text}</p>
                    </details>
                  ))}
              </div>
              {app && (
                <Btn icon={ArrowLeft} onClick={() => setPage("apps")}>
                  Back to {app.name}
                </Btn>
              )}
            </>
          ) : app ? (
            <Workspace
              key={app.id}
              app={app}
              role={role}
              onSave={saved}
              onBack={() => {
                setApp(null);
                refresh();
              }}
              onDeliver={(a, rows) => setDelivery({ app: a, rows })}
            />
          ) : (
            <>
              {admin && (
                <div className="r-home-intro">
                  <div>
                    <span className="r-kicker">
                      THE APP HIDING IN YOUR SPREADSHEET
                    </span>
                    <h1>
                      Less spreadsheet.
                      <br />
                      <em>More getting things done.</em>
                    </h1>
                    <p>
                      Turn a CSV into a working tracker—with forms, a status
                      board, and a dashboard. Keep it private or export an app
                      anyone can run.
                    </p>
                    <div className="r-actions">
                      <Btn
                        primary
                        icon={Upload}
                        onClick={() => {
                          setPreset(null);
                          setCreate(true);
                        }}
                      >
                        Build from your spreadsheet
                      </Btn>
                      <button
                        className="r-text-link"
                        onClick={() =>
                          document
                            .getElementById("templates")
                            ?.scrollIntoView({ behavior: "smooth" })
                        }
                      >
                        Start with a structure <ArrowRight size={16} />
                      </button>
                    </div>
                    <span className="r-home-detail">
                      No AI subscription. No code required. Your data stays on
                      this computer.
                    </span>
                  </div>
                  <div
                    className="r-outcome-card"
                    aria-label="How Atelier works"
                  >
                    <div className="r-file-label">
                      <FileSpreadsheet size={23} />
                      <span>
                        YOUR CSV OR JSON
                        <small>Projects, inventory, requests, contacts…</small>
                      </span>
                    </div>
                    <div className="r-flow-line">
                      <span />
                      Structure once. Use every day.
                      <span />
                    </div>
                    <div className="r-outcome-grid">
                      <div>
                        <LayoutList size={22} />
                        <strong>Find & update</strong>
                        <span>Typed forms · Search · Bulk edits</span>
                      </div>
                      <div>
                        <Columns3 size={22} />
                        <strong>Move work forward</strong>
                        <span>Status boards · Saved views</span>
                      </div>
                      <div>
                        <ChartNoAxesCombined size={22} />
                        <strong>Know what matters</strong>
                        <span>Totals · Attention rules</span>
                      </div>
                      <div>
                        <ArrowUpRight size={22} />
                        <strong>Make it yours</strong>
                        <span>Working app · Own repository</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
              <div className="r-section-heading">
                <div>
                  <span className="r-kicker">YOUR DAILY WORK, ORGANIZED</span>
                  <h2>
                    Your apps <small>{apps.length}</small>
                  </h2>
                </div>
                {admin && (
                  <div className="r-actions">
                    <Btn icon={Upload} onClick={() => setRestore(true)}>
                      Restore backup
                    </Btn>
                    <Btn
                      icon={Plus}
                      onClick={() => {
                        setPreset(null);
                        setCreate(true);
                      }}
                    >
                      New app
                    </Btn>
                  </div>
                )}
              </div>
              {loading ? (
                <div className="r-empty">Loading your workspace…</div>
              ) : apps.length ? (
                <div className="r-app-grid">
                  {apps.map((a) => (
                    <button
                      className="r-app-card"
                      key={a.id}
                      onClick={() => open(a.id)}
                    >
                      <div>
                        <span className="r-app-symbol">
                          <Database size={22} />
                        </span>
                        <ArrowUpRight size={18} />
                      </div>
                      <h3>{a.name}</h3>
                      <p>{a.description || "A workspace for your records."}</p>
                      <footer>
                        <span>
                          {a.recordCount.toLocaleString()} records ·{" "}
                          {a.fieldCount} fields
                        </span>
                        <span>
                          {new Date(a.updatedAt).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                          })}
                        </span>
                      </footer>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="r-first-app">
                  <div>
                    <span className="r-app-symbol">
                      <Plus size={22} />
                    </span>
                    <h3>Your first app starts with a file.</h3>
                    <p>
                      Import your own records, or choose an empty structure
                      below. Each structure starts empty, ready for your real
                      records.
                    </p>
                  </div>
                  <Btn
                    primary
                    icon={ArrowRight}
                    onClick={() => {
                      setPreset(null);
                      setCreate(true);
                    }}
                  >
                    Create your first app
                  </Btn>
                </div>
              )}
              {admin && (
                <>
                  <div className="r-section-heading" id="templates">
                    <div>
                      <span className="r-kicker">
                        START WITH THE JOB TO BE DONE
                      </span>
                      <h2>A useful starting structure.</h2>
                      <p>
                        Empty, ready-to-use apps. Add your records or import a
                        matching spreadsheet.
                      </p>
                    </div>
                  </div>
                  <div className="r-template-grid">
                    {templates.map((t) => (
                      <button
                        key={t.name}
                        className="r-template"
                        onClick={() => {
                          setPreset(initialTemplate(t));
                          setCreate(true);
                        }}
                      >
                        <t.icon size={22} />
                        <h3>{t.name}</h3>
                        <p>{t.description}</p>
                        <span>
                          Use structure <ArrowRight size={14} />
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              <div className="r-process">
                <span>
                  <b>01</b> Import & validate
                </span>
                <ArrowRight size={15} />
                <span>
                  <b>02</b> Run your work
                </span>
                <ArrowRight size={15} />
                <span>
                  <b>03</b> Export a working app
                </span>
              </div>
            </>
          )}
        </div>
        <footer className="r-site-footer">
          <span>ATELIER — TURN INFORMATION INTO ACTION.</span>
          <button onClick={() => setPage("help")}>
            How it works <ArrowUpRight size={13} />
          </button>
        </footer>
      </main>
      {create && (
        <CreateApp
          preset={preset}
          sourceSeed={importSeed}
          onClose={() => {
            setCreate(false);
            setImportSeed(null);
          }}
          onDone={createDone}
        />
      )}{" "}
      {delivery && (
        <Delivery
          app={delivery.app}
          matching={delivery.rows}
          onClose={() => setDelivery(null)}
        />
      )}{" "}
      {restore && (
        <Modal title="Restore an app backup" onClose={() => setRestore(false)}>
          <p>
            Choose an Atelier backup JSON. A separate app will be created; your
            existing apps are preserved.
          </p>
          <Field label="Backup file">
            <input
              type="file"
              accept=".json,application/json"
              onChange={async (e) => {
                try {
                  const f = e.target.files[0];
                  if (!f) return;
                  if (f.size > 10_000_000)
                    throw new Error("Backup must be below 10 MB.");
                  const a = await request(
                    "/apps/restore-backup",
                    JSON.parse(await f.text()),
                  );
                  setRestore(false);
                  createDone(a);
                } catch (e) {
                  setError(e.message);
                }
              }}
            />
          </Field>
          {error && (
            <p className="r-error-text" role="alert">
              {error}
            </p>
          )}
        </Modal>
      )}
    </div>
  );
}
function CreateApp({ preset, sourceSeed, onClose, onDone }) {
  const [stage, setStage] = useState(preset ? 2 : 1),
    [input, setInput] = useState(sourceSeed?.input || ""),
    [format, setFormat] = useState(sourceSeed?.format || "csv"),
    [source, setSource] = useState(sourceSeed ? "Workbench output" : ""),
    [name, setName] = useState(preset?.name || ""),
    [description, setDescription] = useState(preset?.description || ""),
    [analyzed, setAnalyzed] = useState(preset),
    [fields, setFields] = useState(preset?.fields || []),
    [dedupe, setDedupe] = useState(false),
    [dateOrder, setDateOrder] = useState("mdy"),
    [sheet, setSheet] = useState(""),
    [sheets, setSheets] = useState([]),
    [skipped, setSkipped] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  let rows = analyzed?.rows || [],
    issue = "",
    duplicates = 0;
  if (analyzed) {
    try {
      validateFields(fields);
      rows = validateRows(rows, fields);
      const seen = new Set();
      rows = rows.filter((r) => {
        const key = JSON.stringify(r.values),
          duplicate = seen.has(key);
        seen.add(key);
        if (duplicate) duplicates++;
        return !dedupe || !duplicate;
      });
    } catch (e) {
      issue = e.message;
    }
  }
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
  const analyze = async () => {
    setAnalyzed(null);
    const a = await request("/apps/analyze", {
      input,
      format,
      dateOrder,
      sheet,
    });
    setAnalyzed(a);
    setFields(
      a.fields.map((f) => (sourceSeed?.internal ? { ...f, private: true } : f)),
    );
    setSkipped([]);
    setStage(2);
  };
  return (
    <Modal
      title={
        stage === 1
          ? "Build from your spreadsheet"
          : "Review your app structure"
      }
      onClose={() => !busy && onClose()}
      wide
    >
      <div className="r-steps">
        <span className={stage === 1 ? "active" : ""}>
          <b>1</b>Import
        </span>
        <span className={stage === 2 ? "active" : ""}>
          <b>2</b>Review & create
        </span>
        <span>
          <b>3</b>Start working
        </span>
      </div>
      {stage === 1 ? (
        <>
          <p>
            Import CSV from Excel or Google Sheets, or a JSON array. Up to 5,000
            records and 24 fields. No upload to an external service.
          </p>
          <div className="r-upload">
            <Upload size={26} />
            <strong>Choose your spreadsheet export</strong>
            <span>Excel (.xlsx), CSV or JSON · up to 5 MB</span>
            <input
              aria-label="Choose CSV or JSON file"
              type="file"
              accept=".csv,.json,.xlsx,text/csv,application/json"
              onChange={(e) =>
                run(async () => {
                  const f = e.target.files[0];
                  if (!f) return;
                  if (f.size > 5_000_000)
                    throw new Error("File must be below 5 MB.");
                  const excel = /\.xlsx$/i.test(f.name);
                  setInput("");
                  setSheets([]);
                  setSheet("");
                  const content = excel ? await toBase64(f) : await f.text();
                  if (excel) {
                    const found = await request("/apps/sheets", {
                      input: content,
                    });
                    setSheets(found.sheets);
                    setSheet(found.sheet);
                  }
                  setInput(content);
                  setFormat(
                    excel ? "xlsx" : /\.json$/i.test(f.name) ? "json" : "csv",
                  );
                  setSource(f.name);
                  if (!name) setName(f.name.replace(/\.[^.]+$/, ""));
                })
              }
            />
          </div>
          {format === "xlsx" && (
            <SheetPicker
              sheets={sheets}
              value={sheet}
              disabled={busy}
              onChange={(name) => {
                setSheet(name);
                setError("");
              }}
            />
          )}
          <Field label="Or paste your data">
            <textarea
              rows={7}
              value={format === "xlsx" ? "" : input}
              onChange={(e) => {
                setInput(e.target.value);
                if (format === "xlsx") setFormat("csv");
              }}
              placeholder={
                "Task,Owner,Status,Due date\nPrepare release,Alex,In progress,2027-01-15"
              }
            />
          </Field>
          <Field label="Format">
            <select value={format} onChange={(e) => setFormat(e.target.value)}>
              <option value="csv">CSV (first row contains field names)</option>
              <option value="json">JSON array of records</option>
              {format === "xlsx" && (
                <option value="xlsx">Excel workbook</option>
              )}
            </select>
          </Field>
          <Field label="Slash dates are">
            <select
              value={dateOrder}
              onChange={(e) => setDateOrder(e.target.value)}
            >
              <option value="mdy">Month/Day/Year (US)</option>
              <option value="dmy">Day/Month/Year</option>
            </select>
          </Field>
          <div className="r-dialog-actions">
            <Btn onClick={onClose}>Cancel</Btn>
            <Btn
              primary
              disabled={busy || !input.trim()}
              onClick={() => run(() => analyze())}
            >
              {busy ? "Reading file…" : "Review structure"}
              <ArrowRight size={15} />
            </Btn>
          </div>
        </>
      ) : (
        <>
          <div className="r-form-grid">
            <Field label="App name">
              <input
                value={name}
                required
                maxLength={100}
                placeholder="e.g. Production tracker"
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label="What will you use it for?">
              <input
                value={description}
                maxLength={500}
                placeholder="e.g. Track the work from request to release"
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
          </div>
          <div className="r-quality">
            <span>
              <CheckCircle2 size={16} />
              {rows.length} records
            </span>
            <span>{fields.length} fields</span>
            <span>{duplicates} exact duplicates</span>
            {source && <span>{source}</span>}
          </div>
          <p>
            {sourceSeed?.internal && (
              <strong>Internal source: all fields start private. </strong>
            )}
            Check inferred types before creating. Number fields reject text;
            dates use YYYY-MM-DD or M/D/YYYY. Choose fields for a status board
            or use text for unrestricted values.
          </p>
          {analyzed.sheet && (
            <p>
              Importing sheet <b>{analyzed.sheet}</b>.
              {analyzed.sheets.length > 1 &&
                " Go back to choose a different one."}
            </p>
          )}
          <div className="r-field-config">
            {fields.map((f, i) => (
              <div key={f.id}>
                <span className="r-column">
                  <input
                    aria-label={`Column ${i + 1} name`}
                    value={f.label}
                    maxLength={80}
                    onChange={(e) =>
                      setFields(
                        fields.map((x, j) =>
                          i === j ? { ...x, label: e.target.value } : x,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="r-btn"
                    disabled={fields.length < 2}
                    onClick={() => {
                      setSkipped([...skipped, f.source || f.label]);
                      setFields(fields.filter((_, j) => j !== i));
                    }}
                  >
                    Skip column
                  </button>
                  <label className="r-check-label">
                    <input
                      type="checkbox"
                      checked={!!f.private}
                      onChange={(e) =>
                        setFields(
                          fields.map((x, j) =>
                            i === j ? { ...x, private: e.target.checked } : x,
                          ),
                        )
                      }
                    />
                    Private
                  </label>
                </span>
                <select
                  aria-label={`${f.label} field type`}
                  value={f.type}
                  onChange={(e) =>
                    setFields(
                      fields.map((x, j) =>
                        i === j
                          ? {
                              ...x,
                              type: e.target.value,
                              options:
                                e.target.value === "select"
                                  ? [
                                      ...new Set(
                                        analyzed.rows
                                          .map((r) =>
                                            String(r.values[f.id] ?? ""),
                                          )
                                          .filter(Boolean),
                                      ),
                                    ].slice(0, 50)
                                  : [],
                            }
                          : x,
                      ),
                    )
                  }
                >
                  {FIELD_TYPES.filter((t) => t !== "link").map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
                <label className="r-check-label">
                  <input
                    type="checkbox"
                    checked={f.required}
                    onChange={(e) =>
                      setFields(
                        fields.map((x, j) =>
                          i === j ? { ...x, required: e.target.checked } : x,
                        ),
                      )
                    }
                  />
                  Required
                </label>
                {f.type === "select" && (
                  <small className="r-options-input">
                    Choices: {f.options.join(" · ")}
                  </small>
                )}
              </div>
            ))}
          </div>
          <label className="r-check-label">
            <input
              type="checkbox"
              checked={dedupe}
              onChange={(e) => setDedupe(e.target.checked)}
            />
            Remove exact duplicate records
          </label>
          <h3>Preview · first five records</h3>
          <div className="r-table-scroll r-import-table">
            <table className="r-table">
              <thead>
                <tr>
                  {fields.map((f) => (
                    <th key={f.id}>{f.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 5).map((r) => (
                  <tr key={r.id}>
                    {fields.map((f) => (
                      <td key={f.id}>{String(r.values[f.id] ?? "")}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {issue && (
            <p className="r-error-text" role="alert">
              Resolve before creating: {issue}
            </p>
          )}
          <div className="r-dialog-actions">
            {!preset && (
              <Btn disabled={busy} onClick={() => setStage(1)}>
                Back to import
              </Btn>
            )}
            <Btn
              primary
              disabled={busy || !name.trim() || !!issue}
              onClick={() =>
                run(async () => {
                  const status = fields.find((f) => f.type === "select"),
                    views = preset?.views || [
                      {
                        id: "all",
                        name: "All records",
                        layout: "table",
                        filters: [],
                      },
                      ...(status
                        ? [
                            {
                              id: "board",
                              name: "By " + status.label.toLowerCase(),
                              layout: "board",
                              groupField: status.id,
                              filters: [],
                            },
                          ]
                        : []),
                      {
                        id: "summary",
                        name: "Dashboard",
                        layout: "dashboard",
                        filters: [],
                        groupField: status?.id || "",
                      },
                    ];
                  onDone(
                    await request("/apps", {
                      skipped,
                      name,
                      description,
                      fields,
                      rows,
                      views,
                      attention: preset?.attention || null,
                    }),
                  );
                })
              }
            >
              {busy ? "Creating…" : "Create working app"}
              <ArrowRight size={15} />
            </Btn>
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="r-error-text">
          {error}
        </p>
      )}
    </Modal>
  );
}
function Delivery({ app, matching, onClose }) {
  const [fieldIds, setFieldIds] = useState(
      app.fields.filter((f) => !f.private).map((f) => f.id),
    ),
    [scope, setScope] = useState("all"),
    [reviewed, setReviewed] = useState(false),
    [prepared, setPrepared] = useState(null),
    [repo, setRepo] = useState(""),
    [newRepo, setNewRepo] = useState(false),
    [publicRepo, setPublicRepo] = useState(false),
    [diff, setDiff] = useState(null),
    [approved, setApproved] = useState(false),
    [result, setResult] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [account, setAccount] = useState(null);
  useEffect(() => {
    request("/connections/status")
      .then((s) => setAccount(s.github))
      .catch(() => {});
  }, []);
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
  const reset = () => {
    setDiff(null);
    setApproved(false);
  };
  return (
    <Modal
      title="Deliver a working app"
      onClose={() => !busy && onClose()}
      wide
    >
      <p>
        A complete, independent app: table, board, dashboard, forms, filters,
        CSV export, and browser saves. No build or AI service needed. Each
        visitor has a separate copy; changes don’t sync back here.
      </p>
      {!prepared ? (
        <>
          <Field label="Include records">
            <select
              value={scope}
              onChange={(e) => {
                setScope(e.target.value);
                setReviewed(false);
              }}
            >
              <option value="all">All {app.rows.length} records</option>
              <option value="matching">
                Currently matching {matching.length} records
              </option>
            </select>
          </Field>
          <fieldset className="r-export-fields">
            <legend>Include fields</legend>
            {app.fields.map((f) => (
              <label className="r-check-label" key={f.id}>
                <input
                  type="checkbox"
                  checked={fieldIds.includes(f.id)}
                  onChange={(e) => {
                    setFieldIds(
                      e.target.checked
                        ? [...fieldIds, f.id]
                        : fieldIds.filter((id) => id !== f.id),
                    );
                    setReviewed(false);
                  }}
                />
                {f.label}
                {f.private && " (private)"}
              </label>
            ))}
          </fieldset>
          <div className="r-notice r-export-warning">
            <ShieldCheck size={20} />
            <span>
              Included data will be readable by anyone receiving the app files.
              {app.fields.every((f) => f.private) && (
                <strong>
                  All fields are private, so none are selected initially. Choose
                  explicitly what this export may contain.{" "}
                </strong>
              )}
              Exclude private fields before publishing. Exported apps save edits
              in each browser; they are not shared databases.
            </span>
          </div>
          <label className="r-check-label">
            <input
              type="checkbox"
              checked={reviewed}
              onChange={(e) => setReviewed(e.target.checked)}
            />
            I reviewed the included data and want to package this copy.
          </label>
          <div className="r-dialog-actions">
            <Btn onClick={onClose}>Cancel</Btn>
            <Btn
              primary
              disabled={busy || !reviewed || !fieldIds.length}
              onClick={() =>
                run(async () =>
                  setPrepared(
                    await request(`/apps/${app.id}/deliver`, {
                      version: app.version,
                      fields: fieldIds,
                      includePrivate: app.fields.some(
                        (f) => f.private && fieldIds.includes(f.id),
                      ),
                      ...(scope === "matching"
                        ? { rowIds: matching.map((r) => r.id) }
                        : {}),
                    }),
                  ),
                )
              }
            >
              {busy ? "Packaging…" : "Prepare app files"}
            </Btn>
          </div>
        </>
      ) : (
        <>
          <div className="r-delivery-ready">
            <CheckCircle2 size={24} />
            <div>
              <h3>Your app is ready.</h3>
              <p>
                {prepared.recordCount} records · {prepared.fieldCount} fields ·{" "}
                {prepared.files.join(", ")}
              </p>
            </div>
            <a
              className="r-btn r-primary"
              href={`/api/projects/${prepared.projectId}/zip`}
            >
              <Download size={16} /> Download ZIP
            </a>
          </div>
          <p>
            Unzip and open <code>index.html</code>, or host these files on a
            static host. Browser storage works most reliably on a stable hosted
            URL. Keep backups.
          </p>
          <hr />
          <h3>
            <GitBranch size={18} /> Send it to your repository
          </h3>
          <p>
            {account?.connected
              ? `Connected as ${account.login}. Creates a branch and pull request; review and merge it on GitHub.`
              : "Connect GitHub CLI on this computer with gh auth login to publish. ZIP export works without an account."}
          </p>
          <Field label="Destination repository">
            <input
              placeholder="owner/repository"
              value={repo}
              onChange={(e) => {
                setRepo(e.target.value);
                reset();
              }}
            />
          </Field>
          <label className="r-check-label">
            <input
              type="checkbox"
              checked={newRepo}
              onChange={(e) => {
                setNewRepo(e.target.checked);
                reset();
              }}
            />
            Create a new repository in the connected account
          </label>
          {newRepo && (
            <label className="r-check-label">
              <input
                type="checkbox"
                checked={publicRepo}
                onChange={(e) => {
                  setPublicRepo(e.target.checked);
                  reset();
                }}
              />
              Make this repository public (otherwise private)
            </label>
          )}
          {!newRepo && (
            <Btn
              disabled={busy || !repo || !account?.connected}
              onClick={() =>
                run(async () => {
                  setDiff(
                    await request(
                      `/projects/${prepared.projectId}/github-preview`,
                      { repository: repo },
                    ),
                  );
                  setApproved(false);
                })
              }
            >
              Review repository changes
            </Btn>
          )}
          {diff && (
            <div className="r-diffs">
              {diff.changes.map((c) => (
                <details key={c.name}>
                  <summary>
                    {c.status} · {c.name}
                  </summary>
                  <pre>{c.diff}</pre>
                </details>
              ))}
            </div>
          )}
          <label className="r-check-label">
            <input
              type="checkbox"
              checked={approved}
              disabled={!newRepo && !diff}
              onChange={(e) => setApproved(e.target.checked)}
            />
            I approve these files for this repository
            {newRepo && publicRepo ? " and public visibility" : ""}.
          </label>
          <Btn
            primary
            icon={GitBranch}
            disabled={
              busy || !approved || !repo || !account?.connected || !!result
            }
            onClick={() =>
              run(async () =>
                setResult(
                  await request(`/projects/${prepared.projectId}/github`, {
                    repository: repo,
                    newRepository: newRepo,
                    visibility: publicRepo ? "public" : "private",
                    baseSha: diff?.baseSha,
                    confirm: true,
                  }),
                ),
              )
            }
          >
            {busy ? "Working…" : "Create pull request"}
          </Btn>
          {result && (
            <div className="r-notice">
              <CheckCircle2 size={18} />
              <a href={result.url} target="_blank" rel="noreferrer">
                Pull request created — review on GitHub{" "}
                <ArrowUpRight size={14} />
              </a>
            </div>
          )}
        </>
      )}
      {error && (
        <p className="r-error-text" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
