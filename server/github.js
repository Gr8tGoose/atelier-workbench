import { spawn } from "node:child_process";
import { compareText } from "./diff.js";
export function gh(args, input) {
  return new Promise((resolve, reject) => {
    const p = spawn("gh", args, {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, GH_PROMPT_DISABLED: "1" },
    });
    let out = "",
      err = "";
    const timer = setTimeout(() => p.kill("SIGTERM"), 25000);
    p.stdout.on("data", (b) => {
      out += b;
      if (out.length > 5_000_000) p.kill();
    });
    p.stderr.on("data", (b) => (err += b));
    p.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    p.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0)
        reject(
          new Error(
            err
              .replace(/gh[pousr]_[A-Za-z0-9]+/g, "[redacted]")
              .slice(0, 500) || "GitHub CLI request failed.",
          ),
        );
      else {
        try {
          resolve(JSON.parse(out));
        } catch {
          resolve(out);
        }
      }
    });
    p.stdin.end(input ? JSON.stringify(input) : undefined);
  });
}
const api = (endpoint, data) =>
  gh(
    ["api", endpoint, ...(data ? ["--method", "POST", "--input", "-"] : [])],
    data,
  );
export function safeFiles(files) {
  if (!files || typeof files !== "object" || Array.isArray(files))
    throw new Error("Project files must be an object of file paths and text.");
  const result = {};
  for (const [path, content] of Object.entries(files)) {
    if (
      !path ||
      path.length > 180 ||
      path.startsWith("/") ||
      ["__proto__", "constructor", "prototype"].includes(path) ||
      path.includes("\\") ||
      path.split("/").some((p) => p === ".." || p === "." || p === "") ||
      /(^|\/)\.env($|\.)|(^|\/)(id_rsa|id_ed25519)|\.pem$/i.test(path)
    )
      throw new Error(`Unsafe export path: ${path}`);
    if (typeof content !== "string" || content.length > 1_000_000)
      throw new Error("Each file must be text and below 1 MB.");
    if (
      /-----BEGIN .*PRIVATE KEY-----|\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}|\bsk-[A-Za-z0-9_-]{25,}/.test(
        content,
      )
    )
      throw new Error(
        `Possible credential in ${path}. Remove it before export.`,
      );
    result[path] = content;
  }
  if (!Object.keys(result).length || Object.keys(result).length > 100)
    throw new Error("Export requires 1–100 files.");
  return result;
}
function safeDiff(left, right) {
  try {
    return compareText({ left, right }).text;
  } catch {
    return "Too large to show line by line. The whole file will be replaced.";
  }
}
export async function githubStatus() {
  try {
    const user = await api("user");
    return { connected: true, login: user.login };
  } catch {
    return {
      connected: false,
      message:
        "Install GitHub CLI, then run gh auth login on this host. Each installation uses its own account.",
    };
  }
}
// Data files from an earlier Atelier export that the new one no longer has.
async function staleFiles(repository, sha, files) {
  if (!files["index.html"]?.includes('id="atelier-seed"')) return [];
  let listing;
  try {
    listing = await api(`repos/${repository}/contents?ref=${sha}`);
  } catch (e) {
    if (String(e.message).includes("404")) return [];
    throw e;
  }
  const names = listing.filter((f) => f.type === "file").map((f) => f.name);
  if (!names.includes("index.html")) return [];
  const index = await api(`repos/${repository}/contents/index.html?ref=${sha}`);
  if (
    !Buffer.from(index.content || "", "base64")
      .toString("utf8")
      .includes('id="atelier-seed"')
  )
    return [];
  return names.filter(
    (n) => /^(data-\d+\.js|records\.csv)$/.test(n) && !Object.hasOwn(files, n),
  );
}
export async function previewDelivery(files, repository) {
  files = safeFiles(files);
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository))
    throw new Error("Use owner/repository.");
  const repo = await api(`repos/${repository}`);
  if (!repo.permissions?.push) throw new Error("Write access is required.");
  const ref = await api(
    `repos/${repository}/git/ref/heads/${encodeURIComponent(repo.default_branch)}`,
  );
  const changes = [];
  for (const [name, content] of Object.entries(files)) {
    let old = "";
    let exists = false;
    try {
      const value = await api(
        `repos/${repository}/contents/${encodeURIComponent(name).replace(/%2F/g, "/")}?ref=${encodeURIComponent(ref.object.sha)}`,
      );
      if (value.type !== "file")
        throw new Error("The destination path is not a file.");
      old = Buffer.from(value.content || "", "base64").toString("utf8");
      exists = true;
    } catch (e) {
      if (!String(e.message).includes("404")) throw e;
    }
    changes.push({
      name,
      status: !exists ? "added" : old === content ? "unchanged" : "modified",
      diff: safeDiff(old, content),
    });
  }
  for (const name of await staleFiles(repository, ref.object.sha, files))
    changes.push({
      name,
      status: "removed",
      diff: "Left over from an earlier export. It will be deleted.",
    });
  return {
    repository: repo.full_name || repository,
    visibility: repo.private ? "private" : "public",
    baseSha: ref.object.sha,
    changes,
  };
}
export async function publishProject({
  files,
  repository,
  newRepository = false,
  visibility = "private",
  title = "Project delivery",
  baseSha,
}) {
  files = safeFiles(files);
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository))
    throw new Error("Use owner/repository.");
  const user = await api("user");
  if (newRepository) {
    const [owner, name] = repository.split("/");
    if (owner.toLowerCase() !== user.login.toLowerCase())
      throw new Error("New repositories must belong to the connected account.");
    await api("user/repos", {
      name,
      private: visibility !== "public",
      auto_init: true,
      description: "Built with Atelier",
    });
  }
  const repo = await api(`repos/${repository}`);
  if (!repo.permissions?.push)
    throw new Error(
      "The connected account needs write access to this repository.",
    );
  const base = repo.default_branch;
  const ref = await api(
    `repos/${repository}/git/ref/heads/${encodeURIComponent(base)}`,
  );
  if (!newRepository && (!baseSha || baseSha !== ref.object.sha))
    throw new Error(
      "The repository changed or has not been reviewed. Preview the current diff before delivery.",
    );
  const parent = await api(`repos/${repository}/git/commits/${ref.object.sha}`);
  const branch = `atelier/delivery-${Date.now()}`;
  const entries = [];
  for (const [path, content] of Object.entries(files)) {
    const blob = await api(`repos/${repository}/git/blobs`, {
      content,
      encoding: "utf-8",
    });
    entries.push({ path, mode: "100644", type: "blob", sha: blob.sha });
  }
  for (const path of await staleFiles(repository, ref.object.sha, files))
    entries.push({ path, mode: "100644", type: "blob", sha: null });
  const tree = await api(`repos/${repository}/git/trees`, {
    base_tree: parent.tree.sha,
    tree: entries,
  });
  const commit = await api(`repos/${repository}/git/commits`, {
    message: title,
    tree: tree.sha,
    parents: [ref.object.sha],
  });
  await api(`repos/${repository}/git/refs`, {
    ref: `refs/heads/${branch}`,
    sha: commit.sha,
  });
  const pr = await api(`repos/${repository}/pulls`, {
    title,
    head: branch,
    base,
    body: "Project delivery from Atelier. Review the changed files and run the project checks before merging. No workspace configuration or credentials are included.",
  });
  return { url: pr.html_url, branch, repository, commit: commit.sha };
}
