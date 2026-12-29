// Local AI, saved artifacts and repeatable workflows. Nothing here reads app
// tables, runs code or sends anything anywhere but the Ollama on this computer.
import { randomUUID } from "node:crypto";
import { parse } from "csv-parse/sync";
import { CSV_GUARD } from "../shared/records.js";

export const LIMITS = {
  text: 200_000,
  // UTF-8 bytes of instruction plus input, sized for the small context below.
  aiBytes: 8_000,
  instruction: 4_000,
  name: 100,
  steps: 10,
  workflows: 50,
  artifacts: 500,
  runs: 100,
  minInterval: 5,
  maxInterval: 10_080,
};
const OPERATIONS = ["trim", "dedupe", "sort", "json-format", "csv-to-json", "json-to-csv"];
const FORMATS = ["text", "markdown", "json", "csv"];
// Own record kinds, so nothing left over from older versions is picked up.
const ARTIFACTS = "wbArtifacts",
  WORKFLOWS = "wbWorkflows",
  RUNS = "wbRuns";
// Kept small so a 16 GB computer stays responsive.
const OPTIONS = { num_ctx: 4096, num_predict: 768, temperature: 0.2 };

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const stamp = () => new Date().toISOString();
const string = (value, label, max, { empty = false } = {}) => {
  if (typeof value !== "string" || (!empty && !value.trim()))
    throw fail(`${label} is required.`);
  if (value.length > max)
    throw fail(`${label} must be ${max.toLocaleString("en-US")} characters or fewer.`);
  return value;
};

const lines = (text) => text.replace(/(\r?\n)+$/, "").split(/\r?\n/);
const json = (text) => {
  try {
    return JSON.parse(text);
  } catch (e) {
    throw fail(`Input is not valid JSON: ${e.message}`);
  }
};
function toCsv(data) {
  if (
    !Array.isArray(data) ||
    !data.length ||
    data.some((x) => !x || typeof x !== "object" || Array.isArray(x))
  )
    throw fail("json-to-csv needs a non-empty array of objects.");
  const columns = [...new Set(data.flatMap((x) => Object.keys(x)))];
  if (!columns.length) throw fail("json-to-csv found no columns.");
  // Same reversible formula guard as app exports.
  const cell = (v) => {
    let s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    if (typeof v !== "number" && (/^[=+@\-\t\r]/.test(s) || s.startsWith(CSV_GUARD)))
      s = CSV_GUARD + s;
    return `"${s.replaceAll('"', '""')}"`;
  };
  return [
    columns.map(cell).join(","),
    ...data.map((row) =>
      columns.map((c) => cell(Object.hasOwn(row, c) ? row[c] : "")).join(","),
    ),
  ].join("\r\n");
}
function fromCsv(text) {
  const unguard = (v) => (v.startsWith(CSV_GUARD) ? v.slice(CSV_GUARD.length) : v);
  const rows = parse(text, { bom: true, skip_empty_lines: true });
  if (!rows.length) throw fail("csv-to-json needs a header row.");
  const header = rows[0].map(unguard);
  if (new Set(header).size !== header.length)
    throw fail("csv-to-json needs unique column names.");
  return JSON.stringify(
    rows.slice(1).map((row) => Object.fromEntries(header.map((h, i) => [h, unguard(row[i])]))),
    null,
    2,
  );
}
export function transform(operation, text) {
  switch (operation) {
    case "trim":
      return text.split(/\r?\n/).map((x) => x.trim()).join("\n").trim();
    case "dedupe":
      return [...new Set(lines(text))].join("\n");
    case "sort":
      return lines(text).sort((a, b) => a.localeCompare(b)).join("\n");
    case "json-format":
      return JSON.stringify(json(text), null, 2);
    case "csv-to-json":
      return fromCsv(text);
    case "json-to-csv":
      return toCsv(json(text));
    default:
      throw fail("Unknown transform.");
  }
}

function ollamaAddress() {
  const url = new URL(process.env.ATELIER_OLLAMA_URL || "http://127.0.0.1:11434");
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
    throw new Error("ATELIER_OLLAMA_URL must point at Ollama on this computer.");
  return url.origin;
}

export function registerWorkbench(server, { store, audit }) {
  const ollama = ollamaAddress();
  const timeout = Number(process.env.ATELIER_AI_TIMEOUT_MS) || 180_000;
  const running = new Map(); // workflow id -> AbortController

  // One inference at a time. Workflow steps wait their turn.
  let tail = Promise.resolve(),
    waiting = 0;
  const inTurn = async (work, signal) => {
    const before = tail;
    let release;
    tail = new Promise((r) => (release = r));
    waiting++;
    let stop;
    try {
      await Promise.race([
        before,
        new Promise((_, reject) => {
          stop = () => reject(fail("Cancelled."));
          if (signal?.aborted) stop();
          signal?.addEventListener("abort", stop);
        }),
      ]);
      return await work();
    } finally {
      signal?.removeEventListener("abort", stop);
      waiting--;
      before.then(release);
    }
  };

  const callOllama = async (path, body, signal) => {
    const limit = AbortSignal.timeout(body ? timeout : 5_000);
    let response, data;
    try {
      response = await fetch(ollama + path, {
        method: body ? "POST" : "GET",
        headers: body ? { "Content-Type": "application/json" } : {},
        body: body && JSON.stringify(body),
        redirect: "error",
        signal: signal ? AbortSignal.any([signal, limit]) : limit,
      });
      data = await response.json();
    } catch {
      if (signal?.aborted) throw fail("Cancelled.");
      if (limit.aborted) throw fail("Ollama did not answer in time.", 504);
      throw fail("Ollama is not reachable on this computer. Start it and try again.", 503);
    }
    if (!response.ok)
      throw fail(`Ollama: ${String(data?.error || response.status).slice(0, 300)}`, 502);
    return data;
  };
  // Only models stored on this computer. Cloud entries are listed by Ollama too.
  const localModels = async (signal) => {
    const data = await callOllama("/api/tags", undefined, signal);
    return (data.models || [])
      .filter(
        (m) =>
          !m.remote_host &&
          !m.remote_model &&
          !/(:|-)cloud$/i.test(m.name) &&
          !/(:|-)cloud$/i.test(m.model || ""),
      )
      .sort((a, b) => (a.size || 0) - (b.size || 0));
  };
  const tooLong = (input, instruction) => {
    if (Buffer.byteLength(input) + Buffer.byteLength(instruction) > LIMITS.aiBytes)
      throw fail(
        `The instruction and input together must be ${LIMITS.aiBytes.toLocaleString("en-US")} bytes or fewer for local AI.`,
      );
  };
  const checkAi = ({ model, instruction }) => ({
    model: string(model, "Model", 200),
    instruction: string(instruction, "Instruction", LIMITS.instruction),
  });
  const generate = async (step, input, signal) => {
    string(input, "AI input", LIMITS.text);
    tooLong(input, step.instruction);
    // Checked before any text is sent. Nothing is ever downloaded.
    const models = await localModels(signal);
    if (!models.some((m) => m.name === step.model || m.name === `${step.model}:latest`))
      throw fail(
        `"${step.model}" is not a model installed on this computer. Cloud and remote models are not allowed.`,
      );
    const data = await callOllama(
      "/api/chat",
      {
        model: step.model,
        messages: [
          { role: "system", content: step.instruction },
          { role: "user", content: input },
        ],
        stream: false,
        think: false,
        keep_alive: 0,
        // Refuse text that does not fit instead of silently dropping some.
        truncate: false,
        shift: false,
        options: OPTIONS,
      },
      signal,
    );
    if (data.remote_host || data.remote_model)
      throw fail("Ollama answered from a remote model, so the answer was discarded.", 502);
    const output = data?.message?.content;
    if (data.done_reason === "length")
      throw fail(
        `The answer passed the ${OPTIONS.num_predict}-token limit, so the incomplete result was discarded.`,
        502,
      );
    if (data.prompt_eval_count >= OPTIONS.num_ctx - 8)
      throw fail("The input did not fit the model's context. Shorten it.", 502);
    if (typeof output !== "string" || !output.trim())
      throw fail("The model returned no text.", 502);
    if (output.length > LIMITS.text) throw fail("The model's answer is too long.", 502);
    return output;
  };

  const saveArtifact = ({ name, content, format = "text", source }) => {
    if (!FORMATS.includes(format)) throw fail(`Format must be one of ${FORMATS.join(", ")}.`);
    if (store.list(ARTIFACTS).length >= LIMITS.artifacts)
      throw fail("The artifact library is full. Delete some artifacts first.");
    return store.save(ARTIFACTS, {
      id: randomUUID(),
      name,
      content,
      format,
      ...(source ? { source } : {}),
      createdAt: stamp(),
    });
  };

  const definition = (body) => {
    if (!Array.isArray(body.steps) || !body.steps.length || body.steps.length > LIMITS.steps)
      throw fail(`A workflow needs 1 to ${LIMITS.steps} steps.`);
    const steps = body.steps.map((s) => {
      if (s?.type === "transform" && OPERATIONS.includes(s.operation))
        return { type: "transform", operation: s.operation };
      if (s?.type === "ai") return { type: "ai", ...checkAi(s) };
      throw fail("Each step must be a known transform or an AI instruction.");
    });
    const interval = body.intervalMinutes ?? null;
    if (
      interval !== null &&
      (!Number.isInteger(interval) || interval < LIMITS.minInterval || interval > LIMITS.maxInterval)
    )
      throw fail(`The interval must be ${LIMITS.minInterval} to ${LIMITS.maxInterval} minutes.`);
    const enabled = body.enabled === true;
    if (enabled && interval === null) throw fail("Choose an interval before enabling a schedule.");
    return {
      name: string(body.name, "Name", LIMITS.name).trim(),
      input: string(body.input, "Input", LIMITS.text),
      steps,
      intervalMinutes: interval,
      enabled,
    };
  };
  const nextTime = (w) =>
    w.enabled ? new Date(Date.now() + w.intervalMinutes * 60_000).toISOString() : null;
  const workflow = (id) => {
    const w = store.get(WORKFLOWS, id);
    if (!w) throw fail("Workflow not found.", 404);
    return w;
  };

  const run = async (w, trigger) => {
    if (running.has(w.id)) throw fail("This workflow is already running.", 409);
    const controller = new AbortController();
    running.set(w.id, controller);
    const result = {
      id: randomUUID(),
      workflowId: w.id,
      workflowName: w.name,
      trigger,
      status: "running",
      output: "",
      steps: w.steps.map((s, index) => ({
        index,
        type: s.type,
        ...(s.type === "ai" ? { model: s.model } : { operation: s.operation }),
        status: "pending",
      })),
      startedAt: stamp(),
    };
    try {
      store.save(RUNS, result);
      let value = w.input,
        started,
        current;
      try {
        for (const [i, step] of w.steps.entries()) {
          current = result.steps[i];
          current.status = "running";
          started = performance.now();
          store.save(RUNS, result);
          if (step.type === "ai")
            value = await inTurn(() => generate(step, value, controller.signal), controller.signal);
          else value = transform(step.operation, value);
          if (controller.signal.aborted) throw fail("Cancelled.");
          if (value.length > LIMITS.text) throw fail("Step output is too large.");
          current.status = "succeeded";
          current.ms = Math.round(performance.now() - started);
        }
        const last = w.steps.at(-1);
        const format =
          last.type === "ai"
            ? "markdown"
            : ["json-format", "csv-to-json"].includes(last.operation)
              ? "json"
              : last.operation === "json-to-csv"
                ? "csv"
                : "text";
        result.output = value;
        result.artifactId = saveArtifact({
          name: `${w.name} · ${result.startedAt.slice(0, 16).replace("T", " ")} UTC`,
          content: value,
          format,
          source: `workflow:${w.id}`,
        }).id;
        result.status = "succeeded";
      } catch (e) {
        const cancelled = controller.signal.aborted;
        result.status = cancelled ? "cancelled" : "failed";
        result.error = cancelled ? "Cancelled." : e.message;
        if (current?.status === "running") {
          current.status = result.status;
          current.ms = Math.round(performance.now() - started);
          current.error = result.error;
        }
        for (const s of result.steps) if (s.status === "pending") s.status = "skipped";
      }
      result.finishedAt = stamp();
      store.save(RUNS, result);
      for (const old of store.list(RUNS).slice(LIMITS.runs))
        if (old.status !== "running") store.remove(RUNS, old.id);
      const latest = store.get(WORKFLOWS, w.id);
      if (latest) {
        latest.lastRunAt = result.finishedAt;
        latest.lastStatus = result.status;
        if (result.status === "succeeded") latest.failures = 0;
        else if (result.status === "failed" && trigger === "schedule")
          latest.failures = (latest.failures || 0) + 1;
        if (latest.enabled && latest.failures >= 3) {
          latest.enabled = false;
          latest.nextRunAt = null;
          latest.version++;
          latest.pausedReason = `Paused after 3 failed scheduled runs: ${result.error}`;
        }
        store.save(WORKFLOWS, latest);
      }
      audit("workflow", `Ran ${w.name}`, result.status, { runId: result.id, trigger });
      return result;
    } finally {
      running.delete(w.id);
    }
  };

  // Start-up: close out interrupted runs and do not replay missed schedules.
  for (const r of store.list(RUNS))
    if (r.status === "running") {
      for (const s of r.steps)
        s.status = s.status === "running" ? "failed" : s.status === "pending" ? "skipped" : s.status;
      store.save(RUNS, {
        ...r,
        status: "failed",
        error: "Interrupted because Atelier stopped.",
        finishedAt: stamp(),
      });
    }
  for (const w of store.list(WORKFLOWS))
    if (w.enabled && !(Date.parse(w.nextRunAt) > Date.now()))
      store.save(WORKFLOWS, { ...w, nextRunAt: nextTime(w) });

  setInterval(
    () => {
      try {
        for (const w of store.list(WORKFLOWS)) {
          if (!w.enabled || running.has(w.id) || Date.parse(w.nextRunAt) > Date.now()) continue;
          w.nextRunAt = nextTime(w);
          store.save(WORKFLOWS, w);
          run(w, "schedule").catch((e) => console.error("Scheduled run failed:", e.message));
        }
      } catch (e) {
        console.error("Scheduler error:", e.message);
      }
    },
    Number(process.env.ATELIER_SCHEDULER_MS) || 15_000,
  ).unref();

  const route = (fn) => async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };
  const base = "/api/workbench";
  const body = (req) => req.body || {};
  server.get(
    `${base}/status`,
    route(async (_req, res) => {
      try {
        const names = (await localModels()).map((m) => m.name);
        res.json({
          // Smallest first; the first one is the safe default.
          ollama: { available: true, models: names, defaultModel: names[0] ?? null },
        });
      } catch (e) {
        res.json({ ollama: { available: false, models: [], error: e.message } });
      }
    }),
  );
  server.post(
    `${base}/ai`,
    route(async (req, res) => {
      const step = checkAi(body(req));
      const input = string(body(req).input, "Input", LIMITS.text);
      tooLong(input, step.instruction);
      if (waiting) throw fail("The local model is busy. Try again when it finishes.", 409);
      const controller = new AbortController();
      res.on("close", () => !res.writableFinished && controller.abort());
      const output = await inTurn(() => generate(step, input, controller.signal), controller.signal);
      res.json({ output, model: step.model });
    }),
  );
  server.get(`${base}/artifacts`, (_req, res) => res.json(store.list(ARTIFACTS)));
  server.post(
    `${base}/artifacts`,
    route(async (req, res) => {
      const { name, content, format, source } = body(req);
      res.json(
        saveArtifact({
          name: string(name, "Name", LIMITS.name).trim(),
          content: string(content, "Content", LIMITS.text),
          format,
          source: source == null ? undefined : string(source, "Source", 200, { empty: true }),
        }),
      );
    }),
  );
  server.delete(`${base}/artifacts/:id`, (req, res) => {
    store.remove(ARTIFACTS, req.params.id);
    res.json({ ok: true });
  });
  server.get(`${base}/workflows`, (_req, res) => res.json(store.list(WORKFLOWS)));
  server.get(
    `${base}/workflows/:id`,
    route(async (req, res) => res.json(workflow(req.params.id))),
  );
  server.post(
    `${base}/workflows`,
    route(async (req, res) => {
      if (store.list(WORKFLOWS).length >= LIMITS.workflows)
        throw fail(`There can be at most ${LIMITS.workflows} workflows.`);
      const w = definition(body(req));
      res.json(
        store.save(WORKFLOWS, {
          id: randomUUID(),
          ...w,
          version: 1,
          nextRunAt: nextTime(w),
          createdAt: stamp(),
        }),
      );
    }),
  );
  server.put(
    `${base}/workflows/:id`,
    route(async (req, res) => {
      const old = workflow(req.params.id);
      if (body(req).version !== old.version)
        throw fail("This workflow changed. Reload it and try again.", 409);
      const w = definition(body(req));
      res.json(
        store.save(WORKFLOWS, {
          id: old.id,
          ...w,
          version: old.version + 1,
          nextRunAt: nextTime(w),
          lastRunAt: old.lastRunAt,
          lastStatus: old.lastStatus,
          createdAt: old.createdAt,
        }),
      );
    }),
  );
  server.delete(`${base}/workflows/:id`, (req, res) => {
    running.get(req.params.id)?.abort();
    store.remove(WORKFLOWS, req.params.id);
    res.json({ ok: true });
  });
  server.post(
    `${base}/workflows/:id/run`,
    route(async (req, res) => res.json(await run(workflow(req.params.id), "manual"))),
  );
  server.post(
    `${base}/workflows/:id/cancel`,
    route(async (req, res) => {
      const controller = running.get(req.params.id);
      if (!controller) throw fail("This workflow is not running.", 409);
      controller.abort();
      res.json({ ok: true });
    }),
  );
  server.get(`${base}/runs`, (_req, res) => res.json(store.list(RUNS)));
}
