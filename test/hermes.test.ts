// Hermes bots: found by presence alone, connected through a plugin in the bot's own folder, and
// switched on by Hermes's own command. A stand-in `hermes` records its arguments; nothing real runs.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { run } from "../src/cli.ts";
import { findBots } from "../src/core/bots.ts";
import { parseConfig } from "../src/core/config.ts";
import { resolvePaths } from "../src/core/paths.ts";

const SECRET = "sk-do-not-print-this";
const skip = process.platform === "win32";
let home = "";
let out: string[] = [];
let err: string[] = [];
let restore: (() => void)[] = [];

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), "tonedial-hermes-")));
  for (const folder of ["work", "bin", ".hermes/profiles/ledger", ".hermes/profiles/empty"]) mkdirSync(join(home, folder), { recursive: true });
  settings("default", ["other"]);
  settings("ledger", []);
  const o = process.stdout.write.bind(process.stdout);
  const e = process.stderr.write.bind(process.stderr);
  process.stdout.write = ((s: string | Uint8Array) => typeof s === "string" ? (out.push(s), true) : o(s)) as typeof process.stdout.write;
  process.stderr.write = ((s: string | Uint8Array) => typeof s === "string" ? (err.push(s), true) : e(s)) as typeof process.stderr.write;
  restore = [() => { process.stdout.write = o; }, () => { process.stderr.write = e; }];
});

afterEach(() => {
  for (const r of restore) r();
  rmSync(home, { recursive: true, force: true });
});

const at = (bot: string) => bot === "default" ? join(home, ".hermes") : join(home, ".hermes/profiles", bot);
const pluginFile = (bot: string, name = "__init__.py") => join(at(bot), "plugins/tonedial", name);
function settings(bot: string, enabled: string[], disabled: string[] = []): void {
  writeFileSync(join(at(bot), "config.yaml"), `model:\n  api_key: ${SECRET}\nplugins:\n  enabled:\n${enabled.map((name) => `  - ${name}\n`).join("")}  disabled: [${disabled.join(", ")}]\nskin: ares\n`);
}
/** Behaves like `hermes -p NAME plugins enable|disable tonedial`, and prints a secret as a real tool might. */
function installHermes(status = 0): void {
  writeFileSync(join(home, "bin/hermes"), `#!/bin/sh
echo "$*" >> "${home}/calls"
echo "${SECRET}"
echo "${SECRET}" >&2
[ ${status} -eq 0 ] || exit ${status}
[ "$2" = default ] && dir="${home}/.hermes" || dir="${home}/.hermes/profiles/$2"
if [ "$4" = enable ]; then printf 'plugins:\\n  enabled:\\n  - tonedial\\n' > "$dir/config.yaml"
else printf 'plugins:\\n  enabled: []\\n' > "$dir/config.yaml"; fi
`);
  chmodSync(join(home, "bin/hermes"), 0o755);
}
const calls = () => existsSync(join(home, "calls")) ? readFileSync(join(home, "calls"), "utf8").trim().split("\n") : [];
const env = () => ({ HOME: home, TONEDIAL_HOME: join(home, "state"), PATH: `${join(home, "bin")}:/usr/bin:/bin`, COLUMNS: "80" });
async function cli(...args: string[]): Promise<number> {
  out = [];
  err = [];
  const status = await run(args, env(), join(home, "work"), false, false);
  assert.equal([...out, ...err].join("").includes(SECRET), false, "a tool's settings or output were shown");
  return status;
}
const text = () => out.join("");
const stderr = () => err.join("");
const json = () => JSON.parse(text());
const init = async () => assert.equal(await cli("init", "--global", "--tools", "none", "--auto", "--lang", "en"), 0, stderr());
const state = (id: string) => json().bots.find((bot: { id: string }) => bot.id === id).connection.state;

test("Hermes bots are the default folder and named profiles that hold something", () => {
  const { bots, searched } = findBots(env());
  assert.deepEqual(bots.map(({ id, folder, host }) => [id, folder, host]), [
    ["hermes:default", at("default"), at("default")], ["hermes:ledger", at("ledger"), at("ledger")]]);
  assert.deepEqual(searched.find(({ tool }) => tool === "hermes"), { tool: "hermes", path: join(home, ".hermes"), state: "found" });
  // A shell started inside a profile points HERMES_HOME at that profile.
  assert.deepEqual(findBots({ ...env(), HERMES_HOME: at("ledger") }).bots.map(({ id }) => id), ["hermes:default", "hermes:ledger"]);
  assert.deepEqual(findBots({ HOME: join(home, "work") }).bots, []);
  assert.deepEqual(findBots(env(), [at("gone")]).bots.at(-1), { id: "hermes:gone", tool: "hermes", name: "gone", agent: null,
    folder: at("gone"), host: at("gone"), exists: false, unreadable: false });
});

test("a tone on the default bot does not reach a named profile inside its folder", async () => {
  await init();
  assert.equal(await cli("use", "ego-sword", "--bot", "hermes:default"), 0, stderr());
  await cli("bots", "--json");
  assert.deepEqual(json().bots.map(({ id, tone }: { id: string; tone: { source: string; preset: string } }) => [id, tone.source, tone.preset]),
    [["hermes:default", "own", "ego-sword"], ["hermes:ledger", "global", json().global.preset]]);
});

test("one approval writes the plugin and runs Hermes's command, and disconnecting undoes both", { skip }, async () => {
  installHermes();
  await init();
  assert.equal(await cli("wire", "--bot", "ledger", "--dry-run"), 0, stderr());
  assert.match(text(), /plugins\/tonedial\/__init__\.py/);
  assert.match(text(), /hermes -p ledger plugins enable tonedial/);
  assert.deepEqual([existsSync(pluginFile("ledger")), calls()], [false, []]);
  assert.notEqual(await cli("wire", "--bot", "ledger"), 0, "without a terminal it needs --auto");
  assert.deepEqual([existsSync(pluginFile("ledger")), calls()], [false, []]);

  assert.equal(await cli("wire", "hermes", "--bot", "ledger", "--auto"), 0, stderr());
  assert.deepEqual(calls(), ["-p ledger plugins enable tonedial"]);
  assert.match(text(), /Hermes: extension switched on, this bot only/);
  assert.equal(existsSync(pluginFile("default")), false);
  await cli("doctor", "--bot", "ledger");
  assert.match(text(), /Hermes connected/);
  await cli("bots", "--json");
  assert.deepEqual([state("hermes:ledger"), state("hermes:default")], ["connected", "not-connected"]);

  // Nothing left to change: no write and no second run.
  assert.equal(await cli("wire", "--bot", "ledger", "--auto"), 0, stderr());
  assert.equal(calls().length, 1);

  assert.equal(await cli("unwire", "--bot", "ledger", "--auto"), 0, stderr());
  assert.deepEqual(calls().slice(1), ["-p ledger plugins disable tonedial"]);
  assert.equal(existsSync(join(at("ledger"), "plugins/tonedial")), false);
  assert.deepEqual(Object.keys((parseConfig(readFileSync(resolvePaths(env()).config, "utf8")).wiring as { registrations: object }).registrations), []);
});

test("a command that fails or is missing is reported as switched off, with the command to run", { skip }, async () => {
  await init();
  assert.equal(await cli("wire", "--bot", "ledger", "--auto"), 0, stderr());
  assert.match(text(), /switched off/);
  assert.match(text(), /hermes -p ledger plugins enable tonedial/);
  await cli("bots", "--json");
  assert.equal(state("hermes:ledger"), "hook-off");
  await cli("show", "--bot", "ledger");
  assert.match(text(), /tonedial wire hermes --bot ledger/);

  installHermes();
  assert.equal(await cli("wire", "hermes", "--bot", "ledger", "--auto", "--json"), 0, stderr());
  assert.deepEqual([json().tools[0].configuration, json().command.result, json().applied], ["configured", "done", false]);

  // A tool that refuses to switch it off keeps its files, so nothing points at a missing plugin.
  installHermes(3);
  assert.notEqual(await cli("unwire", "--bot", "ledger", "--auto"), 0);
  assert.match(stderr(), /nothing was removed/);
  assert.equal(existsSync(pluginFile("ledger")), true);
  // Hermes is gone altogether: the files go, and its settings may still name the plugin.
  rmSync(join(home, "bin/hermes"));
  assert.equal(await cli("eject", "--project", at("ledger"), "--auto"), 0, stderr());
  assert.match(text(), /command was not found[\s\S]*hermes -p ledger plugins disable tonedial/);
  assert.equal(existsSync(pluginFile("ledger")), false);
  settings("ledger", []);
  assert.equal(await cli("wire", "--bot", "ledger", "--auto", "--json"), 0, stderr());
  assert.deepEqual([json().tools[0].configuration, json().command.result], ["switched-off", "missing"]);
});

test("a plugin someone wrote or edited is never overwritten or removed", { skip }, async () => {
  installHermes();
  await init();
  mkdirSync(join(at("ledger"), "plugins/tonedial"), { recursive: true });
  writeFileSync(pluginFile("ledger"), "mine\n");
  assert.notEqual(await cli("wire", "--bot", "ledger", "--auto"), 0);
  assert.equal(readFileSync(pluginFile("ledger"), "utf8"), "mine\n");
  assert.deepEqual([readdirSync(join(at("ledger"), "plugins/tonedial")), calls()], [["__init__.py"], []]);

  assert.equal(await cli("wire", "--bot", "hermes:default", "--auto"), 0, stderr());
  const edited = `${readFileSync(pluginFile("default"), "utf8")}# mine\n`;
  writeFileSync(pluginFile("default"), edited);
  await cli("bots", "--json");
  assert.equal(state("hermes:default"), "needs-attention");
  for (const verb of ["wire", "unwire"]) {
    assert.notEqual(await cli(verb, "--bot", "hermes:default", "--auto"), 0, verb);
    assert.equal(readFileSync(pluginFile("default"), "utf8"), edited, verb);
  }
  assert.equal(calls().length, 1, "the tool's switch is not moved for files that stay");
});

test("a bot in a folder Hermes does not use now is refused before anything changes", { skip }, async () => {
  installHermes();
  await init();
  const other = join(home, "other");
  mkdirSync(other);
  writeFileSync(join(other, "config.yaml"), "plugins:\n  enabled: []\n");
  const elsewhere = { ...env(), HERMES_HOME: other };
  out = [];
  assert.equal(await run(["wire", "--bot", "hermes:default", "--auto"], elsewhere, join(home, "work"), false, false), 0, stderr());
  settings("default", ["tonedial"]);
  const before = calls();
  for (const verb of ["wire", "unwire", "eject"]) {
    assert.notEqual(await cli(verb, "--project", other, "--auto"), 0, verb);
    assert.ok(stderr().replaceAll("\n", "").includes(`HERMES_HOME=${other}`), verb);
  }
  assert.deepEqual([calls(), existsSync(join(other, "plugins/tonedial/__init__.py"))], [before, true]);
  // Once that folder is gone, only its record is left to remove.
  rmSync(other, { recursive: true });
  assert.equal(await cli("unwire", "--project", other, "--auto"), 0, stderr());
  assert.deepEqual(calls(), before);
});

test("a plugin folder linked to another bot's is refused, and reported when it is linked later", { skip }, async () => {
  installHermes();
  await init();
  mkdirSync(join(at("default"), "plugins"));
  symlinkSync(join(at("default"), "plugins"), join(at("ledger"), "plugins"));
  assert.notEqual(await cli("wire", "--bot", "ledger", "--auto"), 0);
  assert.match(stderr(), /is a link to another place/);
  assert.deepEqual([existsSync(pluginFile("default")), calls()], [false, []]);
  rmSync(join(at("ledger"), "plugins"));
  for (const bot of ["hermes:default", "ledger"]) assert.equal(await cli("wire", "--bot", bot, "--auto"), 0, stderr());
  rmSync(join(at("ledger"), "plugins"), { recursive: true });
  symlinkSync(join(at("default"), "plugins"), join(at("ledger"), "plugins"));
  await cli("bots", "--json");
  assert.deepEqual([state("hermes:ledger"), state("hermes:default")], ["needs-attention", "connected"]);
});

test("a lost record is repaired from unchanged files, and doctor names a file it will not touch", { skip }, async () => {
  installHermes();
  await init();
  const forget = () => {
    const path = resolvePaths(env()).config;
    const config = JSON.parse(readFileSync(path, "utf8"));
    writeFileSync(path, JSON.stringify({ ...config, wiring: { registrations: {}, resources: {} } }));
  };
  assert.equal(await cli("wire", "--bot", "ledger", "--auto"), 0, stderr());
  forget();
  assert.equal(await cli("wire", "--bot", "ledger", "--auto"), 0, stderr());
  await cli("bots", "--json");
  assert.equal(state("hermes:ledger"), "connected");
  forget();
  assert.equal(await cli("unwire", "--bot", "ledger", "--auto"), 0, stderr());
  assert.deepEqual([existsSync(pluginFile("ledger")), calls().at(-1)], [false, "-p ledger plugins disable tonedial"]);

  assert.equal(await cli("wire", "--bot", "ledger", "--auto"), 0, stderr());
  writeFileSync(pluginFile("ledger"), "mine\n");
  for (const lost of [false, true]) {
    if (lost) forget();
    for (const scope of [["--bot", "ledger"], ["--project", at("ledger")]]) {
      await cli("doctor", ...scope, "--json");
      const check = json().checks.find(({ name }: { name: string }) => name === "Hermes");
      assert.equal(check.state, "problem");
      assert.match(check.detail, new RegExp(`${pluginFile("ledger")}[\\s\\S]*Move it`));
    }
    assert.notEqual(await cli("unwire", "--bot", "ledger", "--auto"), 0);
    assert.match(stderr(), /Move it somewhere else/);
    assert.equal(readFileSync(pluginFile("ledger"), "utf8"), "mine\n");
  }
});

test("a disconnect that stops after the switch says the plugin is already off", { skip: skip || process.getuid?.() === 0 }, async () => {
  installHermes();
  await init();
  assert.equal(await cli("wire", "--bot", "ledger", "--auto"), 0, stderr());
  chmodSync(join(at("ledger"), "plugins/tonedial"), 0o555);
  try {
    assert.notEqual(await cli("unwire", "--bot", "ledger", "--auto"), 0);
  } finally {
    chmodSync(join(at("ledger"), "plugins/tonedial"), 0o755);
  }
  assert.match(stderr(), /already switched ToneDial off[\s\S]*hermes -p ledger plugins enable tonedial/);
});

test("naming Hermes without a bot asks for one", async () => {
  await init();
  assert.notEqual(await cli("wire", "hermes", "--global", "--auto"), 0);
  assert.match(stderr(), /tonedial wire hermes --bot default/);
});

test("the plugin adds the tone once, again after it changes or is compacted away, and stays quiet on failure", { skip }, async () => {
  installHermes();
  await init();
  await cli("use", "ego-sword", "--bot", "ledger");
  mkdirSync(join(home, "shop"));
  await cli("use", "right-hand", "--project", join(home, "shop"));
  for (const bot of ["ledger", "hermes:default"]) assert.equal(await cli("wire", "--bot", bot, "--auto"), 0, stderr());
  const probe = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("tonedial_plugin", sys.argv[1]); plugin = importlib.util.module_from_spec(spec); spec.loader.exec_module(plugin)
hooks = {}
cwd = [sys.argv[2]]
plugin.register(type("Ctx", (), {"register_hook": lambda self, name, fn: hooks.update({name: fn}), "session_cwd": lambda self: cwd[0]})())
turn = hooks["pre_llm_call"]
first = turn(session_id="s", user_message="hi", conversation_history=[], is_first_turn=True)["context"]
carried = [{"role": "user", "content": "hi", "api_content": "hi\\n\\n" + first}, {"role": "assistant", "content": "yes"}]
parts = [{"role": "user", "content": [{"type": "text", "text": first}]}, "x"]
old = [{"role": "user", "content": "<!-- tonedial-guide:1 -->\\nolder"}]
result = [turn(conversation_history=carried), turn(conversation_history=parts), turn(conversation_history=old)["context"] == first,
  turn(conversation_history=[{"role": "user", "content": "summary"}])["context"] == first]
loop = {}; loop["content"] = loop
broken = [turn(conversation_history=[loop]), turn(conversation_history=[{"content": {(1, 2): 3}}])]
elsewhere = []
for cwd[0] in ["", ".", "/nonexistent"]: elsewhere.append(turn(conversation_history=[])["context"])
plugin.COMMAND = ["/nonexistent"]
print(json.dumps([first, result, [*broken, turn(conversation_history=[])], elsewhere]))`;
  // Hermes answers every conversation from one process, whose own folder is not the conversation's.
  const plugin = (bot: string) => JSON.parse(execFileSync("python3", ["-c", probe, pluginFile(bot), join(home, "shop")], { cwd: join(home, "work"), encoding: "utf8",
    env: { PATH: "/usr/bin:/bin:/usr/local/bin", PYTHONDONTWRITEBYTECODE: "1" } })) as [string, unknown[], null[], string[]];
  const [first, turns, failed] = plugin("ledger");
  assert.match(first, /^<!-- tonedial-guide:1 -->/);
  assert.match(first, /preset: ego-sword/);
  assert.deepEqual([turns, failed], [[null, null, true, true], [null, null, null]]);
  // A bot without its own tone takes the one of the folder the conversation is in, else the shared one.
  const [shop, , , elsewhere] = plugin("default");
  assert.match(shop, /preset: right-hand/);
  await cli("bots", "--json");
  for (const tone of elsewhere) assert.ok(tone.includes(`preset: ${json().global.preset} `), tone.slice(0, 500));
});
