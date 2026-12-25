// Recompile the artifact from the current state, or report its size without writing.

import type { CommandResult, Ctx } from "../cli.ts";
import { lstatSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { compile, measure, type SizeReport } from "../core/compile.ts";
import { ConfigError, SettingsUnreadable, defaultConfig, isConfigV2, parseConfig, serializeConfig, type Config } from "../core/config.ts";
import { findBots, hostedBotAt, matchBots, type Bot } from "../core/bots.ts";
import { coversHome, folderView, nearestFolder, physicalFolder, toFolderTone } from "../core/folders.ts";
import { AGENT_TOOLS, canonicalDestination, connectionScopeFlag, folderArtifactPath, readerPath, resolveAgentPaths, shellQuote } from "../core/paths.ts";
import { READER_SOURCE } from "../core/reader.ts";
import { detectLanguage } from "../core/i18n.ts";
import { toCompileInput } from "../core/resolve.ts";
import { assertPresetSelection, matchesPreset, resolvePreset, startingConfig, type PresetLibrary } from "../core/presets.ts";
import { contextArtifactTargets, GUIDE_MD, inspectContextLayout, planSeedChanges, SEED_VERSION, stateExists } from "../core/seeds.ts";
import { recoveryPendingError } from "./rebuild.ts";
import { claudeContextCap, humanText, nextStep, num, offNotice } from "../ui/format.ts";
import { wrap } from "../ui/width.ts";
import { botConnection, connectionRepair, connectionStatus, type BotConnection } from "../wiring/status.ts";
import { TARGETS } from "../wiring/targets.ts";
import { captureRawEntry, gate, planChange, rawReadChange, rawReadCheck, type Change, type GateOptions } from "../wiring/apply.ts";

type ArtifactChange = Change & { contextCompanions?: Change[] };

function artifactChange(ctx: Ctx, target: ReturnType<typeof contextArtifactTargets>[number], artifact: string): Change {
  if (target.capture?.type === "symlink") throw new ConfigError(ctx.t.errors.staleTarget(target.path));
  return target.capture === null
    ? planChange(target.path, () => artifact, ctx.t, undefined, ctx.paths.root)
    : { ...rawReadChange(target.capture, ctx.t), after: artifact };
}

/**
 * Whether the tone has edits that no saved preset holds, and the command that would save them.
 * `before` is the config text as read: a root with no config has nothing to save. `show` labels
 * the state with this, and the commands that would replace it read the same answer.
 */
export function unsavedEdits(ctx: Ctx, config: Config, library: PresetLibrary, before: string | null): { needsSave: boolean; saveCommand: string; name: string | null; restorable: boolean } {
  const conflict = library.conflicts.some((entry) => !entry.resolved && entry.slug === config.preset);
  const entry = config.preset && !conflict ? resolvePreset(ctx.paths.presets, config.preset, ctx.t, library) : null;
  const saved = entry?.preset;
  let restorable = false;
  if (entry) {
    try { assertPresetSelection(entry, ctx.t); restorable = true; }
    catch (error) { if (!(error instanceof ConfigError)) throw error; }
  }
  return {
    needsSave: before !== null && (config.unsaved || saved == null || !matchesPreset(config, saved)),
    saveCommand: scoped(ctx, saved && !saved.bundled ? "tonedial save" : 'tonedial save "My Tone"'),
    name: config.preset === null ? null : saved?.displayName ?? config.preset,
    restorable,
  };
}

/** Capture the config before any command reads or transforms it. */
export function planConfig(ctx: Pick<Ctx, "paths" | "t">): { change: Change; config: Config } {
  try {
    const change = planChange(ctx.paths.config, (before) => before, ctx.t, undefined, ctx.paths.root);
    const config = change.before === null ? defaultConfig() : parseConfig(change.before, ctx.t);
    return { change, config };
  } catch (cause) {
    // The parser names the bad field; the CLI adds the recovery route the user can act on.
    if (cause instanceof ConfigError) throw new SettingsUnreadable(cause.message, ctx.paths.config, ctx.t, cause);
    throw cause;
  }
}

/**
 * Refuse a state root that cannot take a write, and bind what was read here to that write. A command
 * that writes more than once calls this again before each one. `beforeSetup` lets a preview that
 * writes nothing run where setup has nothing to keep.
 */
export function requireCurrentState(ctx: Ctx, connection = false, beforeSetup = false): void {
  const { paths, agent, cwd, env, t } = ctx;
  const { change, config } = planConfig(ctx);
  const layout = inspectContextLayout(paths, change, t, {
    config: change.before === null ? null : config,
    expectedArtifact: compile(toCompileInput(config)),
    instructionRoots: [agent.root, cwd, ...(env.HOME ? [env.HOME] : []),
      ...(isConfigV2(config) ? Object.values(config.wiring.registrations).map(registration => registration.destination) : [])],
  });
  if (layout.cause === "overlap") throw new ConfigError(t.errors.stateInstructionOverlap(paths.root));
  // The steps name the scope a plain `doctor` from here inspects: the command's own, or global.
  const doctorScope = connectionScopeFlag(connection ? agent : resolveAgentPaths({ global: true, project: null }, env, cwd), cwd);
  if (layout.cause === "operation") throw recoveryPendingError(paths, t, doctorScope);
  if (beforeSetup && layout.kind === "fresh" && !stateExists(paths)) {
    ctx.contextChecks = layout.checks;
    return;
  }
  if (layout.kind === "legacy" || layout.kind === "conflict" ||
      layout.kind === "fresh") {
    throw new ConfigError(t.errors.contextLayout(layout.kind, paths.root, `tonedial doctor ${doctorScope} --json`,
    `tonedial doctor --fix ${doctorScope}`));
  }
  ctx.contextChecks = layout.checks;
}

/** The settings an unattended state-only setup would save here, or null once there is state to keep. */
export function settingsBeforeSetup(ctx: Ctx): Config | null {
  if (stateExists(ctx.paths)) return null;
  const seeds = planSeedChanges(ctx.paths, {}, { native: false }, ctx.t);
  return { ...startingConfig(detectLanguage(ctx.env)), managedSeeds: seeds.records, seedVersion: SEED_VERSION };
}

/** Which tone a tone command reads and writes, settled once by `planTone`. */
export type ToneTarget = {
  /** The physical folder whose tone is selected; null selects the shared tone. */
  folder: string | null;
  /** The stored config the folder view was taken from, so shared settings write back unchanged. */
  stored: Config;
  /** The scope flag the person typed, carried into follow-up commands. */
  flag: "--global" | "--here" | "--project" | null;
  /** A folder tone that applies here although the shared tone was selected. */
  shadowed: string | null;
  /** This command creates the folder's tone. */
  created: boolean;
};

/**
 * The tone a command acts on: an explicit scope, else the nearest folder tone at or above the
 * working folder, else the shared tone. Only `assign` (use, create) may create a folder tone;
 * every other command refuses a folder that has none before anything is written.
 */
export function planTone(ctx: Ctx, options: { assign?: boolean; release?: boolean; shared?: boolean; effective?: boolean; initial?: Config | null } = {}): { change: Change; config: Config } {
  const planned = planConfig(ctx);
  if (options.initial) planned.config = options.initial;
  const { config } = planned;
  const { flags } = ctx;
  const shared = flags.global || options.shared === true;
  const exact = !shared && (flags.here === true || flags.project !== null);
  // Without folder tones or a folder flag, the working folder is never resolved, exactly as before.
  const here = flags.here === true || config.folders !== undefined ? physicalFolder(ctx.cwd) : null;
  // A folder inside a bot run by its own tool shows what that bot receives, not a bot above it.
  const nearestTo = (path: string) => nearestFolder(config.folders, path,
    config.folders === undefined ? null : hostedBotAt(findBots(ctx.env).bots, path)?.folder);
  const nearest = here === null ? null : nearestTo(here);
  const named = !exact ? null : flags.here === true ? here : physicalFolder(resolve(ctx.cwd, flags.project!));
  // Reading a bot without a tone of its own shows the tone its conversations receive.
  const inherits = options.effective === true && ctx.bot !== undefined && config.folders?.[named!] === undefined;
  const folder = shared ? null : inherits ? nearestTo(named!) : exact ? named : nearest;
  const flag = flags.global ? "--global" : exact ? flags.here === true ? "--here" : "--project" : null;
  ctx.tone = { folder, stored: structuredClone(config), flag, shadowed: folder === null ? nearest : null, created: false };
  if (folder === null) return planned;
  if (exact && coversHome(folder, physicalFolder(ctx.env.HOME?.trim() || homedir()))) {
    const command = ctx.rerunGlobal ?? "tonedial show --global";
    throw new ConfigError(`${ctx.t.folder.home}\n  ${command}`, { reason: "home-directory", commands: [command] });
  }
  const entry = config.folders?.[folder];
  if (entry === undefined && options.release) return planned;
  if (entry === undefined && !options.assign) {
    const command = `tonedial use <slug> ${scopeFlag(ctx)}`;
    throw new ConfigError(`${ctx.t.folder.missing}\n  ${command}`, { reason: "folder-tone-missing", commands: [command] });
  }
  // A tone for a folder that does not exist would apply nowhere; a moved folder's tone can still be released.
  if (entry === undefined && !isDirectory(folder)) throw new ConfigError(ctx.t.folder.missingFolder(folder));
  // Every assignment needs a reader that delivers folder tones; the gate rechecks it with the writes.
  // Before setup there is no reader to be outdated.
  if (options.assign && !options.initial) ctx.contextChecks = [...(ctx.contextChecks ?? []), readerCheck(ctx, config)];
  if (entry !== undefined) return { change: planned.change, config: folderView(config, entry) };
  // A new folder tone starts from the shared tone, switched on: the shared switch still governs delivery.
  ctx.tone.created = true;
  return { change: planned.change, config: { ...config, enabled: true } };
}

function isDirectory(path: string): boolean {
  try { return statSync(path).isDirectory(); } catch { return false; }
}

/**
 * An installed reader that predates folder tones would deliver the shared tone in that folder,
 * so every folder assignment needs the exact current reader. State-only setup has no reader to update.
 */
function readerCheck(ctx: Ctx, config: Config): Change {
  const capture = captureRawEntry(readerPath(ctx.paths.root), ctx.t, { within: ctx.paths.root });
  const installed = config.managedSeeds.reader !== undefined ||
    (isConfigV2(config) && Object.keys(config.wiring.registrations).length > 0);
  const current = capture.type === "regular" ? capture.bytes!.equals(Buffer.from(READER_SOURCE))
    : capture.type === "missing" && !installed;
  if (!current) {
    const command = "tonedial doctor --fix --global";
    throw new ConfigError(`${ctx.t.folder.readerOutdated}\n  ${command}`, { reason: "reader-outdated", commands: [command] });
  }
  return rawReadCheck(capture, ctx.t);
}

/** Serialize a tone command's result: a folder tone into its entry, shared settings unchanged otherwise. */
export function serializeTone(ctx: Ctx, config: Config): string {
  const folder = ctx.tone?.folder ?? null;
  if (folder === null) return serializeConfig(config, ctx.t);
  const stored = { ...structuredClone(ctx.tone!.stored), language: config.language, wiring: config.wiring,
    managedSeeds: config.managedSeeds, seedVersion: config.seedVersion };
  stored.folders = { ...stored.folders, [folder]: toFolderTone(config) };
  return serializeConfig(stored, ctx.t);
}

/** The stored config without the selected folder's tone, with any connection `config` gained. */
export function serializeRelease(ctx: Ctx, config: Config = ctx.tone!.stored): string {
  const stored = { ...structuredClone(ctx.tone!.stored), wiring: config.wiring, managedSeeds: config.managedSeeds, seedVersion: config.seedVersion };
  delete stored.folders?.[ctx.tone!.folder!];
  if (stored.folders !== undefined && Object.keys(stored.folders).length === 0) delete stored.folders;
  return serializeConfig(stored, ctx.t);
}

/** Where the selected tone's artifact lives. */
export function tonePath(ctx: Ctx): string {
  const folder = ctx.tone?.folder ?? null;
  return folder === null ? ctx.paths.tone : folderArtifactPath(ctx.paths.root, folder);
}

/** Delivery reaches a folder only while both the shared switch and the folder's own are on. */
export function deliveryEnabled(ctx: Ctx, config: Config): boolean {
  return config.enabled && (ctx.tone?.folder ? ctx.tone.stored.enabled : true);
}

/** The scope a receipt reports first: this folder and its path, or the shared tone where a folder tone applies. */
export function scopeLines(ctx: Ctx): string[] {
  const target = ctx.tone;
  if (target?.folder) return [`  ${ctx.ui.bold(botName(ctx) ?? ctx.t.folder.thisFolder)}`, `  ${humanText(target.folder)}`];
  return target?.shadowed ? [`  ${ctx.ui.bold(ctx.t.folder.shared)}`] : [];
}

/** After a write: what stays as it was in the other scope. */
export function scopeNotes(ctx: Ctx, assigned = false): string[] {
  const target = ctx.tone;
  const note = target?.folder ? assigned ? ctx.t.folder.assigned : null : target?.shadowed ? ctx.t.folder.sharedKept : null;
  return note === null ? [] : wrap(note, ctx.ui.width - 2).map((line) => `  ${ctx.ui.dim(line)}`);
}

/** The scope flag as typed, quoted for a follow-up command; empty when the tone was found from the working folder. */
export function scopeFlag(ctx: Ctx): string {
  if (ctx.flags.bot != null) return botFlag(ctx.flags.bot);
  const flag = ctx.tone?.flag ?? null;
  return flag === "--project" ? `--project "${shellQuote(ctx.flags.project!)}"` : flag ?? "";
}

/** `--bot NAME`, quoted only when the shell needs it. */
export function botFlag(name: string): string {
  return `--bot ${/^[\w@%+=:,./-]+$/.test(name) ? name : `"${shellQuote(name)}"`}`;
}

/** The bot whose own folder tone this command acts on, however the folder was named. */
export function toneBot(ctx: Ctx): Bot | null {
  const folder = ctx.tone?.folder ?? null;
  if (folder === null) return null;
  return ctx.bot ?? findBots(ctx.env, [folder]).bots.find((bot) => bot.folder === folder) ?? null;
}

function botName(ctx: Ctx): string | null {
  const bot = toneBot(ctx);
  return bot === null ? null : ctx.t.bots.toneOf(humanText(bot.name));
}

/** The shortest name that still means this bot alone. */
export function botRef(bots: readonly Bot[], bot: Bot): string {
  const short = bot.id.slice(bot.tool.length + 1);
  return matchBots(bots, short).length === 1 ? short : bot.id;
}

/** After a bot's tone changed: whether its agent is set up to receive it, and the command when it is not. */
export function botConnectionLines(ctx: Ctx, config: Config, bot: Bot): string[] {
  const line = (text: string, paint = (value: string) => value) => wrap(text, ctx.ui.width - 2).map((part) => `  ${paint(part)}`);
  const via = botConnection(ctx.paths, config, bot, ctx.env, ctx.t);
  if (via === null) return line(ctx.t.bots.unsupportedAgent(bot.agent === null ? null : humanText(bot.agent)), ctx.ui.warn);
  if (via.state === "connected") return line(ctx.t.bots.connectedNow(via.label));
  const step = connectionRepair(via, botFlag(ctx.flags.bot ?? botRef(findBots(ctx.env).bots, bot)));
  return [...line(connectionProblem(ctx, via), ctx.ui.warn), ...(step ? nextStep(step, ctx.ui).slice(1) : [])];
}

/** Why a connection that is not working does not deliver. */
export function connectionProblem(ctx: Ctx, { state, label, host, unrecorded }: Pick<BotConnection, "state" | "label" | "host" | "unrecorded">): string {
  const { bots } = ctx.t;
  return state === "not-connected" ? bots.notConnectedYet(label)
    : state === "hook-off" ? host ? bots.hostOff(label) : bots.hookOff(label)
      : unrecorded && !host ? bots.hookUnrecorded(label) : bots.connectionAttention(label);
}

/**
 * How the tone on screen reaches conversations: each agent's connection where it applies, and the
 * one command to run first when something is missing. Empty for legacy records, which `doctor` reads.
 */
export function connectionSummary(ctx: Ctx, config: Config): { lines: string[]; step: string | null } {
  const { t, ui } = ctx;
  const bot = toneBot(ctx) ?? ctx.bot ?? null;
  if (!isConfigV2(config)) return { lines: [], step: null };
  const line = (text: string, paint = (value: string) => value) => wrap(text, ui.width - 2).map((part) => `  ${paint(part)}`);
  const via = bot ? botConnection(ctx.paths, config, bot, ctx.env, t) : null;
  if (bot && via === null) return { lines: line(t.bots.unsupportedAgent(bot.agent === null ? null : humanText(bot.agent)), ui.warn), step: null };
  const cwd = canonicalDestination(ctx.cwd);
  const folder = ctx.tone?.folder ?? (ctx.flags.global || (ctx.env.HOME && cwd === canonicalDestination(ctx.env.HOME)) ? null : cwd);
  const found = (via ? [via] : AGENT_TOOLS.map((tool) => ({ target: tool, label: TARGETS[tool].label, host: false,
    ...connectionStatus(ctx.paths, config, tool, folder, ctx.env, t) }))).filter(({ state }) => state !== "not-connected");
  const flag = (scope: "global" | "project" | null) => scope === "global" ? "--global" : bot ? botFlag(ctx.flags.bot ?? botRef(findBots(ctx.env).bots, bot))
    : `--project "${shellQuote(folder!)}"`;
  if (found.length === 0) {
    if (via) return { lines: line(t.bots.notConnectedYet(via.label), ui.warn), step: connectionRepair(via, flag("project")) };
    // Connections kept for other folders are listed with the settings; only a complete absence is said here.
    return Object.keys(config.wiring.registrations).length ? { lines: [], step: null }
      : { lines: line(t.bots.noAgent, ui.warn), step: "tonedial wire --global" };
  }
  const attention = found.find(({ state }) => state === "needs-attention") ?? found.find((status) => connectionRepair(status, "") !== null);
  return {
    lines: [
      ...(["global", "project"] as const).flatMap((scope) => {
        const labels = found.filter((status) => status.state === "connected" && status.scope === scope).map(({ label }) => label);
        return labels.length ? line(via?.host ? t.bots.connectedNow(via.label) : t.bots.connectedVia(labels.join(", "), scope === "global")) : [];
      }),
      ...found.flatMap((status) => status.state === "connected" ? [] : line(connectionProblem(ctx, status), ui.warn)),
    ],
    step: attention ? connectionRepair(attention, flag(attention.scope)) : null,
  };
}

/** A follow-up command that acts on the same tone as this one. */
export function scoped(ctx: Ctx, command: string): string {
  return `${command} ${scopeFlag(ctx)}`.trimEnd();
}

/** The command that resumes this scope's delivery; a paused shared switch is resumed first. */
export function resumeCommand(ctx: Ctx): string {
  if (ctx.tone?.folder && !ctx.tone.stored.enabled) return "tonedial on --global";
  return scoped(ctx, "tonedial on");
}

/** The paused notice with the command that resumes this scope. */
export function toneOffNotice(ctx: Ctx, config: Config): string[] {
  return offNotice(deliveryEnabled(ctx, config), ctx.t, ctx.ui, resumeCommand(ctx));
}

/** Compile a candidate config and plan the artifact without writing either resource. */
export function planArtifact(ctx: Ctx, config: Config): { change: Change; artifact: string; size: SizeReport } {
  const artifact = compile(toCompileInput(config));
  const size = measure(artifact);
  if (ctx.tone?.folder) {
    const change: ArtifactChange = { ...planChange(tonePath(ctx), () => artifact, ctx.t, undefined, ctx.paths.root), contextCompanions: [] };
    return { change, artifact, size };
  }
  const targets = contextArtifactTargets(ctx.paths, ctx.t);
  const change: ArtifactChange = { ...artifactChange(ctx, targets[0]!, artifact),
    contextCompanions: targets.slice(1).map((target) => artifactChange(ctx, target, artifact)) };
  return { change, artifact, size };
}

/** While Claude Code is wired and delivery is on, the reader sends the guide, a blank line and the tone. */
export function contextCapWarnings(config: Config, chars: number, t: Ctx["t"]): string[] {
  const claude = isConfigV2(config) && Object.values(config.wiring.registrations)
    .some((registration) => registration.target === "claude" && registration.context === "pair");
  return config.enabled && claude ? claudeContextCap([...GUIDE_MD].length + 2 + chars, t) : [];
}

/** Shared mutation gate, including file review before profile creation. */
export async function applyPlanned(
  ctx: Ctx,
  changes: Change[],
  finalChanges: Change[] = [],
  review = false,
  preview: Partial<GateOptions> = {},
): Promise<Awaited<ReturnType<typeof gate>>> {
  const artifact = changes.find((change) => (change as ArtifactChange).contextCompanions !== undefined) as ArtifactChange | undefined;
  const synchronized = [...changes];
  if (artifact?.after !== null && artifact?.after !== undefined) {
    for (const companion of artifact.contextCompanions!) {
      if (!synchronized.some((change) => change.path === companion.path)) synchronized.push(companion);
    }
  }
  const result = await gate([...(ctx.contextChecks ?? []), ...synchronized], {
    paths: ctx.paths,
    finalChanges,
    interactive: () => ctx.canPrompt,
    out: review && !ctx.asJson ? (text) => { process.stdout.write(text); } : () => {},
    dryRun: ctx.flags.dryRun,
    t: ctx.t,
    auto: !review || ctx.flags.auto,
    verbose: review && ctx.flags.verbose,
    ui: ctx.ui,
    ...preview,
  });
  return result;
}

export async function runCompile(ctx: Ctx): Promise<CommandResult> {
  const check = ctx.flags.check;
  const { change: configChange, config } = planTone(ctx);
  const path = tonePath(ctx);
  let size: SizeReport;
  let status = ctx.t.artifact.wouldWrite;
  let current = false;
  if (check) {
    const expected = compile(toCompileInput(config));
    size = measure(expected);
    // JSON check retains its size/path-only contract. Human comparison is bounded and
    // lexical: links are never followed, and an unavailable comparison is never "current".
    if (!ctx.asJson) {
      try {
        const root = lstatSync(ctx.paths.root, { throwIfNoEntry: false });
        const actual = root === undefined ? null : captureRawEntry(path, ctx.t, {
          within: ctx.paths.root, allowLink: true, allowDirectory: true,
        });
        current = actual?.type === "regular" && actual.bytes!.equals(Buffer.from(expected));
        status = current ? ctx.t.artifact.current : actual === null || actual.type === "missing"
          ? ctx.t.artifact.missing : actual.type === "regular" ? ctx.t.artifact.stale : ctx.t.artifact.uninspected;
      } catch (cause) {
        if (!(cause instanceof ConfigError) && !(cause as NodeJS.ErrnoException).code) throw cause;
        status = ctx.t.artifact.uninspected;
      }
    }
  } else {
    const planned = planArtifact(ctx, config);
    size = planned.size;
    current = planned.change.before === planned.change.after;
    status = current ? ctx.t.artifact.current : ctx.t.artifact.generated;
    // `compile --check` is explicitly read-only; the regular form still uses the same
    // operation owner as every other direct state mutation.
    // A folder entry records its artifact digest, so rebuilding a folder tone also refreshes it.
    await applyPlanned(ctx, [configChange, planned.change],
      ctx.tone?.folder ? [{ ...configChange, after: serializeTone(ctx, config) }] : []);
  }

  return {
    // The path goes on a line of its own and is never folded. A filesystem path is a single
    // unbreakable token a user copies, and a hard wrap in the middle of one makes it useless —
    // so this is the one line left to the terminal's own soft wrap rather than to the budget.
    lines: [
      ...scopeLines(ctx),
      ...wrap(status, ctx.ui.width - 2).map(line => `  ${ctx.ui.bold((!check || current ? ctx.ui.success : ctx.ui.warn)(line))}`),
      `  ${humanText(path)}`,
      // The status line already names TONE.md; under --check this is the size the saved settings
      // compile to, which a stale file on disk does not share.
      `  ${ctx.ui.dim(ctx.t.artifact.compiledSize(num(size.chars)))}`,
      ...(check ? [`  ${ctx.ui.dim(ctx.t.artifact.checkOnly)}`] : []),
      // A file that could not be compared is for doctor to look at, not for compile to overwrite.
      ...nextStep(status === ctx.t.artifact.uninspected ? "tonedial doctor"
        : scoped(ctx, check && !current ? "tonedial compile" : "tonedial show"), ctx.ui),
    ],
    json: { path, agentsPath: ctx.paths.agents, enabled: deliveryEnabled(ctx, config), written: !check, ...size },
    warnings: contextCapWarnings(config, size.chars, ctx.t),
  };
}
