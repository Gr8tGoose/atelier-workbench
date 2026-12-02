import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
export function isPrivate(ip) {
  if (net.isIPv4(ip)) {
    const a = ip.split(".").map(Number);
    return (
      a[0] === 0 ||
      a[0] === 10 ||
      a[0] === 127 ||
      a[0] >= 224 ||
      (a[0] === 169 && a[1] === 254) ||
      (a[0] === 172 && a[1] >= 16 && a[1] <= 31) ||
      (a[0] === 192 && a[1] === 168) ||
      (a[0] === 100 && a[1] >= 64 && a[1] <= 127) ||
      (a[0] === 198 && (a[1] === 18 || a[1] === 19))
    );
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    return (
      v === "::" ||
      v === "::1" ||
      v.startsWith("fc") ||
      v.startsWith("fd") ||
      /^fe[89ab]/.test(v) ||
      v.startsWith("ff") ||
      v.includes("::ffff:") ||
      v.startsWith("64:ff9b:") ||
      v.startsWith("2002:") ||
      v.startsWith("2001:0:")
    );
  }
  return true;
}
export async function publicRequest(
  input,
  {
    method = "GET",
    body,
    headers = {},
    redirects = 3,
    maxBytes = 2_000_000,
  } = {},
) {
  const url = new URL(input);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error("Use a public HTTP(S) URL without embedded credentials.");
  const addresses = await dns.lookup(url.hostname.replace(/^\[|\]$/g, ""), {
    all: true,
  });
  if (!addresses.length || addresses.some((a) => isPrivate(a.address)))
    throw new Error(
      "Private, loopback, and reserved network addresses are blocked.",
    );
  const address = addresses[0];
  const result = await new Promise((resolve, reject) => {
    const req = (url.protocol === "https:" ? https : http).request(
      url,
      {
        method,
        headers: {
          "User-Agent": "Atelier/0.1 (public-page inspection)",
          ...headers,
        },
        lookup: (_host, opts, cb) =>
          opts?.all
            ? cb(null, [address])
            : cb(null, address.address, address.family),
      },
      (res) => {
        const parts = [];
        let size = 0;
        res.on("data", (chunk) => {
          size += chunk.length;
          if (size > maxBytes) {
            res.destroy(new Error("Response exceeds the allowed size."));
            return;
          }
          parts.push(chunk);
        });
        res.on("error", reject);
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            text: Buffer.concat(parts).toString("utf8"),
            url: url.href,
          }),
        );
      },
    );
    req.setTimeout(12000, () =>
      req.destroy(new Error("The remote server timed out.")),
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
  if (
    [301, 302, 303, 307, 308].includes(result.status) &&
    result.headers.location
  ) {
    if (!redirects) throw new Error("Too many redirects.");
    if (method !== "GET")
      throw new Error(
        "Redirected writes are blocked; verify the destination directly.",
      );
    return publicRequest(new URL(result.headers.location, url).href, {
      method,
      headers,
      redirects: redirects - 1,
      maxBytes,
    });
  }
  return result;
}
