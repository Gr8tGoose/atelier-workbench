import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { randomUUID, randomBytes, timingSafeEqual } from "node:crypto";
import JSZip from "jszip";
import { openStore } from "./store.js";
import {
  transform,
  reconcile,
  compareText,
  schemaFrom,
  inspectSite,
} from "./tools.js";
import { publicRequest } from "./network.js";
import {
  githubStatus,
  publishProject,
  safeFiles,
  previewDelivery,
} from "./github.js";
import { dataApp, projectHealth } from "./project-tools.js";
import { registerRecordApps } from './record-apps.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const store = openStore(
  process.env.ATELIER_DATA_DIR || path.join(root, "data"),
);
const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  const host = (req.headers.host || "").split(":")[0];
  if (!["localhost", "127.0.0.1"].includes(host))
    return res
      .status(403)
      .json({ error: "This installation accepts local requests only." });
  const origin = req.headers.origin;
  if (
    origin &&
    ![
      "http://localhost:4391",
      "http://127.0.0.1:4391",
      "http://localhost:4390",
      "http://127.0.0.1:4390",
    ].includes(origin)
  )
    return res
      .status(403)
      .json({ error: "Cross-origin requests are blocked." });
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});
app.use(express.json({ limit: "12mb" }));
const route = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (e) {
    next(e);
  }
};
const required = (kind, id) => {
  const x = store.get(kind, id);
  if (!x) throw new Error(`${kind} not found.`);
  return x;
};
const setting = () =>
  store.get("settings", "main") || {
    id: "main",
    model: "",
    provider: "ollama",
  };
function audit(kind, label, result = "success", details = {}) {
  return store.save("activity", {
    id: randomUUID(),
    kind,
    label,
    result,
    details,
    createdAt: new Date().toISOString(),
  });
}
async function models() {
  try {
    const r = await fetch("http://127.0.0.1:11434/api/tags", {
      signal: AbortSignal.timeout(2500),
    });
    if (!r.ok) throw new Error();
    const data = await r.json();
    return {
      connected: true,
      models: (data.models || [])
        .filter((m) => !m.name.includes(":cloud"))
        .map((m) => ({ name: m.name, size: m.size })),
    };
  } catch {
    return { connected: false, models: [] };
  }
}
async function infer(prompt, { json = false } = {}) {
  const config = setting();
  if (!config.model)
    throw new Error("Select an installed local model in Connections first.");
  const r = await fetch("http://127.0.0.1:11434/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(120000),
    body: JSON.stringify({
      model: config.model,
      prompt,
      stream: false,
      think: false,
      keep_alive: 0,
      ...(json ? { format: "json" } : {}),
      options: { num_ctx: 4096, num_predict: json ? 1800 : 700, num_batch: 32 },
    }),
  });
  if (!r.ok) throw new Error(`Local model returned HTTP ${r.status}.`);
  const data = await r.json();
  if (!data.response) throw new Error("The model returned no usable answer.");
  return data.response;
}
const starter = (name) => ({
  "index.html": `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${name.replace(/[<>&"]/g, "")}</title><link rel="stylesheet" href="style.css"></head><body><main><span class="eyebrow">A NEW BEGINNING</span><h1>Make something<br>worth using.</h1><p>Your project is ready. Edit the files, preview your changes, and deliver it to your own repository.</p><button id="action">Try the interaction →</button><p id="message" role="status"></p></main><script src="app.js"></script></body></html>`,
  "style.css": `body{margin:0;background:#f5f1e9;color:#302039;font-family:system-ui,sans-serif}main{max-width:760px;margin:12vh auto;padding:32px}.eyebrow{font-size:11px;letter-spacing:3px}h1{font-family:Georgia,serif;font-size:clamp(40px,7vw,80px);line-height:1.05;letter-spacing:-3px}p{max-width:480px;line-height:1.8;color:#6e6372}button{background:#e05a39;border:0;padding:16px 24px;border-radius:8px;color:white;cursor:pointer}`,
  "app.js": `document.querySelector('#action').addEventListener('click',()=>{document.querySelector('#message').textContent='Your first interaction is working.';});`,
  "README.md": `# ${name}\n\nServe this project with: python3 -m http.server 8080\n\nOpen http://localhost:8080. No build step or dependencies are required.\n`,
});
function createProject(name, files, extra = {}) {
  return store.save("projects", {
    id: randomUUID(),
    name: typeof name === "string" ? name.slice(0, 100) : "Untitled project",
    files: safeFiles(files),
    versions: [],
    createdAt: new Date().toISOString(),
    ...extra,
  });
}
app.get(
  "/api/state",
  route(async (req, res) =>
    res.json({
      projects: store
        .list("projects")
        .map(({ versions, ...p }) => ({
          ...p,
          versions: versions?.length || 0,
        })),
      workflows: store.list("workflows").map(({ webhookKey, ...w }) => w),
      runs: store.list("runs").slice(0, 40),
      connections: store.list("connections"),
      activity: store.list("activity").slice(0, 30),
      settings: setting(),
    }),
  ),
);
app.get("/api/health", (_req, res) =>
  res.json({ ok: true, version: "0.2.0", mode: "local single-operator" }),
);
const previews = new Map();
app.post(
  "/api/previews",
  route(async (req, res) => {
    const html = req.body.html;
    if (typeof html !== "string" || html.length > 3_000_000)
      throw new Error("Preview must be HTML below 3 MB.");
    const id = randomUUID();
    previews.set(id, { html, created: Date.now() });
    while (previews.size > 40) previews.delete(previews.keys().next().value);
    res.json({ url: `/api/previews/${id}` });
  }),
);
app.get("/api/previews/:id", (req, res) => {
  const p = previews.get(req.params.id);
  if (!p || Date.now() - p.created > 3600000)
    return res
      .status(404)
      .type("text/plain")
      .send("Preview expired. Edit a file to create another preview.");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https:; img-src https: data:; font-src https: data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'",
  );
  res.type("html").send(p.html);
});
app.get(
  "/api/connections/status",
  route(async (_req, res) =>
    res.json({ github: await githubStatus(), ollama: await models() }),
  ),
);
app.put(
  "/api/settings",
  route(async (req, res) => {
    const available = await models();
    if (!available.models.some((m) => m.name === req.body.model))
      throw new Error("Select an installed local model.");
    res.json(
      store.save("settings", {
        id: "main",
        provider: "ollama",
        model: req.body.model,
      }),
    );
  }),
);
app.post(
  "/api/projects",
  route(async (req, res) => {
    const name = String(req.body.name || "Untitled project").slice(0, 100);
    const p = createProject(name, starter(name));
    audit("project", `Created ${p.name}`);
    res.json(p);
  }),
);
app.get(
  "/api/projects/:id",
  route(async (req, res) => res.json(required("projects", req.params.id))),
);
app.put(
  "/api/projects/:id",
  route(async (req, res) => {
    const p = required("projects", req.params.id);
    p.versions.unshift({
      id: randomUUID(),
      files: p.files,
      createdAt: new Date().toISOString(),
    });
    p.versions = p.versions.slice(0, 20);
    p.files = safeFiles(req.body.files);
    store.save("projects", p);
    audit("project", `Saved checkpoint for ${p.name}`);
    res.json(p);
  }),
);
app.post(
  "/api/projects/:id/restore",
  route(async (req, res) => {
    const p = required("projects", req.params.id),
      v = p.versions.find((v) => v.id === req.body.version);
    if (!v) throw new Error("Checkpoint not found.");
    const previous = p.files;
    p.files = v.files;
    p.versions.unshift({
      id: randomUUID(),
      files: previous,
      createdAt: new Date().toISOString(),
    });
    p.versions = p.versions.slice(0, 20);
    res.json(store.save("projects", p));
  }),
);
app.get(
  "/api/projects/:id/zip",
  route(async (req, res) => {
    const p = required("projects", req.params.id);
    const zip = new JSZip();
    for (const [name, content] of Object.entries(safeFiles(p.files)))
      zip.file(name, content);
    res
      .type("application/zip")
      .attachment(`${p.name.replace(/[^a-z0-9-]/gi, "-")}.zip`)
      .send(await zip.generateAsync({ type: "nodebuffer" }));
  }),
);
app.post(
  "/api/projects/:id/github",
  route(async (req, res) => {
    if (req.body.confirm !== true)
      throw new Error(
        "Review the file list and explicitly approve this export.",
      );
    const p = required("projects", req.params.id);
    const result = await publishProject({
      ...req.body,
      files: p.files,
      title: `Deliver ${p.name}`,
    });
    audit("github", `Delivered ${p.name}`, "success", result);
    res.json(result);
  }),
);
app.post(
  "/api/projects/:id/github-preview",
  route(async (req, res) => {
    const p = required("projects", req.params.id);
    res.json(await previewDelivery(p.files, req.body.repository));
  }),
);
app.post(
  "/api/inspect",
  route(async (req, res) => {
    const result = await inspectSite(req.body.url);
    const project = createProject(result.title, result.files, {
      inspection: { ...result, files: undefined },
      source: "inspection",
    });
    audit("inspection", `Inspected ${result.url}`);
    res.json(project);
  }),
);
app.post(
  "/api/generate",
  route(async (req, res) => {
    const prompt = String(req.body.prompt || "").slice(0, 8000);
    if (!prompt) throw new Error("Describe the app you want to build.");
    const result = JSON.parse(
      await infer(
        `Build a small working static web app for this request. Return JSON with name and files (an object mapping index.html, style.css, app.js, README.md to complete file contents). Do not include credentials or external packages. Use semantic HTML and working interactions. Request: ${prompt}`,
        { json: true },
      ),
    );
    const p = createProject(result.name, result.files, { source: "local-ai" });
    audit("generation", `Generated ${p.name}`);
    res.json(p);
  }),
);
app.post(
  "/api/data-app",
  route(async (req, res) => {
    const name = String(req.body.name || "Records workspace").slice(0, 100);
    const p = createProject(name, dataApp(name, req.body.input), {
      source: "data-app",
    });
    audit("project", `Built data app: ${p.name}`);
    res.json(p);
  }),
);
app.post(
  "/api/projects/:id/health",
  route(async (req, res) => {
    const p = required("projects", req.params.id);
    res.json(await projectHealth(req.body.files || p.files));
  }),
);
function saveArtifact(result, label) {
  return store.save("artifacts", {
    id: randomUUID(),
    ...result,
    label,
    createdAt: new Date().toISOString(),
  });
}
app.post(
  "/api/tools/:tool",
  route(async (req, res) => {
    let result;
    switch (req.params.tool) {
      case "transform":
        result = transform(req.body);
        break;
      case "reconcile":
        result = reconcile(req.body);
        break;
      case "compare":
        result = compareText(req.body);
        break;
      case "schema":
        result = {
          text: JSON.stringify(schemaFrom(JSON.parse(req.body.input)), null, 2),
          filename: "schema.json",
          mime: "application/json",
          summary:
            "Inferred from the supplied sample. Validate against additional records before treating fields as required.",
        };
        break;
      case "extract": {
        if (req.body.pdf) {
          const { PDFParse } = await import("pdf-parse");
          const parser = new PDFParse({
            data: new Uint8Array(Buffer.from(req.body.pdf, "base64")),
          });
          try {
            const data = await parser.getText();
            result = {
              text: data.text,
              filename: "extracted.txt",
              mime: "text/plain",
              summary: `Extracted ${data.total} pages. Scanned image-only PDFs require OCR, which is not included.`,
            };
          } finally {
            await parser.destroy();
          }
        } else {
          const text = String(req.body.input || "");
          result = {
            text,
            filename: "document.txt",
            mime: "text/plain",
            summary: `${text.split(/\s+/).filter(Boolean).length} words · ${text.length} characters · ${text.split("\n").length} lines`,
          };
        }
        break;
      }
      case "ai":
        result = {
          text: await infer(String(req.body.input || "").slice(0, 12000)),
          filename: "response.md",
          mime: "text/markdown",
          summary:
            "Generated by the selected local model. Review facts and conclusions before use.",
        };
        break;
      default:
        throw new Error("Unknown tool.");
    }
    const artifact = saveArtifact(result, req.params.tool);
    audit("tool", `Completed ${req.params.tool}`);
    res.json(artifact);
  }),
);
app.get(
  "/api/artifacts/:id",
  route(async (req, res) => {
    const a = required("artifacts", req.params.id);
    res
      .type(a.mime || "text/plain")
      .attachment(a.filename)
      .send(a.text);
  }),
);
app.post(
  "/api/connections",
  route(async (req, res) => {
    const { name, url, openapi } = req.body;
    new URL(url);
    let operations = [];
    if (openapi) {
      const spec = JSON.parse(openapi);
      for (const [route, verbs] of Object.entries(spec.paths || {}))
        for (const [method, v] of Object.entries(verbs))
          if (["get", "post", "put", "patch", "delete"].includes(method))
            operations.push({
              path: route,
              method: method.toUpperCase(),
              summary: v.summary || "",
            });
    }
    const c = store.save("connections", {
      id: randomUUID(),
      name: String(name || "API connection").slice(0, 80),
      url,
      operations: operations.slice(0, 100),
      createdAt: new Date().toISOString(),
    });
    res.json(c);
  }),
);
app.post(
  "/api/request",
  route(async (req, res) => {
    const { url, method = "GET", body, secretName, confirm } = req.body;
    if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method))
      throw new Error("Unsupported method.");
    if (method !== "GET" && confirm !== true)
      throw new Error("Review and approve writes before execution.");
    const headers = { "Content-Type": "application/json" };
    if (secretName) {
      if (
        !/^ATELIER_SECRET_[A-Z0-9_]+$/.test(secretName) ||
        !process.env[secretName]
      )
        throw new Error(
          "Secret is unavailable. Use an ATELIER_SECRET_* environment variable on the host.",
        );
      headers.Authorization = `Bearer ${process.env[secretName]}`;
    }
    const data = await publicRequest(url, {
      method,
      body: method === "GET" ? undefined : body,
      headers,
    });
    const artifact = saveArtifact(
      {
        text: data.text,
        filename: "api-response.txt",
        mime: "text/plain",
        summary: `HTTP ${data.status}`,
      },
      "API request",
    );
    audit(
      "request",
      `${method} ${new URL(url).hostname}`,
      data.status < 400 ? "success" : "error",
      { status: data.status },
    );
    res.json({ ...artifact, status: data.status });
  }),
);
app.post(
  "/api/workflows",
  route(async (req, res) => {
    const steps = req.body.steps;
    if (
      !Array.isArray(steps) ||
      steps.length < 1 ||
      steps.length > 12 ||
      steps.some(
        (s) =>
          ![
            "format-json",
            "clean-csv",
            "json-to-csv",
            "ai",
            "inspect",
            "report",
          ].includes(s.type),
      )
    )
      throw new Error("Choose 1–12 supported steps.");
    const schedule = Number(req.body.scheduleMinutes) || 0;
    if (schedule && schedule < 5)
      throw new Error("The minimum interval is five minutes.");
    const w = store.save("workflows", {
      id: randomUUID(),
      name: String(req.body.name || "Untitled workflow").slice(0, 100),
      steps,
      input: String(req.body.input || "").slice(0, 100000),
      scheduleMinutes: schedule,
      nextRun: schedule ? Date.now() + schedule * 60000 : null,
      webhookKey: randomBytes(24).toString("hex"),
      createdAt: new Date().toISOString(),
    });
    audit("workflow", `Created ${w.name}`);
    const { webhookKey, ...safe } = w;
    res.json(safe);
  }),
);
function enqueue(w, input) {
  return store.save("runs", {
    id: randomUUID(),
    workflowId: w.id,
    name: w.name,
    status: "queued",
    input: input ?? w.input,
    steps: w.steps.map((s) => ({ ...s, status: "pending" })),
    createdAt: new Date().toISOString(),
  });
}
app.post(
  "/api/workflows/:id/run",
  route(async (req, res) =>
    res.json(enqueue(required("workflows", req.params.id), req.body.input)),
  ),
);
app.post(
  "/api/workflows/:id/webhook-key",
  route(async (req, res) => {
    const w = required("workflows", req.params.id);
    res.json({
      path: `/api/hooks/${w.id}/${w.webhookKey}`,
      note: "Host-local only. Keep this URL private. External inbound webhooks are not exposed by this installation.",
    });
  }),
);
app.post(
  "/api/hooks/:id/:key",
  route(async (req, res) => {
    const w = required("workflows", req.params.id),
      expected = Buffer.from(w.webhookKey),
      given = Buffer.from(req.params.key);
    if (expected.length !== given.length || !timingSafeEqual(expected, given))
      return res.status(403).json({ error: "Invalid webhook key." });
    res.json(
      enqueue(w, typeof req.body.input === "string" ? req.body.input : w.input),
    );
  }),
);
app.post(
  "/api/runs/:id/retry",
  route(async (req, res) => {
    const r = required("runs", req.params.id);
    if (r.status !== "failed")
      throw new Error("Only failed runs can be resumed.");
    for (const s of r.steps)
      if (s.status !== "completed") {
        s.status = "pending";
        delete s.error;
      }
    r.status = "queued";
    delete r.error;
    res.json(store.save("runs", r));
  }),
);
app.post(
  "/api/workflows/:id/toggle",
  route(async (req, res) => {
    const w = required("workflows", req.params.id);
    w.paused = !w.paused;
    res.json(store.save("workflows", w));
  }),
);
for (const r of store.list("runs"))
  if (r.status === "running") {
    r.status = "queued";
    for (const s of r.steps) if (s.status === "running") s.status = "pending";
    store.save("runs", r);
  }
let busy = false;
async function worker() {
  if (busy) return;
  busy = true;
  try {
    for (const w of store.list("workflows"))
      if (!w.paused && w.nextRun && w.nextRun <= Date.now()) {
        if (
          !store
            .list("runs")
            .some(
              (r) =>
                r.workflowId === w.id &&
                ["running", "queued"].includes(r.status),
            )
        )
          enqueue(w);
        w.nextRun = Date.now() + w.scheduleMinutes * 60000;
        store.save("workflows", w);
      }
    const r = store
      .list("runs")
      .reverse()
      .find((r) => r.status === "queued");
    if (!r) return;
    r.status = "running";
    store.save("runs", r);
    let input = r.input;
    try {
      for (const step of r.steps) {
        if (step.status === "completed") {
          input = step.output;
          continue;
        }
        step.status = "running";
        step.startedAt = new Date().toISOString();
        store.save("runs", r);
        try {
          if (["format-json", "clean-csv", "json-to-csv"].includes(step.type))
            input = transform({ input, mode: step.type }).text;
          else if (step.type === "ai")
            input = await infer(
              `${step.prompt || "Analyze the input and return a concise, evidence-based report."}\n\nINPUT:\n${input}`,
            );
          else if (step.type === "inspect") {
            const data = await inspectSite(input.trim());
            input = JSON.stringify({ ...data, files: undefined }, null, 2);
          } else if (step.type === "report")
            input = `# ${r.name}\n\nGenerated ${new Date().toISOString()}\n\n${input}`;
          step.output = input;
          step.status = "completed";
          step.completedAt = new Date().toISOString();
          store.save("runs", r);
        } catch (e) {
          step.status = "failed";
          step.error = e.message;
          throw e;
        }
      }
      r.artifact = saveArtifact(
        {
          text: input,
          filename:
            r.steps.at(-1).type === "report"
              ? "report.md"
              : "workflow-output.txt",
          mime: "text/plain",
          summary: "Workflow completed.",
        },
        r.name,
      ).id;
      r.status = "completed";
    } catch (e) {
      r.status = "failed";
      r.error = e.message;
    }
    r.completedAt = new Date().toISOString();
    store.save("runs", r);
    audit("run", r.name, r.status, { runId: r.id });
  } finally {
    busy = false;
  }
}
setInterval(() => worker().catch(console.error), 1000).unref();
app.get("/api/export-workspace", (_req, res) =>
  res
    .attachment("atelier-workflows.json")
    .json({
      version: 1,
      workflows: store
        .list("workflows")
        .map(({ webhookKey, nextRun, id, ...w }) => w),
      note: "Does not include credentials, connections, project files, or run outputs.",
    }),
);
registerRecordApps(app, {store,root,createProject,audit});
if (existsSync(path.join(root, "dist"))) {
  app.use(express.static(path.join(root, "dist")));
  app.get("/{*path}", (_req, res) =>
    res.sendFile(path.join(root, "dist/index.html")),
  );
}
app.use((error, _req, res, _next) =>
  res.status(error.status || 400).json({ error: error.message || "Request failed." }),
);
app.listen(Number(process.env.PORT) || 4391, "127.0.0.1", () =>
  console.log("Atelier: http://127.0.0.1:4391"),
);
