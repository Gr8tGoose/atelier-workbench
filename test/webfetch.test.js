import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { syncBuiltinESMExports } from "node:module";
import { fetchPage } from "../server/web-tools.js";

// The public-address check stays real; only the connection is pointed here.
test("page downloads are bounded in time, size, redirects and encoding", async () => {
  let handler, closed;
  const server = http.createServer((req, res) => {
    req.socket.once("close", () => closed++);
    handler(req, res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const real = http.get;
  http.get = (url, options, callback) =>
    real(
      { ...options, lookup: undefined, host: "127.0.0.1", port: server.address().port, path: url.pathname },
      callback,
    );
  syncBuiltinESMExports();
  const get = (run, signal) => {
    handler = run;
    closed = 0;
    return fetchPage("http://93.184.216.34/", 0, signal);
  };
  const html = (res, extra = {}) => res.writeHead(200, { "content-type": "text/html", ...extra });
  const forever = (res) => {
    const timer = setInterval(() => res.write("y".repeat(1000)), 20);
    res.on("close", () => clearInterval(timer));
  };
  try {
    await assert.rejects(get((q, res) => (html(res), forever(res)), AbortSignal.timeout(300)), /timed out/);
    await assert.rejects(get((q, res) => (html(res, { "content-encoding": "gzip" }), res.end("x"))), /compressed/);
    await assert.rejects(get((q, res) => (html(res), res.end("x".repeat(1_000_001)))), /1 MB/);
    const page = await get((q, res) => {
      if (q.url === "/done") return (html(res, { "content-type": "text/html; charset=windows-1252" }), res.end(Buffer.from([0x93, 0xe9])));
      res.writeHead(302, { location: "/done" });
      forever(res);
    });
    assert.equal(page.html, "“é");
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(closed, 2);
    await assert.rejects(get((q, res) => res.writeHead(302, { location: "http://127.0.0.1/" }).end()), /Private/);
    await assert.rejects(get((q, res) => res.writeHead(302, { location: "/" }).end()), /Too many/);
  } finally {
    http.get = real;
    syncBuiltinESMExports();
    server.closeAllConnections();
    server.close();
  }
});
