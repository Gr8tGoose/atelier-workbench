import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const worker = fileURLToPath(new URL("./pdf-worker.js", import.meta.url));
const problems = {
  encrypted: "This PDF is encrypted or restricted. Save an unprotected copy first.",
  corrupt: "This PDF is damaged and could not be read.",
  pages: "PDFs are limited to 100 pages.",
  text: "This PDF holds more than 400,000 characters of text.",
  timeout: "This PDF took too long to read.",
};
const fail = (kind) =>
  Object.assign(new Error(problems[kind] || problems.corrupt), { status: 400 });

let tail = Promise.resolve();
function parse(bytes, timeout) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ["--max-old-space-size=256", worker],
      // No inherited environment: the parser needs no tokens or settings.
      { stdio: ["pipe", "pipe", "ignore"], env: {} },
    );
    const out = [];
    let size = 0,
      expired = false;
    const timer = setTimeout(() => {
      expired = true;
      child.kill("SIGKILL");
    }, timeout);
    child.stdout.on("data", (chunk) => {
      size += chunk.length;
      if (size > 8_000_000) child.kill("SIGKILL");
      else out.push(chunk);
    });
    child.stdin.on("error", () => {});
    child.on("error", () => reject(fail("corrupt")));
    child.on("close", () => {
      clearTimeout(timer);
      if (expired) return reject(fail("timeout"));
      let result;
      try {
        result = JSON.parse(Buffer.concat(out).toString("utf8"));
      } catch {
        return reject(fail("corrupt"));
      }
      if (result.error) return reject(fail(result.error));
      resolve(result.pages);
    });
    child.stdin.end(bytes);
  });
}
// One PDF at a time.
export function readPdf(bytes, timeout = 30_000) {
  const next = tail.then(() => parse(bytes, timeout));
  tail = next.catch(() => {});
  return next;
}
