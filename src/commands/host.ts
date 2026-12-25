// Connect a bot through the tool that runs it: ToneDial's files and that tool's own switch are
// reviewed together, and one approval covers both.

import { existsSync, rmdirSync } from "node:fs";
import { dirname } from "node:path";

import type { CommandResult, Ctx } from "../cli.ts";
import { BOT_TOOL_LABELS, findBots, type Bot, type BotTool } from "../core/bots.ts";
import { ConfigError, isConfigV2, requireConfigV2, serializeConfig, type ConfigV2 } from "../core/config.ts";
import { canonicalDestination } from "../core/paths.ts";
import { SEED_VERSION, planSeedChanges } from "../core/seeds.ts";
import { humanText } from "../ui/format.ts";
import { confirm } from "../ui/prompt.ts";
import { wrap } from "../ui/width.ts";
import { ApprovalRequired, gate, type Change, type GateOptions, type GateResult } from "../wiring/apply.ts";
import { BOT_HOSTS, botHost, commandReaches, delivers, hostStatus, planHostFiles, planHostRemoval, runHostCommand, type HostCommandResult } from "../wiring/bot-hosts.ts";
import { botFlag, botRef, planConfig } from "./compile.ts";

const line = (ctx: Ctx, text: string, paint = (value: string) => value): string[] =>
  wrap(text, ctx.ui.width - 2).map((part) => `  ${paint(part)}`);

/** The bot a connection command means when its own tool, not an agent's hook, delivers the tone. */
export function hostedTarget(ctx: Ctx, named: string | undefined, verb: "wire" | "unwire"): Bot | null {
  const root = canonicalDestination(ctx.agent.root);
  const { config } = planConfig(ctx);
  const bot = ctx.bot ?? (ctx.agent.live ? undefined : findBots(ctx.env).bots.find((candidate) => candidate.host !== null && (candidate.folder === root || candidate.host === root))
    // A bot that is gone still has a record to remove.
    ?? (isConfigV2(config) ? Object.values(config.wiring.registrations) : [])
      .filter(({ target, destination }) => Object.hasOwn(BOT_HOSTS, target) && destination === root)
      .map(({ target }): Bot => ({ id: `${target}:${root}`, tool: target as BotTool, name: BOT_TOOL_LABELS[target as BotTool], agent: null,
        folder: root, host: root, exists: true, unreadable: false }))[0]);
  if (named === undefined || named === bot?.tool) return botHost(bot) ? bot! : null;
  if (!Object.hasOwn(BOT_HOSTS, named)) return null;
  const { bots } = findBots(ctx.env);
  const example = bots.find(({ tool }) => tool === named);
  const command = example ? `tonedial ${verb} ${named} ${botFlag(botRef(bots, example))}` : "tonedial bots";
  throw new ConfigError(ctx.t.bots.nameTheBot(BOT_TOOL_LABELS[named as BotTool], command), { reason: "tools-required", commands: [command] });
}

export type HostRun = {
  /** The tool's command, or null when its switch is already where it should be or is not ToneDial's to move. */
  command: string[] | null;
  shown: string;
  /** How the command ended, once it was run. */
  result?: HostCommandResult;
  preview: Pick<GateOptions, "trailer" | "question">;
};

/** The tool's command for this bot and what the preview says about it. */
export function planHostRun(ctx: Ctx, bot: Bot, action: "enable" | "disable"): HostRun {
  const host = botHost(bot)!;
  const command = host.command(bot, action);
  const switched = host.switched(bot, ctx.env);
  const shown = switched === "manual" && host.byHand ? host.byHand : command.join(" ");
  const { bots } = ctx.t;
  // The command acts on the folder the tool uses now, so for a bot kept elsewhere it would switch another one.
  const reaches = commandReaches(bot, ctx.env);
  if (!reaches && existsSync(bot.host!)) {
    throw new ConfigError(bots.otherToolFolder(host.label, `${host.home}=${humanText(bot.host!)}`), { reason: "bot-not-found" });
  }
  const runs = reaches && switched === (action === "enable" ? "off" : "on");
  return { command: runs ? command : null, shown, preview: runs ? {
    trailer: [...line(ctx, action === "enable" ? bots.runsAfter : bots.runsFirst), `  ${ctx.ui.accent(humanText(shown))}`],
    question: action === "enable" ? bots.applyAndRun : bots.runAndRemove,
  } : {} };
}

/** Run the approved command after the files are written; with no file to change, the command alone needs approval. */
export async function finishHostRun(ctx: Ctx, run: HostRun, reason: GateResult["reason"]): Promise<"declined" | "previewed" | "finished"> {
  if (reason === "declined") return "declined";
  if (reason === "dry-run") return "previewed";
  if (run.command === null) return "finished";
  if (reason === "nothing" && !ctx.flags.auto) {
    if (ctx.flags.dryRun) return "previewed";
    if (!ctx.canPrompt) throw new ApprovalRequired(ctx.t);
    process.stdout.write(`\n  ${ctx.ui.accent(humanText(run.shown))}\n`);
    if (await confirm(`  ${ctx.t.bots.runOnly}`) !== "yes") return "declined";
  } else if (ctx.flags.dryRun) return "previewed";
  run.result = runHostCommand(run.command, ctx.env, ctx.cwd);
  return "finished";
}

/** The receipt's state, read back from the tool's settings rather than from the command's exit. */
export function hostReceipt(ctx: Ctx, bot: Bot, run: HostRun): string[] {
  const host = botHost(bot)!;
  const switched = host.switched(bot, ctx.env);
  const { bots } = ctx.t;
  if (delivers(switched)) {
    return [...line(ctx, bots.extensionInstalled(host.label, host.shared)), "", ...line(ctx, bots.notObserved, ctx.ui.dim)];
  }
  return [...line(ctx, switched === "manual" ? bots.hostManual(host.label) : bots.hostOff(host.label), ctx.ui.warn), `  ${ctx.ui.accent(humanText(run.shown))}`];
}

const gateOptions = (ctx: Ctx, bot: Bot): GateOptions => ({
  paths: ctx.paths, dryRun: ctx.flags.dryRun, auto: ctx.flags.auto, verbose: ctx.flags.verbose, ui: ctx.ui, t: ctx.t,
  interactive: () => ctx.canPrompt, ...(ctx.canPrompt ? {} : { out: () => {} }),
  roots: hostRoot(ctx, bot),
});

/** Where the extension goes, printed as a path of its own unless the command already named it. */
export const hostRoot = (ctx: Ctx, bot: Bot): NonNullable<GateOptions["roots"]> =>
  [{ heading: line(ctx, botHost(bot)!.shared ? ctx.t.bots.toolFolder(botHost(bot)!.label) : ctx.t.bots.botFolder, ctx.ui.bold), paths: [bot.host!] }];

/** What connecting or disconnecting this bot also does to the tool's other bots. */
export const sharedNotice = (ctx: Ctx, bot: Bot): string[] => botHost(bot)!.shared ? line(ctx, ctx.t.bots.everyBot(botHost(bot)!.label), ctx.ui.warn) : [];

const report = (ctx: Ctx, bot: Bot, result: GateResult, run: HostRun, outcome: string) => ({
  root: ctx.agent.root, live: false, applied: result.applied, reason: result.reason, diff: result.diff,
  tools: [{ tool: bot.tool, path: bot.host, delivery: "extension", configuration: outcome, activation: "unverified" }],
  command: run.command === null ? null : { shown: run.shown, result: run.result ?? "not-run" },
});

/** The extension and what it reads, planned onto `config` so a caller can approve it with its own changes. */
export function planHosted(ctx: Ctx, bot: Bot, config: ConfigV2): Change[] {
  const seeds = planSeedChanges(ctx.paths, config.managedSeeds, { native: true }, ctx.t);
  const files = planHostFiles(ctx.paths, config, bot, ctx.t);
  config.managedSeeds = seeds.records;
  config.seedVersion = SEED_VERSION;
  return [...seeds.changes, ...files];
}

export async function connectHosted(ctx: Ctx, bot: Bot): Promise<CommandResult> {
  const { change, config: read } = planConfig(ctx);
  const config = requireConfigV2(read, ctx.t);
  const changes = planHosted(ctx, bot, config);
  const run = planHostRun(ctx, bot, "enable");
  const result = await gate([...(ctx.contextChecks ?? []), ...changes], {
    ...gateOptions(ctx, bot), ...run.preview,
    heading: ctx.t.wiring.nativeHeading,
    notice: sharedNotice(ctx, bot),
    finalChanges: [{ ...change, after: serializeConfig(config, ctx.t) }],
    describe: { [ctx.paths.config]: ctx.t.wiring.configRecords(botHost(bot)!.label, false) },
  });
  const outcome = await finishHostRun(ctx, run, result.reason);
  const lines = [...result.lines, ...(result.lines.length ? [""] : [])];
  if (outcome === "declined") return { lines: [...lines, `  ${ctx.t.wiring.declined}`], json: report(ctx, bot, result, run, "not-applied") };
  if (outcome === "previewed") {
    return { previewed: true, lines: [...lines, ...(result.reason === "nothing" ? [`  ${ctx.ui.accent(humanText(run.shown))}`] : []), `  ${ctx.ui.dim(ctx.t.wiring.dryRun)}`], json: report(ctx, bot, result, run, "not-applied") };
  }
  return { lines: [...lines, ...hostReceipt(ctx, bot, run)], json: report(ctx, bot, result, run, delivers(botHost(bot)!.switched(bot, ctx.env)) ? "configured" : "switched-off") };
}

/** The tool switches the extension off first, while it can still find it; then the files go. */
export async function disconnectHosted(ctx: Ctx, bot: Bot): Promise<CommandResult> {
  const { change, config: read } = planConfig(ctx);
  const { label } = botHost(bot)!;
  const config = requireConfigV2(read, ctx.t);
  // Files whose record was lost are recorded again first, which refuses any that are not ToneDial's.
  if (hostStatus(config, bot, ctx.env, ctx.t).unrecorded) planHostFiles(ctx.paths, config, bot, ctx.t);
  const files = planHostRemoval(config, bot, ctx.t);
  const run = files.length ? planHostRun(ctx, bot, "disable") : { command: null, shown: "", preview: {} };
  const switchOff = () => {
    // A tool that is no longer installed has nothing left to switch off.
    if (run.command) run.result = runHostCommand(run.command, ctx.env, ctx.cwd);
    if (run.result === "failed") {
      throw new ConfigError(ctx.t.bots.disableFailed(label, humanText(run.shown)), { reason: "tool-command-failed", commands: [run.shown] });
    }
  };
  if (files.length && ctx.flags.auto && !ctx.flags.dryRun) switchOff();
  const result = await gate(files, {
    ...gateOptions(ctx, bot), ...run.preview,
    notice: files.length ? sharedNotice(ctx, bot) : [],
    finalChanges: [{ ...change, after: files.length ? serializeConfig(config, ctx.t) : change.before }],
    describe: { [ctx.paths.config]: ctx.t.wiring.configRemoves(label, 1) },
    ask: async (question) => {
      const answer = await confirm(question);
      if (answer === "yes") switchOff();
      return answer;
    },
  }).catch((cause: unknown) => {
    if (run.result === "done" && cause instanceof Error) {
      cause.message += `\n${ctx.t.bots.switchedOffAlready(label, humanText(botHost(bot)!.command(bot, "enable").join(" ")))}`;
    }
    throw cause;
  });
  if (result.applied) for (const folder of new Set(files.map(({ path }) => dirname(path)))) {
    try { rmdirSync(folder); } catch { /* Someone else's file, or the tool's cache, is still in it. */ }
  }
  const lines = [...result.lines, ...(result.lines.length ? [""] : [])];
  const outcome = result.reason === "declined" ? ctx.t.wiring.declined : result.reason === "dry-run" ? ctx.t.wiring.dryRun
    : result.reason === "nothing" ? ctx.t.wiring.alreadyDisconnected(label) : ctx.t.wiring.disconnected(label);
  return { previewed: result.reason === "dry-run", lines: [...lines, ...line(ctx, outcome, result.applied ? ctx.ui.success : undefined),
    ...(run.result === "missing" ? [...line(ctx, ctx.t.bots.commandMissing(label), ctx.ui.warn), `  ${ctx.ui.accent(humanText(run.shown))}`] : [])],
    json: report(ctx, bot, result, run, result.applied ? "removed" : "not-applied") };
}
