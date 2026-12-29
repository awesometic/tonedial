// Choose a bot, choose or create its tone, then review the tone and its connection in one approval.


import type { CommandResult, Ctx } from "../cli.ts";
import { BOT_TOOL_LABELS } from "../core/bots.ts";
import { ConfigError, requireConfigV2 } from "../core/config.ts";
import { folderView } from "../core/folders.ts";
import { catalogue, isLanguage } from "../core/i18n.ts";
import { folderArtifactPath, resolveAgentPaths, type AgentTool } from "../core/paths.ts";
import { assertPresetSelection, localizedPreset, resolvePreset, withPreset, type Preset } from "../core/presets.ts";
import { dial } from "../ui/dial.ts";
import { humanText, nextStep, section } from "../ui/format.ts";
import { chooseFromList, type ListFrame } from "../ui/list.ts";
import { confirm } from "../ui/prompt.ts";
import type { Palette } from "../ui/style.ts";
import { padEnd, truncate, wrap } from "../ui/width.ts";
import { planChange, rawReadCheck, type Change } from "../wiring/apply.ts";
import type { PlannedOperationAction } from "../wiring/apply.ts";
import { botHost } from "../wiring/bot-hosts.ts";
import { connectionRepair } from "../wiring/status.ts";
import { headingLine, offBanner, readBots, table, title, toneLabel, type BotState, type Row } from "./bots.ts";
import {
  applyPlanned, botConnectionLines, botFlag, botRef, connectionProblem, deliveryEnabled, planArtifact, planTone, requireCurrentState,
  serializeRelease, serializeTone, toneOffNotice, tonePath, unsavedEdits,
} from "./compile.ts";
import { addressFields, interview } from "./create.ts";
import { finishHostRun, hostReceipt, hostRoot, planHostRun, planHosted, sharedNotice } from "./host.ts";
import { planPresetSave } from "./save.ts";
import { planConnection } from "./wire.ts";

type Choice =
  | { kind: "preset"; preset: Preset }
  | { kind: "create"; from: Preset }
  /** Drop the folder's own tone. */
  | { kind: "shared" }
  /** Keep the tone; only the connection is missing. */
  | { kind: "connect" }
  /** Take over the tone recorded for a folder that is gone. */
  | { kind: "move"; from: string };

const para = (ui: Palette, text: string, paint = (line: string) => line): string[] =>
  wrap(text, ui.width - 2).map((line) => `  ${paint(line)}`);
const print = (lines: readonly string[]) => { if (lines.length) process.stdout.write(`${lines.join("\n")}\n`); };
const heading = (ui: Palette, name: string) => ui.bold(truncate(`ToneDial · bots · ${name}`, ui.width));
/** A long path would wrap and break the frame; the receipt prints it whole. */
const pathLine = (ui: Palette, path: string) => `  ${truncate(humanText(path), ui.width - 2)}`;

/** The scope a row stands for, as if its command had been typed with `--bot` or `--project`. */
function rowScope(ctx: Ctx, state: BotState, row: Row): Ctx {
  const flags = { ...ctx.flags, global: row.kind === "global", here: false, project: row.folder,
    bot: row.bot ? botRef(state.scan.bots, row.bot) : null };
  const { bot: _bot, tone: _tone, ...rest } = ctx;
  return { ...rest, flags, agent: resolveAgentPaths({ global: flags.global, project: row.folder }, ctx.env, ctx.cwd), ...(row.bot ? { bot: row.bot } : {}) };
}

/** What the selected row needs a person to know, and the command for it. */
function detail(ctx: Ctx, ui: Palette, state: BotState, row: Row): string[] {
  const t = ctx.t.bots;
  const lines = row.folder === null ? [] : [pathLine(ui, row.folder)];
  const quiet = [...lines, ...(row.tone.source === "own" || row.kind === "global" ? [] : para(ui, t.noTone)), ...para(ui, t.configuredOnly, ui.dim)];
  if (!row.exists) return [...lines, ...para(ui, t.moved, ui.warn)];
  if (!state.config.enabled) return lines;
  const { via } = row;
  if (row.bot?.unreadable && via === null) return [...lines, ...para(ui, t.recordUnreadable, ui.warn)];
  if (row.bot && via === null) return [...lines, ...para(ui, t.unsupportedAgent(row.bot.agent === null ? null : humanText(row.bot.agent)), ui.warn)];
  const scope = row.bot ? botFlag(botRef(state.scan.bots, row.bot)) : "--global";
  if (!row.tone.enabled && row.tone.source === "own") {
    return [...lines, ...para(ui, t.offHere), ...(row.bot ? [`  ${ui.accent(`tonedial on ${scope}`)}`] : [])];
  }
  if (via?.host && via.state !== "connected" && via.state !== "not-connected") {
    return [...lines, ...para(ui, connectionProblem(ctx, via), ui.warn), `  ${ui.accent(connectionRepair(via, scope)!)}`];
  }
  const { state: connection, scope: at } = row.connection;
  if (connection === "needs-attention") return [...lines, ...para(ui, t.connectionAttention(row.agent), ui.warn), `  ${ui.accent(`tonedial doctor ${at === "global" ? "--global" : scope}`)}`];
  if (connection === "hook-off") return [...lines, ...para(ui, t.hookOff(row.agent), ui.warn)];
  if (connection === "not-connected") {
    if (via === null) return [...lines, ...para(ui, t.noAgent, ui.warn), `  ${ui.accent("tonedial wire --global")}`];
    if (row.tone.source === "own") return [...lines, ...para(ui, t.enterConnects(via.label), ui.warn)];
  }
  return quiet;
}

function overview(ctx: Ctx, state: BotState, rows: readonly Row[]) {
  return (ui: Palette, selected: number): ListFrame => ({
    head: [title(ctx, ui, state.scan.bots.length), ...offBanner(ctx, ui, state), "", headingLine(ctx, ui)],
    body: table(ctx, ui, state, rows[selected]!.key).map(({ line, row }) => ({ line, item: row === null ? null : rows.indexOf(row) })),
    foot: ["", ...detail(ctx, ui, state, rows[selected]!), ...para(ui, ctx.t.bots.keys, ui.dim)],
  });
}

/** Presets, then what else can be done with this place's tone. `create` lists presets only. */
async function choosePreset(ctx: Ctx, state: BotState, row: Row, start: string | null, starting = false): Promise<Choice | null> {
  const { t } = ctx;
  const copy = catalogue(isLanguage(state.config.language) ? state.config.language : "en");
  const presets = state.library.entries.map(({ preset }) => localizedPreset(preset, t));
  const shared = state.rows.at(-1)!.tone.name;
  const options: { label: string; note: string; choice: Choice }[] = [];
  if (!starting) options.push({ label: t.bots.createNew, note: t.bots.createNewNote, choice: { kind: "create", from: presets[0]! } });
  if (!starting && row.kind !== "global") options.push({ label: t.bots.followShared(shared), note: t.bots.followSharedNote, choice: { kind: "shared" } });
  const { via } = row;
  const where = row.bot === null ? row.folder === null ? [] : [t.bots.projects]
    : [BOT_TOOL_LABELS[row.bot.tool], ...(via ? [...(via.host ? [] : [via.label]), t.bots.state[via.state]] : [])];

  const picked = await chooseFromList(ctx.ui, t, presets.length + options.length, (ui, selected) => {
    const nameWidth = 20;
    const addressWidth = ui.width >= 79 ? 32 : 24;
    const mark = (index: number, text: string) => index === selected ? `${ui.accent("> ")}${ui.bold(text)}` : `  ${text}`;
    const body = presets.map((preset, index) => {
      const address = preset.settings?.persona.address;
      const name = padEnd(truncate(humanText(preset.displayName), nameWidth - 2), nameWidth);
      const terms = address ? humanText(`${address.self_ref ?? "—"} / ${address.user_ref ?? "—"}`) : "";
      const own = [preset.slug === row.tone.preset ? t.bots.inUse : "", preset.bundled ? "" : t.preset.yours].filter(Boolean).join(", ");
      return { item: index, line: `${mark(index, name)}${padEnd(truncate(terms, addressWidth - 2), addressWidth)}${ui.dim(truncate(own, Math.max(2, ui.width - 2 - nameWidth - addressWidth)))}`.trimEnd() };
    });
    body.push(...options.map(({ label }, index) => ({ item: presets.length + index, line: mark(presets.length + index, truncate(label, ui.width - 2)) })));
    const preset = presets[selected];
    const summary = preset ? (preset.bundled ? copy.presets[preset.slug] : undefined) ?? (preset.settings?.persona.agent ? humanText(preset.settings.persona.agent) : "") : options[selected - presets.length]!.note;
    return {
      head: [heading(ui, row.name), ...(row.folder === null ? [] : [pathLine(ui, row.folder)]),
        ...(starting ? para(ui, t.bots.startFrom, ui.bold) : where.length ? para(ui, where.join(" · ")) : []), "",
        `  ${ui.dim(padEnd(t.bots.presetColumn, nameWidth) + t.bots.addressColumn)}`],
      body,
      foot: ["", ...(summary ? para(ui, summary).slice(0, 4) : []), ...(row.bot ? para(ui, t.bots.soul, ui.dim) : []), ...para(ui, t.bots.pickKeys, ui.dim)],
    };
  }, { start: Math.max(0, presets.findIndex(({ slug }) => slug === start)) });
  if (picked === null) return null;
  return picked < presets.length ? { kind: "preset", preset: presets[picked]! } : options[picked - presets.length]!.choice;
}

/** A few labelled actions with one note under them. */
async function chooseAction(ctx: Ctx, head: (ui: Palette) => string[], actions: readonly string[], note: string): Promise<number | null> {
  return chooseFromList(ctx.ui, ctx.t, actions.length, (ui, selected) => ({
    head: [...head(ui), ""],
    body: actions.map((action, item) => ({ item, line: item === selected ? `${ui.accent("> ")}${ui.bold(truncate(action, ui.width - 2))}` : `  ${truncate(action, ui.width - 2)}` })),
    foot: ["", ...para(ui, note, ui.dim), ...para(ui, ctx.t.bots.pickKeys, ui.dim)],
  }));
}

/** Plan the choice and its missing connection together, ask once, and report what was configured. */
async function apply(ctx: Ctx, state: BotState, row: Row, choice: Choice): Promise<string[] | null> {
  const scope = rowScope(ctx, state, row);
  const { t, ui } = scope;
  requireCurrentState(scope);
  const releases = choice.kind === "shared";
  const planned = planTone(scope, { assign: !releases && choice.kind !== "connect", release: releases });
  const { change: configChange } = planned;
  let { config } = planned;
  const replaced = unsavedEdits(scope, config, state.library, configChange.before);
  const changes: Change[] = [];
  let saved: string | null = null;
  let applied = row.tone.name;

  if (choice.kind === "preset") {
    const entry = resolvePreset(scope.paths.presets, choice.preset.slug, t, state.library);
    if (entry === null) throw new ConfigError(t.errors.staleTarget(scope.paths.presets));
    assertPresetSelection(entry, t);
    changes.push(...entry.selectionReads.map((capture) => rawReadCheck(capture, t)));
    Object.assign(config, withPreset(config, entry.preset));
    applied = humanText(entry.preset.displayName);
  } else if (choice.kind === "create") {
    Object.assign(config, withPreset(config, choice.from));
    print([ui.bold(truncate(`ToneDial · bots · ${row.name} · ${t.bots.newPreset}`, ui.width))]);
    const { displayName, slug } = await interview(scope, config, "", undefined, {
      introduction: t.bots.createIntroduction(humanText(choice.from.displayName)),
      fields: [...addressFields(scope, config), ["persona.agent", t.create.agent, config.persona.agent ?? ""]],
      taken: (name) => state.library.entries.some(({ preset }) => preset.slug === name) || name === "global",
    });
    print(["", ...para(ui, t.bots.nextDial, ui.dim)]);
    const axes = await dial(config.axes, ui, catalogue(isLanguage(config.language) ? config.language : "en"), process.stdin, process.stdout,
      { presetName: humanText(displayName) });
    if (axes === null) return null;
    config.axes = axes;
    const plan = planPresetSave(scope, displayName, config, { slug, create: true });
    changes.push(...plan.changes);
    saved = slug;
    applied = humanText(displayName);
  } else if (choice.kind === "move") {
    const tone = scope.tone!.stored.folders![choice.from]!;
    config = { ...folderView(scope.tone!.stored, tone), wiring: config.wiring, managedSeeds: config.managedSeeds };
    delete scope.tone!.stored.folders![choice.from];
    changes.push(planChange(folderArtifactPath(scope.paths.root, choice.from), () => null, t, undefined, scope.paths.root));
    applied = state.rows.find(({ folder }) => folder === choice.from)!.tone.name;
  }

  // Only a place that is still there and has no connection yet gets one. A tool's own switch is moved
  // again only when connecting is what was asked for.
  const via = row.exists ? row.via : null;
  const connects = via !== null && (via.state === "not-connected" || (choice.kind === "connect" && via.host && via.state === "hook-off"));
  const hosted = connects && via.host ? row.bot : null;
  const run = hosted ? planHostRun(scope, hosted, "enable") : null;
  let actions: PlannedOperationAction[] = [];
  if (hosted) changes.push(...planHosted(scope, hosted, requireConfigV2(config, t)));
  else if (connects) {
    const connection = planConnection(scope, via.target as AgentTool, requireConfigV2(config, t));
    changes.push(...connection.changes);
    actions = connection.actions;
  }

  const folder = scope.tone!.folder;
  const owned = folder !== null && scope.tone!.stored.folders?.[folder] !== undefined;
  if (releases) {
    if (owned) changes.push(planChange(tonePath(scope), () => null, t, undefined, scope.paths.root));
  } else if (choice.kind !== "connect") changes.push(planArtifact(scope, config).change);
  const after = releases ? serializeRelease(scope, config) : serializeTone(scope, config);

  const shared = state.rows.at(-1)!;
  const to = releases ? `${shared.tone.name} (${t.bots.inherited})` : applied;
  const from = toneLabel(scope, row);
  const result = await applyPlanned(scope, changes, [{ ...configChange, after }], true, {
    operationActions: actions,
    notice: [
      ...para(ui, from === to ? t.bots.toneKept(to) : t.bots.toneChange(from, to)),
      ...(connects ? para(ui, hosted && botHost(hosted)!.shared ? t.bots.connectionPlanShared(via.label) : t.bots.connectionPlan(via.label)) : []),
      ...(hosted ? sharedNotice(scope, hosted) : []),
      ...(replaced.needsSave && owned && choice.kind !== "connect" ? para(ui, t.bots.losesEdits, ui.warn) : []),
    ],
    ...run?.preview,
    ...(hosted ? { roots: hostRoot(scope, hosted) } : connects ? { roots: [{ heading: [`  ${ui.bold(t.bots.botFolder)}`], paths: [row.folder!] }] } : {}),
    describe: { [scope.paths.config]: connects ? t.bots.recordsBoth : t.bots.recordsTone },
  });
  if (result.reason === "declined" || (run && await finishHostRun(scope, run, result.reason) === "declined")) return null;

  // Read back through the same view the list uses, so the receipt cannot disagree with it.
  const written = readBots(ctx);
  const now = written.rows.find(({ key }) => key === row.key);
  const lines = ["", ...para(ui, result.reason === "nothing" && !run?.command ? t.wiring.alreadyMatch(row.name)
    : releases ? row.exists ? t.bots.followsShared(row.name) : t.bots.recordRemoved(row.name) : choice.kind === "connect" ? t.bots.connectedBot(row.name) : t.bots.applied(row.name, applied),
  (line) => ui.success(ui.bold(line)))];
  if (row.folder !== null) lines.push(`  ${humanText(row.folder)}`);
  if (saved !== null) lines.push(...para(ui, t.bots.savedAs(saved)));
  if (!row.exists || now === undefined) return lines;
  const enabled = now.tone.enabled;
  if (hosted) {
    lines.push(...hostReceipt(scope, hosted, run!));
  } else if (connects) {
    lines.push(...para(ui, t.bots.hookConfigured(via.label)), ...hostStep(scope, via.target as AgentTool, row.folder!));
    lines.push("", ...para(ui, t.bots.notObserved, ui.dim));
  } else if (enabled && row.bot) lines.push(...botConnectionLines(scope, written.config, row.bot));
  else if (enabled && now.connection.state !== "connected") lines.push(...para(ui, t.bots.noAgent, ui.warn), ...nextStep("tonedial wire --global", ui).slice(1));
  if (!enabled) lines.push(...(deliveryEnabled(scope, config) ? [] : toneOffNotice(scope, config)));
  return lines;
}

/** What only the person can do in the agent before the new hook runs. */
function hostStep(ctx: Ctx, agent: AgentTool, folder: string): string[] {
  const step = agent === "codex" ? ctx.t.wiring.codexTrust(false) : agent === "claude" ? ctx.t.bots.claudeStep : null;
  if (step === null) return [];
  const command = `cd ${/^[\w@%+=:,./-]+$/.test(folder) ? folder : `'${folder.replaceAll("'", "'\\''")}'`} && ${agent}`;
  return [...section(ctx.t.bots.oneStep, ctx.ui), ...para(ctx.ui, step), `  ${ctx.ui.accent(humanText(command))}`];
}

/** A bot whose folder is gone: its tone can move to another bot or be forgotten. */
async function openMissing(ctx: Ctx, state: BotState, row: Row): Promise<string[] | null> {
  const t = ctx.t.bots;
  const targets = state.rows.filter((other) => other.kind === "bot" && other.exists);
  const actions = [...(targets.length ? [t.moveTone] : []), t.removeRecord, t.leaveRecord];
  const head = (ui: Palette) => [heading(ui, row.name), pathLine(ui, row.folder!), ...para(ui, t.missingFolder(row.tone.name))];
  const picked = await chooseAction(ctx, head, actions, t.presetStays);
  if (picked === null || actions[picked] === t.leaveRecord) return null;
  if (actions[picked] === t.removeRecord) return apply(ctx, state, row, { kind: "shared" });
  const target = await chooseAction(ctx, (ui) => [heading(ui, row.name), ...para(ui, t.moveWhere(row.tone.name), ui.bold)],
    targets.map((other) => `${other.name} · ${toneLabel(ctx, other)}`), t.moveReplaces);
  return target === null ? null : apply(ctx, state, targets[target]!, { kind: "move", from: row.folder! });
}

/** One row until something is applied (its receipt) or the person goes back (null). */
async function open(ctx: Ctx, state: BotState, row: Row): Promise<string[] | null> {
  if (!row.exists) return openMissing(ctx, state, row);
  // The tone is already chosen, so Enter goes straight to what is missing. Declining still
  // leaves the preset list, or an unconnected bot's tone could not be changed from here.
  const switchable = row.via?.state === "hook-off" && botHost(row.bot)?.switched(row.bot!, ctx.env) === "off";
  if (row.via && row.tone.source === "own" && row.tone.enabled && (row.via.state === "not-connected" || switchable)) {
    const connected = await apply(ctx, state, row, { kind: "connect" });
    if (connected !== null) return connected;
  }
  for (let start = row.tone.preset; ;) {
    const choice = await choosePreset(ctx, state, row, start);
    if (choice === null) return null;
    if (choice.kind === "create") {
      const from = await choosePreset(ctx, state, row, row.tone.preset, true);
      if (from?.kind !== "preset") continue;
      const created = await apply(ctx, state, row, { kind: "create", from: from.preset });
      if (created !== null) return created;
    } else {
      const receipt = await apply(ctx, state, row, choice);
      if (receipt !== null) return receipt;
      if (choice.kind === "preset") start = choice.preset.slug;
    }
  }
}

/** The interactive list. Every write inside it had its own preview and approval. */
export async function browseBots(ctx: Ctx, initial: BotState): Promise<CommandResult> {
  let state = initial;
  let start = 0;
  let written = false;
  try {
    for (;;) {
      const rows = table(ctx, ctx.ui, state).flatMap(({ row }) => row === null ? [] : [row]);
      const picked = await chooseFromList(ctx.ui, ctx.t, rows.length, overview(ctx, state, rows), { start, help: ctx.t.bots.help });
      if (picked === null) return { lines: [], json: {} };
      start = picked;
      const receipt = await open(ctx, state, rows[picked]!);
      if (receipt !== null) {
        written = true;
        print([...receipt, ""]);
        if (await confirm(`  ${ctx.t.bots.another}`) !== "yes") return { lines: [], json: {} };
      }
      state = readBots(ctx);
    }
  } catch (cause) {
    // Ctrl+C in a list or a question leaves everything not yet approved unwritten.
    if (!(cause instanceof Error) || (cause as NodeJS.ErrnoException).code !== "ABORT_ERR") throw cause;
    return { lines: written ? [] : [`  ${ctx.t.axis.nothingChanged}`], json: {}, after: async () => 130 };
  }
}
