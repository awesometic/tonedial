import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { CLAUDE_DIALOGUE, CODEX_DIALOGUE_CONFIG } from "../commands/test.ts";
import { start, type Sandbox } from "./sandbox.ts";

type ObjectValue = Record<string, unknown>;
type Wire = {
  send: (value: unknown) => void;
  read: () => Promise<ObjectValue>;
};
type Receive = (text: string, index: number) => void;
const failure = "benchmark_client_failed";
const mismatch = "benchmark_context_unverified";
const interrupted = "benchmark_interrupted";
const timedOut = "benchmark_client_timeout";
const claudeResultUnverified = "benchmark_claude_result_unverified";
const resultUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const object = (value: unknown): ObjectValue =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value as ObjectValue : {};

async function connection<T>(
  sandbox: Sandbox, args: string[], signal: AbortSignal, timeout: number, use: (wire: Wire) => Promise<T>,
): Promise<T> {
  if (signal.aborted) throw new Error(interrupted);
  const child = start(sandbox, args);
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const next = lines[Symbol.asyncIterator]();
  const closed = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(resolve => {
    child.once("close", (code, signal) => resolve({ code, signal }));
  });
  child.on("error", () => lines.close());
  child.stdin.on("error", () => lines.close());
  child.stderr.resume();
  const stopped = Promise.withResolvers<undefined>();
  const stop = () => {
    lines.close();
    stopped.resolve(undefined);
  };
  let expired = false;
  const timer = setTimeout(() => { expired = true; stop(); }, timeout);
  signal.addEventListener("abort", stop, { once: true });
  const checkDeadline = () => {
    if (signal.aborted) throw new Error(interrupted);
    if (expired) throw new Error(timedOut);
  };
  const wire: Wire = {
    send: value => { child.stdin.write(JSON.stringify(value) + "\n"); },
    read: async () => {
      const line = await next.next();
      checkDeadline();
      if (line.done) throw new Error(failure);
      try {
        return object(JSON.parse(line.value));
      } catch {
        throw new Error(failure);
      }
    },
  };
  try {
    let result: T;
    let validReplies = false;
    let exit: Awaited<typeof closed> | undefined;
    try {
      result = await use(wire);
      validReplies = true;
    } catch (error) {
      checkDeadline();
      throw error;
    } finally {
      lines.close();
      child.stdout.resume();
      child.stdin.end();
      if (validReplies && !signal.aborted && !expired) {
        exit = await Promise.race([closed, stopped.promise, delay(5000, undefined, { ref: false })]);
      }
      if (!validReplies || signal.aborted || expired) {
        exit ??= await Promise.race([closed, delay(700, undefined, { ref: false })]);
      }
      if (exit === undefined) {
        // Only signal the detached group while its leader still belongs to this session.
        if (child.pid !== undefined && child.exitCode === null && child.signalCode === null) {
          try { process.kill(-child.pid, "SIGKILL"); } catch { /* The session may have closed on EOF. */ }
        }
        child.stdin.destroy();
        child.stdout.destroy();
        child.stderr.destroy();
        await closed;
      }
    }
    checkDeadline();
    if (exit === undefined) throw new Error(timedOut);
    if (exit.code !== 0 || exit.signal !== null) throw new Error(failure);
    return result;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}

export function claudeSession(
  sandbox: Sandbox, model: string, effort: string, requests: string[], signal: AbortSignal,
  receive: Receive,
): Promise<string> {
  const sessionId = randomUUID();
  return connection(sandbox, [
    ...CLAUDE_DIALOGUE, "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
    "--print", "--input-format", "stream-json", "--output-format", "stream-json",
    "--verbose", "--no-session-persistence", "--model", model, "--effort", effort, "--session-id", sessionId,
  ], signal, 4 * 60_000, async wire => {
    let configured = false;
    const seenResultIds = new Set<string>();
    for (const [index, request] of requests.entries()) {
      const requestId = randomUUID();
      wire.send({
        type: "user", uuid: requestId, session_id: sessionId, parent_tool_use_id: null,
        message: { role: "user", content: [{ type: "text", text: request }] },
      });
      for (;;) {
        const event = await wire.read();
        if (event.type === "system" && event.subtype === "init") {
          const { tools, mcp_servers: mcp, plugins } = event;
          if (event.session_id !== sessionId || event.model !== model || (event.effort != null && event.effort !== effort)
            || !Array.isArray(tools) || tools.length
            || !Array.isArray(mcp) || mcp.length
            || (Array.isArray(plugins) && plugins.some(plugin => object(plugin).path !== "builtin"))) {
            throw new Error(mismatch);
          }
          configured = true;
        }
        if (event.type !== "assistant" && event.type !== "result") continue;
        if (event.error === "authentication_failed" || event.error === "oauth_org_not_allowed") {
          throw new Error("benchmark_claude_auth_unavailable");
        }
        if (event.type === "assistant") {
          const message = object(event.message);
          if (typeof message.model === "string" && message.model !== model) throw new Error(mismatch);
          if (Array.isArray(message.content) && message.content.some(block =>
            object(block).type === "tool_use")) {
            throw new Error(mismatch);
          }
          continue;
        }
        const id = typeof event.uuid === "string" ? event.uuid.toLowerCase() : "";
        const batch = event.user_message_uuids;
        if (!configured || event.session_id !== sessionId || event.user_message_uuid !== requestId
          || event.parent_tool_use_id != null
          || (batch !== undefined && (!Array.isArray(batch) || batch.length !== 1 || batch[0] !== requestId))
          || !resultUuid.test(id) || seenResultIds.has(id)) throw new Error(claudeResultUnverified);
        if (event.is_error !== false || event.subtype !== "success") throw new Error(failure);
        seenResultIds.add(id);
        const text = typeof event.result === "string" ? event.result : "";
        if (!text.trim()) throw new Error(failure);
        receive(text, index);
        break;
      }
    }
    return sessionId;
  });
}

export function codexSession(
  sandbox: Sandbox, model: string, effort: string, requests: string[], signal: AbortSignal, receive: Receive,
): Promise<string> {
  const parseConfig = [
    "cli_auth_credentials_store=\"file\"",
    "features.apps=false", "features.plugins=false", "features.remote_plugin=false",
    "features.shell_tool=false", "features.shell_snapshot=false", "features.code_mode_host=false",
    "features.multi_agent=false", "features.multi_agent_v2=false", "features.view_image=false",
    "web_search=\"disabled\"", "history.persistence=\"none\"",
    "memories.generate_memories=false", "memories.use_memories=false",
    "model_reasoning_effort=" + JSON.stringify(effort),
  ];
  return connection(sandbox, ["app-server", "--listen", "stdio://", ...CODEX_DIALOGUE_CONFIG,
    ...parseConfig.flatMap(setting => ["--config", setting]),
  ], signal, 4 * 60_000, async wire => {
    let serial = 0;
    const send = (method: string, params: ObjectValue) => {
      const id = ++serial;
      wire.send({ id, method, params });
      return id;
    };
    const read = async () => {
      const event = await wire.read();
      if ((event.id !== undefined && event.method !== undefined) || event.method === "model/rerouted") {
        throw new Error(mismatch);
      }
      return event;
    };
    const result = (event: ObjectValue) => {
      if (event.error !== undefined) throw new Error(failure);
      return object(event.result);
    };
    const rpc = async (method: string, params: ObjectValue) => {
      const id = send(method, params);
      for (;;) {
        const event = await read();
        if (event.id === id) return result(event);
      }
    };
    await rpc("initialize", { clientInfo: { name: "tonedial-benchmark", version: "1" } });
    wire.send({ method: "initialized" });
    const auth = await rpc("account/read", { refreshToken: false }).catch(() => {
      throw new Error(signal.aborted ? interrupted : "benchmark_login_required");
    });
    if (!auth.account) throw new Error("benchmark_login_required");
    const started = await rpc("thread/start", {
      model: model, modelProvider: "openai", cwd: sandbox.cwd, ephemeral: true,
      approvalPolicy: "never", sandbox: "read-only",
    });
    const thread = object(started.thread);
    const sessionId = thread.id;
    if (typeof sessionId !== "string" || !sessionId || thread.ephemeral !== true || started.model !== model
      || started.modelProvider !== "openai" || started.reasoningEffort !== effort
      || started.approvalPolicy !== "never" || object(started.sandbox).type !== "readOnly"
      || !Array.isArray(started.instructionSources) || started.instructionSources.length) throw new Error(mismatch);
    const finishedTurns = new Set<string>();
    for (const [index, request] of requests.entries()) {
      const id = send("turn/start", { threadId: sessionId, input: [{ type: "text", text: request }] });
      let turnId: string | undefined;
      let itemTurnId: string | undefined;
      let completed: ObjectValue | undefined;
      let answer: string | undefined;
      let unphased = false;
      let commentary = false;
      while (!turnId || !completed) {
        const event = await read();
        if (event.id === id) {
          const received = object(result(event).turn).id;
          if (typeof received !== "string" || !received || finishedTurns.has(received)) throw new Error(mismatch);
          turnId = received;
        }
        const details = object(event.params);
        if (details.threadId !== sessionId) {
          if (["item/started", "item/completed", "turn/completed"].includes(String(event.method))) throw new Error(mismatch);
          continue;
        }
        if (event.method === "item/started" || event.method === "item/completed") {
          if (typeof details.turnId !== "string" || !details.turnId
            || (itemTurnId !== undefined && details.turnId !== itemTurnId)) throw new Error(mismatch);
          itemTurnId = details.turnId;
          const item = object(details.item);
          if (!["userMessage", "agentMessage", "reasoning"].includes(String(item.type))) throw new Error(mismatch);
          if (event.method === "item/completed" && item.type === "agentMessage") {
            if (item.phase === "commentary") {
              commentary = true;
            } else {
              if ((item.phase != null && item.phase !== "final_answer") || typeof item.text !== "string"
                || answer !== undefined) throw new Error(mismatch);
              unphased = item.phase == null;
              answer = item.text;
            }
          }
        }
        if (event.method === "turn/completed") completed = object(details.turn);
      }
      if (completed.id !== turnId || itemTurnId !== turnId || (unphased && commentary)) throw new Error(mismatch);
      if (completed.status !== "completed" || !answer?.trim()) throw new Error(failure);
      finishedTurns.add(turnId);
      receive(answer, index);
    }
    return sessionId;
  });
}
