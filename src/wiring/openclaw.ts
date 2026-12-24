// OpenClaw loads hooks from its state folder for every bot at once. OpenClaw itself switches them on.

import { join } from "node:path";

import { openclawSettings } from "../core/bots.ts";
import type { BotHost, HostSwitch } from "./bot-hosts.ts";

const HOOK = `---
name: tonedial
description: "Adds each bot's saved ToneDial tone to its conversations"
metadata: { "openclaw": { "events": ["agent:bootstrap"] } }
---

# ToneDial

Written by \`tonedial wire\`. Change the tone with \`tonedial\`, not here.
`;

const handler = (command: readonly string[], tonePath: string) => `// Adds each bot's saved ToneDial tone to its conversations.
// Written by \`tonedial wire\`. Change the tone with \`tonedial\`, not here.

import { execFile } from "node:child_process";

const [command, ...args] = ${JSON.stringify(command)};

const readTone = (home) => new Promise((resolve) => {
  const child = execFile(command, args, { encoding: "utf8", timeout: 5000 }, (error, stdout) => resolve(error ? "" : stdout));
  child.stdin.on("error", () => {});
  child.stdin.end(JSON.stringify({ home, cwd: "" }));
});

export default async function tonedial(event) {
  // Whatever goes wrong here, the conversation starts without a tone.
  try {
    if (event.type !== "agent" || event.action !== "bootstrap") return;
    const { workspaceDir, bootstrapFiles } = event.context;
    if (typeof workspaceDir !== "string" || !Array.isArray(bootstrapFiles)) return;
    const content = await readTone(workspaceDir);
    // Subagents keep only files with this name, and the path tells it apart from the workspace's own.
    if (content) event.context.bootstrapFiles = [...bootstrapFiles, { name: "AGENTS.md", path: ${JSON.stringify(tonePath)}, content, missing: false }];
  } catch { /* Nothing to report to. */ }
}
`;

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/** Naming a hook leaves the master switch alone; a person who set that to off decides about it. */
function switched(env: NodeJS.ProcessEnv): HostSwitch {
  const settings = openclawSettings(env);
  if (settings === null) return "manual";
  const internal = record(record(record(settings).hooks).internal);
  const entries = record(internal.entries);
  const names = Object.keys(entries);
  if (internal.enabled === false) return "manual";
  if (names.includes("tonedial")) return record(entries.tonedial).enabled !== false ? "on" : "off";
  // With no hook named, or with extra folders, OpenClaw loads every hook it finds. Naming this one would stop the rest.
  // shortcut: hooks installed as packages are listed in a file this does not read; they would leave this one out.
  const extra = record(internal.load).extraDirs;
  return (internal.enabled === true && names.length === 0) || (Array.isArray(extra) && extra.length > 0) ? "always" : "off";
}

export const OPENCLAW: BotHost = {
  label: "OpenClaw",
  shared: true,
  home: "OPENCLAW_STATE_DIR",
  files: (command, tonePath) => [
    { path: join("hooks", "tonedial", "HOOK.md"), contents: HOOK },
    { path: join("hooks", "tonedial", "handler.js"), contents: handler(command, tonePath) },
  ],
  // `openclaw hooks enable` refuses while OpenClaw's gateway runs, and that is how people keep it.
  command: (_bot, action) => ["openclaw", "config", "set", "hooks.internal.entries.tonedial.enabled", String(action === "enable")],
  byHand: "openclaw hooks enable tonedial",
  switched: (_bot, env) => switched(env),
};
