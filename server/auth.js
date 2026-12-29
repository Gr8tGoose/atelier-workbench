// Optional shared mode: accounts, sessions and role checks. Off by default.
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { publicSnapshot } from "../shared/records.js";

export const ROLES = ["admin", "editor", "viewer"];
const derive = (password, salt) => scryptSync(password, salt, 64);

export function saveUser(store, name, password, role) {
  name = String(name || "").trim().toLowerCase();
  if (!/^[a-z0-9._@-]{2,80}$/.test(name)) throw new Error("Invalid user name.");
  if (!ROLES.includes(role)) throw new Error(`Role must be one of ${ROLES.join(", ")}.`);
  if (typeof password !== "string" || password.length < 12)
    throw new Error("Passwords need at least 12 characters.");
  const salt = randomBytes(16).toString("hex");
  const old = store.list("users").find((u) => u.name === name);
  return store.save("users", {
    id: old?.id || randomUUID(),
    name,
    role,
    salt,
    hash: derive(password, salt).toString("hex"),
  });
}

// What a signed-in person may see: private fields are for admins only.
export function visibleApp(app, role) {
  if (role === "admin") return app;
  const ids = app.fields.filter((f) => !f.private).map((f) => f.id);
  // Nothing this role may see: the app is left out, not reported as broken.
  if (!ids.length) return null;
  const shown = publicSnapshot(app, ids);
  return {
    ...shown,
    // publicSnapshot turns links into text; keep them as links on screen.
    fields: app.fields.filter((f) => !f.private).map(({ source, ...f }) => f),
    history: [],
    canAddRecords:
      role === "editor" && !app.fields.some((f) => f.private && f.required),
    updatedAt: app.updatedAt,
  };
}

const HOURS_12 = 12 * 3600 * 1000;
export function sharedAuth(server, store, origin) {
  const sessions = new Map(),
    failures = new Map();
  const secure = origin.startsWith("https:");
  const token = (req) =>
    /(?:^|;\s*)atelier=([a-f0-9]{64})/.exec(req.headers.cookie || "")?.[1];
  const current = (req) => {
    const s = sessions.get(token(req));
    if (!s || s.expires < Date.now()) return null;
    const user = store.get("users", s.userId);
    // A password reset or removal ends existing sessions.
    return user && user.hash === s.hash ? user : null;
  };
  const cookie = (value, seconds) =>
    `atelier=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure ? "; Secure" : ""}`;

  server.get("/api/session", (req, res) => {
    const user = current(req);
    res.json({ shared: true, user: user && { name: user.name, role: user.role } });
  });
  server.post("/api/login", (req, res) => {
    const name = String(req.body?.name || "").trim().toLowerCase().slice(0, 80);
    const password = String(req.body?.password || "").slice(0, 200);
    const record = failures.get(name);
    if (record && record.count >= 5 && record.until > Date.now())
      return res.status(429).json({ error: "Too many attempts. Wait 15 minutes." });
    const user = store.list("users").find((u) => u.name === name);
    // Hash even for unknown names so timing does not reveal who exists.
    const given = derive(password, user?.salt || "0");
    if (!user || !timingSafeEqual(given, Buffer.from(user.hash, "hex"))) {
      if (failures.size > 1000) failures.delete(failures.keys().next().value);
      failures.set(name, {
        count: record && record.until > Date.now() ? record.count + 1 : 1,
        until: Date.now() + 15 * 60 * 1000,
      });
      return res.status(401).json({ error: "Wrong name or password." });
    }
    failures.delete(name);
    for (const [key, s] of sessions) if (s.expires < Date.now()) sessions.delete(key);
    const value = randomBytes(32).toString("hex");
    sessions.set(value, { userId: user.id, hash: user.hash, expires: Date.now() + HOURS_12 });
    res.setHeader("Set-Cookie", cookie(value, HOURS_12 / 1000));
    res.json({ name: user.name, role: user.role });
  });
  server.post("/api/logout", (req, res) => {
    sessions.delete(token(req));
    res.setHeader("Set-Cookie", cookie("", 0));
    res.json({ ok: true });
  });

  // Default deny: non-admins get exactly the routes listed here.
  server.use("/api", (req, res, next) => {
    if (req.path === "/health") return next();
    const user = current(req);
    if (!user) return res.status(401).json({ error: "Sign in to continue." });
    req.user = user;
    if (user.role === "admin") return next();
    const route = req.path.replace(/\/$/, "");
    const reading =
      req.method === "GET" && /^\/apps(\/[^/]+(\/(log|options|links))?)?$/.test(route);
    const editing =
      user.role === "editor" && req.method === "PUT" && /^\/apps\/[^/]+$/.test(route);
    if (reading || editing) return next();
    res.status(403).json({ error: "Your role does not allow that." });
  });
}
