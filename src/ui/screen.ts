// One inline full-width screen: draws a frame, passes keys on and restores the terminal on exit.

import { clearScreenDown, emitKeypressEvents, moveCursor } from "node:readline";

import { guardTerminal } from "./prompt.ts";
import { UNKNOWN_WIDTH } from "./width.ts";

export type Key = { name?: string; sequence?: string; ctrl?: boolean };

/** The terminal's size now; a stream that does not say gets the plain default. */
export function screenSize(stdout: NodeJS.WriteStream): { columns: number; rows: number } {
  return {
    columns: Number.isFinite(stdout.columns) ? Math.max(0, Math.floor(stdout.columns)) : UNKNOWN_WIDTH + 1,
    rows: Number.isFinite(stdout.rows) ? Math.max(0, Math.floor(stdout.rows)) : 24,
  };
}

/** The smallest terminal an interactive screen is laid out for. */
export const SCREEN_MIN = { columns: 60, rows: 24 } as const;

/**
 * Show `frame()` until `onKey` finishes with a result. `onKey` returns whether the frame changed.
 * Ctrl+Z suspends here; every other key, Ctrl+C included, is the caller's. A closed input ends
 * with `ended`, and a stream failure rejects after the terminal is restored.
 */
export function screen<T>(
  frame: () => string[],
  onKey: (key: Key, finish: (result: T) => void) => boolean,
  ended: T,
  stdin: NodeJS.ReadStream = process.stdin,
  stdout: NodeJS.WriteStream = process.stdout,
): Promise<T> {
  let painted = 0;
  let finished = false;

  // Clear the owned visible block. Resize reflow can strand older rows in normal-buffer
  // history; never guess extra cursor movement or clear scrollback at the user's expense.
  // Complete resize-history removal would need an explicit terminal-buffer ownership contract.
  const erase = () => {
    if (painted > 0) {
      moveCursor(stdout, 0, -painted);
      clearScreenDown(stdout);
      painted = 0;
    }
  };

  const draw = () => {
    if (finished) return;
    const lines = frame();
    erase();
    if (!lines.length) return;
    stdout.write(`${lines.join("\n")}\n`);
    painted = lines.length;
  };

  return new Promise((resolve, reject) => {
    let release: ReturnType<typeof guardTerminal> | undefined;

    const cleanup = () => {
      stdin.removeListener("keypress", handle);
      stdin.removeListener("error", fail);
      stdin.removeListener("end", onEnd);
      stdin.removeListener("close", onEnd);
      stdout.removeListener("error", fail);
      stdout.removeListener("resize", redraw);
      try { release?.(); } finally { stdin.pause(); }
    };
    const finish = (result: T) => {
      if (finished) return;
      finished = true;
      try {
        cleanup();
        resolve(result);
      } catch (error) {
        reject(error);
      }
    };
    function fail(error: unknown) {
      if (finished) return;
      finished = true;
      // Preserve the original stream/render failure if restoring that same stream also fails.
      try { cleanup(); } catch { /* the original failure remains the rejection */ }
      reject(error);
    }
    function onEnd() { finish(ended); }
    function redraw() {
      try { draw(); } catch (error) { fail(error); }
    }
    function handle(_: string, key: Key) {
      if (finished || !key) return;
      try {
        if (key.ctrl && key.name === "z") return release?.suspend();
        if (onKey(key, finish)) draw();
      } catch (error) { fail(error); }
    }

    try {
      release = guardTerminal(stdin, stdout, { raw: true, onRestore: erase, onResume: redraw });
      emitKeypressEvents(stdin);
      stdin.on("keypress", handle);
      stdin.on("error", fail);
      stdin.on("end", onEnd);
      stdin.on("close", onEnd);
      stdout.on("error", fail);
      stdout.on("resize", redraw);
      stdin.resume();
      draw();
    } catch (error) {
      fail(error);
    }
  });
}
