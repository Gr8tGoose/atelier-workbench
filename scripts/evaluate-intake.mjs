#!/usr/bin/env node
// Runs the synthetic intake evaluation against a throwaway Atelier install.
//
//   ATELIER_DATA_DIR=$(mktemp -d) PORT=4799 node server/index.js
//   node scripts/evaluate-intake.mjs --base-url http://127.0.0.1:4799 --model <name>
//
// Uses only Node. It refuses port 4391 and any install that already holds
// intake projects or data apps. It removes the projects it creates.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { scoreCase, totals } from "../eval/intake/score.mjs";

const root = fileURLToPath(new URL("../eval/intake/", import.meta.url));
const MAX_CASES = 6,
  MAX_CHUNKS = 12;

export function textPdf(pages) {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>"];
  const kids = pages.map((lines) => {
    const stream = lines
      .map((l, i) => `BT /F1 10 Tf 40 ${750 - i * 18} Td (${l.replace(/[()\\]/g, "\\$&")}) Tj ET`)
      .join("\n");
    objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${objects.length} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    return `${objects.length} 0 R`;
  });
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n";
  const offsets = objects.map((o, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

export function checkBaseUrl(value) {
  if (!value) throw new Error("--base-url is required.");
  const url = new URL(value);
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
    throw new Error("--base-url must be a local http address.");
  if (url.port === "4391")
    throw new Error("Port 4391 is the installed app. Start a temporary one.");
  if (!url.port) throw new Error("Give the port in --base-url.");
  return url.origin;
}

async function main() {
  const { values } = parseArgs({
    options: {
      "base-url": { type: "string" },
      model: { type: "string" },
      out: { type: "string" },
      "timeout-seconds": { type: "string", default: "300" },
    },
  });
  const base = checkBaseUrl(values["base-url"]);
  if (!values.model) throw new Error("--model is required.");
  const timeout = Number(values["timeout-seconds"]) * 1000;
  if (!(timeout > 0)) throw new Error("--timeout-seconds must be a positive number.");
  const { cases } = JSON.parse(await readFile(path.join(root, "cases.json"), "utf8"));
  const expected = JSON.parse(await readFile(path.join(root, "expected.json"), "utf8"));
  if (!cases.length || cases.length > MAX_CASES) throw new Error("Use 1 to 6 cases.");
  const planned = cases.reduce((n, c) => n + c.pages.length, 0);
  if (planned > MAX_CHUNKS) throw new Error("The cases exceed 12 sections.");

  const api = async (route, body, method = body ? "POST" : "GET") => {
    const response = await fetch(`${base}/api${route}`, {
      method,
      headers: { "Content-Type": "application/json", Origin: base },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(`${route}: ${data.error || response.status}`);
    return data;
  };
  const health = await api("/health");
  if (health.mode !== "local single-operator")
    throw new Error("Run against a temporary single-operator install.");
  if ((await api("/intake/projects")).length || (await api("/apps")).length)
    throw new Error("This install already holds data. Use a new, empty data directory.");

  const report = {
    startedAt: new Date().toISOString(),
    baseUrl: base,
    model: values.model,
    appVersion: health.version,
    cases: [],
  };
  const out = path.resolve(
    values.out || path.join(root, "results", `${report.startedAt.replace(/[:.]/g, "-")}.json`),
  );
  await mkdir(path.dirname(out), { recursive: true });
  // Claim the file first so a long run never overwrites earlier evidence.
  await writeFile(out, "{}", { flag: "wx" });
  const save = () => writeFile(out, JSON.stringify(report, null, 2));

  let sections = 0;
  for (const spec of cases) {
    const result = { id: spec.id, title: spec.title, pass: false, fields: [], problems: [] };
    report.cases.push(result);
    const started = Date.now();
    let project;
    try {
      project = await api("/intake/projects", { name: `eval ${spec.id}` });
      const bytes =
        spec.kind === "pdf" ? textPdf(spec.pages) : Buffer.from(spec.pages.flat().join("\n"));
      const source = await api(`/intake/projects/${project.id}/sources`, {
        name: `${spec.id}.${spec.kind === "pdf" ? "pdf" : "txt"}`,
        content: bytes.toString("base64"),
      });
      let batch = await api(`/intake/projects/${project.id}/batches`, {
        name: spec.id,
        sourceIds: [source.id],
        fields: spec.fields,
        model: values.model,
      });
      result.chunks = batch.progress.total;
      sections += result.chunks;
      if (sections > MAX_CHUNKS) throw new Error("The run exceeds 12 sections.");
      await api(`/intake/batches/${batch.id}/run`, {});
      do {
        if (Date.now() - started > timeout) {
          await api(`/intake/batches/${batch.id}/cancel`, {}).catch(() => {});
          throw new Error("Timed out.");
        }
        await new Promise((r) => setTimeout(r, 250));
        batch = await api(`/intake/batches/${batch.id}`);
      } while (batch.status === "running");
      Object.assign(result, scoreCase(spec, expected[spec.id], batch), {
        status: batch.status,
        error: batch.error || "",
        warnings: batch.warnings,
        rejected: batch.rejected,
      });
    } catch (e) {
      // A case that did not finish still counts every one of its fields.
      result.error = e.message;
      result.problems.push(e.message);
      result.fields = spec.fields.map((f) => ({
        id: f.id,
        label: f.label,
        expected: expected[spec.id]?.[f.id] ?? null,
        proposed: null,
        candidates: [],
        result: "unscored",
      }));
    } finally {
      result.seconds = Math.round((Date.now() - started) / 100) / 10;
      if (project)
        await api(`/intake/projects/${project.id}`, { confirmName: project.name }, "DELETE").catch(
          (e) => result.problems.push(`Cleanup: ${e.message}`),
        );
      report.totals = totals(report.cases, cases.length);
      // An unfinished run must never read as a pass.
      if (report.cases.length < cases.length) report.totals.pass = false;
      await save();
      console.log(`${result.pass ? "PASS" : "FAIL"} ${spec.id} (${result.seconds}s)`);
      for (const f of result.fields.filter((f) => !["correct", "blank"].includes(f.result)))
        console.log(`  ${f.result}: ${f.label} = ${JSON.stringify(f.proposed)}`);
    }
  }
  report.finishedAt = new Date().toISOString();
  report.totals = totals(report.cases, cases.length);
  await save();
  const t = report.totals;
  console.log(
    `${t.casesPassed}/${t.casesExpected} cases · ${t.fields} fields: ${t.proposed} proposed, ${t.correct} correct, ${t.missed} missed, ${t.wrong} wrong, ${t.blank} correctly blank, ${t.unscored} unscored`,
  );
  console.log(`Evidence: ${out}`);
  process.exitCode = t.pass ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 2;
  });
