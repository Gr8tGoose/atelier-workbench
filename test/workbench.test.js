import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openStore } from "../server/store.js";
import { transform } from "../server/workbench.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (check) => {
  for (let i = 0; i < 100; i++) {
    const value = await check();
    if (value) return value;
    await wait(30);
  }
  throw new Error("Timed out waiting.");
};
// Stands in for Ollama so requests and failures can be controlled.
async function fakeOllama(port) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let text = "";
    req.on("data", (c) => (text += c));
    req.on("end", () => {
      const body = text && JSON.parse(text);
      if (body) seen.push(body);
      const send = (status, data) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(data));
      };
      if (req.url === "/api/tags")
        return send(200, {
          models: [
            { name: "slow", size: 30 },
            { name: "cut", size: 20 },
            { name: "test-model:latest", size: 10 },
            { name: "far:cloud", size: 1, remote_host: "https://ollama.com" },
            { name: "relay", size: 1, remote_model: "big" },
          ],
        });
      if (body.model === "slow") return;
      send(200, {
        message: { content: `AI:${body.messages[1].content}` },
        done_reason: body.model === "cut" ? "length" : "stop",
      });
    });
  });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  return {
    seen,
    close: () => (
      server.closeAllConnections(),
      new Promise((r) => server.close(r))
    ),
  };
}
async function start(
  port,
  { dir, shared, ollama = port + 100, env = {} } = {},
) {
  dir ??= mkdtempSync(path.join(tmpdir(), "atelier-w-"));
  const origin = `http://127.0.0.1:${port}`;
  const all = {
    ...process.env,
    ATELIER_DATA_DIR: dir,
    PORT: String(port),
    ATELIER_OLLAMA_URL: `http://127.0.0.1:${ollama}`,
    ATELIER_SCHEDULER_MS: "40",
    ...(shared ? { ATELIER_SHARED: "1" } : {}),
    ...env,
  };
  if (shared)
    for (const role of ["admin", "editor", "viewer"])
      spawnSync(process.execPath, ["server/add-user.js", role, role], {
        env: { ...all, ATELIER_PASSWORD: "test-password-123" },
      });
  const child = spawn(process.execPath, ["server/index.js"], {
    env: all,
    stdio: "ignore",
  });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(origin + "/api/health")).ok) break;
    } catch {}
    await wait(40);
  }
  const call = async (route, body, method, cookie) => {
    const r = await fetch(origin + "/api" + route, {
      method: method || (body ? "POST" : "GET"),
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body && JSON.stringify(body),
    });
    return {
      status: r.status,
      data: await r.json(),
      cookie: r.headers.get("set-cookie"),
    };
  };
  const stop = async (keep) => {
    child.kill();
    await new Promise((r) => child.once("exit", r));
    if (!keep) rmSync(dir, { recursive: true, force: true });
  };
  return { call, stop, dir };
}
const flow = (steps, extra = {}) => ({
  name: "Flow",
  input: " b \n a \n a ",
  steps,
  ...extra,
});
const t = (operation) => ({ type: "transform", operation });
const ai = (model = "test-model") => ({
  type: "ai",
  model,
  instruction: "Echo",
});
const due = (dir, id) => {
  const store = openStore(dir);
  const w = store.get("wbWorkflows", id);
  w.nextRunAt = new Date(Date.now() - 1000).toISOString();
  store.save("wbWorkflows", w);
  store.db.close();
};

test("transforms are exact and CSV round-trips with the formula guard", () => {
  assert.equal(transform("trim", " a \n\n b \n"), "a\nb");
  assert.equal(
    transform("sort", "item10\nitem2\nAlpha\nalpha\n"),
    "Alpha\nalpha\nitem2\nitem10",
  );
  assert.throws(
    () => transform("json-to-csv", '[{"value":{"nested":true}}]'),
    /Nested/,
  );
  assert.throws(
    () => transform("json-to-csv", '[{"id":9007199254740993}]'),
    /rounded/,
  );
  assert.equal(
    transform(
      "sort",
      transform("dedupe", transform("trim", " b \n a \n a \n")),
    ),
    "a\nb",
  );
  const rows = [{ name: "=1+1", note: "'kept", n: -2 }];
  const csv = transform("json-to-csv", JSON.stringify(rows));
  assert.match(csv, /"'\u200B=1\+1"/);
  assert.deepEqual(JSON.parse(transform("csv-to-json", csv)), [
    { name: "=1+1", note: "'kept", n: "-2" },
  ]);
  assert.throws(() => transform("csv-to-json", "a,a\n1,2"), /unique/);
  assert.throws(() => transform("json-format", "{"), /valid JSON/);
});

test("workflows run in order, save artifacts and persist across restarts", async () => {
  const fake = await fakeOllama(4731);
  let s = await start(4631);
  try {
    assert.deepEqual((await s.call("/workbench/status")).data.ollama, {
      available: true,
      models: ["test-model:latest", "cut", "slow"],
      defaultModel: "test-model:latest",
    });
    for (const model of ["far:cloud", "relay", "not-installed"]) {
      const refused = await s.call("/workbench/ai", {
        model,
        instruction: "Echo",
        input: "secret",
      });
      assert.equal(refused.status, 400);
      assert.match(refused.data.error, /not a model installed/);
    }
    assert.equal(fake.seen.length, 0);
    const w = (
      await s.call(
        "/workbench/workflows",
        flow([t("trim"), t("dedupe"), t("sort"), ai()]),
      )
    ).data;
    const run = (await s.call(`/workbench/workflows/${w.id}/run`, {})).data;
    assert.equal(run.status, "succeeded");
    assert.equal(run.output, "AI:a\nb");
    assert.ok(
      run.steps.every(
        (x) => x.status === "succeeded" && Number.isInteger(x.ms),
      ),
    );
    assert.equal(fake.seen[0].keep_alive, 0);
    assert.equal(fake.seen[0].think, false);
    assert.equal(fake.seen[0].truncate, false);
    assert.equal(fake.seen[0].options.num_ctx, 4096);
    assert.equal(fake.seen[0].options.num_predict, 768);
    assert.equal(fake.seen[0].stream, false);
    assert.equal(
      (
        await s.call("/workbench/ai", {
          model: "test-model",
          instruction: "Echo",
          input: "hi",
        })
      ).data.output,
      "AI:hi",
    );
    await s.call("/workbench/artifacts", { name: "Note", content: "kept" });
    await s.stop(true);
    s = await start(4631, { dir: s.dir });
    const artifacts = (await s.call("/workbench/artifacts")).data;
    assert.deepEqual(
      artifacts.map((a) => a.format),
      ["text", "markdown"],
    );
    assert.equal(artifacts[1].id, run.artifactId);
    assert.equal((await s.call("/workbench/runs")).data[0].id, run.id);
  } finally {
    await s.stop();
    await fake.close();
  }
});

test("a failed step stops the rest and saves no artifact", async () => {
  const fake = await fakeOllama(4732);
  const s = await start(4632);
  try {
    for (const [step, message] of [
      [t("json-format"), /valid JSON/],
      [ai("missing"), /not a model installed/],
      [ai("cut"), /768-token limit/],
    ]) {
      const w = (
        await s.call("/workbench/workflows", flow([step, t("sort"), ai()]))
      ).data;
      const before = fake.seen.length;
      const run = (await s.call(`/workbench/workflows/${w.id}/run`, {})).data;
      assert.equal(run.status, "failed");
      assert.match(run.error, message);
      assert.deepEqual(
        run.steps.map((x) => x.status),
        ["failed", "skipped", "skipped"],
      );
      assert.equal(fake.seen.length, before + (step.model === "cut" ? 1 : 0));
    }
    assert.equal((await s.call("/workbench/artifacts")).data.length, 0);
  } finally {
    await s.stop();
    await fake.close();
  }
});

test("busy, cancel, offline and timeout are reported truthfully", async () => {
  const fake = await fakeOllama(4733);
  let s = await start(4633);
  try {
    const w = (
      await s.call("/workbench/workflows", flow([ai("slow"), t("sort")]))
    ).data;
    const pending = s.call(`/workbench/workflows/${w.id}/run`, {});
    await until(() => fake.seen.length);
    assert.equal(
      (await s.call(`/workbench/workflows/${w.id}/run`, {})).status,
      409,
    );
    assert.equal(
      (
        await s.call("/workbench/ai", {
          model: "test-model",
          instruction: "x",
          input: "y",
        })
      ).status,
      409,
    );
    assert.equal(
      (await s.call(`/workbench/workflows/${w.id}/cancel`, {})).status,
      200,
    );
    assert.equal((await pending).data.status, "cancelled");
    // The model slot is free again after a cancel.
    assert.equal(
      (
        await s.call("/workbench/ai", {
          model: "test-model",
          instruction: "x",
          input: "y",
        })
      ).status,
      200,
    );
    await s.stop();
    s = await start(4633, { env: { ATELIER_AI_TIMEOUT_MS: "150" } });
    const slow = await s.call("/workbench/ai", {
      model: "slow",
      instruction: "x",
      input: "y",
    });
    assert.equal(slow.status, 504);
    await s.stop();
    s = await start(4633, { ollama: 4999 });
    const status = (await s.call("/workbench/status")).data.ollama;
    assert.equal(status.available, false);
    assert.match(status.error, /not reachable/);
    assert.equal(
      (
        await s.call("/workbench/ai", {
          model: "m",
          instruction: "x",
          input: "y",
        })
      ).status,
      503,
    );
  } finally {
    await s.stop();
    await fake.close();
  }
});

test("schedules run when due, pause, skip missed runs and stop after failures", async () => {
  let s = await start(4634);
  const get = async (id) => (await s.call(`/workbench/workflows/${id}`)).data;
  const runs = async () => (await s.call("/workbench/runs")).data;
  try {
    const def = flow([t("trim")], { intervalMinutes: 5, enabled: true });
    const w = (await s.call("/workbench/workflows", def)).data;
    due(s.dir, w.id);
    await until(async () =>
      (await runs()).some(
        (r) => r.trigger === "schedule" && r.status === "succeeded",
      ),
    );
    assert.ok(Date.parse((await get(w.id)).nextRunAt) > Date.now());
    assert.equal(
      (
        await s.call(
          `/workbench/workflows/${w.id}`,
          { ...def, enabled: false },
          "PUT",
        )
      ).status,
      409,
    );
    const paused = (
      await s.call(
        `/workbench/workflows/${w.id}`,
        { ...def, version: 1, enabled: false },
        "PUT",
      )
    ).data;
    assert.equal(paused.nextRunAt, null);
    due(s.dir, w.id);
    await wait(250);
    assert.equal((await runs()).length, 1);
    await s.call(`/workbench/workflows/${w.id}`, { ...def, version: 2 }, "PUT");
    await s.stop(true);
    due(s.dir, w.id);
    s = await start(4634, { dir: s.dir });
    await wait(250);
    assert.equal((await runs()).length, 1);
    assert.ok(Date.parse((await get(w.id)).nextRunAt) > Date.now());

    const bad = (
      await s.call(
        "/workbench/workflows",
        flow([t("json-format")], { intervalMinutes: 5, enabled: true }),
      )
    ).data;
    for (let i = 0; i < 3; i++) {
      due(s.dir, bad.id);
      await until(
        async () =>
          (await runs()).filter(
            (r) => r.workflowId === bad.id && r.status === "failed",
          ).length ===
          i + 1,
      );
    }
    const stopped = await until(async () => {
      const x = await get(bad.id);
      return !x.enabled && x;
    });
    assert.match(stopped.pausedReason, /3 failed/);
    assert.equal(stopped.version, 2);
  } finally {
    await s.stop();
  }
});

test("bounds are enforced and only admins reach the workbench when shared", async () => {
  let s = await start(4635);
  try {
    const bad = [
      flow([]),
      flow(Array(11).fill(t("trim"))),
      flow([t("shell")]),
      flow([t("trim")], { intervalMinutes: 1 }),
      flow([t("trim")], { enabled: true }),
      flow([t("trim")], { input: "x".repeat(200_001) }),
    ];
    for (const b of bad)
      assert.equal((await s.call("/workbench/workflows", b)).status, 400);
    assert.equal(
      (
        await s.call("/workbench/ai", {
          model: "m",
          instruction: "x",
          input: "é".repeat(4_000),
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await s.call("/workbench/artifacts", {
          name: "x",
          content: "y",
          format: "exe",
        })
      ).status,
      400,
    );
    await s.stop();
    s = await start(4635, { shared: true });
    const login = async (name) =>
      (
        await s.call("/login", { name, password: "test-password-123" })
      ).cookie.split(";")[0];
    const routes = [
      ["status"],
      ["artifacts"],
      ["workflows"],
      ["runs"],
      ["ai", {}],
      ["artifacts", {}],
      ["workflows", {}],
      ["workflows/x/run", {}],
      ["artifacts/x", undefined, "DELETE"],
    ];
    for (const role of ["editor", "viewer"]) {
      const cookie = await login(role);
      for (const [r, b, m] of routes)
        assert.equal(
          (await s.call(`/workbench/${r}`, b, m, cookie)).status,
          403,
          `${role} ${r}`,
        );
    }
    for (const [r, b, m] of routes)
      assert.equal((await s.call(`/workbench/${r}`, b, m)).status, 401, r);
    assert.equal(
      (
        await s.call(
          "/workbench/artifacts",
          undefined,
          "GET",
          await login("admin"),
        )
      ).status,
      200,
    );
  } finally {
    await s.stop();
  }
});
