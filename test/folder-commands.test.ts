// Folder tones through the CLI: scope selection, writes confined to the selected tone,
// refusals that write nothing, and the settings records that keep them recoverable.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { run } from "../src/cli.ts";
import { catalogue } from "../src/core/i18n.ts";
import { defaultConfig, parseConfig, recoverSettings, serializeConfig } from "../src/core/config.ts";
import { folderArtifactPath, readerPath, resolvePaths } from "../src/core/paths.ts";
import { toFolderTone } from "../src/core/folders.ts";

const EN = catalogue("en").cli;

let home = "";
let out: string[] = [];
let err: string[] = [];
let restore: (() => void)[] = [];

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), "tonedial-folders-")));
  for (const dir of ["a/sub", "b", "c"]) mkdirSync(join(home, dir), { recursive: true });
  out = [];
  err = [];
  const o = process.stdout.write.bind(process.stdout);
  const e = process.stderr.write.bind(process.stderr);
  // Only CLI strings: Node 22's test child reports through this stream as binary chunks.
  process.stdout.write = ((s: string | Uint8Array) => typeof s === "string" ? (out.push(s), true) : o(s)) as typeof process.stdout.write;
  process.stderr.write = ((s: string | Uint8Array) => typeof s === "string" ? (err.push(s), true) : e(s)) as typeof process.stderr.write;
  restore = [() => { process.stdout.write = o; }, () => { process.stderr.write = e; }];
});

afterEach(() => {
  for (const r of restore) r();
  rmSync(home, { recursive: true, force: true });
});

const env = (extra: Record<string, string> = {}) => ({ HOME: home, TONEDIAL_HOME: join(home, "state"), PATH: "", ...extra });
const paths = () => resolvePaths(env());
const at = (dir: string) => join(home, dir);
async function cli(dir: string, ...args: string[]): Promise<number> {
  out = [];
  err = [];
  return run(args, env(), at(dir), false, false);
}
const json = () => JSON.parse(out.join(""));
const stderr = () => err.join("");
const bytes = (path: string) => readFileSync(path, "utf8");
const config = () => parseConfig(bytes(paths().config));
const artifact = (dir: string) => folderArtifactPath(paths().root, at(dir));
const sha = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");
/** Every state file and its bytes, so a refusal can be shown to have written nothing. */
const stateFiles = () => readdirSync(paths().root, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)).sort()
  .map((file) => [file, readFileSync(file, "utf8")]);

async function init(): Promise<void> {
  assert.equal(await cli(".", "init", "--global", "--tools", "none", "--auto", "--lang", "en"), 0, stderr());
}

test("use --here gives a folder its own tone and leaves the shared tone byte for byte", async () => {
  await init();
  const sharedTone = bytes(paths().tone);
  const sharedPreset = config().preset;
  assert.equal(await cli("a", "use", "ego-sword", "--here", "--json"), 0, stderr());
  assert.deepEqual(json().tone, { scope: "folder", folder: at("a") });
  assert.equal(json().project, null);
  assert.equal(bytes(paths().tone), sharedTone);
  assert.equal(config().preset, sharedPreset);
  const entry = config().folders![at("a")]!;
  assert.equal(entry.preset, "ego-sword");
  assert.equal(entry.sha256, sha(artifact("a")), "the entry records the artifact's exact bytes");
  assert.deepEqual(readdirSync(at("a")), ["sub"], "nothing is written into the folder");

  // Without a scope flag, a subfolder acts on the nearest folder tone.
  assert.equal(await cli("a/sub", "set", "warmth=4", "--json"), 0, stderr());
  assert.deepEqual(json().tone, { scope: "folder", folder: at("a") });
  assert.equal(config().folders![at("a")]!.axes.warmth, 4);
  assert.equal(config().folders![at("a")]!.sha256, sha(artifact("a")));
  assert.equal(bytes(paths().tone), sharedTone, "a folder edit never reaches the shared tone");
});

test("--global from inside a folder changes only the shared tone and says the folder keeps its own", async () => {
  await init();
  assert.equal(await cli("a", "use", "ego-sword", "--here"), 0, stderr());
  const folderTone = bytes(artifact("a"));
  const entry = config().folders![at("a")];
  assert.equal(await cli("a", "set", "warmth=2", "--global"), 0, stderr());
  assert.match(out.join(""), new RegExp(EN.folder.shared));
  assert.match(out.join(""), new RegExp(EN.folder.sharedKept));
  assert.equal(config().axes.warmth, 2);
  assert.equal(bytes(artifact("a")), folderTone);
  assert.deepEqual(config().folders![at("a")], entry);
});

test("a folder without its own tone is refused before anything is written", async () => {
  await init();
  const before = stateFiles();
  for (const args of [["set", "warmth=4", "--here"], ["off", "--here"], ["save", "Mine", "--here"], ["get", "--project", "../b"]]) {
    assert.equal(await cli("c", ...args, "--json"), 1, args.join(" "));
    assert.equal(json().reason, "folder-tone-missing", args.join(" "));
  }
  assert.deepEqual(json().commands, ['tonedial use <slug> --project "../b"']);
  assert.equal(await cli(".", "use", "ego-sword", "--here", "--json"), 1);
  assert.equal(json().reason, "home-directory");
  assert.deepEqual(json().commands, ["tonedial use ego-sword --global"]);
  assert.equal(await cli("c", "use", "ego-sword", "--project", "../gone", "--json"), 1);
  assert.equal(json().error, EN.folder.missingFolder(at("gone")));
  assert.deepEqual(stateFiles(), before);
});

test("an outdated or missing installed reader stops a folder assignment with nothing written", async () => {
  await init();
  writeFileSync(readerPath(paths().root), "// reader from an earlier release\n");
  const before = stateFiles();
  assert.equal(await cli("a", "use", "ego-sword", "--here", "--json"), 1);
  assert.equal(json().reason, "reader-outdated");
  assert.deepEqual(json().commands, ["tonedial doctor --fix --global"]);
  assert.deepEqual(stateFiles(), before);

  // Once a reader is recorded as installed, its absence is not state-only setup.
  rmSync(readerPath(paths().root));
  const recorded = config();
  recorded.managedSeeds.reader = { path: readerPath(paths().root), type: "file", version: 1, sha256: "0".repeat(64) };
  writeFileSync(paths().config, serializeConfig(recorded));
  assert.equal(await cli("a", "create", "Mine", "--here", "--auto", "--json"), 1);
  assert.equal(json().reason, "reader-outdated");
  assert.equal(existsSync(join(paths().root, "folders")), false);
});

test("folder and shared switches pause independently, and delivery needs both", async () => {
  await init();
  assert.equal(await cli("a", "use", "ego-sword", "--here"), 0, stderr());
  const sharedTone = bytes(paths().tone);
  assert.equal(await cli("a", "off", "--json"), 0, stderr());
  assert.equal(json().enabled, false);
  assert.equal(bytes(paths().tone), sharedTone, "pausing a folder leaves the shared tone on");
  assert.equal(await cli("a", "on"), 0, stderr());
  assert.equal(await cli("a", "off", "--global"), 0, stderr());
  assert.equal(await cli("a", "on", "--json"), 0, stderr());
  assert.equal(json().enabled, false, "a folder cannot stand in for the shared switch");
  assert.equal(await cli("a", "on"), 0, stderr());
  assert.match(out.join(""), new RegExp(EN.folder.onButSharedOff));
  assert.match(out.join(""), /tonedial on --global/);

  // A first assignment under a paused shared switch is not born paused.
  assert.equal(await cli("b", "use", "royal-advisor", "--here"), 0, stderr());
  assert.equal(config().folders![at("b")]!.enabled, true);
});

test("use global releases a folder tone, including one whose folder was deleted", async () => {
  await init();
  assert.equal(await cli("a", "use", "ego-sword", "--here"), 0, stderr());
  assert.equal(await cli("a/sub", "use", "royal-advisor", "--here"), 0, stderr());
  assert.equal(await cli("a/sub", "use", "global", "--here", "--json"), 0, stderr());
  assert.equal(json().released, true);
  assert.equal(json().parent, at("a"));
  assert.equal(existsSync(artifact("a/sub")), false);

  assert.equal(await cli("b", "use", "royal-advisor", "--here"), 0, stderr());
  rmSync(at("b"), { recursive: true });
  assert.equal(await cli("c", "show", "--json"), 0, stderr());
  assert.deepEqual(json().folders.map((folder: { folder: string; exists: boolean }) => [folder.folder, folder.exists]),
    [[at("a"), true], [at("b"), false]]);
  assert.equal(await cli("c", "use", "global", "--project", "../b", "--json"), 0, stderr());
  assert.equal(json().released, true);
  assert.deepEqual(Object.keys(config().folders!), [at("a")]);
  assert.equal(existsSync(artifact("b")), false);
});

test("raw settings edits cannot change folder tones but keep them through other edits", async () => {
  await init();
  assert.equal(await cli("a", "use", "ego-sword", "--here"), 0, stderr());
  const script = join(home, "editor.sh");
  const edit = async (replacement: string) => {
    writeFileSync(join(home, "replacement"), replacement);
    writeFileSync(script, `#!/bin/sh\ncat "${join(home, "replacement")}" > "$1"\n`);
    out = [];
    err = [];
    return run(["edit"], env({ EDITOR: `/bin/sh ${script}` }), at("c"), false, false);
  };
  const original = bytes(paths().config);
  const raw = JSON.parse(original);
  assert.equal(await edit(`${JSON.stringify({ ...raw, folders: undefined }, null, 2)}\n`), 1);
  assert.ok(stderr().replace(/\s+/g, " ").includes(EN.config.foldersLocked.replace(/\s+/g, " ")), stderr());
  raw.folders[at("a")].axes.warmth = 5;
  assert.equal(await edit(`${JSON.stringify(raw, null, 2)}\n`), 1);
  assert.equal(bytes(paths().config), original);

  const unrelated = JSON.parse(original);
  unrelated.safeword = "plain please";
  assert.equal(await edit(`${JSON.stringify(unrelated, null, 2)}\n`), 0, stderr());
  assert.deepEqual(config().folders, parseConfig(original).folders);
});

test("new presets cannot be named global, and saving in a folder records that folder's tone", async () => {
  await init();
  assert.equal(await cli("a", "use", "ego-sword", "--here"), 0, stderr());
  assert.equal(await cli("a", "save", "global", "--json"), 1);
  assert.equal(json().error, EN.folder.reservedSlug);
  const shared = bytes(paths().config).replace(/"folders"[\s\S]*?\n  },\n/, "");
  assert.equal(await cli("a", "save", "Sword Mine", "--json"), 0, stderr());
  const saved = JSON.parse(readFileSync(join(paths().presets, "custom", "sword-mine.json"), "utf8"));
  assert.equal(saved.settings.persona.address.user_ref, "rookie");
  assert.equal(config().folders![at("a")]!.preset, "sword-mine");
  assert.equal(bytes(paths().config).replace(/"folders"[\s\S]*?\n  },\n/, ""), shared, "the shared tone is unchanged");
});

test("settings without folder tones keep their released bytes, and recovery keeps valid folders", () => {
  assert.doesNotMatch(serializeConfig(defaultConfig()), /folders/);
  const folder = join(tmpdir(), "kept");
  const raw = JSON.parse(serializeConfig({ ...defaultConfig(), folders: { [folder]: toFolderTone(defaultConfig()) } }));
  raw.folders[join(tmpdir(), "damaged")] = { enabled: "yes" };
  raw.axes = "damaged";
  const recovered = recoverSettings(JSON.stringify(raw))!;
  assert.deepEqual(Object.keys(recovered.config.folders!), [folder]);
  assert.ok(recovered.invalid.includes("folders"));
  assert.ok(!recovered.invalid.some((field) => field.includes(tmpdir())), "recovery names fields, never folder paths");
});

test("follow-up commands keep the scope that selected another folder's tone", async () => {
  await init();
  assert.equal(await cli("c", "use", "ego-sword", "--project", "../b"), 0, stderr());
  assert.match(out.join(""), /tonedial set "safeword=plain answer please" --project "\.\.\/b"/);
  assert.doesNotMatch(out.join(""), new RegExp(EN.preset.saveFirst), "a new folder tone replaced no unsaved edits");
  assert.equal(await cli("c", "set", "warmth=4", "--project", "../b"), 0, stderr());
  assert.equal(await cli("c", "show", "--project", "../b"), 0, stderr());
  assert.match(out.join(""), /tonedial save "My Tone" --project "\.\.\/b"/);
});

test("a folder typed in another case on a case-insensitive volume is the same folder tone", async (t) => {
  mkdirSync(at("Proj"));
  if (!existsSync(at("PROJ"))) return t.skip("case-sensitive volume");
  await init();
  assert.equal(await cli("c", "use", "ego-sword", "--project", "../proj", "--json"), 0, stderr());
  assert.deepEqual(json().tone, { scope: "folder", folder: at("Proj") });
  assert.deepEqual(Object.keys(config().folders!), [at("Proj")]);
  assert.equal(await cli("Proj", "get", "warmth", "--here", "--json"), 0, stderr());
  assert.deepEqual(json().tone, { scope: "folder", folder: at("Proj") });
});

test("an imported preset cannot take the global name unless it replaces an existing one", async () => {
  await init();
  const file = join(home, "global.json");
  writeFileSync(file, `${JSON.stringify({ schema: 1, slug: "global", displayName: "Global", values: { warmth: 4 } })}\n`);
  assert.equal(await cli("c", "import", file, "--json"), 1);
  assert.equal(json().error, EN.folder.reservedSlug);
  assert.equal(existsSync(join(paths().presets, "custom", "global.json")), false);
});
