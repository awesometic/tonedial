// Whether a folder's settings files connect an agent to this state root. Read-only, and about
// configuration alone: no result here says that a host ran the hook.

import { join } from "node:path";

import { botAgent, type Bot } from "../core/bots.ts";
import { isConfigV2, type Config } from "../core/config.ts";
import type { Messages } from "../core/i18n.ts";
import { canonicalDestination, readerPath, resolveAgentPaths, type AgentTool, type Paths } from "../core/paths.ts";
import { planChange } from "./apply.ts";
import { botHost, hostStatus } from "./bot-hosts.ts";
import { codexHookTrust } from "./codex-trust.ts";
import { ownedHook, runsReader } from "./hooks.ts";
import { registrationKey } from "./ownership.ts";
import { TARGETS, recordedHook } from "./targets.ts";

export type ConnectionState = "connected" | "not-connected" | "needs-attention" | "hook-off";
export type ConnectionStatus = {
  state: ConnectionState;
  scope: "global" | "project" | null;
  /** A hook that runs this reader without a connection record. */
  unrecorded: boolean;
};

const NONE: ConnectionStatus = { state: "not-connected", scope: null, unrecorded: false };

/** One scope's answer; null when that scope neither records nor carries a ToneDial hook. */
function inspect(paths: Paths, config: Config, tool: AgentTool, scope: "global" | "project", folder: string | null,
  env: NodeJS.ProcessEnv, t: Messages): ConnectionStatus | null {
  const agent = resolveAgentPaths({ global: scope === "global", project: folder }, { ...env, TONEDIAL_AGENT_HOME: undefined }, folder ?? "/");
  const id = registrationKey(tool, scope, canonicalDestination(agent.root));
  const resource = !isConfigV2(config) ? undefined : config.wiring.registrations[id]?.resourceIds
    .map((key) => config.wiring.resources[key]!).find((candidate) => candidate.kind === "hook");
  const path = resource?.accessPaths?.[id]?.path ?? resource?.path ?? agent.hookFile(tool);
  let text: string | null;
  try {
    text = planChange(path, (before) => before, t).before;
    if (resource === undefined) {
      return runsReader(text, readerPath(paths.root), path, t) ? { state: "needs-attention", scope, unrecorded: true } : null;
    }
    const recorded = recordedHook(resource, id);
    if (recorded === null || ownedHook(text, recorded, path, t) === null) return { state: "needs-attention", scope, unrecorded: false };
    const document = JSON.parse(text!) as { disableAllHooks?: unknown; tonedial?: { enabled?: unknown } };
    const off = tool === "claude" ? document.disableAllHooks === true
      : tool === "antigravity" ? document.tonedial?.enabled === false
        : codexHookTrust(join(resolveAgentPaths({ global: true, project: null }, env).home("codex"), "config.toml"), path, text, recorded, t) === "disabled";
    return { state: off ? "hook-off" : "connected", scope, unrecorded: false };
  } catch {
    // A settings file that cannot be read is evidence only where a connection was recorded in it.
    return resource === undefined ? null : { state: "needs-attention", scope, unrecorded: false };
  }
}

/**
 * How `tool` is connected for conversations started in `folder`, or globally when it is null. Hosts
 * load both scopes, so a working connection in either one is the answer before a broken one is.
 */
export function connectionStatus(paths: Paths, config: Config, tool: AgentTool, folder: string | null,
  env: NodeJS.ProcessEnv, t: Messages): ConnectionStatus {
  const found = [...(folder === null ? [] : [inspect(paths, config, tool, "project", folder, env, t)]),
    inspect(paths, config, tool, "global", null, env, t)].filter((status) => status !== null);
  return found.find(({ state }) => state === "connected") ?? found[0] ?? NONE;
}

/** How a bot's conversations get their tone: `target` is the name `wire` takes for it. */
export type BotConnection = ConnectionStatus & { target: string; label: string; host: boolean };

/** The one command that gets this bot's tone delivered, or null when only the person can act in the agent. */
export function connectionRepair({ target, host, state, scope }: BotConnection, flag: string): string | null {
  if (state === "connected") return null;
  if (host || state === "not-connected") return `tonedial wire ${target} ${flag}`;
  return state === "needs-attention" ? `tonedial doctor ${scope === "global" ? "--global" : flag}` : null;
}

/** Null when the bot runs an agent ToneDial cannot connect. */
export function botConnection(paths: Paths, config: Config, bot: Bot, env: NodeJS.ProcessEnv, t: Messages): BotConnection | null {
  const host = botHost(bot);
  if (host) return { target: bot.tool, label: host.label, host: true, ...(bot.exists ? hostStatus(config, bot, env, t) : NONE) };
  const agent = botAgent(bot);
  if (agent === null) return null;
  return { target: agent, label: TARGETS[agent].label, host: false, ...(bot.exists ? connectionStatus(paths, config, agent, bot.folder, env, t) : NONE) };
}
