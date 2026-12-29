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
      (a === 198 && (b === 18 || b === 19)) ||
      /^(192\.88\.99|198\.51\.100|203\.0\.113)\./.test(ip)
    );
  }
  // Only global IPv6 unicast; excludes local, mapped IPv4 and special ranges.
  return (
    isIP(ip) === 6 &&
    /^[23][0-9a-f]{3}:/i.test(ip) &&
    // 6to4, Teredo and other 2001::/23 blocks can carry a private IPv4 address.
    !/^(2002:|3fff:|2001:(:|0?db8:|[01]?[0-9a-f]{1,2}:))/i.test(ip)
  );
}
const decode = (bytes, type) => {
  const label =
    /charset\s*=\s*["']?([\w.:-]+)/i.exec(type)?.[1] ||
    /<meta[^<>]{0,200}charset\s*=\s*["']?([\w.:-]+)/i.exec(
      bytes.subarray(0, 4096).toString("latin1"),
    )?.[1];
  try {
    return new TextDecoder(label || "utf-8").decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
};
// One deadline covers DNS, every redirect and the whole download.
export async function fetchPage(
  value,
  redirects = 0,
  signal = AbortSignal.timeout(15000),
) {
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
  const expired = () => Error("Website inspection timed out.");
  let stop;
  const addresses = await Promise.race([
    lookup(hostname, { all: true }),
    new Promise((_, reject) => {
      stop = () => reject(expired());
      if (signal.aborted) stop();
      signal.addEventListener("abort", stop);
    }),
  ]).finally(() => signal.removeEventListener("abort", stop));
  if (!addresses.length || addresses.some((a) => !publicAddress(a.address)))
    throw Error("Private and local network addresses are not allowed.");
  const pinned = addresses[0];
  const result = await new Promise((resolve, reject) => {
    const fail = (error) => reject(signal.aborted ? expired() : error);
    const req = (url.protocol === "https:" ? https : http).get(
      url,
      {
        // A fresh connection each time, so the checked address is the one used.
        agent: false,
        signal,
        headers: {
          "User-Agent": "Atelier-PageInspector/0.5",
          Accept: "text/html,application/xhtml+xml",
          "Accept-Encoding": "identity",
        },
        lookup: (_host, opts, cb) =>
          opts.all
            ? cb(null, [pinned])
            : cb(null, pinned.address, pinned.family),
      },
      (res) => {
        // Unwanted bodies are cut off, not drained.
        const refuse = (message) => {
          reject(Error(message));
          req.destroy();
        };
        const type = res.headers["content-type"] || "";
        if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
          if (!res.headers.location)
            return refuse("The redirect has no destination.");
          resolve({ redirect: res.headers.location });
          req.destroy();
          return;
        }
        if (res.statusCode < 200 || res.statusCode >= 300)
          return refuse(`Website returned HTTP ${res.statusCode}.`);
        if (!/text\/html|application\/xhtml\+xml/i.test(type))
          return refuse("This URL does not return an HTML page.");
        if (!/^(identity)?$/i.test(res.headers["content-encoding"] || ""))
          return refuse("The website sent compressed data anyway.");
        let bytes = 0;
        const chunks = [];
        res.on("data", (chunk) => {
          bytes += chunk.length;
          if (bytes > 1000000)
            return refuse("Page exceeds the 1 MB inspection limit.");
          chunks.push(chunk);
        });
        res.on("error", fail);
        res.on("end", () =>
          resolve({ html: decode(Buffer.concat(chunks), type) }),
        );
      },
    );
    req.on("error", fail);
  });
  if (result.redirect)
    return fetchPage(new URL(result.redirect, url).href, redirects + 1, signal);
  return { url: url.href, ...result };
}
const entities = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};
const unescape = (s) =>
  s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,6});/gi, (all, e) => {
    if (e[0] !== "#") return entities[e.toLowerCase()] ?? all;
    const n = Number(
      e[1].toLowerCase() === "x" ? "0" + e.slice(1) : e.slice(1),
    );
    return n <= 0x10ffff ? String.fromCodePoint(n) : all;
  });
const plain = (parts) => unescape(parts.join(" ")).replace(/\s+/g, " ").trim();
// Reads the page once from left to right. Pattern matching across the whole
// document could be made to stall the server by a hostile page.
function scan(html, { open, close, text }) {
  const name = /<(\/?)([a-z][^\s/<>]*)/iy;
  const attribute =
    /[\s/]*([^\s/>"'=<]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"'][^\s>]*)))?/y;
  const end = /[\s/]*>/y;
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt < 0) return text(html.slice(i));
    if (lt > i) text(html.slice(i, lt));
    if (html.startsWith("<!--", lt)) {
      const after = html.indexOf("-->", lt + 4);
      if (after < 0) return;
      i = after + 3;
      continue;
    }
    if (html[lt + 1] === "!" || html[lt + 1] === "?") {
      const after = html.indexOf(">", lt);
      if (after < 0) return;
      i = after + 1;
      continue;
    }
    name.lastIndex = lt;
    const tag = name.exec(html);
    if (!tag) {
      text("<");
      i = lt + 1;
      continue;
    }
    const attrs = new Map();
    let at = name.lastIndex;
    for (;;) {
      end.lastIndex = at;
      if (end.test(html)) break;
      attribute.lastIndex = at;
      const a = attribute.exec(html);
      // An unfinished tag ends the page.
      if (!a) return;
      const key = a[1].toLowerCase();
      if (!attrs.has(key)) attrs.set(key, unescape(a[2] ?? a[3] ?? a[4] ?? ""));
      at = attribute.lastIndex;
    }
    i = end.lastIndex;
    const kind = tag[2].toLowerCase();
    if (tag[1]) close(kind);
    else if (["script", "style", "noscript"].includes(kind)) {
      const after = new RegExp(`</${kind}(?=[\\s/>])`, "ig");
      after.lastIndex = i;
      const found = after.exec(html);
      if (!found) return;
      i = found.index;
    } else open(kind, attrs);
  }
}
export function inspectHTML(html, url) {
  const body = [],
    links = [],
    headings = [],
    forms = [];
  let link, heading, title, titleParts, description;
  const endLink = () => {
    if (link && links.length < 100) {
      try {
        const href = new URL(link.href, url);
        if (["http:", "https:"].includes(href.protocol))
          links.push({ text: plain(link.parts).slice(0, 160), url: href.href });
      } catch {}
    }
    link = null;
  };
  const endHeading = () => {
    if (heading && headings.length < 80)
      headings.push({ level: heading.level, text: plain(heading.parts) });
    heading = null;
  };
  const endTitle = () => {
    if (titleParts) title ??= plain(titleParts);
    titleParts = null;
  };
  scan(html, {
    open(kind, attrs) {
      if (kind === "a") {
        endLink();
        if (attrs.has("href")) link = { href: attrs.get("href"), parts: [] };
      } else if (/^h[1-6]$/.test(kind)) {
        endHeading();
        heading = { level: Number(kind[1]), parts: [] };
      } else if (kind === "title") titleParts = [];
      else if (
        kind === "meta" &&
        attrs.get("name")?.toLowerCase() === "description"
      )
        description ??= attrs.get("content");
      else if (kind === "form" && forms.length < 20)
        forms.push({
          method: attrs.get("method") || "get",
          action: attrs.get("action") || "",
        });
    },
    close(kind) {
      if (kind === "a") endLink();
      else if (/^h[1-6]$/.test(kind)) endHeading();
      else if (kind === "title") endTitle();
    },
    text(part) {
      body.push(part);
      link?.parts.push(part);
      heading?.parts.push(part);
      titleParts?.push(part);
    },
  });
  endLink();
  endHeading();
  endTitle();
  return {
    url,
    title: title || "",
    description: description || "",
    headings,
    links,
    colors: [
      ...new Set(
        (html.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) || []).map((x) =>
          x.toLowerCase(),
        ),
      ),
    ].slice(0, 24),
    forms,
    text: plain(body).slice(0, 16000),
    limitations:
      "Rendered HTML only. Scripts are not executed. External CSS, login-only screens and backend behavior are not inspected.",
  };
}
export function registerWebTools(app, { createProject }) {
  let inspecting = 0;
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
      const types = { text: "txt", markdown: "md", json: "json", csv: "csv" };
      const ext = Object.hasOwn(types, format) && types[format];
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
    if (inspecting >= 2)
      return res
        .status(429)
        .json({
          error: "Two inspections are already running. Try again shortly.",
        });
    inspecting++;
    try {
      if (typeof req.body?.url !== "string" || req.body.url.length > 2048)
        throw Error("Enter a URL below 2,048 characters.");
      const { html, url } = await fetchPage(req.body.url);
      res.json(inspectHTML(html, url));
    } catch (e) {
      res.status(400).json({ error: e.message });
    } finally {
      inspecting--;
    }
  });
}
