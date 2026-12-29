import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { defaultConfig, serializeConfig } from "../src/core/config.ts";
import { makeOfficialPlan } from "../src/benchmark/official.ts";
import { summaryLines } from "../src/benchmark/summary.ts";
import { VERSION } from "../src/cli.ts";
import { catalogue, LANGUAGES } from "../src/core/i18n.ts";
import { maxCells } from "../src/ui/width.ts";

const binary = fileURLToPath(new URL("../dist/bin.js", import.meta.url));
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const selected = ["--presets", "caring-brother", "--models", "gpt-6.2-astra"];
const claudeSelected = ["--presets", "caring-brother", "--models", "claude-sonnet-5-5"];

function fixture(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "tonedial-benchmark-test-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const file of ["benchmark-client.mjs", "benchmark-spawn.mjs"]) {
    copyFileSync(new URL(`./support/${file}.txt`, import.meta.url), join(root, file));
  }
  const preload = join(root, "benchmark-spawn.mjs");
  const home = join(root, "home");
  const state = join(root, "state");
  const bin = join(root, "bin");
  const codex = join(root, "codex-profile");
  const claude = join(root, "claude-profile");
  for (const dir of [home, state, bin, codex, claude]) mkdirSync(dir, { mode: 0o700 });
  for (const host of ["codex", "claude"]) writeFileSync(join(bin, host), "", { mode: 0o700 });
  const out = join(root, "tonedial-benchmark");
  const calls = join(root, "native-calls.txt");
  const requests = join(root, "requests.jsonl");
  const configPath = join(state, "config.json");
  const benchmarks = join(state, "benchmarks");
  const localDay = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; };
  // The one default run directory a test expects: `<state root>/benchmarks/<local date>/<run>`.
  const run = () => {
    const [day, ...days] = readdirSync(benchmarks);
    const [id, ...ids] = readdirSync(join(benchmarks, day!));
    assert.deepEqual([days, ids], [[], []]);
    return join(benchmarks, day!, id!);
  };
  const env = { HOME: home, XDG_CONFIG_HOME: home, TONEDIAL_HOME: state, TONEDIAL_AGENT_HOME: home,
    LANG: "en_US.UTF-8", PATH: bin, TMPDIR: root, TONEDIAL_INSTALL_SHAPE: "npm", BENCHMARK_CALLS: calls, BENCHMARK_REQUESTS: requests,
    CODEX_HOME: codex, CLAUDE_CONFIG_DIR: claude, ANTHROPIC_API_KEY: "dummy credential", OPENAI_API_KEY: "dummy credential" };
  return { out, calls, home, root, bin, requests, configPath, state, benchmarks, localDay, run,
    invoke: (args: string[], overrides: NodeJS.ProcessEnv = {}, command = "benchmark") =>
      spawnSync(process.execPath, ["--import", preload, binary, command, ...args], {
        encoding: "utf8", env: { ...env, ...overrides }, timeout: 30_000, cwd: root,
      }),
    launch: (args: string[], overrides: NodeJS.ProcessEnv) =>
      spawn(process.execPath, ["--import", preload, binary, "benchmark", ...args], {
        env: { ...env, ...overrides }, cwd: root, stdio: "ignore",
      }),
  };
}

test("installed benchmark plans five fixed tasks in each request language without probing clients", t => {
  const { invoke, calls, benchmarks, localDay, configPath } = fixture(t);
  const config = defaultConfig();
  for (const language of LANGUAGES) {
    config.language = language;
    writeFileSync(configPath, serializeConfig(config));
    const defaults = invoke([...selected, "--json", "--accept-usage"], { PATH: "" });
    assert.equal(defaults.status, 0, defaults.stderr || defaults.stdout);
    const data = JSON.parse(defaults.stdout);
    assert.deepEqual(data.prompts, ["S12-diagnose", "S13-review", "S14-fix", "S15-log", "S16-handoff"].map(id => `${id}-${language}`));
    assert.equal(data.requestLanguage, language);
    assert.equal(data.suite, `official-presets-${language}-v3`);
    assert.equal(data.schema, 3);
    assert.equal(data.repeats, 2);
    assert.equal(data.captures, 20);
    assert.equal(data.judgeSessions, 0);
    assert.equal(data.launched, false);
    assert.equal(data.artifacts, undefined);
    const override = invoke([...selected, "--request-language", "en", "--dry-run", "--json"]);
    assert.equal(JSON.parse(override.stdout).suite, "official-presets-en-v3");
    const human = invoke([...selected, "--request-language", language, "--dry-run"]);
    assert.equal(human.status, 0, human.stderr);
    assert.match(human.stdout, new RegExp(data.suite));
    assert.equal(data.output, join(benchmarks, localDay()), "preview names the date folder only");
    assert.ok(human.stdout.split("\n").includes(`  ${data.output}`), "keep the output path intact for copying");
    assert.equal(readFileSync(configPath, "utf8"), serializeConfig(config));
  }
  const all = JSON.parse(invoke(["--presets", "all", "--models", "gpt-6.2-astra", "--json"]).stdout);
  assert.equal(all.presets.length, 10);
  assert.equal(all.captures, 110);
  assert.equal(existsSync(calls), false);
  assert.equal(existsSync(benchmarks), false, "plan, dry-run and JSON write nothing");
});

test("the v3 suites keep every v2 condition and change only the preset artifacts", () => {
  const read = (version: string, language: string) => JSON.parse(readFileSync(
    new URL(`../src/benchmark/suites/official-${version}-${language}.json`, import.meta.url), "utf8"));
  for (const language of LANGUAGES) {
    const { suite: before, presets: old, ...conditions } = read("v2", language);
    const { suite: after, presets, ...current } = read("v3", language);
    assert.deepEqual([before, after], [`official-presets-${language}-v2`, `official-presets-${language}-v3`]);
    assert.deepEqual(current, conditions);
    const hashes = new Map<string, string>(presets);
    const changed = old.filter(([slug, hash]: [string, string]) => hashes.get(slug) !== hash).map(([slug]: [string]) => slug);
    // Only an unchanged artifact stays comparable across the two suites.
    assert.deepEqual(changed, [...language === "en" ? ["caring-brother"] : [], "bratty-kid", "eager-sycophant"], language);
  }
});

test("a script launcher is refused before version checks while planning still works", t => {
  const { invoke, bin, benchmarks, calls } = fixture(t);
  writeFileSync(join(bin, "codex"), "#!/usr/bin/env node\nprocess.exit(91);\n");
  const planned = invoke([...selected, "--json"]);
  assert.equal(planned.status, 0, planned.stderr);
  assert.equal(JSON.parse(planned.stdout).launched, false);
  assert.equal(existsSync(calls), false);
  const result = invoke([...selected, "--accept-usage"]);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /standalone native binary.*PATH/s);
  assert.doesNotMatch(result.stderr, /supported native client version/);
  assert.equal(readFileSync(calls, "utf8"), "true\n", "the script and its version probe never run");
  assert.equal(existsSync(benchmarks), false);
});

test("unavailable or unverifiable Claude authentication stops before any comparison session", t => {
  const { invoke, benchmarks, calls, requests } = fixture(t);
  for (const status of ["", '{"loggedIn":false}',
    '{"loggedIn":true,"apiProvider":"firstParty","authMethod":"claude.ai","subscriptionType":["pro"]}']) {
    writeFileSync(calls, "");
    const result = invoke([...claudeSelected, "--accept-usage"], { BENCHMARK_CLAUDE_STATUS: status });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr.replace(/\s+/g, " "), /could not verify a Claude Code subscription.*Keychain-only.*--dry-run/);
    assert.equal(readFileSync(calls, "utf8"), "true\nclaude\nclaude\n", "one version probe and one bounded auth probe only");
    assert.equal(existsSync(requests), false);
    assert.equal(existsSync(benchmarks), false);
  }
});

test("Japanese Claude authentication guidance keeps --dry-run intact at 100 columns", t => {
  const { invoke, configPath } = fixture(t);
  const config = defaultConfig();
  config.language = "ja";
  writeFileSync(configPath, serializeConfig(config));
  const result = invoke([...claudeSelected, "--accept-usage"], { BENCHMARK_CLAUDE_STATUS: "", COLUMNS: "100" });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /キーチェーン/);
  assert.match(result.stderr, /--dry-run/);
});

test("benchmark refuses invalid flags, output and unapproved native runs before any launch", t => {
  const { invoke, out, benchmarks, calls } = fixture(t);
  const error = (args: string[], reason: string) => {
    const result = invoke([...args, "--json"]);
    assert.notEqual(result.status, 0);
    assert.equal(JSON.parse(result.stdout).reason, reason);
  };
  for (const invalid of ["", "en-US", "en,ko", "EN"]) {
    error([...selected, `--request-language=${invalid}`], "benchmark_invalid_request_language");
  }
  error([...selected, "--request-language=en", "--request-language=ko"], "benchmark_duplicate_option");
  error([...selected, "--out", "one", "--out", "two"], "benchmark_duplicate_option");
  error(["--presets", "custom-preset", "--models", "all"], "benchmark_invalid_presets");
  error(["--presets", "caring-brother,caring-brother", "--models", "all"], "benchmark_invalid_presets");
  error(["--presets", "all", "--models", "invented"], "benchmark_invalid_models");
  assert.equal(invoke([...selected, "--request-language"]).status, 2);
  assert.equal(invoke(["--request-language", "en"], {}, "show").status, 2);
  assert.notEqual(invoke(selected).status, 0);
  assert.equal(existsSync(benchmarks), false);
  assert.equal(existsSync(out), false);
  mkdirSync(out);
  const sentinel = join(out, "keep");
  writeFileSync(sentinel, "existing\n");
  error([...selected, "--out", out], "benchmark_output_unavailable");
  error([...selected, "--out", join(out, "missing", "parent")], "benchmark_output_unavailable");
  assert.equal(readFileSync(sentinel, "utf8"), "existing\n");
  assert.equal(existsSync(calls), false);
});

test("accepted usage never launches against a personal profile", t => {
  const { invoke, benchmarks, calls, home } = fixture(t);
  const personal = join(home, ".codex");
  mkdirSync(personal, { mode: 0o700 });
  const result = invoke([...selected, "--accept-usage"], { CODEX_HOME: personal });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /CODEX_HOME/);
  assert.equal(readFileSync(calls, "utf8"), "true\n", "only the platform sandbox probe may run");
  assert.equal(existsSync(benchmarks), false);
});

test("local captures pair fresh controls and report only first-task final-reply code points", t => {
  const { invoke, out: defaultOutput, benchmarks, root, requests, configPath } = fixture(t);
  const out = join(root, "custom-results");
  const config = defaultConfig();
  config.language = "ko";
  config.persona.note = "Local private dummy note";
  writeFileSync(configPath, serializeConfig(config));
  const completed = invoke(["--presets", "caring-brother", "--models", "gpt-6.2-astra,claude-sonnet-5-5",
    "--request-language=es", "--out", out, "--accept-usage"], { BENCHMARK_FAILURE: "slow-exit" });
  assert.equal(completed.status, 0, completed.stderr || completed.stdout);
  assert.equal(readFileSync(`${requests}.slow-exit`, "utf8"), "yes\n", "credit a clean exit after 3 seconds of draining");
  assert.equal(existsSync(defaultOutput), false);
  assert.equal(existsSync(benchmarks), false, "an explicit --out never touches the default location");
  const planBytes = readFileSync(join(out, "plan.json"), "utf8");
  const plan = JSON.parse(planBytes);
  const result = JSON.parse(readFileSync(join(out, "result.json"), "utf8"));
  assert.equal(result.planSha256, sha256(planBytes));
  assert.equal(result.completed, 40);
  assert.equal(result.pairs.length, 20);
  assert.equal(result.failure, null);
  assert.deepEqual(result.unrun, []);
  assert.deepEqual(Object.keys(result.versions).sort(), ["claude", "codex"]);
  assert.equal(statSync(out).mode & 0o777, 0o700);
  assert.doesNotMatch(planBytes, /Local private dummy note/);
  assert.equal(plan.artifacts[0].sha256, sha256(plan.artifacts[0].text));
  const wireRequests = readFileSync(requests, "utf8").trimEnd().split("\n").map(line => JSON.parse(line));
  assert.equal(wireRequests.length, 80);
  for (const [index, probe] of plan.cases.entries()) {
    const expected = plan.prompts.find((prompt: { id: string }) => prompt.id === probe.prompt);
    const capture = JSON.parse(readFileSync(join(out, `${probe.id}.json`), "utf8"));
    assert.equal(wireRequests[2 * index], capture.opening);
    assert.equal(wireRequests[2 * index + 1], expected.text);
  }
  const sessions = new Set<string>();
  for (const { sample, control, sampleCodePoints, controlCodePoints } of result.pairs) {
    const shaped = JSON.parse(readFileSync(join(out, `${sample}.json`), "utf8"));
    const neutral = JSON.parse(readFileSync(join(out, `${control}.json`), "utf8"));
    assert.equal(shaped.planSha256, result.planSha256);
    assert.equal(neutral.planSha256, result.planSha256);
    assert.equal(neutral.probe.arm, "X-none");
    assert.equal(neutral.probe.artifact, null);
    assert.doesNotMatch(neutral.opening, /ToneDial/);
    assert.equal(shaped.opening, `${neutral.opening}\n\n${plan.artifacts[0].text}`);
    assert.equal(shaped.openingSha256, sha256(shaped.opening));
    assert.equal(shaped.sha256, sha256(shaped.text));
    for (const key of ["host", "model", "prompt", "repeat"]) assert.equal(shaped.probe[key], neutral.probe[key]);
    assert.equal(shaped.text, "Hi 🚀");
    assert.equal(shaped.codePoints, 4);
    assert.equal(sampleCodePoints, 4);
    assert.equal(controlCodePoints, 14);
    assert.equal(statSync(join(out, `${sample}.json`)).mode & 0o777, 0o600);
    sessions.add(shaped.session);
    sessions.add(neutral.session);
  }
  assert.equal(sessions.size, 40);
  assert.equal(readFileSync(configPath, "utf8"), serializeConfig(config));
});

test("an unfinished or misattributed first-task reply stops the round and leaves explicit gaps", t => {
  const { invoke, out } = fixture(t);
  for (const [model, reason] of [["gpt-6.2-astra", "benchmark_client_failed"], ["claude-sonnet-5-5", "benchmark_claude_result_unverified"]]) {
    const directory = `${out}-${model}`;
    const failed = invoke(["--presets", "caring-brother", `--models=${model}`, "--out", directory, "--accept-usage"], { BENCHMARK_FAILURE: "1" });
    assert.equal(failed.status, 1, failed.stderr || failed.stdout);
    assert.match(failed.stderr, new RegExp(reason!));
    const result = JSON.parse(readFileSync(join(directory, "result.json"), "utf8"));
    assert.equal(result.completed, 1);
    assert.equal(result.unrun.length, 18);
    assert.deepEqual(result.failure, { id: "s0002", reason });
    assert.deepEqual(result.pairs, []);
    assert.equal(existsSync(join(directory, "s0001.json")), true);
    assert.equal(existsSync(join(directory, "s0002.json")), false);
  }
});

test("valid final events need a clean client exit before earning credit", t => {
  const { invoke, out, requests } = fixture(t);
  for (const [selection, mode, reason] of [
    [selected, "nonzero", "benchmark_client_failed"],
    [claudeSelected, "nonzero", "benchmark_client_failed"],
    [selected, "signal", "benchmark_client_failed"],
    [selected, "exit-timeout", "benchmark_client_timeout"],
  ] as const) {
    const directory = `${out}-${selection[3]}-${mode}`;
    const failed = invoke([...selection, "--out", directory, "--accept-usage"], { BENCHMARK_FAILURE: mode });
    assert.equal(failed.status, 1, failed.stderr || failed.stdout);
    const result = JSON.parse(readFileSync(join(directory, "result.json"), "utf8"));
    assert.equal(result.completed, 1);
    assert.deepEqual(result.failure, { id: "s0002", reason });
    assert.deepEqual(result.pairs, []);
    assert.deepEqual(readdirSync(directory).sort(), ["plan.json", "result.json", "s0001.json"]);
    if (mode === "exit-timeout") {
      const client = Number(readFileSync(`${requests}.ready`, "utf8"));
      assert.ok(client > 1);
      assert.throws(() => process.kill(client, 0), { code: "ESRCH" });
    }
  }
});

test("failed capture publication leaves complete records and removes only its own temporary file", t => {
  const { invoke, out } = fixture(t);
  for (const mode of ["partial-write", "output-exists"]) {
    const directory = `${out}-${mode}`;
    const failed = invoke([...selected, "--out", directory, "--accept-usage"], { BENCHMARK_FAILURE: mode });
    assert.equal(failed.status, 1, failed.stderr || failed.stdout);
    const plan = readFileSync(join(directory, "plan.json"), "utf8");
    const first = JSON.parse(readFileSync(join(directory, "s0001.json"), "utf8"));
    const result = JSON.parse(readFileSync(join(directory, "result.json"), "utf8"));
    assert.equal(first.probe.id, "s0001");
    assert.equal(first.planSha256, sha256(plan));
    assert.equal(result.completed, 1);
    assert.deepEqual(result.failure, { id: "s0002", reason: "benchmark_output_unavailable" });
    assert.deepEqual(result.pairs, []);
    const files = ["plan.json", "result.json", "s0001.json"];
    if (mode === "output-exists") {
      assert.equal(readFileSync(join(directory, "s0002.json"), "utf8"), '{"owner":"other"}\n');
      files.push("s0002.json");
    }
    assert.deepEqual(readdirSync(directory).sort(), files);
  }
});

test("a filesystem without hard links fails before starting any comparison", t => {
  const { invoke, run, requests } = fixture(t);
  const failed = invoke([...selected, "--accept-usage"], { BENCHMARK_FAILURE: "unsupported-link" });
  assert.equal(failed.status, 1, failed.stderr || failed.stdout);
  assert.match(failed.stderr.replace(/\s+/g, " "), /--out.*filesystem must support hard links/);
  assert.equal(existsSync(requests), false);
  assert.deepEqual(readdirSync(run()), []);
});

test("Claude authentication rejected during a round keeps the completed evidence", t => {
  const { invoke, run } = fixture(t);
  const result = invoke([...claudeSelected, "--accept-usage"], { BENCHMARK_FAILURE: "auth" });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Keychain-only/);
  const out = run();
  assert.match(result.stdout, new RegExp(`^  ${out}$`, "m"), "a partial save still names the run directory");
  const receipt = JSON.parse(readFileSync(join(out, "result.json"), "utf8"));
  assert.equal(receipt.completed, 1);
  assert.deepEqual(receipt.failure, { id: "s0002", reason: "benchmark_claude_auth_unavailable" });
  assert.equal(existsSync(join(out, "s0002.json")), false);
});

async function waitForMarker(file: string): Promise<string> {
  const deadline = Date.now() + 5000;
  do {
    if (existsSync(file)) {
      const contents = readFileSync(file, "utf8").trim();
      if (contents) return contents;
    }
    await delay(20);
  } while (Date.now() < deadline);
  assert.fail(`Fake benchmark client did not reach ${file}`);
}

for (const [mode, reason] of [["1", "benchmark_client_failed"], ["deadline", "benchmark_client_timeout"]] as const) {
  test(`client cleanup is bounded after ${mode === "1" ? "invalid replies" : "the session deadline"}`, { timeout: 15_000 }, async t => {
    const { launch, run, requests } = fixture(t);
    const child = launch([...selected, "--accept-usage"], { BENCHMARK_FAILURE: mode });
    const closed = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(resolve => {
      child.once("close", (code, signal) => resolve({ code, signal }));
    });
    let client: number | undefined;
    try {
      client = Number(await waitForMarker(`${requests}.ready`));
      assert.ok(Number.isSafeInteger(client) && client > 1);
      assert.deepEqual(await Promise.race([closed, delay(4000, null, { ref: false })]), { code: 1, signal: null });
      const out = run();
      const receipt = JSON.parse(readFileSync(join(out, "result.json"), "utf8"));
      assert.equal(receipt.completed, 1);
      assert.deepEqual(receipt.failure, { id: "s0002", reason });
      assert.deepEqual(readdirSync(out).sort(), ["plan.json", "result.json", "s0001.json"]);
      assert.throws(() => process.kill(client!, 0), { code: "ESRCH" });
      client = undefined;
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      if (client !== undefined && Number.isSafeInteger(client) && client > 1) {
        try { process.kill(client, "SIGKILL"); } catch { /* The fake client was already reaped. */ }
      }
      await closed;
    }
  });
}

for (const [signal, mode] of [["SIGINT", "hold"], ["SIGTERM", "hold"], ["SIGINT", "exit-timeout"]] as const) {
  test(`repeated ${signal} preserves the result ${mode === "hold" ? "after an unfinished reply" : "during a valid reply's drain"}`, { timeout: 15_000 }, async t => {
    const { launch, run, root, requests } = fixture(t);
    const child = launch([...selected, "--accept-usage"], { BENCHMARK_FAILURE: mode });
    const closed = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(resolve => {
      child.once("close", (code, signal) => resolve({ code, signal }));
    });
    let client: number | undefined;
    try {
      client = Number(await waitForMarker(`${requests}.ready`));
      assert.ok(Number.isSafeInteger(client) && client > 1);
      if (mode === "exit-timeout") await waitForMarker(`${requests}.draining`);
      assert.equal(child.kill(signal), true);
      await waitForMarker(`${requests}.draining`);
      assert.equal(process.kill(client, 0), true, "the second signal reaches a CLI still cleaning up");
      assert.equal(child.kill(signal), true);
      assert.deepEqual(await Promise.race([closed, delay(3000, null, { ref: false })]), { code: 130, signal: null });
      const out = run();
      const receipt = JSON.parse(readFileSync(join(out, "result.json"), "utf8"));
      assert.equal(receipt.completed, 1);
      assert.deepEqual(receipt.failure, { id: "s0002", reason: "benchmark_interrupted" });
      assert.equal(receipt.unrun.length, 18);
      assert.ok(existsSync(join(out, "s0001.json")));
      assert.equal(readdirSync(root).some(name => name.startsWith("tonedial-benchmark-")), false);
      assert.throws(() => process.kill(client!, 0), { code: "ESRCH" });
      client = undefined;
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      if (client !== undefined && Number.isSafeInteger(client) && client > 1) {
        try { process.kill(client, "SIGKILL"); } catch { /* The fake client was already reaped. */ }
      }
      await closed;
    }
  });
}

test("default runs get private unique folders under the state root and coexist with init and doctor", async t => {
  const { invoke, launch, root } = fixture(t);
  const state = join(root, "fresh", "state");
  const home = { TONEDIAL_HOME: state };
  const days = new Set<string>();
  const first = invoke([...selected, "--accept-usage"], home);
  assert.equal(first.status, 0, first.stderr);
  const [day] = readdirSync(join(state, "benchmarks"));
  days.add(day!);
  const runs = () => readdirSync(join(state, "benchmarks", day!));
  assert.equal(runs().length, 1);
  assert.match(runs()[0]!, /^\d{6}-[0-9a-f]{8}$/);
  assert.match(first.stdout, new RegExp(`^  ${join(state, "benchmarks", day!, runs()[0]!)}$`, "m"));
  for (const directory of [join(state, "benchmarks"), join(state, "benchmarks", day!), join(state, "benchmarks", day!, runs()[0]!)]) {
    assert.equal(statSync(directory).mode & 0o777, 0o700);
  }
  const concurrent = [launch([...selected, "--accept-usage"], home), launch([...selected, "--accept-usage"], home)];
  const codes = await Promise.all(concurrent.map(child => new Promise(resolve => child.once("close", code => resolve(code)))));
  assert.deepEqual(codes, [0, 0]);
  assert.equal(new Set(runs()).size, 3);
  for (const id of runs()) assert.equal(JSON.parse(readFileSync(join(state, "benchmarks", day!, id, "result.json"), "utf8")).completed, 20);
  assert.deepEqual(readdirSync(state), ["benchmarks"], "only benchmark output exists before setup");
  const setup = invoke(["--tools", "none", "--global", "--lang", "en", "--auto"], home, "init");
  assert.equal(setup.status, 0, setup.stderr || setup.stdout);
  const doctor = invoke([], home, "doctor");
  assert.equal(doctor.status, 0, doctor.stderr || doctor.stdout);
  assert.equal(runs().length, 3, "init and doctor leave captures alone");
});

test("the terminal summary pairs controls per model and preset and reports partial runs", t => {
  const { invoke, configPath } = fixture(t);
  const full = invoke(["--presets", "caring-brother", "--models", "gpt-6.2-astra,claude-sonnet-5-5", "--accept-usage"]);
  assert.equal(full.status, 0, full.stderr);
  assert.match(full.stdout, /Mean Unicode code points/);
  assert.match(full.stdout, /^ {2}Model +Preset +Control +Tone +Change +Missing$/m);
  assert.match(full.stdout, /^ {2}claude-sonnet-5-5 +caring-brother +14\.0 +4\.0 +-71\.4% +0$/m);
  assert.match(full.stdout, /^ {2}gpt-6\.2-astra +caring-brother +14\.0 +4\.0 +-71\.4% +0$/m);
  const config = defaultConfig();
  config.language = "ko";
  writeFileSync(configPath, serializeConfig(config));
  const partial = invoke([...selected, "--accept-usage"], { BENCHMARK_FAILURE: "1", COLUMNS: "40" });
  assert.equal(partial.status, 1, partial.stderr);
  assert.match(partial.stderr, /benchmark_client_failed|벤치마크/);
  assert.match(partial.stdout, /^ {2}gpt-6\.2-astra · caring-brother$/m, "narrow terminals stack each row");
  assert.match(partial.stdout, /^ {4}대조군\u00a0- · 말투\u00a0- · 변화\u00a0-/m);
  assert.match(partial.stdout, /^ {4}누락\u00a010$/m);
  // Paths stay whole for copying; the caption and rows fit the terminal.
  for (const line of partial.stdout.split("\n\n").slice(-2).join("\n").split("\n")) assert.ok(maxCells(line) <= 39, line);
});

test("the summary averages only matched pairs and shows a zero baseline as unavailable", () => {
  const plan = makeOfficialPlan("en", "caring-brother", "gpt-6.2-astra", VERSION);
  const [first, second] = plan.cases.filter(probe => probe.arm === "caring-brother");
  const labels = catalogue("ko").cli.benchmark.summary;
  const pairs = [{ sample: first!.id, control: "x", sampleCodePoints: 6, controlCodePoints: 12 },
    { sample: second!.id, control: "x", sampleCodePoints: 12, controlCodePoints: 12 }];
  assert.match(summaryLines(plan, pairs, labels, 80).join("\n"), /gpt-6\.2-astra +caring-brother +12\.0 +9\.0 +-25\.0% +8$/m);
  assert.match(summaryLines(plan, [{ ...pairs[0]!, controlCodePoints: 0 }], labels, 80).join("\n"), / 0\.0 +6\.0 +- +9$/m);
  assert.match(summaryLines(plan, [], labels, 80).join("\n"), / - +- +- +10$/m);
});
