// Bots kept by other tools: a bot is a name for a folder that can hold its own tone.
//
// Discovery reads fixed locations only and stores nothing. The folder tone in `config.folders`
// stays the one record of what a bot was assigned.

import { closeSync, constants, existsSync, fstatSync, openSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";

import { physicalFolder } from "./folders.ts";
import { AGENT_TOOLS, type AgentTool } from "./paths.ts";

export const BOT_TOOLS = ["orca", "hermes"] as const;
export type BotTool = (typeof BOT_TOOLS)[number];
export const BOT_TOOL_LABELS: Record<BotTool, string> = { orca: "Orca", hermes: "Hermes" };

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
  /** Where this bot's own tool loads its extensions; null when an agent's hook delivers the tone instead. */
  host: string | null;
  /** False for an assigned folder that was moved or deleted. */
  exists: boolean;
  /** The tool's own record of this bot could not be read, so its agent is unknown. */
  unreadable: boolean;
};

export type BotSearch = { tool: BotTool; path: string; state: "found" | "missing" | "unreadable" };
export type BotScan = { bots: Bot[]; searched: BotSearch[] };

const RECORD_MAX_BYTES = 64 * 1024;

/** A small regular file's text, or null. Never waits on a pipe or device. */
export function readRecord(path: string, max = RECORD_MAX_BYTES): string | null {
  let descriptor: number | undefined;
  try {
    descriptor = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    const stat = fstatSync(descriptor);
    return stat.isFile() && stat.size <= max ? readFileSync(descriptor, "utf8") : null;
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

type ToolBots = { bots: Bot[]; search: BotSearch; /** The folder this tool keeps one subfolder per bot in, when it does. */ kept: string | null };

const searchState = (names: string[] | null | undefined): BotSearch["state"] =>
  names === undefined ? "missing" : names === null ? "unreadable" : "found";

/** Orca keeps one folder per bot with a `bot.json` that names it and its agent. */
function orcaBots(home: string): ToolBots {
  const root = join(home, ".orca", "bots");
  const names = children(root);
  const bots = (names ?? []).flatMap((id): Bot[] => {
    const record = join(root, id, "bot.json");
    if (!existsSync(record)) return [];
    let parsed: { name?: unknown; agent?: unknown } | null = null;
    try { parsed = JSON.parse(readRecord(record) ?? "null"); } catch { /* Listed by its folder name instead. */ }
    const readable = parsed !== null && typeof parsed === "object" && !Array.isArray(parsed);
    return [{ id: `orca:${id}`, tool: "orca", name: (readable ? text(parsed!.name) : null) ?? id,
      agent: readable ? text(parsed!.agent) : null, folder: physical(join(root, id)), host: null, exists: true, unreadable: !readable }];
  });
  return { bots, search: { tool: "orca", path: root, state: searchState(names) }, kept: root };
}

const HERMES_MARKS = ["config.yaml", ".env", "SOUL.md", "profile.yaml", "auth.json", "state.db"];

/** Hermes runs a default bot in its own folder and named ones under `profiles`. Only their presence is read. */
function hermesBots(env: NodeJS.ProcessEnv, home: string): ToolBots {
  const set = resolve(env.HERMES_HOME?.trim() || join(home, ".hermes"));
  const root = basename(dirname(set)) === "profiles" ? dirname(dirname(set)) : set;
  const kept = join(root, "profiles");
  const bot = (id: string, path: string): Bot[] => HERMES_MARKS.some((mark) => existsSync(join(path, mark)))
    ? [{ id: `hermes:${id}`, tool: "hermes", name: id, agent: null, folder: physical(path), host: physical(path), exists: true, unreadable: false }] : [];
  const bots = [...bot("default", root),
    ...(children(kept) ?? []).filter((id) => /^[a-z0-9][a-z0-9_-]{0,63}$/.test(id)).flatMap((id) => bot(id, join(kept, id)))];
  return { bots, search: { tool: "hermes", path: root, state: searchState(children(root)) }, kept };
}

/**
 * Every bot in the known locations, then assigned folders that are gone but sat where a tool keeps
 * its bots. `assigned` is the folder list of the saved settings.
 */
export function findBots(env: NodeJS.ProcessEnv, assigned: readonly string[] = []): BotScan {
  const home = resolve(env.HOME?.trim() || homedir());
  const tools = [orcaBots(home), hermesBots(env, home)];
  const bots = tools.flatMap((tool) => tool.bots);
  for (const folder of assigned) {
    if (isDirectory(folder) || bots.some((bot) => bot.folder === folder)) continue;
    const owner = tools.find(({ kept }) => kept !== null && dirname(folder) === physical(kept));
    if (owner) {
      const { tool } = owner.search;
      bots.push({ id: `${tool}:${basename(folder)}`, tool, name: basename(folder), agent: null, folder,
        host: tool === "orca" ? null : folder, exists: false, unreadable: false });
    }
  }
  return { bots, searched: tools.map(({ search }) => search) };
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

/**
 * The bot whose own tool runs conversations at a path: the deepest one, since a tool may keep its
 * named bots inside the default bot's folder.
 */
export function hostedBotAt(bots: readonly Bot[], path: string): Bot | null {
  return bots.filter((bot) => bot.host !== null && (path === bot.folder || path.startsWith(bot.folder + sep)))
    .sort((a, b) => b.folder.length - a.folder.length)[0] ?? null;
}

/** The agent ToneDial connects for this bot, or null when it runs one ToneDial does not support. */
export function botAgent(bot: Bot): AgentTool | null {
  return AGENT_TOOLS.find((tool) => tool === bot.agent) ?? null;
}
