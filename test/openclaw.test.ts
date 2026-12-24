// OpenClaw bots: found from its settings without showing any of them, and connected through one
// hook that serves every bot. A stand-in `openclaw` records its arguments; nothing real runs.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { run } from "../src/cli.ts";
import { findBots } from "../src/core/bots.ts";

const SECRET = "sk-do-not-print-this";
const skip = process.platform === "win32";
let home = "";
let out: string[] = [];
let err: string[] = [];
let restore: (() => void)[] = [];

const state = () => join(home, ".openclaw");
const hook = (name = "handler.js") => join(state(), "hooks/tonedial", name);
const secrets = { channels: { telegram: { botToken: SECRET } }, gateway: { auth: { token: SECRET } } };
const settings = (value: object) => writeFileSync(join(state(), "openclaw.json"), JSON.stringify({ ...secrets, ...value }));

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), "tonedial-openclaw-")));
  for (const folder of ["work", "bin", ".openclaw/workspace", ".openclaw/workspace-ledger"]) mkdirSync(join(home, folder), { recursive: true });
  settings({ agents: { entries: { main: { default: true }, ledger: {}, unused: {} } } });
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

/** Behaves like `openclaw config set hooks.internal.entries.tonedial.enabled true|false`, and prints a secret as a real tool might. */
function installOpenclaw(): void {
  writeFileSync(join(home, "bin/openclaw"), `#!${process.execPath}
const { appendFileSync, readFileSync, writeFileSync } = require("node:fs");
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(join(home, "calls"))}, args.join(" ") + "\\n");
console.log(${JSON.stringify(SECRET)}); console.error(${JSON.stringify(SECRET)});
const path = ${JSON.stringify(join(state(), "openclaw.json"))};
const config = JSON.parse(readFileSync(path, "utf8"));
config.hooks = { internal: { ...config.hooks?.internal, entries: { ...config.hooks?.internal?.entries, tonedial: { enabled: JSON.parse(args[3]) } } } };
writeFileSync(path, JSON.stringify(config));
`);
  chmodSync(join(home, "bin/openclaw"), 0o755);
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
const connection = (id: string) => json().bots.find((bot: { id: string }) => bot.id === id).connection.state;
const found = () => findBots(env()).bots.map(({ id, folder, unreadable }) => [id, folder.replace(`${state()}/`, ""), unreadable]);

test("OpenClaw bots come from its settings, and one that never ran is not listed", () => {
  assert.deepEqual(found(), [["openclaw:main", "workspace", false], ["openclaw:ledger", "workspace-ledger", false]]);
  // The older list form, a workspace of its own and a shared parent folder.
  mkdirSync(join(home, "desk/quill"), { recursive: true });
  settings({ agents: { defaults: { workspace: "~/desk" }, list: [{ id: "Scout", workspace: join(home, "work") }, { id: "quill" }, { id: "../escape" }, 7] } });
  assert.deepEqual(found(), [["openclaw:scout", join(home, "work"), false], ["openclaw:quill", join(home, "desk/quill"), false]]);
  settings({ agents: { entries: { Main: {}, main: {} } } });
  assert.deepEqual(found().map(([id]) => id), ["openclaw:main"]);
  settings({});
  assert.deepEqual(found(), [["openclaw:main", "workspace", false]]);
  // JSON5 is valid for OpenClaw; its folders still name the bots.
  writeFileSync(join(state(), "openclaw.json"), `{ token: "${SECRET}", }`);
  assert.deepEqual(found(), [["openclaw:main", "workspace", true], ["openclaw:ledger", "workspace-ledger", true]]);
  assert.deepEqual(findBots({ HOME: join(home, "work") }).bots, []);
});

test("one approval installs one hook for every bot, and nothing ToneDial writes or shows holds a setting", { skip }, async () => {
  installOpenclaw();
  await init();
  assert.equal(await cli("use", "ego-sword", "--bot", "ledger"), 0, stderr());
  assert.equal(await cli("wire", "--bot", "ledger", "--dry-run"), 0, stderr());
  assert.match(text(), /OpenClaw folder/);
  assert.match(text(), /cannot switch this on for one bot/);
  assert.match(text(), /openclaw config set hooks\.internal\.entries\.tonedial\.enabled true/);
  assert.deepEqual([existsSync(hook()), calls()], [false, []]);

  assert.equal(await cli("wire", "openclaw", "--bot", "ledger", "--auto", "--verbose"), 0, stderr());
  assert.match(text(), /OpenClaw: extension switched on, every bot/);
  assert.deepEqual(calls(), ["config set hooks.internal.entries.tonedial.enabled true"]);
  await cli("bots", "--json");
  assert.deepEqual([connection("openclaw:main"), connection("openclaw:ledger")], ["connected", "connected"]);
  for (const command of [["show", "--bot", "ledger"], ["doctor"], ["doctor", "--json"], ["list"]]) await cli(...command);
  for (const entry of readdirSync(join(home, "state"), { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) assert.equal(readFileSync(join(entry.parentPath, entry.name), "utf8").includes(SECRET), false, entry.name);
  }

  assert.equal(await cli("unwire", "--bot", "openclaw:main", "--auto"), 0, stderr());
  assert.deepEqual(calls().slice(1), ["config set hooks.internal.entries.tonedial.enabled false"]);
  assert.equal(existsSync(join(state(), "hooks/tonedial")), false);
  await cli("bots", "--json");
  assert.equal(connection("openclaw:ledger"), "not-connected");
});

test("the hook is not switched on when that would also start or stop another one", { skip }, async () => {
  installOpenclaw();
  await init();
  // Someone who switched every hook off keeps it that way, whether or not one is named.
  for (const entries of [{ "session-memory": { enabled: true } }, {}]) {
    settings({ hooks: { internal: { enabled: false, entries } } });
    assert.equal(await cli("wire", "--bot", "openclaw:main", "--auto"), 0, stderr());
    assert.match(text(), /check them and run it yourself/);
    assert.match(text(), /openclaw hooks enable tonedial/);
  }
  writeFileSync(join(state(), "openclaw.json"), `{ token: "${SECRET}", }`);
  assert.equal(await cli("wire", "--bot", "openclaw:main", "--auto"), 0, stderr());
  assert.match(text(), /check them and run it yourself/);
  // Every hook found is loaded, so the files are enough in both directions.
  settings({ hooks: { internal: { enabled: true } } });
  assert.equal(await cli("wire", "--bot", "openclaw:main", "--auto"), 0, stderr());
  assert.match(text(), /switched on, every bot/);
  assert.equal(await cli("unwire", "--bot", "openclaw:main", "--auto"), 0, stderr());
  assert.deepEqual([calls(), existsSync(hook())], [[], false]);
});

test("a hook someone edited stays as it is", { skip }, async () => {
  installOpenclaw();
  await init();
  assert.equal(await cli("wire", "--bot", "openclaw:main", "--auto"), 0, stderr());
  writeFileSync(hook("HOOK.md"), "mine\n");
  for (const verb of ["wire", "unwire"]) {
    assert.notEqual(await cli(verb, "--bot", "openclaw:main", "--auto"), 0, verb);
    assert.equal(readFileSync(hook("HOOK.md"), "utf8"), "mine\n", verb);
  }
  assert.deepEqual([existsSync(hook()), calls().length], [true, 1]);
});

test("the hook adds each bot's own tone beside the workspace's files", { skip }, async () => {
  installOpenclaw();
  await init();
  await cli("use", "ego-sword", "--bot", "ledger");
  assert.equal(await cli("wire", "--bot", "openclaw:main", "--auto"), 0, stderr());
  const { default: handle } = await import(pathToFileURL(hook()).href) as { default: (event: unknown) => Promise<void> };
  const own = { name: "AGENTS.md", path: "/own/AGENTS.md", content: "own", missing: false };
  const read = async (workspaceDir: string, event = {}) => {
    const context = { workspaceDir, bootstrapFiles: [own] };
    await handle({ type: "agent", action: "bootstrap", context, ...event });
    assert.deepEqual(context.bootstrapFiles[0], own);
    return context.bootstrapFiles.slice(1);
  };
  const [added] = await read(join(state(), "workspace-ledger"));
  assert.deepEqual([added!.name, added!.path, added!.missing], ["AGENTS.md", join(home, "state/TONE.md"), false]);
  assert.match(added!.content, /preset: ego-sword/);
  assert.doesNotMatch((await read(join(state(), "workspace")))[0]!.content, /preset: ego-sword/);
  assert.deepEqual(await read(join(state(), "gone")), []);
  assert.deepEqual(await read(join(state(), "workspace"), { action: "other" }), []);
  for (const context of [undefined, Object.freeze({ workspaceDir: join(state(), "workspace"), bootstrapFiles: [own] })]) {
    await handle({ type: "agent", action: "bootstrap", context });
  }
});
