// Every bot, project and shared tone on one screen, with where each is connected.

import { basename } from "node:path";
import { statSync } from "node:fs";

import type { CommandResult, Ctx } from "../cli.ts";
import { BOT_TOOLS, BOT_TOOL_LABELS, findBots, hostedBotAt, type Bot, type BotScan } from "../core/bots.ts";
import type { Config } from "../core/config.ts";
import { folderView, nearestFolder } from "../core/folders.ts";
import { AGENT_TOOLS } from "../core/paths.ts";
import { inspectPresetLibrary, type PresetLibrary } from "../core/presets.ts";
import { humanText, nextStep } from "../ui/format.ts";
import { SCREEN_MIN, screenSize } from "../ui/screen.ts";
import type { Palette } from "../ui/style.ts";
import { maxCells, padEnd, truncate, wrap } from "../ui/width.ts";
import { botConnection, connectionStatus, type BotConnection, type ConnectionStatus } from "../wiring/status.ts";
import { TARGETS } from "../wiring/targets.ts";
import { browseBots } from "./bot-screen.ts";
import { botRef, planConfig, unsavedEdits } from "./compile.ts";

type RowTone = {
  /** Its own tone, one inherited from an assigned parent folder, or the shared tone. */
  source: "own" | "parent" | "global";
  preset: string | null;
  name: string;
  unsaved: boolean;
  enabled: boolean;
};

export type Row = {
  key: string;
  kind: "bot" | "project" | "global";
  bot: Bot | null;
  name: string;
  folder: string | null;
  exists: boolean;
  agent: string;
  tone: RowTone;
  connection: ConnectionStatus;
  /** What connects this bot; null for other rows and for an agent ToneDial cannot connect. */
  via: BotConnection | null;
};

export type BotState = { fresh: boolean; config: Config; scan: BotScan; library: PresetLibrary; rows: Row[] };

const isDirectory = (path: string): boolean => {
  try { return statSync(path).isDirectory(); } catch { return false; }
};

/** Read everything the screen shows once, so its rows agree with each other. */
export function readBots(ctx: Ctx): BotState {
  const { change, config } = planConfig(ctx);
  const library = inspectPresetLibrary(ctx.paths.presets, ctx.t);
  const folders = Object.keys(config.folders ?? {});
  const scan = findBots(ctx.env, folders);

  const tone = (view: Config, source: RowTone["source"]): RowTone => {
    const { name, needsSave } = unsavedEdits(ctx, view, library, change.before);
    return { source, preset: view.preset, name: humanText(name ?? ctx.t.preset.unsaved), unsaved: needsSave, enabled: config.enabled && view.enabled };
  };
  const shared = tone(config, "global");
  const toneAt = (folder: string): RowTone => {
    const nearest = nearestFolder(config.folders, folder, hostedBotAt(scan.bots, folder)?.folder);
    return nearest === null ? shared : tone(folderView(config, config.folders![nearest]!), nearest === folder ? "own" : "parent");
  };
  /** The first agent that is connected there, else the first with anything to say about it. */
  const anyConnection = (folder: string | null) => {
    const found = AGENT_TOOLS.map((tool) => ({ tool, status: connectionStatus(ctx.paths, config, tool, folder, ctx.env, ctx.t) }))
      .filter(({ status }) => status.state !== "not-connected");
    const connected = found.filter(({ status }) => status.state === "connected");
    const shown = connected.length ? connected : found.slice(0, 1);
    return { agent: shown.map(({ tool }) => TARGETS[tool].label).join(", "),
      connection: shown[0]?.status ?? { state: "not-connected" as const, scope: null, unrecorded: false } };
  };

  const rows: Row[] = [];
  for (const bot of scan.bots) {
    const via = botConnection(ctx.paths, config, bot, ctx.env, ctx.t);
    rows.push({ key: bot.id, kind: "bot", bot, name: humanText(bot.name), folder: bot.folder, exists: bot.exists, tone: toneAt(bot.folder),
      agent: via?.label ?? humanText(bot.agent ?? ""), via,
      connection: via ?? { state: bot.unreadable ? "needs-attention" : "not-connected", scope: null, unrecorded: false } });
  }
  for (const folder of folders) {
    if (scan.bots.some((bot) => bot.folder === folder)) continue;
    const exists = isDirectory(folder);
    rows.push({ key: folder, kind: "project", bot: null, name: humanText(basename(folder)), folder, exists, tone: toneAt(folder), via: null, ...anyConnection(exists ? folder : null) });
  }
  rows.push({ key: "global", kind: "global", bot: null, name: ctx.t.folder.shared, folder: null, exists: true, tone: shared, via: null, ...anyConnection(null) });
  return { fresh: change.before === null, config, scan, library, rows };
}

/** Column widths: the agent column goes first when the terminal is narrow. */
export function columns(width: number): { name: number; tone: number; state: number } {
  return width >= 79 ? { name: 16, tone: 27, state: 15 } : { name: 13, tone: 25, state: 0 };
}

export function stateLabel(ctx: Ctx, row: Row): string {
  return row.exists ? ctx.t.bots.state[row.connection.state] : ctx.t.folder.notFound;
}

/** One place's tone as a phrase: its name, then what is unusual about it. */
export function toneLabel(ctx: Ctx, row: Row): string {
  const { source, name, unsaved, enabled } = row.tone;
  const mark = row.kind === "global" ? null : source === "global" ? ctx.t.bots.inherited : source === "parent" ? ctx.t.bots.fromParent : null;
  const notes = [mark, enabled ? null : ctx.t.folder.state(false), unsaved && source !== "global" ? ctx.t.bots.edited : null].filter((note) => note !== null);
  return notes.length ? `${name} (${notes.join(", ")})` : name;
}

export function headingLine(ctx: Ctx, ui: Palette): string {
  const { name, tone, state } = columns(ui.width);
  return `  ${ui.dim(`${padEnd(ctx.t.bots.columns.name, name)}${padEnd(ctx.t.bots.columns.tone, tone)}${state ? padEnd(ctx.t.bots.columns.connection, state) + ctx.t.bots.columns.agent : ctx.t.bots.columns.connection}`)}`;
}

export function rowLine(ctx: Ctx, ui: Palette, row: Row, selected = false): string {
  const width = columns(ui.width);
  const name = padEnd(truncate(row.name, width.name - 2), width.name);
  const label = stateLabel(ctx, row);
  const paint = row.exists && row.connection.state === "connected" ? ui.success : ui.warn;
  const mark = selected ? ui.accent("> ") : row.exists ? "  " : ui.warn("! ");
  const agent = width.state && row.exists ? truncate(row.agent, Math.max(2, ui.width - 2 - width.name - width.tone - width.state)) : "";
  return `${mark}${selected ? ui.bold(name) : name}${padEnd(truncate(toneLabel(ctx, row), width.tone - 2), width.tone)}` +
    `${paint(agent ? padEnd(label, width.state) : label)}${ui.dim(agent)}`;
}

/** Headings and rows in reading order; a heading carries no row. */
export function table(ctx: Ctx, ui: Palette, state: BotState, selected: string | null = null): { line: string; row: Row | null }[] {
  const out: { line: string; row: Row | null }[] = [];
  const add = (rows: Row[]) => { for (const row of rows) out.push({ line: rowLine(ctx, ui, row, row.key === selected), row }); };
  for (const tool of BOT_TOOLS) {
    const rows = state.rows.filter((row) => row.bot?.tool === tool);
    if (rows.length) out.push({ line: `  ${ui.bold(BOT_TOOL_LABELS[tool])}`, row: null });
    add(rows);
  }
  const projects = state.rows.filter((row) => row.kind === "project");
  if (projects.length) out.push({ line: "", row: null }, { line: `  ${ui.bold(ctx.t.bots.projects)}`, row: null });
  add(projects);
  out.push({ line: "", row: null });
  add(state.rows.filter((row) => row.kind === "global"));
  return out;
}

export function title(ctx: Ctx, ui: Palette, count: number): string {
  const left = "ToneDial · bots";
  const right = ctx.t.bots.count(count);
  return `${ui.bold(left)}${" ".repeat(Math.max(2, ui.width - maxCells(left) - maxCells(right)))}${ui.dim(right)}`;
}

const para = (ui: Palette, text: string, paint = (line: string) => line): string[] =>
  wrap(text, ui.width - 2).map((line) => `  ${paint(line)}`);

/** ToneDial is off everywhere: no row's state matters until it is on. */
export function offBanner(ctx: Ctx, ui: Palette, state: BotState): string[] {
  return state.config.enabled ? [] : [...para(ui, ctx.t.bots.allOff, ui.warn), `  ${ui.accent("tonedial on --global")}`];
}

function searchLines(ctx: Ctx, scan: BotScan): string[] {
  return scan.searched.map(({ tool, path, state }) =>
    `  ${padEnd(BOT_TOOL_LABELS[tool], 11)}${humanText(path)}  ${ctx.ui.dim(ctx.t.bots.searched[state])}`);
}

/** Nothing to list yet: say where bots were looked for and the one command that helps. */
function emptyScreen(ctx: Ctx, state: BotState): string[] {
  const { ui, t } = ctx;
  if (state.fresh && state.scan.bots.length) return [
    ui.bold("ToneDial · bots"), "", ...para(ui, t.bots.foundBeforeSetup(state.scan.bots.length), ui.bold), "",
    ...BOT_TOOLS.flatMap((tool) => {
      const names = state.scan.bots.filter((bot) => bot.tool === tool).map((bot) => humanText(bot.name));
      return names.length ? wrap(names.join(", "), Math.max(20, ui.width - 13)).map((line, index) => `  ${index ? " ".repeat(11) : padEnd(BOT_TOOL_LABELS[tool], 11)}${line}`) : [];
    }), "",
    ...para(ui, t.bots.setupFirst), `  ${ui.accent("tonedial init")}`];
  const shared = state.rows.at(-1)!;
  return [ui.bold("ToneDial · bots"), "", ...para(ui, t.bots.none, ui.bold), "", `  ${t.bots.checked}`, ...searchLines(ctx, state.scan), "",
    ...(state.fresh ? [...para(ui, t.bots.setupFirst), `  ${ui.accent("tonedial init")}`]
      : [...para(ui, t.bots.sharedNow(shared.tone.name, shared.connection.state === "connected" ? shared.agent : null)), "",
        ...para(ui, t.bots.elsewhere), `  ${ui.accent("tonedial use right-hand --here")}`])];
}

/** The list without a cursor: pipes, `TERM=dumb` and terminals below 60×24. */
function plainList(ctx: Ctx, state: BotState): string[] {
  const { ui, t } = ctx;
  const bots = state.rows.filter((row) => row.kind === "bot");
  const example = bots.find((row) => row.exists && row.via !== null) ?? bots.find((row) => row.exists);
  const narrow = ui.width < 59;
  const body = narrow
    ? table(ctx, ui, state).flatMap(({ line, row }) => row === null ? [line] : [
        `${row.exists ? "  " : ui.warn("! ")}${truncate(row.name, ui.width - 2)}`, `    ${truncate(toneLabel(ctx, row), ui.width - 4)}`,
        `    ${truncate([stateLabel(ctx, row), row.exists ? row.agent : ""].filter(Boolean).join(" · "), ui.width - 4)}`])
    : [headingLine(ctx, ui), ...table(ctx, ui, state).map(({ line }) => line)];
  const unread = state.scan.searched.filter(({ state: found }) => found === "unreadable");
  return [title(ctx, ui, bots.length), ...offBanner(ctx, ui, state), "", ...body, "",
    ...(unread.length ? searchLines(ctx, { ...state.scan, searched: unread }) : []),
    ...para(ui, t.bots.configuredOnly, ui.dim),
    ...(example?.bot ? nextStep(`tonedial use <slug> --bot ${botRef(state.scan.bots, example.bot)}`, ui) : [])];
}

function botsJson(state: BotState): Record<string, unknown> {
  const tone = ({ name: _, ...rest }: RowTone) => rest;
  const { source: _, ...shared } = tone(state.rows.at(-1)!.tone);
  const connection = ({ state: current, scope }: ConnectionStatus) => ({ state: current, scope, delivery: "unverified" });
  return {
    configured: !state.fresh,
    bots: state.rows.flatMap((row) => row.bot === null ? [] : [{ id: row.bot.id, tool: row.bot.tool, name: row.bot.name, agent: row.bot.agent,
      folder: row.folder, exists: row.exists, tone: tone(row.tone), connection: connection(row.connection) }]),
    projects: state.rows.filter((row) => row.kind === "project").map((row) => ({ folder: row.folder, exists: row.exists,
      tone: tone(row.tone), connection: connection(row.connection) })),
    global: { ...shared, connection: connection(state.rows.at(-1)!.connection) },
    searched: state.scan.searched,
  };
}

export async function runBots(ctx: Ctx): Promise<CommandResult> {
  const state = readBots(ctx);
  const empty = state.fresh || state.rows.length === 1;
  if (!empty && ctx.canPrompt && process.env["TERM"] !== "dumb") {
    const { columns: width, rows } = screenSize(process.stdout);
    if (width >= SCREEN_MIN.columns && rows >= SCREEN_MIN.rows) return browseBots(ctx, state);
  }
  return { lines: empty ? emptyScreen(ctx, state) : plainList(ctx, state), json: botsJson(state) };
}
