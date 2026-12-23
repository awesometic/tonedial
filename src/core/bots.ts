// Bots kept by other tools: a bot is a name for a folder that can hold its own tone.
//
// Discovery reads fixed locations only and stores nothing. The folder tone in `config.folders`
// stays the one record of what a bot was assigned.

import { closeSync, constants, fstatSync, openSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

import { physicalFolder } from "./folders.ts";
import { AGENT_TOOLS, type AgentTool } from "./paths.ts";

export const BOT_TOOLS = ["orca"] as const;
export type BotTool = (typeof BOT_TOOLS)[number];
export const BOT_TOOL_LABELS: Record<BotTool, string> = { orca: "Orca" };

export type Bot = {
  /** `tool:id`, which names one bot even when two tools use the same folder name. */
  id: string;
  tool: BotTool;
  /** The display name the tool records, else the folder name. Untrusted text. */
  name: string;
  /** The agent the bot runs, as its tool spells it; null when the tool does not say. */
  agent: string | null;
  /** Physical path, the key a folder tone is stored under. */
  folder: string;
  /** False for an assigned folder that was moved or deleted. */
  exists: boolean;
  /** The tool's own record of this bot could not be read, so its agent is unknown. */
  unreadable: boolean;
};

export type BotSearch = { tool: BotTool; path: string; state: "found" | "missing" | "unreadable" };
export type BotScan = { bots: Bot[]; searched: BotSearch[] };

const RECORD_MAX_BYTES = 64 * 1024;

/** A small regular file's text, or null. Never waits on a pipe or device. */
function readRecord(path: string): string | null {
  let descriptor: number | undefined;
  try {
    descriptor = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    const stat = fstatSync(descriptor);
    return stat.isFile() && stat.size <= RECORD_MAX_BYTES ? readFileSync(descriptor, "utf8") : null;
  } catch {
    return null;
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

const isDirectory = (path: string): boolean => {
  try { return statSync(path).isDirectory(); } catch { return false; }
};

const text = (value: unknown): string | null => typeof value === "string" && value.trim() !== "" ? value.trim() : null;

/** A folder that cannot be resolved keeps its spelling; the command that writes to it reports why. */
function physical(path: string): string {
  try { return physicalFolder(path); } catch { return path; }
}

/** Subfolder names in a stable order; null when the folder is there and cannot be read. */
function children(path: string): string[] | null | undefined {
  try {
    return readdirSync(path).filter((name) => isDirectory(join(path, name))).sort();
  } catch (cause) {
    return (cause as NodeJS.ErrnoException).code === "ENOENT" ? undefined : null;
  }
}

/** Orca keeps one folder per bot with a `bot.json` that names it and its agent. */
function orcaBots(home: string): { root: string; bots: Bot[]; search: BotSearch } {
  const root = join(home, ".orca", "bots");
  const names = children(root);
  const bots = (names ?? []).flatMap((id): Bot[] => {
    const record = join(root, id, "bot.json");
    if (statSync(record, { throwIfNoEntry: false }) === undefined) return [];
    let parsed: { name?: unknown; agent?: unknown } | null = null;
    try { parsed = JSON.parse(readRecord(record) ?? "null"); } catch { /* Listed by its folder name instead. */ }
    const readable = parsed !== null && typeof parsed === "object" && !Array.isArray(parsed);
    return [{ id: `orca:${id}`, tool: "orca", name: (readable ? text(parsed!.name) : null) ?? id,
      agent: readable ? text(parsed!.agent) : null, folder: physical(join(root, id)), exists: true, unreadable: !readable }];
  });
  return { root, bots, search: { tool: "orca", path: root, state: names === undefined ? "missing" : names === null ? "unreadable" : "found" } };
}

/**
 * Every bot in the known locations, then assigned folders that are gone but sat where a tool keeps
 * its bots. `assigned` is the folder list of the saved settings.
 */
export function findBots(env: NodeJS.ProcessEnv, assigned: readonly string[] = []): BotScan {
  const home = env.HOME?.trim() || homedir();
  const orca = orcaBots(home);
  const bots = [...orca.bots];
  for (const folder of assigned) {
    if (isDirectory(folder) || bots.some((bot) => bot.folder === folder)) continue;
    if (dirname(folder) === physical(orca.root)) {
      bots.push({ id: `orca:${basename(folder)}`, tool: "orca", name: basename(folder), agent: null, folder, exists: false, unreadable: false });
    }
  }
  return { bots, searched: [orca.search] };
}

/**
 * The bots a typed name can mean. `tool:id` is exact. A bare name is a folder name first and a
 * display name, in any letter case, only when no folder has it.
 */
export function matchBots(bots: readonly Bot[], query: string): Bot[] {
  const exact = bots.filter((bot) => bot.id === query);
  if (exact.length) return exact;
  const folders = bots.filter((bot) => bot.id.slice(bot.tool.length + 1) === query);
  if (folders.length) return folders;
  const wanted = query.toLowerCase();
  return bots.filter((bot) => bot.name.toLowerCase() === wanted || bot.id.toLowerCase() === wanted);
}

/** The agent ToneDial connects for this bot, or null when it runs one ToneDial does not support. */
export function botAgent(bot: Bot): AgentTool | null {
  return AGENT_TOOLS.find((tool) => tool === bot.agent) ?? null;
}
