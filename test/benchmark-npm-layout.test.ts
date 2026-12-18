import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { benchmarkClient, clientVersion, nativeSandbox, sandboxPaths } from "../src/benchmark/sandbox.ts";

const supported = ["arm64", "x64"].includes(process.arch);

function fixture(t: TestContext, hoisted = false) {
  const actualPlatform = process.platform;
  Object.defineProperty(process, "platform", { value: "darwin" });
  t.after(() => Object.defineProperty(process, "platform", { value: actualPlatform }));
  const root = realpathSync(mkdtempSync(join(tmpdir(), "tonedial-npm-layout-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const modules = join(root, "node_modules");
  const main = join(modules, "@openai", "codex");
  const platform = join(hoisted ? modules : join(main, "node_modules"), "@openai", `codex-darwin-${process.arch}`);
  const triple = process.arch === "arm64" ? "aarch64-apple-darwin" : "x86_64-apple-darwin";
  const executable = join(platform, "vendor", triple, "bin", "codex");
  const bin = join(root, "bin");
  const home = join(root, "home");
  const profile = join(root, "profile");
  for (const path of [join(main, "bin"), join(platform, "vendor", triple, "bin"), bin, home, profile]) {
    mkdirSync(path, { recursive: true, mode: 0o700 });
  }
  const version = "0.179.0";
  const alias = `@openai/codex-darwin-${process.arch}`;
  const mainMetadata = { name: "@openai/codex", version, bin: { codex: "bin/codex.js" },
    optionalDependencies: { [alias]: `npm:@openai/codex@${version}-darwin-${process.arch}` } };
  const platformMetadata = { name: "@openai/codex", version: `${version}-darwin-${process.arch}`,
    os: ["darwin"], cpu: [process.arch] };
  const header = Buffer.alloc(8);
  header.writeUInt32LE(0xfeedfacf, 0);
  header.writeUInt32LE(process.arch === "arm64" ? 0x0100000c : 0x01000007, 4);
  writeFileSync(join(main, "package.json"), JSON.stringify(mainMetadata));
  writeFileSync(join(platform, "package.json"), JSON.stringify(platformMetadata));
  writeFileSync(join(main, "bin", "codex.js"), "#!/usr/bin/env node\nthrow Error('must not run');\n", { mode: 0o755 });
  writeFileSync(executable, header, { mode: 0o755 });
  symlinkSync(join(main, "bin", "codex.js"), join(bin, "codex"));
  const env = { PATH: bin, HOME: home, CODEX_HOME: profile };
  return { root, main, platform, executable, bin, env, mainMetadata, platformMetadata };
}

for (const hoisted of [false, true]) {
  test(`official ${hoisted ? "hoisted" : "nested"} npm layout selects only the native executable`, { skip: !supported }, t => {
    const { root, executable, env } = fixture(t, hoisted);
    const client = benchmarkClient("codex", env);
    assert.equal(client.program, executable);
    const scratch = join(root, "scratch");
    mkdirSync(scratch);
    const sandbox = nativeSandbox("codex", client, sandboxPaths(scratch));
    assert.equal(sandbox.args.at(-1), executable);
    assert.match(sandbox.args[1]!, /\(deny process-exec\)/);
    assert.ok(sandbox.args[1]!.includes(`(allow process-exec (literal ${JSON.stringify(executable)}))`));
  });
}

test("npm layout rejects escaped binaries and invalid executable or package metadata", { skip: !supported }, async t => {
  for (const scenario of ["escape", "package-escape", "script", "mach-o", "architecture", "not-executable", "main-name", "main-bin", "main-alias", "main-version", "platform-name", "platform-version", "platform-cpu"] as const) {
    await t.test(scenario, t => {
      const f = fixture(t);
      if (scenario === "escape") {
        rmSync(f.executable);
        const outside = join(f.root, "outside");
        writeFileSync(outside, "not a binary", { mode: 0o755 });
        symlinkSync(outside, f.executable);
      } else if (scenario === "package-escape") {
        const outside = join(f.root, "outside");
        renameSync(f.platform, outside);
        symlinkSync(outside, f.platform);
      } else if (scenario === "script") writeFileSync(f.executable, "#!/bin/sh\n");
      else if (scenario === "mach-o") writeFileSync(f.executable, Buffer.alloc(8));
      else if (scenario === "architecture") {
        const header = Buffer.alloc(8);
        header.writeUInt32LE(0xfeedfacf, 0);
        header.writeUInt32LE(process.arch === "arm64" ? 0x01000007 : 0x0100000c, 4);
        writeFileSync(f.executable, header);
      } else if (scenario === "not-executable") chmodSync(f.executable, 0o600);
      else if (scenario.startsWith("main-")) {
        if (scenario === "main-version") f.mainMetadata.version = "0.178.0";
        else if (scenario === "main-name") f.mainMetadata.name = "different";
        else if (scenario === "main-bin") f.mainMetadata.bin.codex = "bin/other.js";
        else f.mainMetadata.optionalDependencies[`@openai/codex-darwin-${process.arch}`] = "wrong";
        writeFileSync(join(f.main, "package.json"), JSON.stringify(f.mainMetadata));
      } else {
        if (scenario === "platform-version") f.platformMetadata.version = "0.178.0";
        else if (scenario === "platform-name") f.platformMetadata.name = "different";
        else f.platformMetadata.cpu = [process.arch === "arm64" ? "x64" : "arm64"];
        writeFileSync(join(f.platform, "package.json"), JSON.stringify(f.platformMetadata));
      }
      assert.throws(() => benchmarkClient("codex", f.env), /benchmark_client_script_launcher/);
    });
  }
});

test("Claude npm placeholder reports the missing native binary before profile checks", { skip: !supported }, t => {
  const f = fixture(t);
  const placeholder = join(f.root, "claude.exe");
  writeFileSync(placeholder, 'echo "Error: claude native binary not installed." >&2\n', { mode: 0o755 });
  symlinkSync(placeholder, join(f.bin, "claude"));
  assert.throws(() => benchmarkClient("claude", { PATH: f.bin }), /benchmark_client_missing/);
  writeFileSync(placeholder, "native fixture");
  assert.equal(benchmarkClient("claude", { ...f.env, CLAUDE_CONFIG_DIR: f.env.CODEX_HOME }).program, placeholder);
});

test("version probe allows a slow cold start and remains bounded", t => {
  let timeout = 0;
  t.mock.method(childProcess, "spawnSync", (_command: string, _args: readonly string[], options?: { timeout?: number }) => {
    timeout = options?.timeout ?? 0;
    return { status: timeout >= 9000 ? 0 : null, stdout: "codex-cli 0.179.0\n" } as never;
  });
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  assert.equal(clientVersion({ args: [], cwd: "/", env: {} }, "codex"), "codex-cli 0.179.0");
  assert.equal(timeout, 30_000);
});

test("native installs remain accepted and unrelated scripts remain refused", { skip: !supported }, t => {
  const f = fixture(t);
  rmSync(join(f.bin, "codex"));
  writeFileSync(join(f.bin, "codex"), "native fixture", { mode: 0o755 });
  assert.equal(benchmarkClient("codex", f.env).program, join(f.bin, "codex"));
  writeFileSync(join(f.bin, "codex"), "#!/bin/sh\n");
  assert.throws(() => benchmarkClient("codex", f.env), /benchmark_client_script_launcher/);
});
