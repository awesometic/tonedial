import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";

test("folder selection across the installed reader and CLI", async (t) => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "tonedial-folders-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const a = join(home, "a"), b = join(home, "b"), c = join(home, "c");
  const child = join(a, "child"), agents = join(home, "agents"), state = join(home, "state");
  for (const dir of [a, b, c, child, agents]) mkdirSync(dir);
  const env = { HOME: home, TONEDIAL_HOME: state, TONEDIAL_AGENT_HOME: agents, PATH: process.env.PATH, LANG: "en_US.UTF-8" };
  const read = (path: string) => readFileSync(path, "utf8");
  const reader = join(state, "reader.mjs");
  const config = join(state, "config.json");
  function cli(cwd: string, ...args: string[]) {
    const result = spawnSync(process.execPath, [resolve("dist/bin.js"), ...args, "--json"], { cwd, env, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr + result.stdout);
    return JSON.parse(result.stdout);
  }
  function hook(provider: string, cwd: string, project = cwd) {
    const result = spawnSync(process.execPath, [reader, "--provider", provider, "--state", state], {
      cwd: c, env: { ...env, CLAUDE_PROJECT_DIR: project }, input: JSON.stringify({ cwd }), encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, "");
    if (provider === "antigravity") {
      const steps = JSON.parse(result.stdout).injectSteps;
      assert.ok(steps.length <= 1);
      return steps[0]?.ephemeralMessage ?? "";
    }
    return provider === "codex" && result.stdout ? JSON.parse(result.stdout).hookSpecificOutput.additionalContext : result.stdout;
  }
  const files = (dir: string) => readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name)).sort().map(path => [path, read(path)]);
  for (const file of [".claude/settings.json", ".codex/hooks.json"]) {
    mkdirSync(join(agents, file.split("/")[0]!));
    writeFileSync(join(agents, file), '{"foreign":true}');
  }
  cli(c, "init", "--tools", "claude,codex,antigravity", "--global", "--auto", "--lang", "en");
  const pair = (path: string) => read(join(state, "AGENTS.md")) + "\n\n" + read(path);
  const shared = join(state, "TONE.md");
  const providers = ["claude", "codex", "antigravity"];
  await t.test("without assignments the shared pair needs no project information", () => {
    assert.ok(!("folders" in JSON.parse(read(config))));
    const show = cli(c, "show");
    assert.equal(show.schema, 3);
    assert.deepEqual(show.tone, { scope: "global", folder: null });
    assert.deepEqual(show.folders, []);
    for (const provider of providers) assert.equal(hook(provider, ""), pair(shared));
  });
  await t.test("an old reader blocks assignment before any writes", () => {
    const original = read(reader);
    writeFileSync(reader, "// obsolete reader\n");
    const before = files(state);
    const run = spawnSync(process.execPath, [resolve("dist/bin.js"), "use", "ego-sword", "--here", "--json"], { cwd: a, env, encoding: "utf8" });
    assert.notEqual(run.status, 0);
    assert.match(run.stdout + run.stderr, /reader-outdated/);
    assert.deepEqual(files(state), before);
    writeFileSync(reader, original);
  });
  mkdirSync(join(a, ".tonedial"));
  const decoy = join(a, ".tonedial", "TONE.md");
  writeFileSync(decoy, "untrusted");
  const before = [files(agents), files(a), files(b)];
  cli(c, "set", "safeword=SharedOnly", "persona.user_ref=SharedName");
  for (const [dir, preset, word, name] of [[a, "ego-sword", "AlphaOnly", "AlphaName"], [b, "right-hand", "BetaOnly", "BetaName"]] as const) {
    const receipt = cli(dir, "use", preset, "--here");
    assert.deepEqual(receipt.tone, { scope: "folder", folder: dir });
    assert.equal(receipt.project, null);
    cli(dir, "set", "safeword=" + word, "persona.user_ref=" + name);
  }
  const pathA = cli(a, "compile", "--check").path;
  const pathB = cli(b, "compile", "--check").path;
  await t.test("each provider returns exactly one complete pair and ignores repository files", () => {
    assert.match(read(pathA), /AlphaOnly/);
    assert.match(read(pathB), /BetaOnly/);
    assert.doesNotMatch(read(pathA), /BetaOnly|BetaName|SharedOnly|SharedName|right-hand/);
    assert.doesNotMatch(read(pathB), /AlphaOnly|AlphaName|SharedOnly|SharedName|ego-sword/);
    for (const provider of providers) {
      assert.equal(hook(provider, a), pair(pathA));
      assert.equal(hook(provider, b), pair(pathB));
      assert.equal(hook(provider, c), pair(shared));
    }
    assert.equal(hook("claude", b, a), pair(pathA));
    assert.equal(hook("codex", b, a), pair(pathB));
    assert.equal(hook("antigravity", ""), pair(shared));
  });
  await t.test("nearest physical ancestor wins and removing a child restores inheritance", () => {
    const alias = join(home, "alias");
    symlinkSync(child, alias);
    assert.equal(hook("codex", alias), pair(pathA));
    cli(child, "use", "right-hand", "--here");
    assert.equal(hook("codex", alias), pair(cli(child, "compile", "--check").path));
    cli(child, "use", "global", "--here");
    assert.equal(hook("codex", child), pair(pathA));
    const denied = spawnSync(process.execPath, [resolve("dist/bin.js"), "use", "ego-sword", "--here", "--json"], { cwd: home, env, encoding: "utf8" });
    assert.notEqual(denied.status, 0);
    assert.match(denied.stdout + denied.stderr, /home-directory/);
  });
  await t.test("local mutations preserve sibling and shared bytes and both switches gate delivery", () => {
    const untouched = [read(pathB), read(shared)];
    cli(a, "set", "warmth=4");
    cli(a, "off");
    cli(a, "save", "Local Copy");
    assert.deepEqual([read(pathB), read(shared)], untouched);
    for (const provider of providers) {
      assert.equal(hook(provider, a), "");
      assert.equal(hook(provider, b), pair(pathB));
      assert.equal(hook(provider, c), pair(shared));
    }
    cli(a, "on");
    const local = [read(pathA), read(pathB)];
    cli(a, "off", "--global");
    for (const provider of providers) {
      for (const dir of [a, b, c]) assert.equal(hook(provider, dir), "");
    }
    cli(child, "use", "ego-sword", "--here");
    assert.equal(cli(child, "show").enabled, false);
    assert.equal(hook("claude", child), "");
    cli(b, "on", "--global");
    assert.equal(cli(child, "show").enabled, true);
    assert.equal(hook("claude", child), pair(cli(child, "compile", "--check").path));
    cli(child, "use", "global", "--here");
    cli(a, "set", "warmth=2", "--global");
    assert.deepEqual([read(pathA), read(pathB)], local);
  });
  await t.test("--project assigns only the named folder and never exports or consumes a local copy", () => {
    const untouched = [read(shared), read(pathA), read(pathB)];
    const target = join(home, "another project");
    mkdirSync(target);
    const receipt = cli(a, "use", "royal-advisor", "--project", target);
    assert.deepEqual(receipt.tone, { scope: "folder", folder: target });
    assert.equal(receipt.project, null);
    assert.deepEqual(readdirSync(target), []);
    assert.equal(cli(target, "show").preset, "royal-advisor");
    const artifact = cli(c, "compile", "--project", target, "--check").path;
    assert.equal(artifact, cli(target, "compile", "--here", "--check").path);
    assert.equal(hook("codex", target), pair(artifact));
    mkdirSync(join(target, ".tonedial"));
    const copy = join(target, ".tonedial", "TONE.md");
    writeFileSync(copy, "old export");
    cli(a, "use", "ego-sword", "--project", target);
    assert.equal(read(copy), "old export");
    assert.equal(hook("claude", target), pair(artifact));
    cli(a, "use", "global", "--project", target);
    assert.equal(read(copy), "old export");
    assert.equal(hook("codex", target), pair(shared));
    cli(target, "use", "ego-sword", "--here");
    const moved = join(home, "moved");
    renameSync(target, moved);
    assert.equal(hook("codex", moved), pair(shared));
    const list = () => cli(c, "show").folders.find((entry: { folder: string }) => entry.folder === target);
    assert.equal(list().exists, false);
    cli(b, "use", "global", "--project", target);
    assert.equal(list(), undefined);
    assert.ok(!readdirSync(home).includes("another project"));
    assert.equal(read(join(moved, ".tonedial", "TONE.md")), "old export");
    assert.deepEqual([read(shared), read(pathA), read(pathB)], untouched);
  });
  cli(a, "use", "global", "--here");
  cli(b, "use", "global", "--here");
  assert.deepEqual([files(agents), files(a), files(b)], before);
  assert.ok(!("folders" in JSON.parse(read(config))));
});

test("released folder directories alone do not block shared delivery or repair of a lost config", (t) => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "tonedial-released-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const project = join(home, "project"), agents = join(home, "agents"), state = join(home, "state");
  for (const dir of [project, agents]) mkdirSync(dir);
  const env = { HOME: home, TONEDIAL_HOME: state, TONEDIAL_AGENT_HOME: agents, PATH: process.env.PATH, LANG: "en_US.UTF-8" };
  const config = join(state, "config.json");
  const run = (...args: string[]) => spawnSync(process.execPath, [resolve("dist/bin.js"), ...args, "--json"], { cwd: project, env, encoding: "utf8" });
  const cli = (...args: string[]) => {
    const result = run(...args);
    assert.equal(result.status, 0, result.stderr + result.stdout);
    return JSON.parse(result.stdout);
  };
  const hook = () => spawnSync(process.execPath, [join(state, "reader.mjs"), "--provider", "claude", "--state", state],
    { cwd: project, env: { ...env, CLAUDE_PROJECT_DIR: project }, encoding: "utf8" });
  cli("init", "--tools", "claude", "--global", "--auto", "--lang", "en");
  const pair = () => readFileSync(join(state, "AGENTS.md"), "utf8") + "\n\n" + readFileSync(join(state, "TONE.md"), "utf8");
  cli("use", "terse-operator", "--here");
  cli("use", "global", "--here");
  assert.ok(!("folders" in JSON.parse(readFileSync(config, "utf8"))));
  const [leftover] = readdirSync(join(state, "folders"));
  assert.deepEqual(readdirSync(join(state, "folders", leftover!)), []);

  for (const damage of [() => rmSync(config), () => writeFileSync(config, "{")]) {
    damage();
    const result = hook();
    assert.equal(result.stderr, "");
    assert.equal(result.stdout, pair());
  }
  cli("doctor", "--fix", "--global", "--from-preset", "caring-brother", "--auto");
  assert.equal(JSON.parse(readFileSync(config, "utf8")).preset, "caring-brother");
  assert.equal(hook().stdout, pair());

  // Anything else in folder storage may be a tone whose config was lost, so both still refuse.
  writeFileSync(join(state, "folders", leftover!, "TONE.md"), "# Folder tone\n");
  writeFileSync(config, "{");
  const refused = hook();
  assert.equal(refused.stdout, "");
  assert.match(refused.stderr, /tonedial-reader:config/);
  assert.notEqual(run("doctor", "--fix", "--global", "--from-preset", "caring-brother", "--auto").status, 0);
  assert.equal(readFileSync(config, "utf8"), "{");
  // A link is never followed, even to empty directories.
  const outside = join(home, "outside", leftover!);
  mkdirSync(outside, { recursive: true });
  rmSync(join(state, "folders"), { recursive: true });
  symlinkSync(dirname(outside), join(state, "folders"));
  assert.match(hook().stderr, /tonedial-reader:config/);
  assert.notEqual(run("doctor", "--fix", "--global", "--from-preset", "caring-brother", "--auto").status, 0);
  assert.equal(readFileSync(config, "utf8"), "{");
});
