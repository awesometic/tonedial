import { randomBytes, randomUUID } from "node:crypto";
import { closeSync, linkSync, lstatSync, mkdirSync, mkdtempSync, openSync, realpathSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { release, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { dialoguePrompt } from "../commands/test.ts";
import { claudeSession, codexSession } from "./native.ts";
import { json, sha256, type OfficialPlan, type Probe } from "./official.ts";
import { benchmarkClient, clientVersion, nativeSandbox, requireClaudeAuth, requireSandbox, sandboxPaths } from "./sandbox.ts";

function writeNew(path: string, data: unknown): void {
  const temporary = join(dirname(path), `.record-${randomUUID()}.tmp`);
  const fd = openSync(temporary, "wx", 0o600);
  try {
    try {
      writeFileSync(fd, json(data));
    } finally {
      closeSync(fd);
    }
    linkSync(temporary, path);
  } finally {
    unlinkSync(temporary);
  }
}

const two = (value: number) => String(value).padStart(2, "0");

/** The date folder of a default run, by local date: `<state root>/benchmarks/YYYY-MM-DD`. */
export function benchmarkDay(stateRoot: string, now = new Date()): string {
  return join(stateRoot, "benchmarks", `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`);
}

export function validateRoundOutput(output: string): void {
  if (lstatSync(output, { throwIfNoEntry: false }) || !statSync(dirname(output), { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error("benchmark_output_unavailable");
  }
}

export function benchmarkReason(error: unknown): string {
  return error instanceof Error && /^benchmark_[a-z_]+$/.test(error.message) ? error.message : "benchmark_output_unavailable";
}

type Capture = { probe: Probe; session: string; openingSha256: string; text: string; sha256: string; codePoints: number };

/** `output` is an explicit new directory, or the state root whose default `benchmarks/<date>/<run>` is created. */
export async function runRound(plan: OfficialPlan, target: string | { stateRoot: string }, env: NodeJS.ProcessEnv) {
  const now = new Date();
  const output = typeof target === "string" ? target
    : join(benchmarkDay(target.stateRoot, now), `${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}-${randomBytes(4).toString("hex")}`);
  if (typeof target === "string") validateRoundOutput(output);
  requireSandbox();
  const hosts = [...new Set(plan.cases.map(probe => probe.host))];
  const clients = new Map(hosts.map(host => [host, benchmarkClient(host, env)]));
  const scratch = realpathSync(mkdtempSync(join(tmpdir(), "tonedial-benchmark-")));
  const abort = new AbortController();
  const interrupt = () => abort.abort();
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  try {
    const paths = sandboxPaths(scratch);
    const sandboxes = new Map(hosts.map(host => [host, nativeSandbox(host, clients.get(host)!, paths)]));
    const versions = Object.fromEntries(hosts.map(host => [host, clientVersion(sandboxes.get(host)!, host)]));
    const claude = sandboxes.get("claude");
    if (claude) requireClaudeAuth(claude);
    if (typeof target !== "string") mkdirSync(dirname(output), { recursive: true, mode: 0o700 });
    mkdirSync(output, { mode: 0o700 });
    const startedOn = new Date().toISOString();
    const planSha256 = sha256(json(plan));
    writeNew(join(output, "plan.json"), plan);
    const captures: Capture[] = [];
    const sessions = new Set<string>();
    let failure: { id: string; reason: string } | null = null;
    for (const probe of plan.cases) {
      try {
        const sandbox = sandboxes.get(probe.host)!;
        const tone = plan.artifacts.find(artifact => artifact.sha256 === probe.artifact)?.text ?? null;
        const framing = dialoguePrompt(sandbox.cwd, null);
        const opening = tone === null ? framing : `${framing}\n\n${tone}`;
        const prompt = plan.prompts.find(prompt => prompt.id === probe.prompt)!;
        const replies: string[] = [];
        const receive = (text: string, index: number) => { replies[index] = text; };
        const { effort } = plan;
        const session = probe.host === "claude"
          ? await claudeSession(sandbox, probe.model, effort, [opening, prompt.text], abort.signal, receive)
          : await codexSession(sandbox, probe.model, effort, [opening, prompt.text], abort.signal, receive);
        const text = replies[1];
        const sessionKey = `${probe.host}/${session}`;
        if (!replies[0] || !text || sessions.has(sessionKey)) throw new Error("benchmark_context_unverified");
        sessions.add(sessionKey);
        const capture = { probe, session, openingSha256: sha256(opening), text, sha256: sha256(text), codePoints: [...text].length };
        writeNew(join(output, `${probe.id}.json`), { planSha256, ...capture, opening, openingReply: replies[0] });
        captures.push(capture);
      } catch (error) {
        failure = { id: probe.id, reason: benchmarkReason(error) };
        break;
      }
    }
    const controls = new Map(captures.filter(capture => capture.probe.arm === plan.control).map(capture => [pairKey(capture.probe), capture]));
    const pairs = captures.filter(capture => capture.probe.arm !== plan.control).flatMap(capture => {
      const control = controls.get(pairKey(capture.probe));
      return control ? [{ sample: capture.probe.id, control: control.probe.id,
        sampleCodePoints: capture.codePoints, controlCodePoints: control.codePoints }] : [];
    });
    const result = { schema: 1, planSha256, versions, startedOn,
      runtime: { node: process.versions.node, platform: process.platform, release: release(), arch: process.arch },
      completed: captures.length, planned: plan.cases.length, failure, pairs,
      unrun: plan.cases.slice(captures.length + Number(failure !== null)).map(probe => probe.id) };
    writeNew(join(output, "result.json"), result);
    return { ...result, output };
  } finally {
    try {
      rmSync(scratch, { recursive: true, force: true });
    } finally {
      process.off("SIGINT", interrupt);
      process.off("SIGTERM", interrupt);
    }
  }
}

function pairKey(probe: Probe): string {
  return JSON.stringify([probe.host, probe.model, probe.prompt, probe.repeat]);
}
