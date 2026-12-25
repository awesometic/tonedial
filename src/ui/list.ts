// Choose one row with the arrow keys. The caller lays out the rows; this keeps the chosen one in
// view, folds the list to the terminal's height and never offers Enter for a row it cannot show.

import type { Messages } from "../core/i18n.ts";
import type { Palette } from "./style.ts";
import { SCREEN_MIN, screen, screenSize } from "./screen.ts";
import { resolveBudget, wrap } from "./width.ts";

export type ListFrame = {
  head: string[];
  /** Every body line in order; `item` is the choice a line stands for, null for headings. */
  body: { line: string; item: number | null }[];
  foot: string[];
};

/** Ctrl+C: leave the whole command, where Esc goes back one screen. */
export class ListInterrupted extends Error {
  readonly code = "ABORT_ERR";
}

/** Resolves to the chosen index, or null when the person went back. */
export async function chooseFromList(
  ui: Palette,
  t: Messages,
  count: number,
  layout: (ui: Palette, selected: number) => ListFrame,
  options: { start?: number; help?: readonly string[] } = {},
  stdin: NodeJS.ReadStream = process.stdin,
  stdout: NodeJS.WriteStream = process.stdout,
): Promise<number | null> {
  let selected = Math.min(Math.max(0, options.start ?? 0), count - 1);
  let help = false;

  const frame = (): { lines: string[]; usable: boolean } => {
    const { columns, rows } = screenSize(stdout);
    const paint = { ...ui, width: columns < 2 ? 0 : resolveBudget(columns) };
    const room = rows - 1;
    if (columns < SCREEN_MIN.columns || rows < SCREEN_MIN.rows) {
      return { lines: paint.width < 2 ? [] : wrap(t.bots.tooSmall, paint.width).slice(0, Math.max(0, room)), usable: false };
    }
    if (help) return { lines: (options.help ?? []).flatMap((text) => wrap(text, paint.width - 2)).map((line) => `  ${line}`).slice(0, room), usable: false };
    const { head, body, foot } = layout(paint, selected);
    // The chosen row stays visible, with one line of context above it where there is any.
    const height = Math.max(1, room - head.length - foot.length);
    const at = body.findIndex(({ item }) => item === selected);
    const top = body.length <= height ? 0 : Math.min(Math.max(0, at - Math.floor(height / 2)), body.length - height);
    return { lines: [...head, ...body.slice(top, top + height).map(({ line }) => line), ...foot].slice(0, room), usable: true };
  };

  const result = await screen<number | null | "interrupt">(() => frame().lines, (key, finish) => {
    if (key.ctrl) {
      if (key.name === "c") finish("interrupt");
      return false;
    }
    if (key.name === "escape" || key.name === "q") {
      if (help) { help = false; return true; }
      finish(null);
      return false;
    }
    if (options.help && (key.sequence === "?" || key.name === "?")) {
      help = !help;
      return true;
    }
    if (!frame().usable) return false;
    switch (key.name) {
      case "up": case "k": selected = (selected - 1 + count) % count; return true;
      case "down": case "j": case "tab": selected = (selected + 1) % count; return true;
      case "home": selected = 0; return true;
      case "end": selected = count - 1; return true;
      case "return": case "enter": finish(selected); return false;
      default: return false;
    }
  }, null, stdin, stdout);
  if (result === "interrupt") throw new ListInterrupted("interrupted");
  return result;
}
