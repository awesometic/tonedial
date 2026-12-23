// Update through the installation owner and report application-state work separately.

import type { CommandResult, Ctx } from "../cli.ts";
import { VERSION } from "../cli.ts";
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from "node:fs";
import { TextDecoder } from "node:util";

import { ConfigError, parseConfig, type Config } from "../core/config.ts";
import { AGENT_TOOLS, UPDATE_COMMAND, connectionScopeFlag, installShape, resolveAgentPaths, shellQuote } from "../core/paths.ts";
import { REGISTRY, compareVersions, downloadRelease, haveTar, inspectNpmInstall, installRelease, installedVersion, knownSameRelease, latestRelease, npmLatest, rememberSameRelease, updateNpmInstall, type LatestVersion } from "../core/selfupdate.ts";
import { confirm } from "../ui/prompt.ts";
import { SEED_VERSION, inspectSeeds, recordedSeedSelection } from "../core/seeds.ts";
import { humanText, nextStep, receiptLines } from "../ui/format.ts";
import { urlIdentity } from "../core/net.ts";
import { cells } from "../ui/width.ts";

/** A damaged state file must not disable package guidance or reveal its parser excerpt. */
function updateConfig(ctx: Ctx): { config: Config | null; issue: keyof Ctx["t"]["update"]["stateIssue"] | null } {
  let descriptor: number | undefined;
  try {
    const root = lstatSync(ctx.paths.root, { throwIfNoEntry: false });
    if (!root) return { config: null, issue: "missing" };
    if (!root.isDirectory() || root.isSymbolicLink()) return { config: null, issue: "unsafe" };
    const named = lstatSync(ctx.paths.config, { throwIfNoEntry: false });
    if (!named) return { config: null, issue: "missing" };
    if (!named.isFile() || named.isSymbolicLink() || named.size > 1024 * 1024) {
      return { config: null, issue: "unsafe" };
    }
    descriptor = openSync(ctx.paths.config, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0));
    const opened = fstatSync(descriptor);
    if (!opened.isFile() || opened.dev !== named.dev || opened.ino !== named.ino || opened.mode !== named.mode || opened.size !== named.size ||
        opened.mtimeMs !== named.mtimeMs || opened.ctimeMs !== named.ctimeMs) return { config: null, issue: "changed" };
    const buffer = Buffer.alloc(1024 * 1024 + 1);
    let count = 0;
    while (count < buffer.length) {
      const read = readSync(descriptor, buffer, count, buffer.length - count, null);
      if (read === 0) break;
      count += read;
    }
    const bytes = buffer.subarray(0, count);
    const after = fstatSync(descriptor);
    const current = lstatSync(ctx.paths.config, { throwIfNoEntry: false });
    const currentRoot = lstatSync(ctx.paths.root, { throwIfNoEntry: false });
    if (bytes.length > 1024 * 1024 || !current?.isFile() || current.dev !== opened.dev || current.ino !== opened.ino || current.mode !== opened.mode ||
        current.size !== opened.size || current.mtimeMs !== opened.mtimeMs || current.ctimeMs !== opened.ctimeMs ||
        !currentRoot?.isDirectory() || currentRoot.isSymbolicLink() || currentRoot.dev !== root.dev || currentRoot.ino !== root.ino ||
        after.mode !== opened.mode || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs || after.ctimeMs !== opened.ctimeMs) return { config: null, issue: "changed" };
    return { config: parseConfig(new TextDecoder("utf-8", { fatal: true }).decode(bytes), ctx.t), issue: null };
  } catch (cause) {
    if (cause instanceof ConfigError || (cause instanceof TypeError && (cause as NodeJS.ErrnoException).code === "ERR_ENCODING_INVALID_ENCODED_DATA")) {
      return { config: null, issue: "invalid" };
    }
    if ((cause as NodeJS.ErrnoException).code) return { config: null, issue: "unreadable" };
    throw cause;
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

export async function runUpdate(ctx: Ctx): Promise<CommandResult> {
  const shape = installShape(ctx.paths, undefined, ctx.env);
  // `UPDATE_COMMAND` for every shape now, including curl — that is `tonedial update`, the
  // command being run. Handing back a `curl … | sh` line pointed a user at a second route to
  // the same release, which is the "two channels serving one version" this deliberately avoids.
  const command = UPDATE_COMMAND[shape];
  const registry = ctx.env.TONEDIAL_REGISTRY?.trim() || REGISTRY;

  const { config, issue } = updateConfig(ctx);
  // Content, not version. A `seedVersion` that matches proves only that some `init` stamped it;
  // comparing the files is what tells a user whether their home holds this package's anchors.
  let stale: ReturnType<typeof inspectSeeds> | null = null;
  let stateIssue = issue;
  if (config && config.seedVersion !== 0) {
    try {
      const selection = recordedSeedSelection(config, AGENT_TOOLS);
      stale = inspectSeeds(ctx.paths, config.managedSeeds, selection).filter((entry) => entry.state !== "current");
    } catch (cause) {
      if (!(cause instanceof ConfigError) && !(cause as NodeJS.ErrnoException).code) throw cause;
      stateIssue = "unreadable";
    }
  }

  const lines: string[] = [];
  const preview = () => {
    if (!ctx.asJson) {
      process.stdout.write(`${lines.join("\n")}\n`);
      lines.length = 0;
    }
  };
  // Whether there is anything to update, then the installed and latest versions with their dates.
  // The running version leads only when no latest version could be read to sit beside it.
  const versionLines = (latest: LatestVersion | null): string[] => {
    if (latest === null) return [`  ${ctx.ui.bold(ctx.t.update.running(VERSION))}`, `  ${ctx.ui.warn(ctx.t.update.checkUnavailable)}`];
    const labels = [ctx.t.update.installedLabel, ctx.t.update.latestLabel];
    const width = Math.max(...labels.map(cells));
    const row = (label: string, version: string, date: string | null) =>
      `  ${label}${" ".repeat(width - cells(label))}  ${version}${date === null ? "" : ` · ${ctx.t.update.released(date.slice(0, 10))}`}`;
    const order = compareVersions(latest.version, VERSION);
    const status = order === 0 ? ctx.t.update.upToDate : order > 0 ? ctx.t.update.available(VERSION, latest.version) : ctx.t.update.newer;
    const style = order === 0 ? ctx.ui.success : order > 0 ? ctx.ui.accent : (text: string) => text;
    return [...receiptLines(status, ctx.ui.width - 2).map(line => `  ${style(line)}`),
      row(labels[0]!, VERSION, latest.installedPublishedAt), row(labels[1]!, latest.version, latest.publishedAt)];
  };
  let latest: LatestVersion | null;
  let replaced: string | null = null;
  // Until a package update reports another, the running copy is the installed one.
  let installed = VERSION;
  let outcome: "updated" | "unchanged" | "dry-run" | "approval-required" | "declined";
  const warnings: string[] = [];
  if (shape !== "curl") {
    // npm answers with the user's own registry configuration; a failed check keeps the update path.
    latest = npmLatest(ctx.env, VERSION);
    lines.push(...versionLines(latest));
    if (latest !== null && compareVersions(latest.version, VERSION) <= 0) {
      outcome = "unchanged";
      if (ctx.flags.dryRun) lines.push("", `  ${ctx.t.wiring.dryRun}`);
    } else if (ctx.flags.dryRun) {
      // The command that applies the update comes last, after the line saying nothing was written.
      outcome = "dry-run";
      lines.push("", `  ${ctx.t.wiring.dryRun}`, ...nextStep(command, ctx.ui));
    } else if (!ctx.flags.auto && !ctx.canPrompt) {
      outcome = "approval-required";
      lines.push("", `  ${ctx.t.update.toUpdate}`, `    ${ctx.ui.accent(command)}`,
        ...receiptLines(ctx.t.update.needsApproval, ctx.ui.width - 2).map(line => `  ${line}`));
    } else {
      const target = inspectNpmInstall(ctx.env, ctx.t);
      lines.push("", `  ${ctx.t.update.toUpdate}`,
        `    ${ctx.ui.accent(`${command} --prefix "${shellQuote(humanText(target.prefix))}"`)}`);
      preview();
      if (ctx.flags.auto || (await confirm(ctx.t.update.npmQuestion)) === "yes") {
        installed = updateNpmInstall(target, ctx.env, ctx.t);
        replaced = installed === target.version ? null : installed;
        outcome = replaced === null ? "unchanged" : "updated";
        lines.push(`  ${ctx.ui.success(replaced === null ? ctx.t.update.npmUnchanged(installed) : ctx.t.update.npmComplete(installed))}`);
      } else {
        outcome = "declined";
        lines.push(`  ${ctx.t.update.declined}`);
      }
    }
  } else {
    // Before the network, like `install.sh` checks its tools before it fetches anything.
    if (!haveTar()) throw new ConfigError(ctx.t.update.noTar);
    lines.push(`  ${ctx.ui.dim(ctx.t.update.fetching(humanText(urlIdentity(registry, ctx.t))))}`);
    const release = await latestRelease(registry, ctx.t, VERSION);
    latest = release;
    lines.push(...versionLines(release));

    const sameRelease = { version: release.version, integrity: release.integrity, installed: VERSION };
    if (compareVersions(release.version, VERSION) <= 0) {
      // Nothing downloaded. The common case is an install that is already current, and paying
      // for the whole package to be told so is a cost with nothing on the other side of it.
      // An install newer than the registry is never offered the older release.
      outcome = "unchanged";
      if (ctx.flags.dryRun) lines.push("", `  ${ctx.t.wiring.dryRun}`);
    } else if (ctx.flags.dryRun) {
      outcome = "dry-run";
      lines.push("", `  ${ctx.t.update.wouldReplace(humanText(ctx.paths.lib), humanText(release.version))}`, `  ${ctx.t.wiring.dryRun}`, ...nextStep(command, ctx.ui));
    } else if (!ctx.flags.auto && !ctx.canPrompt) {
      // JSON never asks, including on a terminal. Explicit --auto supplies approval through
      // the same branch as human output; absent approval, report the existing no-install result.
      outcome = "approval-required";
      lines.push(...receiptLines(ctx.t.update.needsApproval, ctx.ui.width - 2).map(line => `  ${line}`));
    } else {
      lines.push(`  ${ctx.t.update.wouldReplace(humanText(ctx.paths.lib), humanText(release.version))}`);
      preview();
      if (ctx.flags.auto || (await confirm(ctx.t.update.question(release.version))) === "yes") {
        // This exact release already delivered the installed version; downloading it again cannot differ.
        const known = knownSameRelease(ctx.paths, sameRelease);
        const tarball = known ? null : await downloadRelease(release, ctx.t);
        if (tarball !== null) lines.push(`  ${ctx.ui.accent(ctx.t.update.found(release.version, tarball.byteLength))}`);
        if (tarball === null || !installRelease(ctx.paths, tarball, ctx.t, { advertised: release.version, installed: VERSION })) {
          if (!known) rememberSameRelease(ctx.paths, sameRelease);
          outcome = "unchanged";
          warnings.push(ctx.t.update.notAPackage);
        } else {
          const swapped = installedVersion(ctx.paths);
          if (swapped === null) throw new ConfigError(ctx.t.update.versionUnknown);
          installed = replaced = swapped;
          outcome = "updated";
          lines.push(`  ${ctx.ui.success(ctx.ui.bold(ctx.t.update.replaced(installed)))}`);
        }
      } else {
        outcome = "declined";
        lines.push(`  ${ctx.t.update.declined}`);
      }
    }
  }

  // **After a swap, this process can no longer speak for what is installed.** `SEED_VERSION` and
  // `seedFiles` are constants in the copy that has just been replaced, so a release that moved
  // the anchors would be reported against the old ones — which is the exact gap this command
  // exists to close. Say the one thing that is still true and stop measuring.
  const inspectable = replaced === null ? stale ?? [] : [];
  const routine = inspectable.filter(({ state }) => state === "missing" || state === "stale");
  const problems = inspectable.filter(({ state }) => state !== "missing" && state !== "stale");
  const fresh = stateIssue === "missing" && ![ctx.paths.agents, ctx.paths.tone, ctx.paths.presets, ctx.paths.skill].some(path => {
    try { return lstatSync(path, { throwIfNoEntry: false }) !== undefined; } catch { return true; }
  });
  if (stateIssue !== null && !fresh) warnings.push(ctx.t.update.stateIssue[stateIssue]);
  if (routine.length) lines.push("", `  ${ctx.t.update.refreshFiles(routine.length)}`);
  if (problems.length) {
    lines.push("", `  ${ctx.t.wiring.stateRoot}`, `  ${humanText(ctx.paths.root)}`);
    for (const reason of ["modified", "foreign", "unreadable"] as const) {
      const group = problems.filter(({ state }) => state === reason);
      if (group.length) warnings.push([ctx.t.doctor.seedReason[reason], ...group.map(({ seed }) => seed.label)].join("\n"));
    }
  }
  const stateRecoveryRequired = !fresh && (stateIssue !== null || config?.seedVersion === 0 || inspectable.length > 0 || replaced !== null);
  // The update concerns the global install, and an unattended repair needs its scope named.
  const scope = connectionScopeFlag(resolveAgentPaths({ global: true, project: null }, ctx.env, ctx.cwd), ctx.cwd);
  const recoveryCommand = fresh ? "tonedial init" : problems.length ? `tonedial doctor ${scope}` : `tonedial doctor --fix ${scope}`;
  if (fresh || stateRecoveryRequired) lines.push("", `  ${fresh ? ctx.t.update.setupNeeded : problems.length ? ctx.t.update.reviewState : ctx.t.update.thenRefresh}`,
    `    ${ctx.ui.accent(recoveryCommand)}`);

  return {
    lines,
    json: {
      version: VERSION,
      shape,
      command,
      replaced,
      installedVersion: installed,
      latestVersion: latest?.version ?? null,
      installedPublishedAt: latest?.installedPublishedAt ?? null,
      latestPublishedAt: latest?.publishedAt ?? null,
      outcome,
      seedVersion: config?.seedVersion ?? null,
      stateIssue,
      stateRecoveryRequired,
      recoveryCommand,
      // Null after a swap: this process is the old package, and reporting its constants as the
      // installed ones would be a claim it cannot make.
      packageSeedVersion: replaced === null ? SEED_VERSION : null,
      staleSeeds: replaced === null ? (stale?.map(({ seed }) => seed.label) ?? null) : null,
      seedIssues: replaced === null ? (stale?.map(({ seed, state }) => ({ path: seed.path, reason: state })) ?? null) : null,
      // Whether the latest release was observed: by npm's own configuration, or the curl registry.
      checkedRemote: latest !== null,
    },
    warnings,
  };
}
