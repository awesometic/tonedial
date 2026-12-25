// One inline preview shares the printed gauge renderer and restores the terminal on exit.

import { stripVTControlCharacters } from "node:util";

import { AXIS_ORDER, type Axes, type Axis, type Level } from "../core/anchors.ts";
import { readDisplayName } from "../core/presets.ts";
import { gaugeBlock, gaugeHeader } from "./gauge.ts";
import { SCREEN_MIN, screen, screenSize, type Key } from "./screen.ts";
import type { Catalogue } from "../core/i18n.ts";
import type { Palette } from "./style.ts";
import { maxCells, resolveBudget, truncate, wrap } from "./width.ts";

export type DialOptions = { presetName?: string };

/**
 * Turn the dial. Resolves to the new axis values, or `null` when the user backed out.
 *
 * The caller owns everything else: this reads no config, writes no file, and recompiles
 * nothing. It is a function from one set of levels to another that happens to ask a person.
 */
export function dial(
  start: Axes,
  ui: Palette,
  copy: Catalogue,
  stdin: NodeJS.ReadStream = process.stdin,
  stdout: NodeJS.WriteStream = process.stdout,
  options: DialOptions = {},
): Promise<Axes | null> {
  const t = copy.cli;
  const axes: Axes = { ...start };
  let cursor = 0;
  let help = false;

  const frame = (): { lines: string[]; editable: boolean } => {
    const { columns, rows } = screenSize(stdout);
    const width = columns < 2 ? 0 : resolveBudget(columns);
    const paint = { ...ui, width };
    const indented = (text: string) => wrap(text, Math.max(1, width - 2)).map((line) => `  ${ui.dim(line)}`);
    // The trailing newline needs a cursor row. Never crop a preview and still offer Apply.
    const availableRows = Math.max(0, rows - 1);
    const tooSmall = () => {
      if (width < 2 || availableRows === 0) return { lines: [], editable: false };
      const cancel = wrap(t.artifact.dialCancelKeys, width).slice(0, availableRows);
      const notice = wrap(t.artifact.dialTooSmall, width).slice(0, Math.max(0, availableRows - cancel.length - 1));
      return { lines: [...notice, ...(notice.length ? [""] : []), ...cancel], editable: false };
    };
    if (columns < SCREEN_MIN.columns || rows < SCREEN_MIN.rows) return tooSmall();

    const changed = AXIS_ORDER.some((axis) => axes[axis] !== start[axis]);
    const nameBudget = width - 2 - maxCells(t.artifact.dialPreview("", changed));
    const name = truncate(readDisplayName(options.presetName, t.preset.unsaved), Math.max(2, nameBudget));
    const titleLines = [
      `  ${ui.bold(truncate(help ? t.artifact.dialHelpTitle : t.artifact.dialTitle, width - 2))}`,
      `  ${(changed ? ui.warn : ui.accent)(t.artifact.dialPreview(name, changed))}`,
    ];
    let body: string[];
    let footer: string[];
    if (help) {
      body = [...titleLines, "", ...t.artifact.dialHelp.flatMap(indented)];
      footer = indented(t.artifact.dialHelpKeys);
    } else {
      const axis = AXIS_ORDER[cursor]!;
      const hint = copy.axisHints[axis]!;
      const detail = (budget: number) => [
        ...wrap(`${axis}  ${hint.owns}`, budget).map((line) => ui.bold(line)),
        ...wrap(`1  ${hint.low}`, budget),
        ...wrap(`5  ${hint.high}`, budget),
      ];
      const gauges = [gaugeHeader(paint, t), ...gaugeBlock(axes, paint, t, cursor)];
      if (width >= 119) {
        body = [...titleLines, ""];
        const column = Math.max(...gauges.map((line) => maxCells(stripVTControlCharacters(line))));
        const beside = detail(width - column - 4);
        for (let index = 0; index < Math.max(gauges.length, beside.length); index++) {
          const line = gauges[index] ?? "";
          body.push(beside[index] === undefined ? line
            : `${line}${" ".repeat(column - maxCells(stripVTControlCharacters(line)) + 4)}${beside[index]}`);
        }
        footer = [...indented(t.artifact.dialKeys), ...indented(t.artifact.dialActions)];
      } else {
        const detailLines = detail(width - 2).map((line) => `  ${line}`);
        const combinedFooter = `${t.artifact.dialKeys}   ${t.artifact.dialActions}`;
        const compactFooter = maxCells(combinedFooter) <= width - 2
          ? [`  ${combinedFooter}`]
          : [...indented(t.artifact.dialKeys), ...indented(t.artifact.dialActions)];
        footer = [...indented(t.artifact.dialKeys), ...indented(t.artifact.dialActions)];
        body = [...titleLines, "", ...gauges, "", ...detailLines];
        if (body.length + 1 + footer.length > availableRows) {
          footer = compactFooter;
        }
        if (body.length + 1 + footer.length > availableRows) {
          body = [...titleLines, ...gauges, "", ...detailLines];
        }
        if (body.length + 1 + footer.length > availableRows) {
          body = [...titleLines, ...gauges, ...detailLines];
        }
      }
    }

    let lines = [...body, "", ...footer];
    if (lines.length > availableRows && !help && width < 119) {
      lines = [...body, ...footer];
    }
    return lines.length > availableRows ? tooSmall() : { lines, editable: !help };
  };

  const move = (axis: Axis, by: number) => {
    axes[axis] = Math.min(5, Math.max(1, axes[axis] + by)) as Level;
  };

  const onKey = (key: Key, finish: (result: Axes | null) => void): boolean => {
    if (key.ctrl) {
      if (key.name === "c") finish(null);
      return false;
    }
    if (key.name === "escape" || key.name === "q") {
      finish(null);
      return false;
    }
    if (key.sequence === "?" || key.name === "?") {
      help = !help;
      return true;
    }
    // Help and small windows hide the preview. Neither accepts edits or Apply.
    if (!frame().editable) return false;

    const axis = AXIS_ORDER[cursor]!;
    switch (key.name) {
      case "up":
      case "k":
        cursor = (cursor - 1 + AXIS_ORDER.length) % AXIS_ORDER.length;
        break;
      case "down":
      case "j":
      case "tab":
        cursor = (cursor + 1) % AXIS_ORDER.length;
        break;
      case "left":
      case "h":
        move(axis, -1);
        break;
      case "right":
      case "l":
        move(axis, +1);
        break;
      case "return":
      case "enter":
        finish(axes);
        return false;
      default: {
        // Both arrows and vim motions above, and a digit here: a level is a number one to
        // five, so typing it is the shortest path to a value you already know you want.
        const digit = Number(key.sequence);
        if (!Number.isInteger(digit) || digit < 1 || digit > 5) return false;
        axes[axis] = digit as Level;
      }
    }
    return true;
  };

  return screen(() => frame().lines, onKey, null, stdin, stdout);
}
