import { spawn, spawnSync } from "node:child_process";
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, realpathSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { onPath } from "../core/paths.ts";
import { compareVersions } from "../core/selfupdate.ts";
import type { Host } from "./official.ts";

const seatbelt = "/usr/bin/sandbox-exec";
const subpath = (path: string) => `(subpath ${JSON.stringify(path)})`;
const literal = (path: string) => `(literal ${JSON.stringify(path)})`;

type Client = { program: string; profile: string };
export type Sandbox = { args: string[]; cwd: string; env: NodeJS.ProcessEnv };

export function requireSandbox(): void {
  if (process.platform !== "darwin" || spawnSync(seatbelt, ["-p", "(version 1)(allow default)", "/usr/bin/true"], {
    env: {}, stdio: "ignore", timeout: 5000,
  }).status !== 0) throw new Error("benchmark_sandbox_unavailable");
}

function inside(root: string, target: string): boolean {
  const path = relative(root, target);
  return path !== "" && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

function nativeProgram(path: string, host: Host): string {
  let program: string;
  const prefix = Buffer.alloc(64);
  try {
    program = realpathSync(resolve(path));
    const file = openSync(program, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
    try {
      if (!fstatSync(file).isFile()) throw new Error("Not a regular executable");
      const bytes = readSync(file, prefix, 0, prefix.length, 0);
      if (host === "claude" && prefix.subarray(0, bytes).toString("utf8")
        .startsWith('echo "Error: claude native binary not installed."')) throw new Error("Missing native binary");
    } finally {
      closeSync(file);
    }
  } catch {
    throw new Error("benchmark_client_missing");
  }
  if (prefix.subarray(0, 2).toString() === "#!") throw new Error("benchmark_client_script_launcher");
  return program;
}

/** Resolve the official npm launcher without running it or allowing its child processes. */
function codexNpmProgram(launcher: string): string {
  try {
    if (process.platform !== "darwin" || !["arm64", "x64"].includes(process.arch)) throw new Error();
    const script = realpathSync(launcher);
    const root = dirname(dirname(script));
    const modules = dirname(dirname(root));
    if (script !== join(root, "bin", "codex.js") || basename(root) !== "codex" ||
      basename(dirname(root)) !== "@openai" || basename(modules) !== "node_modules") throw new Error();
    const metadata = (path: string) => {
      if (realpathSync(path) !== path) throw new Error();
      return JSON.parse(readFileSync(path, "utf8"));
    };
    const main = metadata(join(root, "package.json"));
    const alias = `@openai/codex-darwin-${process.arch}`;
    if (main.name !== "@openai/codex" || typeof main.version !== "string" ||
      !/^\d+\.\d+\.\d+$/.test(main.version) || main.bin?.codex !== "bin/codex.js" ||
      main.optionalDependencies?.[alias] !== `npm:@openai/codex@${main.version}-darwin-${process.arch}`) throw new Error();
    const nested = join(root, "node_modules", alias);
    const packageRoot = lstatSync(nested, { throwIfNoEntry: false }) ? nested : join(modules, alias);
    if (realpathSync(packageRoot) !== packageRoot) throw new Error();
    const platform = metadata(join(packageRoot, "package.json"));
    if (platform.name !== "@openai/codex" || platform.version !== `${main.version}-darwin-${process.arch}` ||
      !Array.isArray(platform.os) || !platform.os.includes("darwin") ||
      !Array.isArray(platform.cpu) || !platform.cpu.includes(process.arch)) throw new Error();
    const triple = process.arch === "arm64" ? "aarch64-apple-darwin" : "x86_64-apple-darwin";
    const executable = join(packageRoot, "vendor", triple, "bin", "codex");
    if (realpathSync(executable) !== executable) throw new Error();
    const file = openSync(executable, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
    try {
      const stat = fstatSync(file);
      const header = Buffer.alloc(8);
      if (!stat.isFile() || !(stat.mode & 0o111) || readSync(file, header, 0, 8, 0) !== 8 ||
        header.readUInt32LE(0) !== 0xfeedfacf ||
        header.readUInt32LE(4) !== (process.arch === "arm64" ? 0x0100000c : 0x01000007)) throw new Error();
    } finally {
      closeSync(file);
    }
    return executable;
  } catch {
    throw new Error("benchmark_client_script_launcher");
  }
}

export function benchmarkClient(host: Host, env: NodeJS.ProcessEnv): Client {
  const path = onPath(host, env);
  if (path === null) throw new Error("benchmark_client_missing");
  let program: string;
  try {
    program = nativeProgram(path, host);
  } catch (error) {
    if (host !== "codex" || !(error instanceof Error) || error.message !== "benchmark_client_script_launcher") throw error;
    program = codexNpmProgram(path);
  }
  const requested = host === "codex" ? env.CODEX_HOME : env.CLAUDE_CONFIG_DIR;
  if (!requested || !isAbsolute(requested)) throw new Error("benchmark_profile_required");
  let profile: string;
  try {
    const metadata = lstatSync(requested);
    profile = realpathSync(requested);
    const systemHome = realpathSync(userInfo().homedir);
    const physicalHome = realpathSync(env.HOME || systemHome);
    const tempRoots = [realpathSync(tmpdir()), realpathSync("/tmp")];
    if (!metadata.isDirectory() || metadata.uid !== process.getuid?.() || (metadata.mode & 0o077) ||
      !tempRoots.some(root => inside(root, profile)) || profile === systemHome || profile === physicalHome ||
      inside(systemHome, profile) || inside(physicalHome, profile)) throw new Error("unsafe profile");
  } catch {
    throw new Error("benchmark_profile_required");
  }
  return { program, profile };
}

export function sandboxPaths(scratch: string) {
  const paths = { scratch, cwd: join(scratch, "project"), home: join(scratch, "home"), temp: join(scratch, "tmp") };
  for (const path of [paths.cwd, paths.home, paths.temp]) mkdirSync(path, { mode: 0o700 });
  return paths;
}

export function nativeSandbox(host: Host, client: Client, paths: ReturnType<typeof sandboxPaths>): Sandbox {
  const { program, profile } = client;
  const env: NodeJS.ProcessEnv = { HOME: paths.home, TMPDIR: paths.temp, LANG: "en_US.UTF-8" };
  if (host === "codex") env.CODEX_HOME = profile;
  else {
    env.CLAUDE_CONFIG_DIR = profile;
    env.CLAUDE_CODE_TMPDIR = paths.temp;
    env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = "1";
  }
  const protectedPaths = new Set([realpathSync(userInfo().homedir), realpathSync(tmpdir()), realpathSync(process.cwd()),
    "/Users", "/private/tmp", "/private/var/folders", "/Volumes"]);
  // Only the explicitly supplied temporary profile and run scratch may receive native writes.
  const policy = ["(version 1)", "(allow default)",
    `(deny file-read-data ${[...protectedPaths].map(subpath).join(" ")})`,
    `(allow file-read-data ${literal(program)} ${subpath(paths.scratch)} ${subpath(profile)})`,
    "(deny file-write*)", `(allow file-write* ${subpath(paths.scratch)} ${subpath(profile)} (literal "/dev/null"))`,
    `(deny file-write* ${subpath(paths.cwd)})`,
    "(deny process-exec)", `(allow process-exec ${literal(program)})`,
  ].join("\n");
  return { args: ["-p", policy, program], cwd: paths.cwd, env };
}

function probe(sandbox: Sandbox, args: string[], timeout = 8000) {
  return spawnSync(seatbelt, [...sandbox.args, ...args], {
    env: sandbox.env, cwd: sandbox.cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    timeout, maxBuffer: 16_384,
  });
}

export function clientVersion(sandbox: Sandbox, host: Host): string {
  const result = probe(sandbox, ["--version"], 30_000);
  const version = result.stdout?.trim() ?? "";
  const match = host === "codex" ? /^codex-cli (\d+\.\d+\.\d+)$/.exec(version) : /^(\d+\.\d+\.\d+) \(Claude Code\)$/.exec(version);
  if (result.status !== 0 || !match || compareVersions(match[1]!, host === "codex" ? "0.170.0" : "2.1.332") < 0) {
    throw new Error("benchmark_client_unsupported");
  }
  return version;
}

export function requireClaudeAuth(sandbox: Sandbox): void {
  const result = probe(sandbox, ["--safe-mode", "auth", "status", "--json"]);
  try {
    const status = JSON.parse(result.stdout) as Record<string, unknown>;
    if (result.status === 0 && status.loggedIn === true && status.apiProvider === "firstParty" &&
      status.authMethod === "claude.ai" && status.apiKeySource === undefined &&
      typeof status.subscriptionType === "string" && ["pro", "max", "team", "enterprise"].includes(status.subscriptionType)) return;
  } catch { /* Incompatible or incomplete status cannot authorize a capture. */ }
  throw new Error("benchmark_claude_auth_unavailable");
}

export function start(sandbox: Sandbox, args: string[]) {
  return spawn(seatbelt, [...sandbox.args, ...args], {
    cwd: sandbox.cwd, env: sandbox.env, detached: true, stdio: "pipe",
  });
}
