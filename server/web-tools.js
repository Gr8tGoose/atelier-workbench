import { lookup } from "node:dns/promises";
import https from "node:https";
import http from "node:http";
import { isIP } from "node:net";

export function publicAddress(ip) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return !(
      [0, 10, 127].includes(a) ||
      a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0)) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  // Only global IPv6 unicast; excludes local, mapped IPv4 and special ranges.
  return (
    isIP(ip) === 6 &&
    /^[23][0-9a-f]{3}:/i.test(ip) &&
    !ip.toLowerCase().startsWith("2001:db8:")
  );
}
export async function fetchPage(value, redirects = 0) {
  if (redirects > 3) throw Error("Too many redirects.");
  const url = new URL(value);
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    (url.port && !["80", "443"].includes(url.port))
  )
    throw Error("Use a public HTTP or HTTPS URL on a standard port.");
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = await lookup(hostname, { all: true });
  if (!addresses.length || addresses.some((a) => !publicAddress(a.address)))
    throw Error("Private and local network addresses are not allowed.");
  const pinned = addresses[0];
  const result = await new Promise((resolve, reject) => {
    const req = (url.protocol === "https:" ? https : http).get(
      url,
      {
        headers: {
          "User-Agent": "Atelier-PageInspector/0.5",
          Accept: "text/html,application/xhtml+xml",
        },
        lookup: (_host, opts, cb) =>
          opts.all
            ? cb(null, [pinned])
            : cb(null, pinned.address, pinned.family),
        timeout: 10000,
      },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
          res.resume();
          resolve({ redirect: res.headers.location });
          return;
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          reject(Error(`Website returned HTTP ${res.statusCode}.`));
          return;
        }
        if (
          !/text\/html|application\/xhtml\+xml/i.test(
            res.headers["content-type"] || "",
          )
        ) {
          res.resume();
          reject(Error("This URL does not return an HTML page."));
          return;
        }
        let bytes = 0;
        const chunks = [];
        res.on("data", (chunk) => {
          bytes += chunk.length;
          if (bytes > 1000000) {
            req.destroy(Error("Page exceeds the 1 MB inspection limit."));
            return;
          }
          chunks.push(chunk);
        });
        res.on("error", reject);
        res.on("end", () =>
          resolve({ html: Buffer.concat(chunks).toString("utf8") }),
        );
      },
    );
    req.on("timeout", () =>
      req.destroy(Error("Website inspection timed out.")),
    );
    req.on("error", reject);
  });
  if (result.redirect)
    return fetchPage(new URL(result.redirect, url).href, redirects + 1);
  return { url: url.href, ...result };
}
const plain = (s) =>
  s
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
export function inspectHTML(html, url) {
  const cleaned = html.replace(
    /<(script|noscript|style)\b[^>]*>[\s\S]*?<\/\1>/gi,
    " ",
  );
  const attr = (tag, name) =>
    new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag)?.[1] || "";
  const links = [...cleaned.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/gi)]
    .slice(0, 100)
    .map((m) => {
      try {
        const href = new URL(attr(m[0], "href"), url);
        return ["http:", "https:"].includes(href.protocol)
          ? { text: plain(m[0]).slice(0, 160), url: href.href }
          : null;
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  const description = [...html.matchAll(/<meta\b[^>]*>/gi)]
    .map((x) => x[0])
    .find((t) => attr(t, "name").toLowerCase() === "description");
  return {
    url,
    title: plain(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || ""),
    description: description ? attr(description, "content") : "",
    headings: [...cleaned.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)]
      .slice(0, 80)
      .map((m) => ({ level: Number(m[1]), text: plain(m[2]) })),
    links,
    colors: [
      ...new Set(
        (html.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) || []).map((x) =>
          x.toLowerCase(),
        ),
      ),
    ].slice(0, 24),
    forms: [...cleaned.matchAll(/<form\b[^>]*>/gi)]
      .slice(0, 20)
      .map((m) => ({
        method: attr(m[0], "method") || "get",
        action: attr(m[0], "action"),
      })),
    text: plain(cleaned).slice(0, 16000),
    limitations:
      "Rendered HTML only. Scripts are not executed. External CSS, login-only screens and backend behavior are not inspected.",
  };
}
export function registerWebTools(app, { createProject }) {
  app.post("/api/workbench/package", (req, res) => {
    if (req.user && req.user.role !== "admin")
      return res
        .status(403)
        .json({ error: "Only an admin can deliver outputs." });
    try {
      const {
        content,
        format = "text",
        name = "Atelier output",
      } = req.body || {};
      if (
        typeof content !== "string" ||
        !content.length ||
        content.length > 200000
      )
        throw Error("Use an output between 1 and 200,000 characters.");
      const ext = { text: "txt", markdown: "md", json: "json", csv: "csv" }[
        format
      ];
      if (!ext) throw Error("Unsupported output format.");
      const project = createProject(String(name).slice(0, 100), {
        ["output." + ext]: content,
      });
      res.json({ projectId: project.id });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post("/api/workbench/inspect", async (req, res) => {
    if (req.user && req.user.role !== "admin")
      return res
        .status(403)
        .json({ error: "Only an admin can use website inspection." });
    try {
      if (typeof req.body?.url !== "string" || req.body.url.length > 2048)
        throw Error("Enter a URL below 2,048 characters.");
      const { html, url } = await fetchPage(req.body.url);
      res.json(inspectHTML(html, url));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
