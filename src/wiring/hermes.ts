// A Hermes bot loads a small plugin from its own folder. Hermes itself switches it on.

import { basename, dirname, join } from "node:path";

import { readRecord, type Bot } from "../core/bots.ts";
import type { BotHost, HostSwitch } from "./bot-hosts.ts";

const MANIFEST = `name: tonedial
version: "1"
description: Adds this bot's saved ToneDial tone to its conversations.
provides_hooks:
  - pre_llm_call
`;

/**
 * The tone goes into a turn only when the conversation does not already carry it: at the start, after
 * the tone changed, and after Hermes compacted the messages that held it.
 */
const plugin = (command: readonly string[]) => `"""Adds this bot's saved ToneDial tone to its conversations.

Written by \`tonedial wire\`. Change the tone with \`tonedial\`, not here.
"""

import json
import os
import subprocess
from pathlib import Path

COMMAND = json.loads(${JSON.stringify(JSON.stringify(command))})
HOME = str(Path(__file__).resolve().parents[2])
MARKER = "<!-- tonedial-guide:"


def _tone(cwd):
    cwd = os.path.expanduser(cwd)
    request = json.dumps({"home": HOME, "cwd": cwd if os.path.isabs(cwd) and os.path.isdir(cwd) else ""})
    done = subprocess.run(COMMAND, input=request, capture_output=True, encoding="utf-8", timeout=5)
    return done.stdout if done.returncode == 0 else ""


def _carries(messages, tone):
    wanted = json.dumps(tone)[1:-1]
    for message in reversed(messages or []):
        if isinstance(message, dict):
            held = json.dumps([message.get("content"), message.get("api_content")], default=str)
            if MARKER in held:
                return wanted in held
    return False


def register(ctx):
    def before_turn(conversation_history=None, **_):
        # Whatever goes wrong here, the turn goes on without a tone.
        try:
            # One gateway serves every conversation, so its own working folder says nothing about this one.
            tone = _tone(ctx.session_cwd())
            return {"context": tone} if tone and not _carries(conversation_history, tone) else None
        except Exception:
            return None

    ctx.register_hook("pre_llm_call", before_turn)
`;

/** `<root>/profiles/<name>` is a named bot; anything else is the default one. */
const profile = ({ host }: Bot): string => basename(dirname(host!)) === "profiles" ? basename(host!) : "default";

/** The names in one list under `plugins:`. Hermes writes this file itself, in block or one-line form. */
function pluginNames(settings: string, key: "enabled" | "disabled"): string[] {
  const lines = settings.split(/\r?\n/).filter((line) => !/^\s*(#|$)/.test(line));
  const start = lines.findIndex((line) => /^plugins:\s*(#.*)?$/.test(line));
  if (start < 0) return [];
  const end = lines.findIndex((line, index) => index > start && /^\S/.test(line));
  const section = lines.slice(start + 1, end < 0 ? undefined : end);
  const depth = /^\s*/.exec(section[0] ?? "")![0];
  const at = section.findIndex((line) => line.startsWith(`${depth}${key}:`));
  if (at < 0) return [];
  const name = (text: string) => text.replace(/\s+#.*$/, "").trim().replace(/^(["'])(.*)\1$/, "$2");
  const inline = /^\s*\w+:\s*\[(.*)\]/.exec(section[at]!);
  if (inline) return inline[1]!.split(",").map(name);
  const names: string[] = [];
  for (const line of section.slice(at + 1)) {
    const item = /^(\s*)-\s+(.*)$/.exec(line);
    if (!item || item[1]!.length < depth.length) break;
    names.push(name(item[2]!));
  }
  return names;
}

function switched(bot: Bot): HostSwitch {
  const settings = readRecord(join(bot.host!, "config.yaml"), 1024 * 1024);
  return settings !== null && pluginNames(settings, "enabled").includes("tonedial") &&
    !pluginNames(settings, "disabled").includes("tonedial") ? "on" : "off";
}

export const HERMES: BotHost = {
  label: "Hermes",
  shared: false,
  home: "HERMES_HOME",
  files: (command) => [
    { path: join("plugins", "tonedial", "plugin.yaml"), contents: MANIFEST },
    { path: join("plugins", "tonedial", "__init__.py"), contents: plugin(command) },
  ],
  command: (bot, action) => ["hermes", "-p", profile(bot), "plugins", action, "tonedial"],
  switched,
};
