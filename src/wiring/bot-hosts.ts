// Bots whose own tool runs their conversations. That tool loads a small extension ToneDial writes
// into its folder; its own command switches the extension on. ToneDial never edits its settings file.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, sep } from "node:path";

import { findBots, type Bot, type BotTool } from "../core/bots.ts";
import { OwnershipConflict, isConfigV2, type Config, type ConfigV2, type WiringRegistration } from "../core/config.ts";
import type { Messages } from "../core/i18n.ts";
import { canonicalDestination, readerPath, type Paths } from "../core/paths.ts";
import { planChange, type Change } from "./apply.ts";
import { HERMES } from "./hermes.ts";
import { OPENCLAW } from "./openclaw.ts";
import { assertRecordedTextAccess, contentHash, detachRegistration, recordFileChange, registrationKey } from "./ownership.ts";
import type { ConnectionStatus } from "./status.ts";

/**
 * `always`: the tool loads every extension it finds, so there is nothing to switch.
 * `manual`: off, and switching it on could also change what else the tool loads.
 */
export type HostSwitch = "on" | "always" | "off" | "manual";
export const delivers = (state: HostSwitch): boolean => state === "on" || state === "always";

export type BotHost = {
  label: string;
  /** One extension serves every bot of the tool. */
  shared: boolean;
  /** The variable that tells the tool, and discovery, which folder to use. */
  home: string;
  /** The extension's files below the bot's extension folder; `command` prints that bot's tone, compiled in `tonePath`. */
  files: (command: readonly string[], tonePath: string) => { path: string; contents: string }[];
  /** The tool's own command, as arguments for a direct run without a shell. */
  command: (bot: Bot, action: "enable" | "disable") => string[];
  /** What a person runs instead when the switch is `manual`. */
  byHand?: string;
  /** What the tool's settings say, read without keeping or showing any other part of them. */
  switched: (bot: Bot, env: NodeJS.ProcessEnv) => HostSwitch;
};

export const BOT_HOSTS: Partial<Record<BotTool, BotHost>> = { hermes: HERMES, openclaw: OPENCLAW };

export const botHost = (bot: Bot | null | undefined): BotHost | null => bot && bot.host !== null ? BOT_HOSTS[bot.tool] ?? null : null;

/** Whether the tool's command, run with this environment, acts on the folder this bot is in. */
export function commandReaches(bot: Bot, env: NodeJS.ProcessEnv): boolean {
  const { bots, searched } = findBots(env);
  const root = canonicalDestination(searched.find(({ tool }) => tool === bot.tool)!.path);
  return bot.host === root || dirname(dirname(bot.host!)) === root || bots.some(({ tool, host }) => tool === bot.tool && host === bot.host);
}

const VERSION = 1;

function registration(bot: Bot): Omit<WiringRegistration, "resourceIds"> {
  return { target: bot.tool, scope: "project", destination: bot.host! };
}

function recordedFiles(config: Config, bot: Bot) {
  const { target, scope, destination } = registration(bot);
  const id = registrationKey(target, scope, destination);
  const recorded = isConfigV2(config) ? config.wiring.registrations[id] : undefined;
  return { id, files: recorded === undefined || !isConfigV2(config) ? [] : recorded.resourceIds.map((key) => config.wiring.resources[key]!) };
}

/** Whether this bot's extension is in place, unedited and switched on in its tool. */
export function hostStatus(config: Config, bot: Bot, env: NodeJS.ProcessEnv, t: Messages): ConnectionStatus {
  const host = botHost(bot)!;
  const { files } = recordedFiles(config, bot);
  const present = host.files([], "").some(({ path }) => existsSync(join(bot.host!, path)));
  if (!files.length) return { state: present ? "needs-attention" : "not-connected", scope: present ? "project" : null, unrecorded: present };
  const intact = host.files([], "").every(({ path }) => {
    try {
      const { before, realPath } = planChange(join(bot.host!, path), (text) => text, t);
      const file = files.find((recorded) => recorded.path === realPath);
      return file !== undefined && before !== null && contentHash(before) === file.expected.sha256
        && (file.managed.runtime === undefined || existsSync(file.managed.runtime));
    } catch {
      return false;
    }
  });
  return { state: !intact ? "needs-attention" : delivers(host.switched(bot, env)) ? "connected" : "hook-off", scope: "project", unrecorded: false };
}

/**
 * Write or refresh the extension onto `config`. A file someone else wrote or edited is refused; one
 * that already holds exactly these contents is recorded, so a lost record can be repaired.
 */
export function planHostFiles(paths: Paths, config: ConfigV2, bot: Bot, t: Messages, runtime = process.execPath): Change[] {
  const host = botHost(bot)!;
  const command = [runtime, readerPath(paths.root), "--provider", "bot", "--state", paths.root];
  const { files } = recordedFiles(config, bot);
  return host.files(command, paths.tone).map(({ path, contents }) => {
    const change = planChange(join(bot.host!, path), () => contents, t);
    const recorded = files.find((file) => file.path === change.realPath);
    // The extension of one bot finds its tone by the folder it is in, so a link would deliver another bot's.
    if (change.snapshot.symbolicLink || (!host.shared && !change.realPath.startsWith(bot.host! + sep))) {
      throw new OwnershipConflict(t.bots.extensionLinked(change.path));
    }
    if (change.before !== null && change.before !== contents && contentHash(change.before) !== recorded?.expected.sha256) {
      throw new OwnershipConflict(t.bots.extensionForeign(change.path));
    }
    config.wiring = recordFileChange(config.wiring, registration(bot), change, "command", { version: VERSION, runtime }, t);
    return change;
  });
}

/** Why `wire` would refuse this bot's extension files, or null. */
export function hostConflict(paths: Paths, config: ConfigV2, bot: Bot, t: Messages): string | null {
  try {
    planHostFiles(paths, structuredClone(config), bot, t);
    return null;
  } catch (cause) {
    return (cause as Error).message;
  }
}

/** Remove the recorded extension files; an edited one stops the whole disconnect. Their folder goes afterwards, once it is empty. */
export function planHostRemoval(config: ConfigV2, bot: Bot, t: Messages): Change[] {
  const { id, files } = recordedFiles(config, bot);
  if (!files.length) return [];
  const changes = files.map((file) => {
    const access = file.accessPaths?.[id];
    const change = planChange(access?.path ?? file.path, () => null, t);
    if (change.before !== null && contentHash(change.before) !== file.expected.sha256) throw new OwnershipConflict(t.bots.extensionForeign(change.path));
    assertRecordedTextAccess(change, file, access, t, true);
    return { ...change, created: file.created, createdDir: false };
  });
  for (const key of config.wiring.registrations[id]!.resourceIds) delete config.wiring.resources[key];
  config.wiring = detachRegistration(config.wiring, id);
  return changes;
}

export type HostCommandResult = "done" | "failed" | "missing";

/** Run the tool's own command. Its output may quote its settings, so none of it is kept or shown. */
export function runHostCommand([command, ...args]: string[], env: NodeJS.ProcessEnv, cwd: string): HostCommandResult {
  const result = spawnSync(command!, args, { cwd, env, stdio: "ignore", timeout: 120_000, killSignal: "SIGKILL" });
  if ((result.error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") return "missing";
  return result.status === 0 ? "done" : "failed";
}
