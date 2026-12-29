import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import JSZip from "jszip";
import { openStore } from "./store.js";
import {
  githubStatus,
  publishProject,
  safeFiles,
  previewDelivery,
} from "./github.js";
import { registerRecordApps } from "./record-apps.js";
import { sharedAuth } from "./auth.js";
import { registerWebTools } from "./web-tools.js";
import { registerWorkbench } from "./workbench.js";
import { registerIntake } from "./intake.js";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = process.env.ATELIER_DATA_DIR || path.join(root, "data");
const store = openStore(dataDir);
const port = Number(process.env.PORT) || 4391;
const shared = process.env.ATELIER_SHARED === "1";
const publicOrigin = shared
  ? new URL(process.env.ATELIER_PUBLIC_ORIGIN || `http://127.0.0.1:${port}`)
  : null;
if (
  shared &&
  publicOrigin.protocol !== "https:" &&
  !["localhost", "127.0.0.1"].includes(publicOrigin.hostname)
)
  throw new Error("ATELIER_PUBLIC_ORIGIN must use https.");
const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  const host = (req.headers.host || "").split(":")[0];
  if (!["localhost", "127.0.0.1", publicOrigin?.hostname].includes(host))
    return res
      .status(403)
      .json({ error: "This installation accepts local requests only." });
  const origin = req.headers.origin;
  // In shared mode every write must name the one address people sign in at.
  if (
    shared &&
    !["GET", "HEAD"].includes(req.method) &&
    origin !== publicOrigin.origin
  )
    return res
      .status(403)
      .json({ error: "Cross-origin requests are blocked." });
  if (
    origin &&
    origin !== publicOrigin?.origin &&
    ![
      `http://localhost:${port}`,
      `http://127.0.0.1:${port}`,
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
// Do not buffer large bodies from people who have not signed in.
app.use("/api/login", express.json({ limit: "4kb" }));
const parseBody = express.json({ limit: "12mb" });
app.use((req, res, next) =>
  shared && !req.headers.cookie && req.path !== "/api/login"
    ? next()
    : parseBody(req, res, next),
);
if (shared) sharedAuth(app, store, publicOrigin.origin);
else
  app.get("/api/session", (_req, res) =>
    res.json({ shared: false, user: null }),
  );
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
app.get("/api/health", (_req, res) =>
  res.json({
    ok: true,
    version: "0.5.0",
    mode: shared ? "shared" : "local single-operator",
  }),
);
app.get(
  "/api/connections/status",
  route(async (_req, res) => res.json({ github: await githubStatus() })),
);
app.get(
  "/api/projects/:id",
  route(async (req, res) => res.json(required("projects", req.params.id))),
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
const records = registerRecordApps(app, { store, root, createProject, audit });
const workbench = registerWorkbench(app, { store, audit });
registerIntake(app, {
  store,
  dataDir,
  audit,
  ai: workbench,
  createApp: records.createApp,
});
registerWebTools(app, { createProject });
if (existsSync(path.join(root, "dist"))) {
  app.use(express.static(path.join(root, "dist")));
  app.get("/{*path}", (_req, res) =>
    res.sendFile(path.join(root, "dist/index.html")),
  );
}
app.use((error, _req, res, _next) =>
  res
    .status(error.status || 400)
    .json({ error: error.message || "Request failed." }),
);
app.listen(port, "127.0.0.1", () =>
  console.log(`Atelier: http://127.0.0.1:${port}`),
);
