// Bots through the CLI: which folders count as bots, which one a name means, and what each
// command says about a bot whose agent is or is not connected. No real home is read.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { run } from "../src/cli.ts";
import { findBots, matchBots } from "../src/core/bots.ts";
import { parseConfig } from "../src/core/config.ts";
import { catalogue } from "../src/core/i18n.ts";
import { resolvePaths } from "../src/core/paths.ts";
import { chooseFromList } from "../src/ui/list.ts";
import { palette } from "../src/ui/style.ts";

let home = "";
let out: string[] = [];
let err: string[] = [];
let restore: (() => void)[] = [];

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), "tonedial-bots-")));
  mkdirSync(join(home, "work"));
  out = [];
  err = [];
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

const env = (extra: Record<string, string> = {}) => ({ HOME: home, TONEDIAL_HOME: join(home, "state"), PATH: "", ...extra });
const botFolder = (id: string) => join(home, ".orca", "bots", id);
function orca(id: string, record: unknown = { id, name: id, agent: "claude" }): string {
  mkdirSync(botFolder(id), { recursive: true });
  writeFileSync(join(botFolder(id), "bot.json"), typeof record === "string" ? record : JSON.stringify(record));
  return botFolder(id);
}
async function cli(...args: string[]): Promise<number> {
  out = [];
  err = [];
  return run(args, env({ COLUMNS: "80" }), join(home, "work"), false, false);
}
const text = () => out.join("");
const stderr = () => err.join("");
const json = () => JSON.parse(text());
const config = () => parseConfig(readFileSync(resolvePaths(env()).config, "utf8"));
const init = async (tools = "none") => assert.equal(await cli("init", "--global", "--tools", tools, "--auto", "--lang", "en"), 0, stderr());
const found = (id: string) => json().bots.find((bot: { id: string }) => bot.id === id);

test("a bot is a folder with a bot.json, and a damaged one is listed by its folder name", () => {
  orca("scout", { id: "scout", name: "Scout", agent: "claude" });
  orca("broken", "{oops");
  orca("listed", "[]");
  mkdirSync(botFolder("not-a-bot"));
  writeFileSync(join(home, ".orca/bots/file.json"), "{}");
  mkdirSync(join(home, "elsewhere"));
  writeFileSync(join(home, "elsewhere/bot.json"), JSON.stringify({ name: "Linked", agent: "codex" }));
  symlinkSync(join(home, "elsewhere"), botFolder("linked"));

  const { bots, searched } = findBots(env());
  assert.deepEqual(bots.map(({ id, name, agent, unreadable }) => [id, name, agent, unreadable]), [
    ["orca:broken", "broken", null, true],
    ["orca:linked", "Linked", "codex", false],
    ["orca:listed", "listed", null, true],
    ["orca:scout", "Scout", "claude", false],
  ]);
  assert.equal(bots[1]!.folder, join(home, "elsewhere"), "a linked bot keeps its physical folder, as folder tones do");
  assert.deepEqual(searched.find(({ tool }) => tool === "orca"), { tool: "orca", path: join(home, ".orca/bots"), state: "found" });
  assert.deepEqual(findBots({ HOME: join(home, "work") }).searched[0]!.state, "missing");
});

test("a name means the folder first, then a display name in any case, and never guesses between two", () => {
  orca("scout", { name: "Lead", agent: "claude" });
  orca("lead", { name: "Other", agent: "claude" });
  orca("one", { name: "Twin", agent: "claude" });
  orca("two", { name: "twin", agent: "codex" });
  const { bots } = findBots(env());
  const ids = (name: string) => matchBots(bots, name).map(({ id }) => id);
  assert.deepEqual(ids("lead"), ["orca:lead"]);
  assert.deepEqual(ids("OTHER"), ["orca:lead"]);
  assert.deepEqual(ids("orca:scout"), ["orca:scout"]);
  assert.deepEqual(ids("Twin"), ["orca:one", "orca:two"]);
  assert.deepEqual(ids("sco"), []);
});

test("an ambiguous or unknown bot changes nothing and names commands that work", async () => {
  await init();
  orca("one", { name: "Twin", agent: "claude" });
  orca("two", { name: "Twin", agent: "codex" });
  const before = readFileSync(resolvePaths(env()).config, "utf8");
  assert.equal(await cli("use", "ego-sword", "--bot", "twin", "--json"), 1);
  assert.equal(json().reason, "bot-ambiguous");
  assert.deepEqual(json().commands, ["tonedial use ego-sword --bot orca:one", "tonedial use ego-sword --bot orca:two"]);
  assert.equal(await cli("use", "ego-sword", "--bot", "nobody", "--json"), 1);
  assert.equal(json().reason, "bot-not-found");
  assert.deepEqual(json().commands, ["tonedial bots"]);
  assert.equal(readFileSync(resolvePaths(env()).config, "utf8"), before);
  assert.equal(await cli("use", "ego-sword", "--bot", "one", "--here"), 2, "a bot is a destination like --here");
});

test("--bot selects the bot's folder in every tone command and leaves the shared tone alone", async () => {
  await init("claude");
  const folder = orca("scout", { name: "Scout", agent: "claude" });
  assert.equal(await cli("use", "right-hand", "--bot", "Scout"), 0, stderr());
  assert.match(text(), /Right Hand applied to Scout/);
  assert.match(text(), /Claude Code connected · applies to new conversations/);
  assert.equal(config().folders![folder]!.preset, "right-hand");
  assert.equal(await cli("set", "warmth=5", "--bot", "scout", "--json"), 0, stderr());
  assert.deepEqual(json().tone, { scope: "folder", folder });
  assert.equal(await cli("off", "--bot", "scout"), 0, stderr());
  assert.equal(config().folders![folder]!.enabled, false);
  assert.equal(config().enabled, true);
  assert.notEqual(config().preset, "right-hand");
  assert.equal(await cli("use", "global", "--bot", "scout"), 0, stderr());
  assert.equal(config().folders, undefined);
  // Reading a bot without its own tone shows what its conversations receive.
  assert.equal(await cli("show", "--bot", "scout", "--json"), 0, stderr());
  assert.equal(json().tone.scope, "global");
  assert.equal(await cli("set", "warmth=1", "--bot", "scout", "--json"), 1);
  assert.deepEqual(json().commands, ["tonedial use <slug> --bot scout"]);
});

test("an unconnected bot keeps the tone and gets the command that connects only it", async () => {
  await init("claude");
  const folder = orca("quill", { name: "Quill", agent: "codex" });
  assert.equal(await cli("use", "ego-sword", "--bot", "quill"), 0, stderr());
  assert.match(text(), /Codex CLI is not connected, so nothing is delivered yet\.\n  tonedial wire codex --bot quill\n/);
  // The bot runs one agent, so its name is enough.
  assert.equal(await cli("wire", "--bot", "quill", "--auto"), 0, stderr());
  assert.ok(existsSync(join(folder, ".codex/hooks.json")));
  assert.equal(existsSync(join(home, ".codex/hooks.json")), false, "no other Codex conversation is touched");
  assert.equal(await cli("bots", "--json"), 0, stderr());
  assert.deepEqual(found("orca:quill").connection, { state: "connected", scope: "project", delivery: "unverified" });
  writeFileSync(join(folder, ".codex/hooks.json"), "{}");
  assert.equal(await cli("bots", "--json"), 0, stderr());
  assert.equal(found("orca:quill").connection.state, "needs-attention");
  writeFileSync(join(folder, ".codex/hooks.json"), "{}");
});

test("a bot whose agent ToneDial cannot connect is not reported as delivered", async () => {
  await init("claude");
  orca("other", { name: "Other", agent: "somethingelse" });
  assert.equal(await cli("use", "ego-sword", "--bot", "other"), 0, stderr());
  assert.match(text(), /ToneDial does not connect somethingelse, so this tone is not delivered\./);
  assert.equal(await cli("wire", "--bot", "other", "--auto"), 1);
});

test("bots lists every place with its tone, its connection and what is missing", async () => {
  await init("claude");
  orca("scout", { name: "Scout", agent: "claude" });
  orca("quill", { name: "Quill", agent: "codex" });
  orca("night-desk");
  mkdirSync(join(home, "work/shop"));
  assert.equal(await cli("use", "right-hand", "--bot", "scout"), 0, stderr());
  assert.equal(await cli("use", "royal-advisor", "--bot", "night-desk"), 0, stderr());
  assert.equal(await cli("use", "ego-sword", "--project", "shop"), 0, stderr());
  renameSync(botFolder("night-desk"), join(home, "moved"));

  assert.equal(await cli("bots"), 0, stderr());
  const rows = text().split("\n");
  assert.ok(rows.includes("  Scout           Right Hand                 connected      Claude Code"));
  assert.ok(rows.includes("  Quill           Caring Brother (shared)    not connected  Codex CLI"));
  assert.ok(rows.includes("! night-desk      Royal Advisor              folder not found"));
  assert.ok(rows.includes("  shop            Ego Sword                  connected      Claude Code"));
  assert.match(text(), /Actual delivery was not checked\./);
  assert.match(text(), /tonedial use <slug> --bot quill/);

  assert.equal(await cli("bots", "--json"), 0, stderr());
  assert.deepEqual(found("orca:quill"), { id: "orca:quill", tool: "orca", name: "Quill", agent: "codex", folder: botFolder("quill"), exists: true,
    tone: { source: "global", preset: "caring-brother", unsaved: false, enabled: true },
    connection: { state: "not-connected", scope: null, delivery: "unverified" } });
  assert.equal(found("orca:night-desk").exists, false);
  assert.deepEqual(json().projects.map((project: { folder: string }) => project.folder), [join(home, "work/shop")]);
  assert.equal(json().global.preset, "caring-brother");
  assert.equal(json().schema, 3);

  // A record of a folder that is gone can still be named, to release it.
  assert.equal(await cli("use", "global", "--bot", "night-desk"), 0, stderr());
  assert.equal(config().folders![botFolder("night-desk")], undefined);

  assert.equal(await cli("off", "--global"), 0, stderr());
  assert.equal(await cli("bots"), 0, stderr());
  assert.match(text(), /ToneDial is off, so no bot receives a tone\.\n  tonedial on --global/);
});

test("before setup and without bots, the screen says where it looked and what to run", async () => {
  assert.equal(await cli("bots"), 0, stderr());
  assert.match(text(), /No bots found\.[^]*\.orca\/bots  not found[^]*tonedial init/);
  assert.equal(existsSync(join(home, "state")), false, "listing creates no state");
  orca("scout", { name: "Scout\u001b[31m", agent: "claude" });
  assert.equal(await cli("bots"), 0, stderr());
  assert.match(text(), /Found 1 bot\. ToneDial is not set up yet\./);
  assert.ok(!text().includes("\u001b"), "a bot's name cannot add terminal commands");
  await init();
  rmSync(join(home, ".orca"), { recursive: true });
  assert.equal(await cli("bots"), 0, stderr());
  assert.match(text(), /Shared tone: Caring Brother · no agent connected[^]*tonedial use right-hand --here/);
});

test("show, list, set and doctor name the bot, its connection and the one next command", async () => {
  const folder = orca("scout", { id: "scout", name: "Scout", agent: "claude" });
  orca("quill", { id: "quill", name: "Quill", agent: "codex" });
  await init("claude");
  assert.equal(await cli("use", "ego-sword", "--bot", "scout"), 0);
  assert.equal(await cli("use", "royal-advisor", "--bot", "quill"), 0);

  assert.equal(await cli("show", "--bot", "scout"), 0);
  assert.match(text(), /Scout · on\n {2}.*bots\/scout\n.*Claude Code/);
  assert.equal(await cli("show", "--bot", "quill"), 0);
  assert.match(text(), /tonedial wire codex --bot quill\n/);
  // The shared view counts separate tones; it does not print every folder unless asked.
  assert.equal(await cli("show"), 0);
  assert.ok(!text().includes(folder), text());
  assert.match(text(), /2 bots/);
  assert.equal(await cli("show", "--verbose"), 0);
  assert.ok(text().replaceAll("\n", "").includes(folder), text());

  assert.equal(await cli("list"), 0);
  assert.match(text(), /Scout/);
  assert.equal(await cli("list", "--json"), 0);
  assert.deepEqual(json().presets.find((preset: { slug: string }) => preset.slug === "ego-sword").usedBy, [{ kind: "bot", folder }]);

  assert.equal(await cli("set", "warmth=5", "--bot", "scout"), 0, stderr());
  assert.match(text(), /Scout/);
  assert.match(text(), /tonedial save .*--bot scout/);

  assert.equal(await cli("doctor", "--global"), 0);
  assert.match(text(), /Orca +1 connected, 1 not connected/);
  rmSync(folder, { recursive: true });
  assert.equal(await cli("doctor", "--global", "--json"), 0, "a missing folder is a notice, not a failure");
  assert.ok(json().checks.some((check: { state: string; repair?: string; detail: string }) =>
    check.state === "note" && check.repair === "tonedial bots" && check.detail.includes(folder)), text());
  assert.ok(config().folders?.[folder], "doctor only reports it");
});

test("a list taller than its terminal keeps the chosen row in view and refuses Enter when too small", async () => {
  const stdin = new EventEmitter() as unknown as NodeJS.ReadStream;
  Object.assign(stdin, { isTTY: false, isRaw: false, setRawMode: () => stdin, resume: () => stdin, pause: () => stdin });
  const press = (name: string, extra = {}) => stdin.emit("keypress", "", { name, ...extra });
  const drawn: string[] = [];
  const stdout = new EventEmitter() as unknown as NodeJS.WriteStream;
  Object.assign(stdout, { columns: 80, rows: 24, isTTY: true, write: (s: string) => (drawn.push(s), true) });
  const last = () => drawn.filter((s) => s.includes("\n")).at(-1)!;
  const layout = (_: unknown, selected: number) => ({ head: ["head"], foot: ["foot"],
    body: Array.from({ length: 60 }, (_, item) => ({ item, line: `${item === selected ? ">" : " "} row-${item}` })) });

  const picked = chooseFromList(palette("never", {}, false), catalogue("en").cli, 60, layout, {}, stdin, stdout);
  press("end");
  assert.match(last(), /> row-59\nfoot/);
  assert.ok(last().trimEnd().split("\n").length <= 23);
  press("down");
  assert.match(last(), /^head\n> row-0\n/, "the list wraps around");
  Object.assign(stdout, { rows: 12 });
  stdout.emit("resize");
  assert.match(last(), /60×24/);
  press("return");
  Object.assign(stdout, { rows: 24 });
  stdout.emit("resize");
  press("down");
  press("return");
  assert.equal(await picked, 1, "Enter on the size notice chose nothing");

  const interrupted = chooseFromList(palette("never", {}, false), catalogue("en").cli, 60, layout, {}, stdin, stdout);
  press("c", { ctrl: true });
  await assert.rejects(interrupted, { code: "ABORT_ERR" });
});
