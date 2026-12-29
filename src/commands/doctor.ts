// Diagnose application and native state; approved recovery owns repairs.

import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

import type { CommandResult, Ctx } from "../cli.ts";
import { runAppRebuild, stoppedOperationSteps } from "./rebuild.ts";
import { runRebuildNative } from "./wire.ts";
import { compile, measure } from "../core/compile.ts";
import { ConfigError, defaultConfig, isConfigV2, parseConfig, type Config, type ManagedResource } from "../core/config.ts";
import { BOT_TOOLS, BOT_TOOL_LABELS, findBots, type Bot } from "../core/bots.ts";
import { inspectPresetLibrary } from "../core/presets.ts";
import { inspectOperations, inspectRollback } from "../core/operations.ts";
import { basename, join, relative } from "node:path";

import { folderView, toFolderTone } from "../core/folders.ts";
import { AGENT_TOOLS, CONTEXT_ARTIFACT_FILENAME, CONTEXT_GUIDE_FILENAME, UPDATE_COMMAND, connectionScopeFlag, folderArtifactPath, onPath, readerPath, resolveAgentPaths, shimScript, installShape, type AgentTool, type InstallShape, canonicalDestination, canonicalResourcePath, shellQuote} from "../core/paths.ts";
import { SKILL_NAME } from "../core/skill.ts";
import { GUIDE_FORMAT_MARKER } from "../core/reader.ts";
import { DELIVERY_OFF_MARKER } from "../core/anchors.ts";
import { recoverLegacyTone } from "../core/legacy-tone.ts";
import { externalSkill, inspect as inspectSkill, skillPath } from "../wiring/skill.ts";
import { candidateRcPaths, pathLineState, rcPath, withPathLine } from "../wiring/shell.ts";
import {
  SEED_VERSION,
  inspectContextLayout,
  inspectSeeds,
  recordedSeedSelection,
  type ContextLayoutInspection,
  type SeedInspection,
  type SeedState,
} from "../core/seeds.ts";
import { toCompileInput } from "../core/resolve.ts";
import { artifactSize, claudeContextCap, hookDuplicateNotice, humanText, isCopyableLine, nextStep, offNotice, receiptLines, recoveryRollbackLines, scopeToken, section } from "../ui/format.ts";
import type { Paint } from "../ui/style.ts";
import { padEnd, wrap } from "../ui/width.ts";
import { hostConflict } from "../wiring/bot-hosts.ts";
import { hostedTarget } from "./host.ts";
import { botConnection, connectionRepair } from "../wiring/status.ts";
import { botFlag, botRef, connectionProblem } from "./compile.ts";
import { ApprovalRequired, applyRollback, assertFresh, planChange, previewRollback, type Change } from "../wiring/apply.ts";
import { confirm } from "../ui/prompt.ts";
import { RegionError, find } from "../wiring/region.ts";
import { TARGETS, inspectContextConsumers, orderedFingerprint, orderedHook, projectDuplicates, recordedHook, regionContent, releasedDelivery, wiredAt, type DeliveryDuplicate, type WiredAt } from "../wiring/targets.ts";
import { connections, folderConnections, riders, wiredElsewhere, type Elsewhere } from "../wiring/scopes.ts";
import { hasHook, hookCommand, ownedHook, runsReader, withHook, withoutHook } from "../wiring/hooks.ts";
import { codexHookTrust, type CodexTrust } from "../wiring/codex-trust.ts";
import { assertRecordedTextAccess, contentHash, registrationKey, resourceKey } from "../wiring/ownership.ts";

// `note` exists because true, disclosed, deliberate states were reporting as problems: a tool
// the user chose not to wire, an install that never ran `init`. A
// `doctor` that says unhealthy forever is a `doctor` nobody reads the day it means it.
type State = "ok" | "problem" | "note" | "absent";

type Check = {
  name: string;
  state: State;
  detail: string;
  /** Separate human facts while keeping the machine detail's existing prose. */
  humanDetail?: readonly string[];
  /** What the user still has to do, such as a host review step; shown after the facts. */
  guidance?: readonly string[];
  /** Advisories the headline counts, such as a doubled hook; shown last. */
  notices?: readonly string[];
  /** Actionable repair, when available. */
  repair?: string;
  /** PATH repair snapshot used to check recorded shell ownership. */
  change?: Change;
  /** Lines shown as written, unwrapped, so they can be copied back into a file. */
  verbatim?: readonly string[];
  files?: { path: string; reason: Exclude<SeedState, "current"> }[];
  inspectionFailurePath?: string;
};

type BoundedChange =
  | { change: Change; error: null }
  | { change: null; error: string };

type ContextJson = Pick<ContextLayoutInspection, "kind" | "cause" | "legacyWitness" | "legacyConsumers" | "inspectionFailure" | "migration">;

type ContextPayload = {
  guideFormat: "supported" | "missing" | "unsupported" | "not-inspected";
  guideChars: number | null;
  artifactChars: number | null;
  totalChars: number | null;
};

type ReaderHealth = {
  state: "not-required" | "not-inspected" | "missing" | "unrunnable" | "runnable";
  reason: Exclude<SeedState, "current"> | "inspection" | "operation" | "changed" | "probe" | null;
  runtime: string | null;
  scope: "cli-runtime";
};

type NativeRuntimeHealth = {
  /** The configured absolute runtime is inspected, never launched. */
  path: string | null;
  state: "available" | "missing" | "unusable" | "not-inspected";
  scope: "configured-runtime";
  reason: "not-regular" | "not-executable" | "not-accessible" | "inspection" | null;
};

type NativeReaderHealth = {
  path: string;
  state: ReaderHealth["state"];
  reason: ReaderHealth["reason"];
  scope: ReaderHealth["scope"];
};

type NativeIntegration = {
  tool: AgentTool;
  /** The physical settings file, not merely the requested scope's default spelling. */
  path: string;
  inherited: boolean;
  /** `foreign` is its own answer: unreadable or no longer ours is not a stale copy of ours. */
  configuration: "configured" | "missing" | "stale" | "foreign";
  runtime: NativeRuntimeHealth;
  reader: NativeReaderHealth;
  /** Codex's separate trust record; an enabled setting does not prove trust or delivery. */
  trust: CodexTrust;
  activation: "unverified";
  /** Project hooks that deliver this pair a second time beside the global hook. */
  duplicates: DeliveryDuplicate[];
};

type HookSetting = {
  tool: AgentTool;
  state: "enabled" | "disabled" | "unknown";
  basis: "registered-file" | "codex-record" | "unverified";
  path: string | null;
};

type HookEvent = "SessionStart" | "PreInvocation";

function hookEvent(tool: AgentTool): HookEvent {
  return tool === "antigravity" ? "PreInvocation" : "SessionStart";
}

type NativeRoute = {
  tool: AgentTool;
  /** The registration whose managed handler is the source of truth for this inspection. */
  sourceId: string;
  resource: ManagedResource | undefined;
  path: string;
  inherited: boolean;
  repairAllowed: boolean;
};

type NativeDiagnosis = {
  integration: NativeIntegration;
  hookSetting: HookSetting;
  check: Check;
};

type ContextDiagnosis = {
  layout: ContextLayoutInspection;
  config: Config | null;
  configChange: Change | null;
};

/** Turn the shared planner's bounded-read refusal into a diagnostic finding. */
function boundedChange(
  ctx: Ctx,
  path: string,
  transform: (before: string | null) => string | null,
  mode?: number,
  within?: string,
): BoundedChange {
  try {
    return { change: planChange(path, transform, ctx.t, mode, within), error: null };
  } catch (cause) {
    return { change: null, error: cause instanceof Error ? cause.message : String(cause) };
  }
}

function contextJson(layout: ContextLayoutInspection): ContextJson {
  return {
    kind: layout.kind,
    cause: layout.cause,
    legacyWitness: layout.legacyWitness,
    legacyConsumers: [...layout.legacyConsumers],
    inspectionFailure: layout.inspectionFailure,
    migration: layout.migration,
  };
}

/** Snapshot measurements, not ownership, freshness, or evidence of host delivery. */
function contextPayload(ctx: Ctx, layout: ContextLayoutInspection): ContextPayload {
  const guide = layout.checks.find((change) => change.path === ctx.paths.agents);
  const artifact = layout.checks.find((change) => change.path === ctx.paths.tone);
  const guideText = guide && !guide.snapshot.symbolicLink ? guide.before : null;
  const artifactText = layout.kind === "current" && artifact && !artifact.snapshot.symbolicLink
    ? artifact.before : null;
  const guideFormat = !guide || guide.snapshot.symbolicLink ? "not-inspected"
    : guideText === null ? "missing"
      : guideText.split(/\r?\n/, 1)[0] === GUIDE_FORMAT_MARKER ? "supported" : "unsupported";
  const guideChars = guideText === null ? null : [...guideText].length;
  const artifactChars = artifactText === null ? null : [...artifactText].length;
  return {
    guideFormat,
    guideChars,
    artifactChars,
    totalChars: guideFormat === "supported" && guideChars !== null && artifactChars !== null
      ? guideChars + 2 + artifactChars : null,
  };
}

/** Probe verified snapshot bytes, never a mutable script path or the private context pair. */
function readerHealth(ctx: Ctx, config: Config, configRead: Change, seeds: readonly SeedInspection[], pairRequired: boolean): ReaderHealth {
  const result: ReaderHealth = { state: "not-required", reason: null, runtime: null, scope: "cli-runtime" };
  if (!pairRequired && config.managedSeeds.reader === undefined) return result;
  result.state = "unrunnable";
  const reader = seeds.find(({ seed }) => seed.id === "reader");
  if (!reader) return { ...result, reason: "inspection" };
  if (reader.state !== "current") {
    return { ...result, state: reader.state === "missing" ? "missing" : "unrunnable", reason: reader.state };
  }
  const captured = boundedChange(ctx, reader.seed.path, (before) => before, undefined, ctx.paths.root);
  if (!captured.change) return { ...result, reason: "unreadable" };
  const source = captured.change.snapshot.bytes;
  if (captured.change.snapshot.symbolicLink || source === null || !source.equals(Buffer.from(reader.seed.contents, "utf8"))) {
    return { ...result, reason: "changed" };
  }

  let temporary: string | undefined;
  result.reason = "changed";
  try {
    assertFresh(configRead, ctx.t);
    assertFresh(captured.change, ctx.t);
    result.reason = "probe";
    temporary = mkdtempSync(join(tmpdir(), "tonedial-reader-check-"));
    temporary = realpathSync(temporary);
    const guide = `${GUIDE_FORMAT_MARKER}\nToneDial diagnostic guide.\n`;
    const artifact = config.enabled
      ? "ToneDial diagnostic tone — 한글 🌿.\n"
      : `<!-- generated by tonedial · preset: unsaved -->\n<!-- tonedial-style:1 verbosity=3 care=3 -->\n${DELIVERY_OFF_MARKER}\nToneDial diagnostic tone — 한글 🌿.\n`;
    writeFileSync(join(temporary, CONTEXT_GUIDE_FILENAME), guide, { flag: "wx", mode: 0o600 });
    writeFileSync(join(temporary, CONTEXT_ARTIFACT_FILENAME), artifact, { flag: "wx", mode: 0o600 });
    const body = guide + "\n\n" + artifact;
    result.runtime = process.execPath;
    for (const provider of AGENT_TOOLS) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-", "--provider", provider, "--state", temporary], {
        input: source,
        encoding: "utf8",
        cwd: temporary,
        env: { PATH: "", HOME: temporary, TMPDIR: temporary },
        timeout: 5000,
        killSignal: "SIGKILL",
        maxBuffer: 8192,
      });
      const expected = provider === "antigravity"
        ? JSON.stringify({ injectSteps: config.enabled ? [{ ephemeralMessage: body }] : [] }) + "\n"
        : !config.enabled ? ""
          : provider === "codex"
            ? JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: body } }) + "\n"
            : body;
      if (probe.error || probe.status !== 0 || probe.stderr !== "" || probe.stdout !== expected) return result;
    }
    result.reason = "changed";
    assertFresh(configRead, ctx.t);
    assertFresh(captured.change, ctx.t);
    result.state = "runnable";
    result.reason = null;
  } catch {
    // Keep snapshot/probe failures structured; never echo captured subprocess output.
  } finally {
    if (temporary !== undefined) {
      try {
        rmSync(temporary, { recursive: true, force: true });
      } catch {
        result.state = "unrunnable";
        result.reason = "probe";
      }
    }
  }
  return result;
}

/** Inspect the configured native runtime without executing it or trusting its output. */
function nativeRuntimeHealth(path: string | undefined): NativeRuntimeHealth {
  const result: NativeRuntimeHealth = {
    path: path ?? null,
    state: "not-inspected",
    scope: "configured-runtime",
    reason: path === undefined ? "inspection" : null,
  };
  if (path === undefined) return result;
  try {
    const stat = statSync(path, { throwIfNoEntry: false });
    if (stat === undefined) return { ...result, state: "missing", reason: null };
    if (!stat.isFile()) return { ...result, state: "unusable", reason: "not-regular" };
    if ((stat.mode & 0o111) === 0) return { ...result, state: "unusable", reason: "not-executable" };
    accessSync(path, constants.R_OK | constants.X_OK);
    return { ...result, state: "available", reason: null };
  } catch {
    return { ...result, state: "unusable", reason: "not-accessible" };
  }
}

/** A native route is explicit when its registration carries the pair context. */
function nativeResource(config: Config, registrationId: string): ManagedResource | undefined {
  if (!isConfigV2(config)) return undefined;
  const registration = config.wiring.registrations[registrationId];
  return registration?.resourceIds
    .map((id) => config.wiring.resources[id])
    .find((resource): resource is ManagedResource => resource?.kind === "hook" && recordedHook(resource, registrationId) !== null);
}

/**
 * Resolve the route doctor should inspect without discovering or adopting an agent.
 *
 * A project may consume a fully managed global handler without having a project registration of
 * its own. That is evidence to report, but not permission for project `doctor --fix` to create a
 * new registration. An explicit project pair registration, on the other hand, may be repaired by
 * the normal planner even when its shared physical resource currently lives at global scope.
 */
function nativeRoute(ctx: Ctx, config: Config, tool: AgentTool): NativeRoute | null {
  if (!isConfigV2(config)) return null;
  const scope = ctx.agent.live ? "global" : "project";
  const destination = canonicalDestination(ctx.agent.root);
  const requestedId = registrationKey(tool, scope, destination);
  const requested = config.wiring.registrations[requestedId];
  const requestedPair = requested?.context === "pair";
  let sourceId = requestedId;
  let resource = requestedPair ? nativeResource(config, requestedId) : undefined;
  let inherited = false;
  let repairAllowed = requestedPair;
  let sourceAgent = ctx.agent;

  if (!ctx.agent.live) {
    const globalAgent = resolveAgentPaths(
      { global: true, project: null },
      { ...ctx.env, TONEDIAL_AGENT_HOME: undefined },
      ctx.agent.root,
    );
    const globalId = registrationKey(tool, "global", canonicalDestination(globalAgent.root));
    const global = config.wiring.registrations[globalId];
    const globalPair = global?.context === "pair";
    const globalResource = globalPair ? nativeResource(config, globalId) : undefined;

    if (requestedPair && resource === undefined && globalResource !== undefined) {
      // An earlier version could record this project registration on the matching global
      // resource. Inspect the actual physical source while retaining project repair scope.
      sourceId = globalId;
      resource = globalResource;
      inherited = true;
    } else if (!requestedPair && requested === undefined && globalPair) {
      // This is inherited configuration only. Even a missing global resource is a selected
      // global route, but a project doctor must not create a project registration as repair.
      sourceId = globalId;
      resource = globalResource;
      sourceAgent = globalAgent;
      inherited = true;
      repairAllowed = false;
    }
  }

  if (!requestedPair && !inherited) return null;
  const defaultPath = sourceAgent.hookFile(tool);
  const path = resource?.accessPaths?.[sourceId]?.path ?? resource?.path ?? defaultPath;
  // The same file is spelled differently when a symlinked parent is on one path and not the other.
  // A path that cannot be resolved keeps the spelling's answer; reading it reports why.
  const own = ctx.agent.hookFile(tool);
  if (!ctx.agent.live && !inherited && path !== own) {
    try {
      inherited = canonicalResourcePath(path) !== canonicalResourcePath(own);
    } catch {
      inherited = true;
    }
  }
  return {
    tool,
    sourceId,
    resource,
    path,
    inherited,
    repairAllowed,
  };
}

/** This tool's global native registration and the settings file its hook lives in, when it has one. */
function globalHook(config: Config, tool: AgentTool): { id: string; path: string } | undefined {
  const global = connections(config).find((connection) => connection.target === tool && connection.scope === "global");
  const id = global && registrationKey(tool, "global", global.destination!);
  const resource = id === undefined ? undefined : nativeResource(config, id);
  return id === undefined || resource === undefined ? undefined : { id, path: resource.accessPaths?.[id]?.path ?? resource.path };
}

/**
 * Project hooks that repeat the global hook for this tool. Global inspection reports every one;
 * project inspection reports its own folder. A project that inherits the global file is not one.
 */
function duplicateHooks(ctx: Ctx, config: Config, tool: AgentTool): DeliveryDuplicate[] {
  if (!isConfigV2(config)) return [];
  const global = globalHook(config, tool);
  if (global === undefined) return [];
  const here = canonicalDestination(ctx.agent.root);
  return projectDuplicates(config.wiring, tool, global.id, orderedHook(tool, ctx.paths.root, process.execPath), ctx.paths.root, true)
    .filter((duplicate) => ctx.agent.live || duplicate.destination === here);
}

/** Diagnose one native route from a bounded settings snapshot. */
function diagnoseNative(
  ctx: Ctx,
  config: Config,
  route: NativeRoute,
  reader: ReaderHealth,
): NativeDiagnosis {
  const event = hookEvent(route.tool);
  const nativeReader: NativeReaderHealth = {
    path: readerPath(ctx.paths.root),
    state: reader.state,
    reason: reader.reason,
    scope: reader.scope,
  };
  const resource = route.resource;
  const metadata = resource?.managedByRegistration?.[route.sourceId];
  const installed = resource ? recordedHook(resource, route.sourceId) : null;
  const runtime = nativeRuntimeHealth(metadata?.runtime);
  const inspected = boundedChange(ctx, route.path, (before) => before);
  // Foreign is the starting answer, not stale: until the file is read and the recorded handler is
  // found intact inside it, nothing here is a copy of ours that merely went out of date.
  let configuration: NativeIntegration["configuration"] = "foreign";
  let repairable = false;
  let detail = ctx.t.doctor.nativeForeign;
  let edited = false;
  let inspectionFailurePath: string | undefined;
  const change = inspected.change;

  if (change === null) {
    inspectionFailurePath = route.path;
    // The target could not be read inside its bounds. Preserved and reported, never repaired.
  } else if (change.before === null || resource === undefined || metadata === undefined || installed === null) {
    // Our entry is absent — either the file is not there, or it is someone else's file and this
    // route has nothing recorded in it. Both are "missing", because the writer preserves sibling
    // handlers, so setup can still add ours without touching what is already there. Calling an
    // untouched foreign settings file a stale copy of ours is the misreport this branch fixes.
    configuration = "missing";
    detail = ctx.t.doctor.nativeMissing(route.path, event);
    repairable = route.repairAllowed;
    if (change.before === null && resource !== undefined) {
      try {
        assertRecordedTextAccess(change, resource, resource.accessPaths?.[route.sourceId], ctx.t);
      } catch {
        configuration = "foreign";
        detail = ctx.t.doctor.nativeForeign;
        repairable = false;
      }
    }
  } else {
    let owned: string | null = null;
    try {
      assertRecordedTextAccess(change, resource, resource.accessPaths?.[route.sourceId], ctx.t);
      // The file is still the recorded one, so anything but an intact handler is an outside edit.
      edited = true;
      owned = ownedHook(change.before, installed, route.path, ctx.t);
    } catch (error) {
      owned = null;
      // A recorded file that no longer parses is a broken file, not an edit of ToneDial's entries.
      if (edited && error instanceof ConfigError) {
        edited = false;
        inspectionFailurePath = route.path;
        detail = `${error.message}\n${repairCommand(ctx, "doctor")}`;
      }
    }
    const recordedHash = metadata.handlerSha256 ?? resource.managed.handlerSha256;
    if (owned !== null && recordedHash !== undefined && contentHash(owned) === recordedHash) {
      // Ownership is settled here: the file still carries byte for byte what this tool wrote.
      // Everything past this point is only whether it is current, and a difference is something
      // to refresh rather than evidence of an outside edit. Reading it the other way would turn
      // every installed hook foreign — and unrepairable — the first time the protocol moved.
      const desired = orderedHook(route.tool, ctx.paths.root, process.execPath);
      const current = contentHash(owned) === orderedFingerprint(desired, route.path, ctx.t);
      configuration = current ? "configured" : "stale";
      detail = current
        ? (route.inherited ? ctx.t.doctor.nativeInherited(route.path, event) : ctx.t.doctor.nativeConfigured(event))
        : ctx.t.doctor.nativeStale;
      repairable = current ? false : route.repairAllowed;
      edited = false;
    }
  }
  if (edited) detail = ctx.t.doctor.nativeEdited(route.path);

  const humanDetail = [configuration === "configured"
    ? route.inherited
      ? ctx.t.doctor.nativeInheritedCompact(route.path, event)
      : ctx.t.doctor.nativeConfiguredCompact(event)
    : detail];
  // Decision D5: an outside edit gets guidance, never a repair or adoption. Both routes end in
  // a state the planner already accepts: the recorded handler intact, or no file at all.
  let verbatim: string[] | undefined;
  if (edited) {
    const fix = route.inherited ? "tonedial doctor --fix --global" : repairCommand(ctx, "doctor --fix");
    humanDetail.push(ctx.t.doctor.editedRoutes(ctx.flags.verbose ? null : `${repairCommand(ctx, "doctor")} --verbose`, fix));
    if (ctx.flags.verbose) {
      humanDetail.push(ctx.t.doctor.editedExpected);
      verbatim = withHook(null, installed!, route.path, ctx.t).trimEnd().split("\n");
    }
  }

  // Runtime availability is its own observation. It can make a configured entry unusable, and it
  // says so beside that reading rather than overwriting it — the configuration is what this tool
  // wrote, and the runtime is whether the machine can still run it.
  if (runtime.state !== "available" && runtime.state !== "not-inspected") {
    const runtimeDetail = ctx.t.doctor.nativeRuntimeUnusable(runtime.path ?? route.path);
    detail = `${detail} ${runtimeDetail}`;
    humanDetail.push(runtimeDetail);
  }

  // Host trust is its own observation too, and only Codex keeps one. Read from the user's Codex
  // home whatever scope this route belongs to, because that is where Codex records trust for
  // project hooks as well as home ones.
  const trust: CodexTrust = route.tool === "codex"
    ? codexHookTrust(
        join(resolveAgentPaths({ global: true, project: null }, ctx.env).home("codex"), "config.toml"),
        route.path,
        change?.before ?? null,
        installed,
        ctx.t,
      )
    : "unknown";
  if (trust === "disabled") {
    detail = `${detail} ${ctx.t.doctor.codexHookDisabled}`;
  }

  const hookSetting: HookSetting = { tool: route.tool, state: "unknown", basis: "unverified", path: route.path };
  if (trust === "disabled") {
    hookSetting.state = "disabled";
    hookSetting.basis = "codex-record";
  } else if (route.tool === "claude" && configuration === "configured" && change?.before) {
    const disabled: unknown = JSON.parse(change.before).disableAllHooks;
    // shortcut: this is only the registered file's switch; effective host state needs a host API.
    if (disabled === undefined || typeof disabled === "boolean") {
      hookSetting.state = disabled === true ? "disabled" : "enabled";
      hookSetting.basis = "registered-file";
      if (disabled === true) detail = `${detail} ${ctx.t.doctor.hookSettingState.disabled}`;
    }
  } else if (route.tool === "antigravity" && configuration === "configured" && change?.before) {
    try {
      const named = JSON.parse(change.before).tonedial;
      const enabled = named !== null && typeof named === "object" ? named.enabled : undefined;
      if (enabled === undefined || typeof enabled === "boolean") {
        hookSetting.state = enabled === false ? "disabled" : "enabled";
        hookSetting.basis = "registered-file";
        if (enabled === false) detail = `${detail} ${ctx.t.doctor.hookSettingState.disabled}`;
      }
    } catch {
      // Keep enablement unknown when the owned hook document cannot be read as JSON.
    }
  }

  const integration: NativeIntegration = {
    tool: route.tool,
    path: route.path,
    inherited: route.inherited,
    configuration,
    runtime,
    reader: nativeReader,
    trust,
    activation: "unverified",
    duplicates: duplicateHooks(ctx, config, route.tool),
  };
  // A recorded off switch is a configuration problem. Unknown trust remains a separate
  // host-review observation, never approval or activation evidence.
  const state: State =
    configuration === "configured" && runtime.state === "available" &&
    hookSetting.state !== "disabled" ? "ok" : "problem";
  // An inherited hook lives in the global file, and only a global repair rewrites it.
  const inheritedRepair = route.inherited && (configuration === "stale" || configuration === "missing" && !route.repairAllowed);
  const repair = inheritedRepair ? "tonedial doctor --fix --global"
    : repairable ? repairCommand(ctx, "doctor --fix") : undefined;
  return {
    integration,
    hookSetting,
    check: {
      name: TARGETS[route.tool].label,
      state,
      detail: `${detail} ${ctx.t.doctor.nativeActivationUnverified(trust !== "unknown")}`,
      humanDetail,
      ...(inspectionFailurePath ? { inspectionFailurePath } : {}),
      ...(repair ? { repair } : {}),
      ...(verbatim ? { verbatim } : {}),
    },
  };
}

/** An earlier compiler's artifact for exactly these settings: a package update, not an edit. */
function earlierVersionTone(onDisk: string, expected: string, t: Ctx["t"]): boolean {
  const decoded = recoverLegacyTone(onDisk, t);
  return decoded !== null && compile(toCompileInput(decoded.config)) === expected;
}

function failedContext(cause: ContextLayoutInspection["cause"] = "inspection"): ContextLayoutInspection {
  return {
    kind: "conflict",
    cause,
    checks: [],
    legacyWitness: "unresolved",
    legacyConsumers: [],
    inspectionFailure: null,
    migration: { route: null, reason: cause },
  };
}

/**
 * Reuse the central layout classifier for doctor, but never turn an inspection into consent.
 * Config bytes are parsed from the bounded snapshot so an unsafe or replaced entry cannot be
 * reopened by `loadConfig` after it was inspected.
 */
function contextDiagnosis(ctx: Ctx, operations: ReturnType<typeof inspectOperations>): ContextDiagnosis {
  const planned = boundedChange(ctx, ctx.paths.config, (before) => before, undefined, ctx.paths.root);
  if (planned.change === null) {
    return { layout: failedContext(), config: null, configChange: null };
  }
  const configChange = planned.change;
  let config: Config;
  try {
    config = configChange.before === null ? defaultConfig() : parseConfig(configChange.before, ctx.t);
  } catch {
    return { layout: failedContext(), config: null, configChange };
  }

  let expectedArtifact: string;
  try {
    expectedArtifact = compile(toCompileInput(config));
  } catch {
    return { layout: failedContext(), config: null, configChange };
  }

  const known = inspectContextConsumers(ctx.paths, ctx.agent, config, ctx.env, ctx.t);
  const layout = inspectContextLayout(ctx.paths, configChange, ctx.t, {
    config: configChange.before === null ? null : config,
    expectedArtifact,
    ...known,
    consumerInspectionFailed: known.error !== null,
    operations,
  });
  return { layout, config, configChange };
}

function contextCheck(ctx: Ctx, diagnosis: ContextDiagnosis): Check {
  if (diagnosis.config === null) {
    return {
      name: "context",
      state: "problem",
      detail: ctx.t.errors.unreadableConfigFile(ctx.paths.config, null),
      repair: repairCommand(ctx, "doctor --fix"),
    };
  }
  const { kind, cause } = diagnosis.layout;
  if (diagnosis.layout.inspectionFailure !== null) {
    const { path, reason } = diagnosis.layout.inspectionFailure;
    return { name: "context", state: "problem", detail: ctx.t.errors.contextInspectionFailure(path, reason) };
  }
  if (kind === "current" && cause === "none") {
    return { name: "context", state: "ok", detail: ctx.t.doctor.contextCurrent };
  }
  if (kind === "current" && cause === "repair") {
    return { name: "context", state: "problem", detail: ctx.t.doctor.contextRepair, repair: repairCommand(ctx, "doctor --fix") };
  }
  if (kind === "legacy") {
    return {
      name: "context",
      state: "problem",
      detail: ctx.t.recovery.keptSettings,
      repair: repairCommand(ctx, "doctor --fix"),
    };
  }
  return {
    name: "context",
    state: "problem",
    detail: ctx.t.errors.contextLayout(kind === "current" ? "conflict" : kind, ctx.paths.root, repairCommand(ctx, "doctor --json"), repairCommand(ctx, "doctor --fix")),
  };
}

/** A blocked layout must never advertise a repair command that the central gate would refuse. */
function suppressBlockedRepairs(checks: Check[], diagnosis: ContextDiagnosis): void {
  if (diagnosis.config === null || diagnosis.layout.kind === "current") return;
  for (const check of checks) {
    if (check.name === "context") continue;
    delete check.repair;
  }
}



export async function runDoctor(ctx: Ctx, _args: string[]): Promise<CommandResult> {
  if (ctx.flags.rollback !== null) {
    if (!ctx.flags.fix) throw new ConfigError(ctx.t.errors.rollbackNeedsFix);
    return runRollback(ctx, ctx.flags.rollback);
  }
  if (!ctx.flags.fix) return doctorReport(ctx);
  const app = await runAppRebuild(ctx);
  if (app.quarantineOnly) {
    const rollbackLines = app.json.applied === true ? recoveryRollbackLines(ctx.t, app.json.operationId, null) : [];
    const remaining = Array.isArray(app.json.remainingInvalidOperations)
      ? app.json.remainingInvalidOperations.filter((id): id is string => typeof id === "string") : [];
    const next = typeof app.json.next === "string" ? app.json.next : null;
    return {
      ...app,
      lines: [...app.lines, ...rollbackLines, ...(next === null ? [] : [
        `  ${ctx.t.recovery.quarantineRemaining(remaining.length)}`, "", `  ${next}`,
      ])],
      json: { ...app.json, root: ctx.agent.root, stateRoot: ctx.paths.root, agentRoot: ctx.agent.root,
        live: ctx.agent.live, fixed: app.json.applied === true, appHealthy: false },
    };
  }
  if (ctx.flags.dryRun) {
    const native = await runRebuildNative(ctx, app.legacy, app.proposedConfig);
    return {
      previewed: app.json.reason === "dry-run" || native.json.reason === "dry-run",
      lines: [...app.lines, ...native.lines],
      json: { ...app.json, root: ctx.agent.root, stateRoot: ctx.paths.root, agentRoot: ctx.agent.root,
        live: ctx.agent.live, fixed: false, native: native.json,
        appHealthy: app.json.appRebuilt === true,
        nativeAttention: app.json.nativeAttention === true || native.json.attention === true },
      warnings: [...(app.warnings ?? []), ...(native.warnings ?? [])],
    };
  }
  if (app.rebuiltConfig === null) return {
    ...app,
    json: { ...app.json, root: ctx.agent.root, stateRoot: ctx.paths.root, agentRoot: ctx.agent.root,
      live: ctx.agent.live, fixed: false, appHealthy: false },
  };
  // In a terminal the agent phase prints its preview as it asks, so the application receipt goes first.
  const streamed = ctx.canPrompt && !ctx.flags.auto;
  if (streamed && app.lines.length) process.stdout.write(`${app.lines.join("\n")}\n`);
  const native = await runRebuildNative(ctx, app.legacy);
  const rollbackLines = recoveryRollbackLines(ctx.t, app.json.operationId, native.json.operationId);
  const report = await doctorReport(ctx, rollbackLines.length === 0);
  return {
    lines: [
      ...streamed ? [] : app.lines,
      ...native.lines,
      ...((app.lines.length || native.lines.length) && report.lines.length ? [""] : []),
      ...report.lines,
      ...(report.lines.length && rollbackLines.length ? [""] : []),
      ...rollbackLines,
    ],
    json: {
      ...report.json, ...app.json,
      root: ctx.agent.root, stateRoot: ctx.paths.root, agentRoot: ctx.agent.root, live: ctx.agent.live,
      appHealthy: report.json.appHealthy === true,
      native: native.json,
      nativeAttention: app.json.nativeAttention === true || native.json.attention === true || report.json.nativeAttention === true,
      fixed: app.json.applied === true || native.json.applied === true,
    },
    warnings: [...(app.warnings ?? []), ...(native.warnings ?? []), ...(report.warnings ?? [])],
  };
}

async function doctorReport(ctx: Ctx, showRollbackCommands = true): Promise<CommandResult> {
  // Recovery must remain available even if an interrupted operation left config unparseable.
  const inspected = inspectOperations(ctx.paths);
  const recovery = {
    lock: inspected.lock.state,
    operations: inspected.journals.map(({ operationId, state }) => ({ operationId, state })),
  };
  if (inspected.lock.state !== "none" || inspected.journals.some(({ state }) => state === "pending" || state === "invalid")) {
    const owner = inspected.lock.owner;
    const blocking = inspected.journals.filter(({ state }) => state === "pending" || state === "invalid");
    const invalid = blocking.filter(({ state }) => state === "invalid");
    const quarantineable = inspected.lock.state === "none" && blocking.length === invalid.length && invalid.length > 0;
    const shown = ctx.flags.verbose ? inspected.journals : inspected.journals.filter(({ operationId, state }) =>
      state === "pending" || state === "invalid" || operationId === owner?.operationId);
    const lines = [
      ...wrap(quarantineable ? ctx.t.doctor.invalidRecoveryPending : ctx.t.doctor.recoveryPending, ctx.ui.width - 2).map(line => `  ${ctx.ui.warn(line)}`),
      ...shown.map(({ operationId, state }) => `  ${operationId}  ${ctx.t.doctor.operationState[state]}`),
    ];
    if (owner !== null && !shown.some(({ operationId }) => operationId === owner.operationId)) lines.push(`  ${owner.operationId}`);
    if (inspected.lock.state === "live" || inspected.lock.state === "unknown" || inspected.lock.state === "invalid") {
      lines.push(...wrap(ctx.t.doctor.rollbackStatus[inspected.lock.state === "live" ? "busy" : "unresolved"], ctx.ui.width - 2)
        .map(line => `  ${line}`));
    } else {
      const { resume, rollback } = stoppedOperationSteps(ctx.paths, ctx.t, connectionScopeFlag(ctx.agent, ctx.cwd), inspected);
      if (resume !== null) lines.push("", `  ${ctx.t.doctor.resumeOperation}`, ...nextStep(resume, ctx.ui).slice(1));
      if (showRollbackCommands && rollback !== null) {
        lines.push("", ...receiptLines(`${ctx.t.doctor.undoOperation}\n${rollback}`, ctx.ui.width - 2).map(line => `  ${line}`));
      }
    }
    if (quarantineable) {
      lines.push("", ...wrap(ctx.t.recovery.quarantineRemaining(invalid.length), ctx.ui.width - 2).map(line => `  ${line}`),
        ...nextStep(repairCommand(ctx, `doctor --fix --quarantine-operation ${invalid[0]!.operationId}`), ctx.ui).slice(1));
    } else {
      lines.push("", `  ${ctx.t.doctor.fullDetails}`, ...nextStep(`${repairCommand(ctx, "doctor")} --json`, ctx.ui).slice(1));
    }
    return {
      lines,
      // The damaged config is deliberately not parsed here. `operation` is the only safe context
      // fact to expose until the owner-selected rollback or recovery has completed.
      json: {
        root: ctx.agent.root,
        live: ctx.agent.live,
        healthy: false,
        appHealthy: false,
        fixed: false,
        diff: [],
        checks: [],
        context: contextJson(failedContext("operation")),
        contextPayload: contextPayload(ctx, failedContext("operation")),
        reader: { state: "not-inspected", reason: "operation", runtime: null, scope: "cli-runtime" },
        recovery,
      },
    };
  }
  const diagnosis = contextDiagnosis(ctx, inspected);
  if (diagnosis.config === null || diagnosis.configChange === null || diagnosis.layout.inspectionFailure !== null) {
    const checks = [contextCheck(ctx, diagnosis)];
    const lines = [
      summaryLine(ctx, 1, 0),
      ...section(ctx.t.doctor.checksHeading, ctx.ui),
      ...renderCheckBlocks(checks, [], [], ctx),
    ];
    return {
      lines,
      json: {
        root: ctx.agent.root,
        live: ctx.agent.live,
        healthy: false,
        appHealthy: false,
        fixed: false,
        recovery,
        context: contextJson(diagnosis.layout),
        contextPayload: contextPayload(ctx, diagnosis.layout),
        reader: { state: "not-inspected", reason: "inspection", runtime: null, scope: "cli-runtime" },
        diff: [],
        checks: checks.map(({ name, state, detail, repair, files }) => ({ name, state, detail, repair: repair ?? null, ...(files ? { files } : {}) })),
      },
    };
  }
  const configChange = diagnosis.configChange;
  const config = diagnosis.config;
  const checks: Check[] = [contextCheck(ctx, diagnosis)];
  const payload = contextPayload(ctx, diagnosis.layout);
  checks.push({
    name: "AGENTS.md",
    state: payload.guideFormat === "missing" || payload.guideFormat === "unsupported" ? "problem" : "note",
    detail: payload.guideFormat === "supported"
      ? ctx.t.doctor.contextSize(payload.guideChars!, payload.totalChars)
      : ctx.t.doctor.guideFormat[payload.guideFormat],
    ...(payload.guideFormat === "missing" ? { repair: repairCommand(ctx, "doctor --fix") } : {}),
  });

  const expected = compile(toCompileInput(config));
  const plannedTone = boundedChange(ctx, ctx.paths.tone, () => expected, undefined, ctx.paths.root);
  if (plannedTone.change === null) {
    checks.push({ name: "TONE.md", state: "problem", detail: plannedTone.error });
  } else {
    const toneChange = plannedTone.change;
    const onDisk = toneChange.before;
    checks.push(
      onDisk === null
        ? { name: "TONE.md", state: "problem", detail: ctx.t.doctor.toneNotWritten, repair: repairCommand(ctx, "doctor --fix") }
        : onDisk === expected
          ? { name: "TONE.md", state: "ok", detail: artifactSize(measure(expected), ctx.t) }
          : {
              name: "TONE.md",
              state: "problem",
              detail: earlierVersionTone(onDisk, expected, ctx.t) ? ctx.t.doctor.toneEarlierVersion : ctx.t.doctor.toneDisagrees,
              repair: repairCommand(ctx, "doctor --fix"),
            },
    );
  }

  const folders = folderCheck(ctx, config);
  if (folders !== null) checks.push(folders);
  checks.push(...goneFolders(ctx, config));
  const hosted = hostedTarget(ctx, undefined, "wire");
  const extension = hosted && hostCheck(ctx, config, hosted);
  if (extension) checks.push(extension);

  const shownPath = wiredAt(ctx.paths.tone, ctx.env);
  const destination = canonicalDestination(ctx.agent.root);
  const scope = ctx.agent.live ? "global" : "project";
  const selection = recordedSeedSelection(config, AGENT_TOOLS);
  const seeds = inspectSeeds(ctx.paths, config.managedSeeds, selection);
  const reader = readerHealth(ctx, config, configChange, seeds, selection.native);
  const readerReason = reader.reason === "changed" || reader.reason === "probe"
    ? ctx.t.doctor.readerFailure[reader.reason]
    : reader.reason !== null && reader.reason !== "inspection" && reader.reason !== "operation"
      ? ctx.t.doctor.seedReason[reader.reason] : "";
  const integrations: NativeIntegration[] = [];
  const hookSettings: HookSetting[] = [];
  let unownedFound = false;
  for (const tool of AGENT_TOOLS) {
    const route = nativeRoute(ctx, config, tool);
    if (route !== null) {
      const diagnosed = diagnoseNative(ctx, config, route, reader);
      integrations.push(diagnosed.integration);
      hookSettings.push(diagnosed.hookSetting);
      checks.push(diagnosed.check);
      continue;
    }

    const unowned = unownedCheck(ctx, config, tool, diagnosis.layout.kind !== "current");
    if (unowned !== null) {
      checks.push(unowned);
      hookSettings.push({ tool, state: "unknown", basis: "unverified", path: null });
      unownedFound = true;
      continue;
    }
    const check = wiringCheck(ctx, tool, shownPath, isConfigV2(config)
      ? config.wiring.registrations[registrationKey(tool, scope, destination)] !== undefined
      : Object.hasOwn(config.wiring, tool));
    checks.push(check);
    hookSettings.push({ tool, state: "unknown", basis: "unverified", path: null });
  }
  // One state per agent: what is wrong and its fix, or that it is connected and how to enable it
  // in the app. Enablement is only worth a line once the hook itself is in place.
  for (const setting of hookSettings) {
    const check = checks.find(check => check.name === TARGETS[setting.tool].label)!;
    const integration = integrations.find(integration => integration.tool === setting.tool);
    const detail = check.humanDetail ?? [check.detail];
    // The summary counts every duplicate, so each one is shown whatever the agent's state.
    const notice = hookDuplicateNotice(ctx.t, setting.tool, integration?.duplicates ?? [], ctx.cwd, globalHook(config, setting.tool)?.path ?? null);
    check.notices = notice === null ? [] : [notice];
    if (integration === undefined || (check.state === "problem" && setting.state !== "disabled")) {
      check.humanDetail = detail;
      continue;
    }
    check.humanDetail = [...detail, ctx.t.doctor.hookSettingState[setting.state]];
    check.guidance = [setting.tool === "codex" ? ctx.t.wiring.codexTrust(ctx.agent.live || integration.inherited)
      : ctx.t.doctor.hookGuidance[setting.tool]];
  }

  // Measured from the files on disk; Claude Code's own truncation is not observed here.
  if (config.enabled && payload.totalChars !== null
    && integrations.some(({ tool, configuration }) => tool === "claude" && configuration === "configured")
    && !hookSettings.some(({ tool, state }) => tool === "claude" && state === "disabled")) {
    for (const detail of claudeContextCap(payload.totalChars, ctx.t)) checks.push({ name: "Claude Code context", state: "problem", detail });
  }
  checks.push(seedCheck(ctx, config, seeds));
  checks.push({
    name: "reader",
    state: reader.state === "missing" || reader.state === "unrunnable" ? "problem" : "note",
    detail: [ctx.t.doctor.readerState[reader.state], readerReason].filter(Boolean).join(" "),
    // The same bundled-file causes that seedCheck() repairs; a probe failure is retried instead.
    ...(reader.reason === "missing" || reader.reason === "stale" || reader.reason === "modified"
      ? { repair: repairCommand(ctx, "doctor --fix") } : {}),
  });
  for (const tool of AGENT_TOOLS) {
    if (!isConfigV2(config) || !config.wiring.registrations[registrationKey(tool, scope, destination)]) continue;
    checks.push(skillCheck(ctx, tool));
  }
  const shape = installShape(ctx.paths, undefined, ctx.env);
  const shellCheck = pathCheck(ctx, shape);
  if (shellCheck.change && (!isConfigV2(config)
    || !config.wiring.resources[resourceKey(shellCheck.change.realPath, "shell")])) {
    delete shellCheck.change;
    shellCheck.repair = repairCommand(ctx, "init");
  }
  checks.push(shellCheck);
  const command = commandCheck(ctx, shape);
  if (command) checks.push(command);

  // **Shape-independent, because the failure is.** The check above is about the file a curl
  // install writes; this one is about whether a shell would find *any* `tonedial`, which is the
  // question the skill, the `/tone` command, and `tone.md`'s fallback line all depend on and
  // which nothing asked under npm. The repair stays shape-specific: a missing npm shim is not
  // this tool's to write.
  const found = onPath("tonedial", ctx.env);
  checks.push(
    found !== null
      ? { name: "tonedial on PATH", state: "ok", detail: ctx.t.doctor.commandOnPath(found) }
      : {
          name: "tonedial on PATH",
          state: "problem",
          detail: shape === "curl" ? ctx.t.doctor.commandNotOnPath : ctx.t.doctor.commandNotOnPathNpm,
          ...(shape === "curl" ? { repair: repairCommand(ctx, "doctor --fix") } : {}),
        },
  );

  checks.push({ name: "install", state: "note", detail: ctx.t.doctor.installShape(shape, UPDATE_COMMAND[shape]) });

  suppressBlockedRepairs(checks, diagnosis);

  const problems = checks.filter((c) => c.state === "problem");
  const nativeAttention = (diagnosis.layout.nativeAttention?.legacyConsumers.length ?? 0) > 0 ||
    diagnosis.layout.nativeAttention?.inspectionFailure != null || integrations.some((integration) =>
      integration.configuration !== "configured" || integration.runtime.state !== "available" ||
      integration.trust === "disabled") || hookSettings.some(setting => setting.state === "disabled");
  const inspectionFailure = diagnosis.layout.nativeAttention?.inspectionFailure ?? null;
  const elsewhere = wiredElsewhere(config, ctx.agent);
  // Inspecting global from a folder with its own connections: say so and name `doctor --here`.
  const folder = ctx.agent.live ? folderConnections(config, ctx.cwd) : [];
  const nativeCheckNames = new Set(hookSettings.map(({ tool }) => TARGETS[tool].label));
  // One finding per cause. Before setup, the missing guide and artifact restate the context
  // check; after it, a guide or artifact finding names the file the context summary points to.
  const fileProblem = checks.some((check) => (check.name === "AGENTS.md" || check.name === "TONE.md") && check.state === "problem");
  const derived = diagnosis.layout.kind === "fresh" ? new Set(["AGENTS.md", "TONE.md"])
    : diagnosis.layout.kind === "current" && diagnosis.layout.cause === "repair" && fileProblem ? new Set(["context"])
      : new Set<string>();
  // The default view's findings; `--verbose` adds context but never changes the count.
  const findings = checks.filter((check) => !derived.has(check.name) &&
    (check.state === "problem" || check.repair !== undefined || check === extension || nativeCheckNames.has(check.name)));
  const shownChecks = ctx.flags.verbose ? checks : findings;
  const appHealthy = diagnosis.layout.kind === "current" && diagnosis.layout.cause === "none" && seeds.every(({ state }) => state === "current");

  const lines: string[] = [
    summaryLine(ctx, findings.filter((check) => check.state === "problem").length,
      // Agents that are simply not connected are grouped into one row and are not a notice.
      findings.filter((check) => check.state === "note" && check.detail !== ctx.t.doctor.hookNotConnected).length +
      integrations.reduce((count, integration) => count + integration.duplicates.length, 0) + (folder.length ? 1 : 0) +
      // A settings file that could not be inspected has no check of its own when its agent is not
      // connected. Count it unless a problem already reports that same file's inspection failure.
      (inspectionFailure && !findings.some((check) => check.state === "problem" && check.inspectionFailurePath === inspectionFailure.path) ? 1 : 0)),
    // One health statement: the headline. A row follows it only when there is something to fix.
    ...(appHealthy ? [] : [`  ${ctx.ui.bold(ctx.ui.warn(ctx.t.doctor.applicationHealth))}`]),
    // A healthy setup sends no tone while paused; that is the first thing to know.
    ...offNotice(config.enabled, ctx.t, ctx.ui),
    ...(folder.length ? ["", ...paintLines(ctx.t.doctor.folderConnections(folder.map(({ target }) => target), "tonedial doctor --here"),
      ctx.ui.width - 2, ctx).map((line) => `  ${line}`)] : []),
    ...(nativeAttention ? [
      ...section(ctx.t.doctor.connectionsHeading, ctx.ui),
      ...wrap(ctx.t.doctor.connectionHealth, ctx.ui.width - 2).map((line) => `  ${ctx.ui.warn(line)}`),
      ...(inspectionFailure ? paintLines(ctx.t.errors.contextInspectionFailure(inspectionFailure.path, inspectionFailure.reason),
        ctx.ui.width - 2, ctx).map((line) => `  ${line}`) : []),
    ] : []),
    ...section(ctx.t.doctor.checksHeading, ctx.ui),
    ...renderCheckBlocks(shownChecks, ctx.flags.verbose ? [] : hookSettings, integrations, ctx, new Set(elsewhere.map(({ target }) => target))),
    // A repair receipt presents its new IDs once in native→app order. Completed operations are
    // history: verbose diagnosis lists their rollback commands, and JSON keeps `recovery`.
    ...(showRollbackCommands && ctx.flags.verbose ? inspected.journals.flatMap(({ operationId, state, journal }) =>
      state === "complete" && journal?.retention && inspectRollback(ctx.paths, operationId).allowed
        ? ["", `  ${operationId}  ${ctx.t.doctor.operationState.complete}`, `  tonedial doctor --fix --rollback ${operationId}`]
        : []) : []),
    ...elsewhereReport(elsewhere, ctx),
    ...botReport(ctx, config),
    // Last, so it covers every hook state above it; only a connected agent shows one.
    ...(integrations.length ? ["", ...wrap(ctx.t.doctor.hookSettingScope, ctx.ui.width - 2).map(line => `  ${ctx.ui.dim(line)}`)] : []),
  ];

  // Nothing connected anywhere: the one step that lets a conversation receive this tone.
  if (config.enabled && diagnosis.layout.kind === "current" && integrations.length === 0 && !nativeAttention && !unownedFound && elsewhere.length === 0) {
    lines.push(...nextStep(`tonedial wire ${connectionScopeFlag(ctx.agent, ctx.cwd)}`, ctx.ui));
  }

  return {
    lines,
    json: {
      root: ctx.agent.root,
      live: ctx.agent.live,
      healthy: problems.length === 0,
      appHealthy,
      nativeAttention: nativeAttention || unownedFound,
      fixed: false,
      recovery,
      context: contextJson(diagnosis.layout),
      contextPayload: payload,
      reader,
      integrations,
      hookSettings,
      diff: [],
      checks: checks.map(({ name, state, detail, repair, files }) => ({ name, state, detail, repair: repair ?? null, ...(files ? { files } : {}) })),
      wiredElsewhere: elsewhere,
    },
  };
}

async function runRollback(ctx: Ctx, operationId: string): Promise<CommandResult> {
  const preview = previewRollback(ctx.paths, operationId, ctx.t);
  // A rollback receipt lists targets and outcomes, never the private journal's snapshot bodies.
  const actions = preview.actions.map(({ index, kind, path, realPath, status }) => ({ index, kind, path, realPath, status }));
  const lines = [
    `  ${operationId}`,
    ...wrap(ctx.t.doctor.rollbackStatus[preview.status], ctx.ui.width - 2).map((line) => `  ${ctx.ui.bold(line)}`),
    ...actions.flatMap((action) => [
      `  ${ctx.t.doctor.rollbackAction[action.status]}`,
      `  ${humanText(action.path)}`,
      ...(action.realPath === action.path ? [] : [`  → ${humanText(action.realPath)}`]),
    ]),
  ];
  const json = { operationId, status: preview.status, state: preview.state, actions, unresolved: preview.unresolved };
  if (ctx.flags.dryRun || preview.status !== "ready") {
    return { lines, json: { fixed: false, reason: ctx.flags.dryRun ? "dry-run" : preview.status, rollback: json } };
  }
  if (!ctx.flags.auto) {
    if (!ctx.canPrompt) throw new ApprovalRequired(ctx.t);
    process.stdout.write(`${lines.join("\n")}\n`);
    lines.length = 0;
    if (await confirm(`  ${ctx.t.doctor.rollbackQuestion}`) !== "yes") {
      return { lines: [`  ${ctx.t.wiring.declined}`], json: { fixed: false, reason: "declined", rollback: json } };
    }
  }
  const result = applyRollback(ctx.paths, operationId, ctx.t);
  const fixed = result.state === "rolled-back";
  lines.push(...wrap(ctx.t.doctor.rollbackStatus[fixed ? "rolled-back" : "unresolved"], ctx.ui.width - 2)
    .map((line) => `  ${(fixed ? ctx.ui.success : ctx.ui.warn)(line)}`));
  return { lines, json: { fixed, rollback: { ...json, ...result, status: fixed ? "rolled-back" : "unresolved" } } };
}

/**
 * The seeds in home against the ones this package carries.
 *
 * An npm update replaces the code and never touches `~/.tonedial/`, so a corrected anchor would
 * otherwise never reach an existing user. `doctor --fix` refreshes generated application files.
 */
/**
 * Folder artifacts the reader would refuse: missing, altered or no longer matching the recorded
 * digest. Grouped by finding, each reason once with its affected folders; healthy folders add no row.
 */
function folderCheck(ctx: Ctx, config: Config): Check | null {
  const groups = new Map<string, string[]>();
  let repairable = true;
  for (const [folder, tone] of Object.entries(config.folders ?? {})) {
    const view = folderView(config, tone);
    const expected = compile(toCompileInput(view));
    const planned = boundedChange(ctx, folderArtifactPath(ctx.paths.root, folder), (before) => before, undefined, ctx.paths.root);
    const reason = planned.change === null ? planned.error
      : planned.change.before === null ? ctx.t.doctor.toneNotWritten
        : planned.change.before !== expected || toFolderTone(view).sha256 !== tone.sha256 ? ctx.t.doctor.toneDisagrees : null;
    if (reason === null) continue;
    repairable &&= planned.change !== null;
    groups.set(reason, [...groups.get(reason) ?? [], folder]);
  }
  if (groups.size === 0) return null;
  const humanDetail = [...groups].map(([reason, paths]) => [reason, ...paths.map(humanText)].join("\n"));
  return {
    name: "folder tones",
    state: "problem",
    detail: [...groups].map(([reason, paths]) => [reason, ...paths].join("\n")).join("\n"),
    humanDetail,
    ...(repairable ? { repair: repairCommand(ctx, "doctor --fix") } : {}),
  };
}

/** A tone does not follow a moved or deleted folder. Global only: another scope says nothing about it. */
function goneFolders(ctx: Ctx, config: Config): Check[] {
  if (!ctx.agent.live) return [];
  const library = inspectPresetLibrary(ctx.paths.presets, ctx.t);
  return Object.entries(config.folders ?? {}).flatMap(([folder, tone]): Check[] => {
    try { if (statSync(folder).isDirectory()) return []; } catch { /* Reported below, never repaired here. */ }
    const name = library.entries.find(({ preset }) => preset.slug === tone.preset)?.preset.displayName ?? ctx.t.preset.unsaved;
    return [{ name: ctx.t.bots.folderGone(basename(folder)), state: "note", detail: `${ctx.t.bots.folderGoneDetail(humanText(name))}\n${folder}`, repair: "tonedial bots" }];
  });
}

/** A bot its own tool runs has an extension there; the other checks read agents' hooks. */
function hostCheck(ctx: Ctx, config: Config, bot: Bot): Check {
  const via = botConnection(ctx.paths, config, bot, ctx.env, ctx.t)!;
  if (via.state === "connected") return { name: via.label, state: "ok", detail: ctx.t.bots.connectedNow(via.label) };
  const conflict = via.state === "needs-attention" && isConfigV2(config) ? hostConflict(ctx.paths, config, bot, ctx.t) : null;
  const repair = conflict === null ? connectionRepair(via, botFlag(ctx.flags.bot ?? botRef(findBots(ctx.env).bots, bot))) : null;
  return { name: via.label, state: via.state === "not-connected" ? "note" : "problem", detail: conflict ?? connectionProblem(ctx, via), ...(repair ? { repair } : {}) };
}

/** How many of each tool's bots a connection reaches; `tonedial bots` names them. */
function botReport(ctx: Ctx, config: Config): string[] {
  if (!ctx.agent.live) return [];
  const { bots } = findBots(ctx.env);
  const rows = BOT_TOOLS.flatMap((tool) => {
    const states = bots.filter((bot) => bot.tool === tool)
      .map((bot) => botConnection(ctx.paths, config, bot, ctx.env, ctx.t)?.state ?? "not-connected");
    const counts = (["connected", "not-connected", "needs-attention", "hook-off"] as const)
      .flatMap((state) => { const count = states.filter((other) => other === state).length; return count ? [ctx.t.bots.counted(count, ctx.t.bots.state[state])] : []; });
    return counts.length ? wrap(counts.join(", "), Math.max(20, ctx.ui.width - 13)).map((line, index) => `  ${padEnd(index ? "" : BOT_TOOL_LABELS[tool], 11)}${line}`) : [];
  });
  return rows.length ? [...section(ctx.t.bots.heading, ctx.ui), ...rows] : [];
}

function seedCheck(ctx: Ctx, config: Config, seeds: readonly SeedInspection[]): Check {
  // Zero means `init` never ran, which `use` and `wire` reach on their own and which nothing is
  // wrong with. A version behind the package's is the real finding: it means this home holds
  // anchors an update has already corrected.
  if (config.seedVersion === 0) {
    return { name: "seeds", state: "note", detail: ctx.t.doctor.seedsNotRun, repair: repairCommand(ctx, "init") };
  }
  const stale = seeds.filter((entry) => entry.state !== "current");
  return stale.length === 0
    ? { name: "seeds", state: "ok", detail: ctx.t.doctor.seedsOk(SEED_VERSION) }
    : {
        name: "seeds",
        state: "problem",
        detail: ctx.t.doctor.seedsAttention,
        files: stale.map(({ seed, state }) => ({ path: seed.path, reason: state as Exclude<SeedState, "current"> })),
        ...(stale.every(({ state }) => state === "missing" || state === "stale" || state === "modified") ? { repair: repairCommand(ctx, "doctor --fix") } : {}),
      };
}

/** Whether the skill is linked, copied, someone else's, or simply not installed. */
function skillCheck(ctx: Ctx, tool: AgentTool): Check {
  const path = skillPath(ctx.agent, tool);
  const name = `${TARGETS[tool].label} skill`;
  const source = join(ctx.paths.skill, SKILL_NAME);
  if (!existsSync(source)) {
    return { name, state: "note", detail: ctx.t.doctor.skillNotSeeded, repair: repairCommand(ctx, "init") };
  }
  switch (inspectSkill(ctx.agent, tool, source)) {
    case "linked":
      return { name, state: "ok", detail: ctx.t.doctor.skillLinked };
    case "copied":
      return { name, state: "ok", detail: ctx.t.doctor.skillCopied };
    case "foreign": {
      // Another installer's ToneDial skill works as it is; only one from another version needs a note.
      const external = externalSkill(path, source);
      if (external === null) return { name, state: "problem", detail: ctx.t.doctor.skillForeign(path) };
      return external === "matching"
        ? { name, state: "ok", detail: ctx.t.doctor.skillForeign(realpathSync(path)) }
        : { name, state: "note", detail: ctx.t.doctor.skillDiffers(realpathSync(path)) };
    }
    default:
      return { name, state: "note", detail: ctx.t.doctor.skillNotLinked, repair: repairCommand(ctx, `wire ${tool}`) };
  }
}

/**
 * The `tonedial` command itself. Only a curl install creates one — npm owns its own shim — and
 * without this check `doctor` reported a healthy install whose PATH line pointed at an empty
 * directory, which is the state the whole npm-less channel shipped in.
 */
function commandCheck(ctx: Ctx, shape: InstallShape): Check | null {
  if (shape !== "curl") return null;
  const path = ctx.paths.command;
  const repair = `curl -fsSL https://raw.githubusercontent.com/awesometic/tonedial/main/install.sh | TONEDIAL_HOME="${shellQuote(ctx.paths.root)}" sh -s -- --repair ${connectionScopeFlag(ctx.agent, ctx.cwd)}`;
  const expected = shimScript(ctx.paths.lib, ctx.paths.root);
  // Planning performs the lstat/open/fstat/read with O_NONBLOCK and rejects directories, devices,
  // FIFOs, and races before any bytes are consumed. The same planned change supplies the mode
  // snapshot, so this check does not reopen a target after it was inspected.
  const planned = boundedChange(ctx, path, () => expected, 0o755, ctx.paths.root);
  if (planned.change === null) {
    return { name: "tonedial", state: "problem", detail: planned.error };
  }
  const change = planned.change;
  if (change.before === null) {
    return {
      name: "tonedial",
      state: "problem",
      detail: ctx.t.doctor.commandMissing(path),
      repair,
    };
  }
  if (change.before !== expected) {
    return {
      name: "tonedial",
      state: "problem",
      detail: ctx.t.doctor.commandStale(path),
      repair,
    };
  }
  if (!((change.snapshot.mode ?? 0) & 0o111)) {
    return {
      name: "tonedial",
      state: "problem",
      detail: ctx.t.doctor.commandNotExecutable(path),
      repair,
    };
  }
  return { name: "tonedial", state: "ok", detail: ctx.t.doctor.commandAt(path) };
}

/** The PATH line, which is the only reason the command above is found by name. */
function pathCheck(ctx: Ctx, shape: InstallShape): Check {
  // Every rc file this tool could have written, not just the one `$SHELL` names today. Someone
  // who installed under bash and moved to zsh had the line looked for in `.zshrc`, found absent,
  // and reported clean — while it sat in `.bash_profile` doing nothing.
  let found: { path: string; state: "current" | "stale" } | undefined;
  for (const path of candidateRcPaths(ctx.agent, ctx.env)) {
    const inspected = boundedChange(ctx, path, (before) => before);
    if (inspected.change === null) {
      return { name: "PATH line", state: "problem", detail: inspected.error };
    }
    const state = pathLineState(inspected.change.before, ctx.paths.bin, ctx.env.SHELL);
    if (state !== "absent") {
      found = { path, state };
      break;
    }
  }

  if (found?.state === "current") return { name: "PATH line", state: "ok", detail: ctx.t.doctor.pathLineAt(found.path) };
  if (found?.state === "stale") {
    if (!ctx.agent.live || found.path !== rcPath(ctx.agent, ctx.env)) {
      return { name: "PATH line", state: "problem", detail: `${ctx.t.doctor.pathLineStale(found.path, ctx.paths.bin)} ${ctx.t.doctor.pathLineOutsideScope}` };
    }
    const repair = boundedChange(
      ctx,
      found.path,
      (before) => withPathLine(before, ctx.paths.bin, ctx.env.SHELL),
    );
    if (repair.change === null) return { name: "PATH line", state: "problem", detail: repair.error };
    return {
      name: "PATH line",
      state: "problem",
      detail: ctx.t.doctor.pathLineStale(found.path, ctx.paths.bin),
      repair: repairCommand(ctx, "doctor --fix"),
      change: repair.change,
    };
  }
  // Absent is normal for an npm install, where npm owns the entry — and a real problem for a
  // curl one, where this line is the only reason a bare `tonedial` resolves at all.
  const rc = rcPath(ctx.agent, ctx.env);
  if (shape !== "curl") return { name: "PATH line", state: "note", detail: ctx.t.doctor.pathLineNotNeeded(shape) };
  if (!ctx.agent.live) return { name: "PATH line", state: "problem", detail: `${ctx.t.doctor.pathLineMissingForCurl} ${ctx.t.doctor.pathLineOutsideScope}` };
  const repair = boundedChange(ctx, rc, (before) => withPathLine(before, ctx.paths.bin, ctx.env.SHELL));
  if (repair.change === null) return { name: "PATH line", state: "problem", detail: repair.error };
  return {
    name: "PATH line",
    state: "problem",
    detail: ctx.t.doctor.pathLineMissingForCurl,
    repair: repairCommand(ctx, "doctor --fix"),
    change: repair.change,
  };
}

/**
 * An agent this scope has no connection for whose hook file still runs this state root's reader:
 * entries no record owns, or a global hook only earlier-version project records keep. Exact
 * entries, in the current shape or one an earlier release wrote, are adopted by
 * `doctor --fix --tools`; edited ones get guidance only (decision D5).
 */
function unownedCheck(ctx: Ctx, config: Config, tool: AgentTool, blocked: boolean): Check | null {
  const name = TARGETS[tool].label;
  const path = ctx.agent.hookFile(tool);
  // A blocked layout refuses every repair, so it gets the finding without the step that follows;
  // the context finding above it carries the command that unblocks it.
  const finding = (fact: string, step: string) => blocked ? fact : `${fact}\n${step}`;
  const riding = ctx.agent.live ? riders(config, tool, ctx.env, ctx.cwd) : [];
  if (riding.length) {
    return { name, state: "problem", repair: `tonedial unwire ${tool} --global`,
      detail: finding(ctx.t.doctor.orphanedHook(path, riding.map(({ destination }) => humanText(destination!))), ctx.t.doctor.orphanedRemove) };
  }
  const inspected = boundedChange(ctx, path, (before) => before).change;
  if (inspected === null || inspected.before === null) return null;
  try {
    let remaining = inspected.before;
    for (const resource of isConfigV2(config) ? Object.values(config.wiring.resources) : []) {
      if (resource.kind !== "hook" || resource.path !== inspected.realPath) continue;
      for (const consumer of resource.consumers) {
        const recorded = recordedHook(resource, consumer);
        if (recorded) remaining = withoutHook(remaining, recorded, path, ctx.t, "document");
      }
    }
    if (!runsReader(remaining, readerPath(ctx.paths.root), path, ctx.t)) return null;
    const released = releasedDelivery(remaining, tool, ctx.paths.root, process.execPath, path, ctx.t);
    return released !== null
      ? { name, state: "problem", detail: released.current
          ? finding(ctx.t.doctor.unrecordedEntries(path), ctx.t.doctor.unrecordedAdopt)
          : finding(ctx.t.doctor.unrecordedEarlier(path), ctx.t.doctor.unrecordedUpdate),
          repair: repairCommand(ctx, `doctor --fix --tools ${tool}`) }
      : { name, state: "problem",
          detail: finding(ctx.t.doctor.unrecordedEdited(path), ctx.t.doctor.unrecordedEditedNext(repairCommand(ctx, `doctor --fix --tools ${tool}`))) };
  } catch {
    // A file that does not parse is not evidence of ours; the checks that read it report it.
    return null;
  }
}

/** One tool's region: absent, present and current, present and stale, present and damaged. */
function wiringCheck(ctx: Ctx, tool: AgentTool, shownPath: WiredAt, registered: boolean): Check {
  const target = TARGETS[tool];
  const name = target.label;
  // A native target has no legacy region. An unregistered Antigravity hooks file is not evidence
  // of a ToneDial connection, so leave it to the common hook-setting guidance below.
  if (target.delivery === null) {
    return { name, state: "note", detail: ctx.t.doctor.hookNotConnected };
  }
  const path = ctx.agent.wiredFile(tool);
  // Legacy delivery is inspected only; new setup uses the native pair route. Without a recorded
  // connection there is nothing to withhold: the agent is simply not connected.
  const withheld = registered ? ctx.t.doctor.legacyRepairWithheld : ctx.t.doctor.hookNotConnected;

  // Use the shared bounded planner even for inspection. It rejects a directory, FIFO, device,
  // dangling link, invalid text, or replacement race before a command-level read can hang or
  // throw past `doctor --json`.
  const inspected = boundedChange(ctx, path, (before) => before);
  if (inspected.change === null) {
    return { name, state: "problem", detail: inspected.error, inspectionFailurePath: path };
  }
  const text = inspected.change.before;

  if (text === null) {
    if (!existsSync(ctx.agent.home(tool))) return { name, state: "absent", detail: ctx.t.doctor.notInstalled };
    return { name, state: "note", detail: withheld };
  }

  // **The hook is asked about as a hook.** Its file is JSON with no marker to find, and the
  // question a person needs answered is the same one a region answers: is this wiring here, and
  // does it point at an artifact that exists. Asked of `hooks.ts` directly rather than through a
  // helper over both deliveries: a boolean cannot carry the three answers the region branch needs
  // — absent, edited by hand, matching — so one would have had a caller and a dead half.
  if (target.delivery === "hook") {
    let present: boolean;
    try {
      present = hasHook(text, hookCommand(shownPath.toneAbsolute, shownPath.home), path, ctx.t);
    } catch {
      // The bounded planner proved the file is readable; its JSON/shape is still not ours to
      // replace. Do not surface parser details, which can include a snippet of user content.
      return {
        name,
        state: "problem",
        detail: ctx.t.errors.unreadableTarget(path, "invalid hook settings"),
        inspectionFailurePath: path,
      };
    }
    if (present) {
      return existsSync(ctx.paths.tone)
        ? { name, state: "ok", detail: ctx.t.doctor.hookPresent(hookEvent(tool)) }
        : {
            name,
            state: "problem",
            detail: ctx.t.doctor.hookDangling(ctx.paths.tone),
            repair: "tonedial compile",
          };
    }
    return { name, state: "note", detail: withheld };
  }

  const content = regionContent(shownPath.tonePath);
  let found;
  try {
    found = find(text);
  } catch (cause) {
    // Damage, not drift. `--fix` deliberately cannot repair it: which bytes are ours is exactly
    // what a duplicated or unclosed marker makes unknowable, and guessing deletes someone's
    // configuration.
    return {
      name,
      state: "problem",
      detail: ctx.t.doctor.damagedRegion(path, (cause as RegionError).message),
      inspectionFailurePath: path,
    };
  }

  if (!found) {
    return { name, state: "note", detail: withheld };
  }
  if (found.content === content) return { name, state: "ok", detail: ctx.t.doctor.imported };

  return { name, state: "problem", detail: ctx.t.doctor.editedByHand };
}

/** A repair a user can paste. Under `--global` it has to carry the flag, or running it
 *  repairs a destination it was not pointed at, and leaves the diagnosed one as it was. */
function repairCommand(ctx: Ctx, rest: string): string {
  return `tonedial ${rest} ${connectionScopeFlag(ctx.agent, ctx.cwd)}`;
}

/** The report's first line: what needs fixing and what is worth reading, before the details. */
function summaryLine(ctx: Ctx, problems: number, notices: number): string {
  const text = problems + notices === 0 ? ctx.t.doctor.healthy : ctx.t.doctor.summary(problems, notices);
  return `  ${ctx.ui.bold((problems ? ctx.ui.warn : ctx.ui.success)(text))}`;
}

const MARK: Record<State, string> = { ok: "ok", problem: "!", note: "·", absent: "·" };

/** Group presentation only; JSON retains each registration and its individual state. */
function elsewhereReport(rows: Elsewhere[], ctx: Ctx): string[] {
  if (rows.length === 0) return [];
  const groups = new Map<string, Elsewhere[]>();
  for (const row of rows) {
    const key = JSON.stringify([row.scope, row.destination]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  const lines = section(ctx.t.doctor.wiredElsewhere, ctx.ui);
  for (const group of groups.values()) {
    const { scope, destination } = group[0]!;
    // Each row names its scope, so the directory they share is printed once, after them.
    for (const state of ["ok", "unwired", "gone"] as const) {
      const targets = group.filter(row => row.state === state).map(row => row.target);
      if (targets.length === 0) continue;
      const detail = state === "ok" ? ctx.t.doctor.destinationPresent
        : state === "gone" ? ctx.t.doctor.destinationGone : ctx.t.doctor.destinationUnwired;
      lines.push(...wrap([scopeToken(ctx.t, scope), targets.join(", "), detail].join(" · "), ctx.ui.width - 2)
        .map(line => `  ${state === "ok" ? line : ctx.ui.warn(line)}`));
    }
    lines.push(`  ${humanText(destination)}`);
    if (group.some(row => row.state !== "ok")) {
      const scopeFlag = connectionScopeFlag({ live: scope === "global", root: destination }, ctx.cwd);
      lines.push(...wrap(ctx.t.doctor.inspectScope, ctx.ui.width - 4).map(line => `    ${line}`),
        `    ${ctx.ui.accent(humanText(`tonedial doctor ${scopeFlag}`))}`,
        ...wrap(ctx.t.doctor.disconnectScope, ctx.ui.width - 4).map(line => `    ${line}`),
        `    ${ctx.ui.accent(humanText(`tonedial eject ${scopeFlag}`))}`);
    }
    lines.push("");
  }
  lines.pop();
  return lines;
}

/**
 * A line that is a command or a path stays whole and takes the accent; prose wraps. The kind is
 * decided before wrapping, because a wrapped continuation can begin with `tonedial `.
 */
function paintLines(text: string, width: number, ctx: Ctx, prose: Paint = (line) => line): string[] {
  return text.split("\n").flatMap((line) => {
    const shown = humanText(line);
    return isCopyableLine(shown) ? [ctx.ui.accent(shown)] : wrap(shown, width).map(prose);
  });
}

function report(check: Check, ctx: Ctx): string[] {
  const paint =
    check.state === "problem" ? ctx.ui.warn : check.state === "ok" ? ctx.ui.success : ctx.ui.dim;
  const head = `  ${paint(MARK[check.state])} ${ctx.ui.bold(humanText(checkHeading(check.name, ctx)))}`;
  // Keep the marker and check name together, then give every detail a stable four-cell hanging
  // indent. A fixed name column made a narrow doctor report spend most of its width on padding.
  // Only the status facts of a healthy check recede; what the user still has to do, and any
  // notice the headline counts, stays at normal weight.
  const width = ctx.ui.width - 6;
  const body = check.files?.length ? [] : [
    ...(check.humanDetail ?? [check.detail]).flatMap((text) => paintLines(text, width, ctx, check.state === "ok" ? ctx.ui.dim : undefined)),
    ...[...(check.guidance ?? []), ...(check.notices ?? [])].flatMap((text) => paintLines(text, width, ctx)),
  ];
  const lines = [head, ...body.map((line) => `    ${line}`),
    ...(check.verbatim ?? []).map((line) => `      ${humanText(line)}`)];
  if (check.files?.length) {
    lines.push(`    ${humanText(ctx.paths.root)}`);
    for (const reason of ["missing", "stale", "modified", "foreign", "unreadable"] as const) {
      const files = check.files.filter(file => file.reason === reason);
      if (!files.length) continue;
      lines.push(...wrap(ctx.t.doctor.seedReason[reason], ctx.ui.width - 6).map(line => `    ${line}`));
      for (const file of files) {
        lines.push(...wrap(humanText(relative(ctx.paths.root, file.path)), ctx.ui.width - 8).map(line => `      ${line}`));
      }
    }
  }
  // Inside the block it repairs, not at the section margin where it read as a separate step.
  if (check.repair) lines.push(`    ${ctx.ui.accent(humanText(check.repair))}`);
  return lines;
}

const SKILL_SUFFIX = " skill";

function skillTool(name: string): AgentTool | undefined {
  return name.endsWith(SKILL_SUFFIX) ? AGENT_TOOLS.find((tool) => `${TARGETS[tool].label}${SKILL_SUFFIX}` === name) : undefined;
}

function checkHeading(name: string, ctx: Ctx): string {
  const heading = ctx.t.doctor.checkHeading;
  const skill = skillTool(name);
  if (skill !== undefined) return heading.skill(TARGETS[skill].label);
  switch (name) {
    case "seeds": return ctx.t.doctor.seedsHeading;
    case "context": return heading.context;
    case "reader": return heading.reader;
    case "PATH line": return heading.pathLine;
    case "tonedial on PATH": return heading.onPath;
    case "install": return heading.install;
    case "Claude Code context": return heading.claudeContext;
    case "folder tones": return ctx.t.folder.listHeading;
    default: return name;
  }
}

/** Consecutive skill checks with one state and detail read as one row listing their hosts. */
function groupSkillChecks(checks: readonly Check[], ctx: Ctx): Check[] {
  const out: Check[] = [];
  let run: Check[] = [];
  const flush = () => {
    if (run.length > 1) {
      out.push({ name: "skills", state: run[0]!.state,
        detail: `${run[0]!.detail} · ${run.map((check) => TARGETS[skillTool(check.name)!].label).join(", ")}` });
    } else out.push(...run);
    run = [];
  };
  for (const check of checks) {
    const groupable = skillTool(check.name) !== undefined && check.repair === undefined && !check.files?.length && check.humanDetail === undefined;
    if (groupable && run.length && run[0]!.state === check.state && run[0]!.detail === check.detail) {
      run.push(check);
      continue;
    }
    flush();
    if (groupable) run.push(check);
    else out.push(check);
  }
  flush();
  return out.map((check) => check.name === "skills" ? { ...check, name: ctx.t.doctor.checkHeading.skills } : check);
}

/** Render the human report without changing the individual machine checks. */
function renderCheckBlocks(
  checks: readonly Check[],
  settings: readonly HookSetting[],
  integrations: readonly NativeIntegration[],
  ctx: Ctx,
  elsewhereTools: ReadonlySet<string> = new Set(),
): string[] {
  const unconnected = settings.filter((setting) => {
    const check = checks.find(({ name }) => name === TARGETS[setting.tool].label);
    return check !== undefined &&
      !integrations.some(({ tool }) => tool === setting.tool) &&
      (check.state === "absent" || check.detail === ctx.t.doctor.hookNotConnected) && check.repair === undefined;
  });
  const unconnectedNames = new Set(unconnected.map(({ tool }) => TARGETS[tool].label));
  const grouped = groupSkillChecks(checks, ctx);
  const lastAgentIndex = grouped.findLastIndex((check) => settings.some(({ tool }) => TARGETS[tool].label === check.name));
  const blocks: string[][] = [];
  for (let index = 0; index < grouped.length; index++) {
    const check = grouped[index]!;
    if (!unconnectedNames.has(check.name)) {
      blocks.push(report(check, ctx));
    }
    if (index === lastAgentIndex && unconnected.length) {
      blocks.push(unconnectedReport(unconnected, elsewhereTools, ctx));
    }
  }
  return blocks.flatMap((block, index) => index === 0 ? block : ["", ...block]);
}

/** An agent that is connected in another scope is not connected in this one, and says so. */
function unconnectedReport(settings: readonly HookSetting[], elsewhereTools: ReadonlySet<string>, ctx: Ctx): string[] {
  const labels = (registered: boolean) => settings.filter(({ tool }) => elsewhereTools.has(tool) === registered).map(({ tool }) => TARGETS[tool].label);
  const nowhere = labels(false);
  const elsewhere = labels(true);
  return [
    `  ${ctx.ui.dim(MARK.note)} ${ctx.ui.bold(ctx.t.doctor.hookGroupHeading)}`,
    ...[...nowhere.length ? [ctx.t.doctor.hookGroupUnknown(nowhere)] : [], ...elsewhere.length ? [ctx.t.doctor.hookGroupElsewhere(elsewhere)] : []]
      .flatMap(text => wrap(text, ctx.ui.width - 4)).map(line => `    ${line}`),
  ];
}
