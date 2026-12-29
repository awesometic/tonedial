// Localized interface copy and editable role defaults; behavior anchors stay in English.
// Each catalogue is complete by type, not filled from a runtime English fallback.

import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync, statSync, type BigIntStats } from "node:fs";
import { dirname } from "node:path";

import type { SettingKey } from "./config.ts";
import type { Persona } from "./combos.ts";
import type { AddressFrequency, SpeechLevel } from "./compile.ts";
import type { RecoveryPhase } from "./operations.ts";
import { ja } from "./locales/ja.ts";
import { zh } from "./locales/zh.ts";
import { es } from "./locales/es.ts";

export type RoleDefaults = Pick<Persona, "address" | "user" | "agent">;
const role = (self_ref: string, user_ref: string, user: string, agent: string): RoleDefaults => ({
  address: { self_ref, user_ref }, user, agent,
});

export const LANGUAGES = ["en", "ko", "ja", "zh", "es"] as const;
export type Language = (typeof LANGUAGES)[number];

export function isLanguage(value: string): value is Language {
  return (LANGUAGES as readonly string[]).includes(value);
}

/** Every string the interactive flows show. Keys are stable; the text is not. */
export type Catalogue = {
  /** Shown once at `init`, in the language the user picked. */
  init: {
    welcome: string;
    toneHeading: string;
    toneUse: string;
    connectionsHeading: string;
    resultHeading: string;
    /** Heading of the app-file pass when init runs on existing state. */
    refreshHeading: string;
    preset: string;
    userRef: string;
    selfRef: string;
    safeword: string;
    safewordSkip: string;
    safewordSuggestion: (suggestion: string) => string;
    done: string;
    installHint: string;
    /** After a state-only setup: nothing reaches an agent until a connection exists. */
    noConnections: string;
    /** Explicit opt-in picker; unverified integrations are never pre-checked. */
    tools: string;
    /** What --auto decided, as a notice rather than a question. */
    /**
     * `tools` is null for a state-only run rather than an empty string.
     *
     * It was a string, and `--tools none` joined an empty list into it, so both languages
     * printed a sentence with a hole in it: "chose caring-brother, wiring ".
     */
    autoChose: (preset: string, tools: string | null) => string;
    risk: string;
  };
  /** One line per bundled preset, keyed by slug. Not a translation of the display name. */
  presets: Record<string, string>;
  /** A phrase a person would actually say to that character, keyed by preset slug. */
  safewords: Record<string, string>;
  /**
   * What each axis observes, and what its extremes look like, keyed by axis.
   *
   * **This is the sharpest edge in the file and it never reaches `tone.md`.** An anchor is an
   * instruction the agent reads; a hint is an explanation a person reads. Writing a hint that
   * becomes a second per-language anchor set is how the decision that collapsed anchors to one
   * English set gets undone — so a hint says what the axis owns, never what the agent must do.
   */
  axisHints: Record<string, { owns: string; low: string; high: string }>;
  /** One line per settable key that is not an axis, keyed by `SETTING_KEYS`. */
  settingHints: Record<SettingKey, string>;
  /**
   * What the commands say and refuse.
   *
   * **Functions rather than templates with placeholders.** A `{axis} takes {min} to {max}`
   * string puts the argument order in the translator's hands and the type checker's blind spot;
   * a function signature puts it in the type. A language that needs the values in another order
   * writes them in another order, and a missing one does not compile.
   */
  cli: Messages;
};

/**
 * Grouped by what a user was doing, not by which file emits it — a translator reads these in
 * order and needs the neighbouring message, not the neighbouring module.
 */
export type Messages = {
  benchmark: {
    plan: (suite: string, count: number) => string;
    saved: (done: number, total: number) => string;
    usage: string;
    failed: string;
    summary: Record<"caption" | "model" | "preset" | "control" | "tone" | "change" | "missing", string>;
    duplicate: (flag: string) => string;
    errors: Record<string, string>;
  };
  test: {
    missingConfig: string;
    unsupportedProvider: (provider: string) => string;
    noProvider: string;
    providerRequired: (commands: readonly string[]) => string;
    /** The requested provider is missing; `alternative` names an installed one to run instead. */
    providerUnavailable: (provider: string, alternative: { label: string; command: string } | null) => string;
    targetUnavailable: (path: string) => string;
    terminalRequired: string;
    chooseProvider: string;
    starting: (provider: string) => string;
    planned: (provider: string) => string;
    savedTone: (name: string) => string;
    folder: string;
    previewTone: (name: string) => string;
    usageConsent: string;
    usageDeclined: string;
    interpretationCaveat: string;
    protection: string;
    automationCaveat: string;
    /** The preview sends the tone once, without hook refresh, so only early replies represent it. */
    driftCaveat: string;
    cost: string;
    history: string;
    launchFailed: (provider: string) => string;
    selectionCancelled: string;
    /** After a preview exits cleanly: keep the previewed preset, or connect an agent. */
    afterPreset: string;
    afterConnect: string;
  };
  delivery: {
    on: string;
    off: string;
    alreadyOn: string;
    alreadyOff: string;
    openConversation: string;
    offNotice: string;
    status: (enabled: boolean) => string;
  };
  /** Bots: named folders that other tools keep, each with a tone of its own. */
  bots: {
    ambiguous: (name: string, count: number) => string;
    notFound: (name: string) => string;
    toneOf: (name: string) => string;
    applied: (name: string, preset: string) => string;
    unsupportedAgent: (agent: string | null) => string;
    connectedNow: (agent: string) => string;
    notConnectedYet: (agent: string) => string;
    connectionAttention: (agent: string) => string;
    count: (count: number) => string;
    columns: { name: string; tone: string; connection: string; agent: string };
    projects: string;
    /** Notes in parentheses after a tone's name. */
    inherited: string;
    fromParent: string;
    edited: string;
    state: Record<"connected" | "not-connected" | "needs-attention" | "hook-off", string>;
    searched: Record<"found" | "missing" | "unreadable", string>;
    configuredOnly: string;
    allOff: string;
    none: string;
    checked: string;
    foundBeforeSetup: (count: number) => string;
    setupFirst: string;
    sharedNow: (name: string, agents: string | null) => string;
    elsewhere: string;
    /** The arrow-key list. */
    tooSmall: string;
    keys: string;
    pickKeys: string;
    help: readonly string[];
    noTone: string;
    noAgent: string;
    enterConnects: (agent: string) => string;
    hookOff: (agent: string) => string;
    offHere: string;
    moved: string;
    /** Choosing a tone for one place. */
    presetColumn: string;
    addressColumn: string;
    inUse: string;
    startFrom: string;
    createNew: string;
    createNewNote: string;
    followShared: (shared: string) => string;
    followSharedNote: string;
    soul: string;
    newPreset: string;
    createIntroduction: (preset: string) => string;
    nextDial: string;
    /** The one review before writing. */
    toneChange: (from: string, to: string) => string;
    toneKept: (tone: string) => string;
    connectionPlan: (agent: string) => string;
    losesEdits: string;
    botFolder: string;
    recordsTone: string;
    recordsBoth: string;
    /** What was configured. */
    followsShared: (name: string) => string;
    recordRemoved: (name: string) => string;
    connectedBot: (name: string) => string;
    savedAs: (slug: string) => string;
    hookConfigured: (agent: string) => string;
    oneStep: string;
    claudeStep: string;
    notObserved: string;
    another: string;
    /** A bot whose folder is gone. */
    missingFolder: (tone: string) => string;
    moveTone: string;
    removeRecord: string;
    leaveRecord: string;
    presetStays: string;
    moveWhere: (tone: string) => string;
    moveReplaces: string;
    recordUnreadable: string;
    /** One line per place in `show`, `list`, `set` and `doctor`. */
    toneOfTool: (tool: string, name: string) => string;
    connectedVia: (agents: string, global: boolean) => string;
    hookUnrecorded: (agent: string) => string;
    separateTones: (bots: number, projects: number, missing: number) => string;
    place: (bot: boolean, name: string) => string;
    usedBy: (places: string) => string;
    toneChanged: (name: string) => string;
    toneSame: (name: string) => string;
    drifted: string;
    heading: string;
    counted: (count: number, state: string) => string;
    folderGone: (name: string) => string;
    folderGoneDetail: (tone: string) => string;
    /** Setup's last step. */
    found: (count: number, tools: string) => string;
    setSeparately: string;
    setLater: string;
    /** A bot run by its own tool: files installed there, and that tool's own command that switches them on. */
    hostOff: (tool: string) => string;
    /** Shown instead of running the command when it would also switch other extensions. */
    hostManual: (tool: string) => string;
    connectionPlanShared: (tool: string) => string;
    everyBot: (tool: string) => string;
    toolFolder: (tool: string) => string;
    runsAfter: string;
    runsFirst: string;
    runOnly: string;
    applyAndRun: (count: number) => string;
    runAndRemove: (count: number) => string;
    disableFailed: (tool: string, command: string) => string;
    otherToolFolder: (tool: string, setting: string) => string;
    extensionLinked: (path: string) => string;
    extensionForeign: (path: string) => string;
    switchedOffAlready: (tool: string, command: string) => string;
    commandMissing: (tool: string) => string;
    nameTheBot: (tool: string, command: string) => string;
    extensionInstalled: (tool: string, shared: boolean) => string;
  };
  /** Folder tones: which tone a command acts on and what stays unchanged. */
  folder: {
    thisFolder: string;
    shared: string;
    assigned: string;
    sharedKept: string;
    released: string;
    releasedToParent: string;
    missing: string;
    home: string;
    off: string;
    onButSharedOff: string;
    listHeading: string;
    notFound: string;
    missingFolder: (path: string) => string;
    readerOutdated: string;
    reservedSlug: string;
    reservedPreset: string;
    inheritedShared: string;
    inheritedFolder: string;
    state: (enabled: boolean) => string;
  };
  axis: {
    range: (axis: string, given: string) => string;
    unknown: (name: string, nearest: string | null) => string;
    /** The `set` fall-through, where the key is neither an axis nor one of `SETTING_KEYS`. */
    notSettable: (name: string, nearest: string | null) => string;
    reset: (axis: string, level: number) => string;
    resetAll: (deselected: string | null) => string;
    /** The way back after a full reset deselected a preset, and what that way cannot bring back. */
    resetRestore: string;
    resetRestoreUnsaved: string;
    nothingChanged: string;
    settingsSaved: string;
    settingsUnchanged: string;
    needsPair: (given: string) => string;
    needsArgument: string;
    subagentUnsupported: string;
  };
  preset: {
    activeUnknown: string;
    /** `list` with no config yet: nothing is active and nothing needs repair. */
    notSetUp: string;
    unavailable: (slug: string, reason: string) => string;
    conflict: (slug: string, recoveredSlug: string) => string;
    activeConflict: (slug: string) => string;
    active: (name: string) => string;
    /** The state word beside a preset in `list`; `active` names the preset for `use`. */
    activeState: string;
    unknown: (slug: string, known: string[], suggestion: { slug: string; command: string } | null) => string;
    saved: (slug: string, count: number) => string;
    savedTarget: (slug: string) => string;
    notApplied: string;
    bundledSlug: (slug: string) => string;
    /** Why `edit` refuses one, which is not why `import` and `save` do. */
    bundledNotEditable: (slug: string) => string;
    editSaved: (slug: string) => string;
    editAxesKept: (unsaved: boolean) => string;
    slugNotEditable: (was: string, tried: string) => string;
    noLatin: (name: string) => string;
    nameTooLong: (given: number, cap: number) => string;
    replaced: (slug: string) => string;
    imported: (slug: string, replaced: boolean) => string;
    unreadable: (path: string, reason: string) => string;
    fileNotFound: (path: string) => string;
    notJson: (path: string, reason: string) => string;
    notJsonRemote: (url: string) => string;
    noSlug: (path: string) => string;
    notAPreset: (name: string) => string;
    slugTooLong: (given: number, cap: number) => string;
    needsDisplayName: string;
    saveSlugUnknown: (slug: string) => string;
    saveAsNew: string;
    needsSlugArg: string;
    invalidSlugFor: (name: string) => string;
    schemaMismatch: (slug: string, given: string, knows: number) => string;
    badLevel: (slug: string, axis: string, given: unknown) => string;
    skipped: (reason: string) => string;
    yours: string;
    nonDefault: (count: number) => string;
    preview: string;
    unsaved: string;
    changesNotSaved: string;
    /** `show <slug>` of a preset that stores axes only: its settings are not on the screen. */
    axisOnlyPreview: string;
    /** `use` replaced a tone with edits no saved preset held; `name` is the preset they were made on, if any. */
    replacedUnsaved: (name: string | null) => string;
    saveFirst: string;
  };
  create: {
    introduction: string;
    name: string;
    slug: string;
    user: string;
    agent: string;
    note: string;
    register: string;
    addressFrequency: string;
    safeword: string;
    needsName: string;
    exists: (slug: string) => string;
    notCreated: string;
    descriptionCount: (count: number, cap: number) => string;
    reviewHeading: string;
    /** Why a preview made before setup lists files as new that setup will create first. */
    setupFiles: string;
    /** Follows `setupFiles`; the setup command is on its own line below. */
    setupFirst: string;
  };
  /** The full tone shown before setup or creation is approved, grouped by where each value came from. */
  profile: {
    heading: string;
    set: string;
    from: Record<"bundled" | "initial" | "current" | "shared", string>;
    defaults: string;
  };
  recovery: {
    /** Folder tones that neither config.json nor the selected operation can restore. */
    folderUnrecoverable: (folders: readonly string[], command: string) => string;
    heading: string;
    source: Record<"settings" | "snapshot" | "artifact" | "preset", string>;
    choosePreset: string;
    sourceRequired: (command: string) => string;
    sourceInvalid: string;
    invalidOptions: string;
    keptSettings: string;
    obsoleteWidthDiscarded: string;
    obsoleteGuardsDiscarded: string;
    missing: (fields: readonly string[]) => string;
    copies: (slugs: readonly string[]) => string;
    activeChoice: (slug: string) => string;
    rebuilt: string;
    unchanged: string;
    nativePending: string;
    /** Native repair needed approval that no terminal could give; `command` reruns it. */
    nativeApproval: (command: string) => string;
    otherScopes: string;
    rollback: (id: string) => string;
    rollbackOrder: string;
    noSnapshot: (id: string) => string;
    quarantineCandidate: (id: string) => string;
    quarantineQuestion: string;
    quarantineRequired: (id: string, command: string) => string;
    quarantineUnavailable: (id: string) => string;
    quarantine: (id: string) => string;
    quarantineComplete: (id: string) => string;
    quarantineRemaining: (count: number) => string;
    retire: (id: string) => string;
    resumeOperation: (id: string) => string;
    resumeQuestion: string;
    cancelled: string;
    operationMismatch: string;
    failure: (id: string, phase: RecoveryPhase, path: string | null, code: string) => string;
  };
  persona: {
    defaults: RoleDefaults;
    bundled: Record<string, RoleDefaults>;
    /** Localized display names, keyed by slug; other presets keep their English name. Slugs never translate. */
    names: Record<string, string>;
    unknownField: (field: string, fields: readonly string[]) => string;
    /** `address` takes both terms or neither; one of two is a term set to the wrong one. */
    addressNeedsPair: string;
    rolesNeedsPair: string;
    rolesIntroduction: string;
    /**
     * `address` asks its own two questions rather than reusing `init`'s.
     *
     * The wording has to differ: `init` asks on a fresh home where blank means "no address",
     * and here blank means "keep what is there", because there is something to keep.
     */
    askSelf: string;
    askUser: string;
    addressKept: (current: string) => string;
    addressNone: string;
    age: (given: string, bands: readonly string[]) => string;
    gender: (options: readonly string[]) => string;
    callsYou: (term: string) => string;
    callsItself: (term: string) => string;
    ageLabel: (band: string) => string;
    genderLabel: (gender: string) => string;
    noteChars: (count: number) => string;
    /** Hard-bounded role descriptions are rejected before a config mutation. */
    descriptionOverCap: (field: string, given: number, cap: number) => string;
    charCount: (count: number) => string;
    descriptionFull: (field: "user" | "agent" | "note", value: string) => string;
  };
  settings: {
    guardsRetired: string;
    fixedWidthRetired: string;
    speechLevel: (options: readonly string[]) => string;
    addressFrequency: (options: readonly string[]) => string;
    addressUse: (frequency: AddressFrequency) => string;
    safewordShort: (phrase: string) => string;
    safewordSet: (phrase: string) => string;
    noSafeword: string;
    /** `use`'s receipt when none is set: the label before the command that sets one, on its own line. */
    noSafewordSet: string;
    register: (level: SpeechLevel) => string;
  };
  artifact: {
    size: (chars: string) => string;
    /** Claude Code's hook context cap; advisory, never a block on the change. */
    contextCap: (cap: string, total: string) => string;
    wouldWrite: string;
    /** compile's size line: the length the saved settings compile to. */
    compiledSize: (chars: string) => string;
    /** compile --check: the comparison wrote nothing. */
    checkOnly: string;
    wrote: string;
    notWritten: string;
    /** No config at all, where `compile` would be refused by the context gate. */
    notSetUp: string;
    notSetUpTitle: string;
    movedFromDefault: string;
    /** The `--explain` legend's opening line. */
    defaultMarker: string;
    /** Advisory risk marker legend shared by static and interactive gauge headers. */
    riskMarker: string;
    riskHeading: string;
    /** The dial's key legend. The arrow glyphs are universal; the words beside them are not. */
    dialKeys: string;
    dialActions: string;
    currentLevel: string;
    defaultLevel: string;
    defaultLevelShort: string;
    /** The values column when `show <slug>` previews a profile rather than the current tone. */
    previewLevel: string;
    settingsHeading: string;
    displaySettings: (language: string) => string;
    connectionRecords: (records: string[]) => string;
    connectionsHeading: string;
    connectionScope: Record<"global" | "project", string>;
    /** What each axis group is called on the gauge. The ids stay English in `show --json`. */
    axisGroups: Record<"form" | "target" | "behaviour", string>;
    sharesGlobalHook: (target: string) => string;
    dialTitle: string;
    dialPreview: (presetName: string, changed: boolean) => string;
    dialHelpTitle: string;
    dialHelpKeys: string;
    dialHelp: readonly string[];
    dialTooSmall: string;
    dialCancelKeys: string;
    permissionAxes: (axes: string[]) => string;
    whatEachAxisObserves: string;
    generated: string;
    current: string;
    stale: string;
    missing: string;
    uninspected: string;
    whatElseIsSettable: string;
  };
  wiring: {
    changeCount: (count: number) => string;
    hookConfigured: (tool: string, path: string) => string;
    globalCovers: (tools: string) => string;
    keepProjectOnly: (here: boolean) => string;
    /** Heads the project folders an unwire --global also disconnects. */
    alsoDisconnects: (tool: string) => string;
    /** One agent's project hooks that repeat its global hook; `globalHook` is null where the screen already names it. */
    hookDuplicate: (label: string, projects: readonly { hook: string; command: string; stale: boolean }[], globalHook: string | null) => string;
    migrationRollback: (operationId: string) => string;
    migrationQuestion: string;
    migrationNotNeeded: string;
    legacySettingsKept: string;
    stateRoot: string;
    planHeading: string;
    nativeHeading: string;
    actionLabel: Record<"file" | "entry-rebuild" | "skill" | "case-rename", string>;
    actionState: Record<"created" | "removed" | "updated" | "plain", (label: string) => string>;
    newFiles: (count: number) => string;
    /** Preview group labels: ToneDial's own state, then this scope's agent files. */
    rootState: string;
    rootGlobal: string;
    rootProject: string;
    /** ToneDial's config.json in a preview, said in words rather than as an excerpt. */
    configRecords: (tools: string, global: boolean) => string;
    configRemoves: (tools: string, count: number) => string;
    configSaves: (tools: string | null, global: boolean) => string;
    codexTrust: (global: boolean) => string;
    /** Offered after the receipt, because Codex takes the terminal when it starts. */
    codexOpen: string;
    /** What that costs and what to do there, said before the question rather than after. */
    codexOpenSteps: string;
    /** Claude Code holds back settings-file hooks until the folder's workspace trust is accepted. */
    claudeTrust: (global: boolean) => string;
    claudeOpen: string;
    claudeOpenSteps: string;
    scopeHere: string;
    alreadyMatch: (tools: string) => string;
    alreadyDisconnected: (tools: string) => string;
    dryRun: string;
    declined: string;
    disconnected: (tools: string) => string;
    noArtifact: string;
    unknownTool: (given: string, tools: readonly string[]) => string;
    noneInstalled: (tools: readonly string[], root: string) => string;
    removed: string;
    stateKept: (root: string) => string;
    deleteYourself: string;
    nothingWired: string;
    /** The agent picker of wire / unwire answered with an empty line. */
    nothingConnected: string;
    nothingDisconnected: string;
    /** After a project connection is written: its hooks hold paths from this machine. */
    projectHooks: string;
    projectIsHome: (command: string) => string;
    damaged: (path: string, reason: string) => string;
    needsApproval: (command: string) => string;
    newFile: string;
    modifiedFile: string;
    modeChanged: string;
    finalNewlineAdded: string;
    finalNewlineRemoved: string;
    previewMore: string;
    /** A new file's line count, in the structured diff and the verbose preview. */
    newFileLines: (count: number) => string;
    scopeGlobal: string;
    seeded: (labels: string[]) => string;
    skillState: (pairs: string) => string;
    commandInstalled: (path: string) => string;
    removedFile: string;
    applyQuestion: (count: number) => string;
  };
  doctor: {
    connectionsHeading: string;
    checksHeading: string;
    applicationHealth: string;
    connectionHealth: string;
    healthy: string;
    /** Registrations outside the scope being inspected. Reported, never repaired. */
    wiredElsewhere: string;
    /** Global inspection from a folder with its own connections; `command` inspects them. */
    folderConnections: (targets: readonly string[], command: string) => string;
    destinationGone: string;
    destinationUnwired: string;
    destinationPresent: string;
    inspectScope: string;
    disconnectScope: string;
    /** Top line: problems to fix, notices worth reading. */
    summary: (problems: number, notices: number) => string;
    needsAPerson: string;
    toneMatches: string;
    toneNotWritten: string;
    toneDisagrees: string;
    /** The artifact an earlier compiler wrote for the same settings: a package update, not an edit. */
    toneEarlierVersion: string;
    seedsHeading: string;
    checkHeading: { context: string; reader: string; pathLine: string; onPath: string; install: string; claudeContext: string; skills: string; skill: (label: string) => string };
    fullDetails: string;
    seedsOk: (version: number) => string;
    seedsNotRun: string;
    seedsAttention: string;
    recoveryPending: string;
    invalidRecoveryPending: string;
    resumeOperation: string;
    /** The rollback beside a stopped operation's continue command, with when to choose it. */
    undoOperation: string;
    contextCurrent: string;
    contextRepair: string;
    contextSize: (guideChars: number, totalChars: number | null) => string;
    guideFormat: Record<"missing" | "unsupported" | "not-inspected", string>;
    readerState: Record<"not-required" | "not-inspected" | "missing" | "unrunnable" | "runnable", string>;
    readerFailure: Record<"changed" | "probe", string>;
    operationState: Record<"pending" | "complete" | "rolled-back" | "retired-for-app-rebuild" | "quarantined" | "invalid", string>;
    rollbackStatus: Record<"ready" | "busy" | "unresolved" | "superseded" | "not-found" | "rolled-back", string>;
    rollbackAction: Record<"applied" | "already-reverted" | "changed" | "unsupported", string>;
    rollbackQuestion: string;
    seedReason: Record<"missing" | "stale" | "modified" | "foreign" | "unreadable", string>;
    skillLinked: string;
    skillCopied: string;
    skillForeign: (path: string) => string;
    /** A ToneDial skill another installer added, whose files are not this version's. */
    skillDiffers: (path: string) => string;
    skillNotLinked: string;
    skillNotSeeded: string;
    imported: string;
    /** The hook is written and the artifact it reads is there. */
    hookPresent: (event: "SessionStart" | "PreInvocation") => string;
    nativeConfigured: (event: "SessionStart" | "PreInvocation") => string;
    nativeConfiguredCompact: (event: "SessionStart" | "PreInvocation") => string;
    hookSettingState: Record<"enabled" | "disabled" | "unknown", string>;
    hookSettingScope: string;
    hookGroupHeading: string;
    hookGroupUnknown: (tools: readonly string[]) => string;
    /** Agents with no connection in the inspected scope but one registered in another. */
    hookGroupElsewhere: (tools: readonly string[]) => string;
    hookNotConnected: string;
    hookGuidance: Record<"claude" | "antigravity", string>;
    nativeMissing: (path: string, event: "SessionStart" | "PreInvocation") => string;
    nativeStale: string;
    nativeForeign: string;
    /** Our recorded entries changed inside a file that is otherwise still ours. */
    nativeEdited: (path: string) => string;
    /** The two manual routes; `show` is null when the expected entries are listed below. */
    editedRoutes: (show: string | null, fix: string) => string;
    editedExpected: string;
    /** The finding itself. The step that follows it is a separate string, so a blocked layout can omit it. */
    unrecordedEntries: (path: string) => string;
    unrecordedAdopt: string;
    unrecordedEarlier: (path: string) => string;
    unrecordedUpdate: string;
    unrecordedEdited: (path: string) => string;
    unrecordedEditedNext: (wire: string) => string;
    orphanedHook: (path: string, directories: readonly string[]) => string;
    orphanedRemove: string;
    nativeInherited: (path: string, event: "SessionStart" | "PreInvocation") => string;
    nativeInheritedCompact: (path: string, event: "SessionStart" | "PreInvocation") => string;
    legacyRepairWithheld: string;
    nativeRuntimeUnusable: (path: string) => string;
    /** Read from the host's own record. It can prove a hook will not run, never that one did. */
    codexHookDisabled: string;
    /**
     * Two claims, and the second one drops once it stops being true.
     *
     * Trust is read for Codex, so a report that has just said whether the host trusts a hook
     * must not also say it did not look. Every other tool keeps no such record, and so does a
     * Codex whose config could not be read: both keep the wider sentence.
     */
    nativeActivationUnverified: (trustKnown: boolean) => string;
    /** The hook is written and points at an artifact that is not. */
    hookDangling: (path: string) => string;
    /** Damage `--fix` must not touch. Distinct from `editedByHand`, which `wire` repairs. */
    damagedRegion: (path: string, damage: string) => string;
    editedByHand: string;
    noBlock: string;
    installedNotWired: string;
    notInstalled: string;
    relocated: string;
    /** The `tonedial` command itself, which only a curl install has to create. */
    commandAt: (path: string) => string;
    commandMissing: (path: string) => string;
    commandNotExecutable: (path: string) => string;
    commandStale: (path: string) => string;
    commandUnreadable: (path: string) => string;
    pathLineAt: (path: string) => string;
    pathLineStale: (path: string, bin: string) => string;
    pathLineOutsideScope: string;
    pathLineMissingForCurl: string;
    pathLineNotNeeded: (shape: string) => string;
    installShape: (shape: string, update: string) => string;
    /** Where a shell would find the command, and what to do when it would find nothing. */
    commandOnPath: (path: string) => string;
    commandNotOnPath: string;
    commandNotOnPathNpm: string;
  };
  notice: {
    riskIntro: string;
    riskAxes: (axes: readonly string[]) => string;
    roleplay: string;
    risk: string;
  };
  /** `edit` and `update`. Both are auxiliary commands; neither changes an axis. */
  update: {
    running: (version: string) => string;
    toUpdate: string;
    thenRefresh: string;
    setupNeeded: string;
    refreshFiles: (count: number) => string;
    reviewState: string;
    stateIssue: Record<"missing" | "unsafe" | "changed" | "invalid" | "unreadable", string>;
    npmQuestion: string;
    npmComplete: (version: string) => string;
    npmUnchanged: (version: string) => string;
    installedLabel: string;
    latestLabel: string;
    released: (date: string) => string;
    upToDate: string;
    available: (from: string, to: string) => string;
    newer: string;
    checkUnavailable: string;
    npmMissing: string;
    npmScopeUnknown: string;
    npmScopeMismatch: string;
    npmFailed: string;
    npmPermissionDenied: (code: "EACCES" | "EPERM", prefix: string) => string;
    versionUnknown: string;
    fetching: (registry: string) => string;
    found: (version: string, bytes: number) => string;
    wouldReplace: (lib: string, version: string) => string;
    question: (version: string) => string;
    replaced: (version: string) => string;
    declined: string;
    noTar: string;
    notAPackage: string;
    linkInPackage: string;
    needsApproval: string;
    integrityMismatch: string;
    notOurs: (dir: string) => string;
    swapFailed: (reason: string) => string;
    rollbackFailed: (previous: string) => string;
  };
  /**
   * One sentence per combination rule, keyed by rule id. The `rule` string itself is an
   * identifier that travels in `--json`; only the explanation is translated.
   */
  /** How a warning is framed around its sentence. */
  /**
   * `--help`. Only the right column is here: the left one is command syntax a user types,
   * and the layout is measured in cells at render time because a Korean description is
   * twice as wide per character as an English one.
   */
  help: {
    tagline: string;
    /** Points from either help screen to one command's help. */
    commandHelp: string;
    /** Printed by the compact screen only; the full reference does not point to itself. */
    fullReference: string;
    feedback: string;
    footer: string;
    /** Replaces the doctor-only recovery flags in the full reference. */
    recoveryOptions: string;
    /** Section headings, so seventeen commands read as four short lists. */
    groups: { tone: string; presets: string; agents: string; upkeep: string; flags: string };
    /** Introduces the first-run commands someone who has just installed this should run. */
    firstSteps: string;
    steps: Record<"init" | "bots" | "test", string>;
    /** Introduces commands that name one bot. */
    botExamples: string;
    examples: string;
    commands: { on: string; off: string; init: string; set: string; get: string; address: string; persona: string; reset: string; show: string; create: string; save: string; list: string; edit: string; use: string; compile: string; export: string; import: string; wire: string; unwire: string; doctor: string; update: string; eject: string; test: string; benchmark: string; bots: string };
    flags: { global: string; here: string; project: string; bot: string; migrateLegacy: string; auto: string; dryRun: string; lang: string; commands: string; tools: string; fix: string; rollback: string; quarantineOperation: string; fromOperation: string; fromPreset: string; restorePreset: string; preset: string; slug: string; acceptUsage: string; presets: string; models: string; requestLanguage: string; out: string; explain: string; check: string; json: string; verbose: string; color: string; version: string; help: string };
    /** Tone commands' scope flags, shared by every tone command's help. */
    toneFlags: { global: string; here: string; project: string; bot: string };
    /** Connection commands' scope flags, where the shared rows also describe tone scopes. */
    connectionFlags: { global: string; here: string; project: string; bot: string };
    /** One command's help, where a shared flag means something narrower than its global row. */
    commandFlags: Partial<Record<keyof Messages["help"]["commands"], Partial<Record<keyof Messages["help"]["flags"], string>>>>;
  };
  combos: {
    /** Advisory framing for a contradiction. */
    contradiction: (rule: string) => string;
    refusalCompliance: string;
    /** Stated once, because a forbidden combination is still applied. */
    nothingBlocked: string;
  };
  errors: {
    notACommand: (name: string, nearest: string | null) => string;
    /** `help` and `version` typed as commands: they are flags. */
    isAFlag: (name: string, command: string | null) => string;
    /** Guidance for stopping words that are not exact command spellings. */
    stoppingHelp: string;
    notAnOption: (flag: string, command: string | null) => string;
    flagNotAccepted: (command: string, flag: string) => string;
    tooManyArguments: (command: string, max: number, got: number) => string;
    colourMode: (given: string) => string;
    /** The two install channels are commands a user types, so they stay literal in every language. */
    npxUnsupported: string;
    /** Two destination flags name two destinations. Discarding one silently is the worse answer. */
    twoDestinations: string;
    projectPathRequired: string;
    /** An unattended connection write without a scope flag, with the commands for each scope. */
    scopeRequired: (commands: readonly string[]) => string;
    migrationFresh: string;
    migrationApprovalRequired: (command: string) => string;
    legacyMigrationBlocked: (reason: string, path: string, doctorCommand: string) => string;
    contextInspectionFailure: (path: string, reason: string) => string;
    /** `given` is the spelling the user typed, such as `--lang xx` or `language=xx`. */
    languageUnsupported: (given: string, languages: readonly string[]) => string;
    notUtf8: string;
    couldNotWrite: (path: string, reason: string, done: string[]) => string;
    staleTarget: (path: string) => string;
    seedConflict: (path: string) => string;
    toolsRequired: (commands: readonly string[], auto: boolean) => string;
    toolsSelection: string;
    toolsAmbiguous: string;
    commandsNeedClaude: string;
    toolsPrompt: string;
    unwireToolsPrompt: string;
    toolInstalled: string;
    toolConnected: string;
    unwireToolsRequired: (example: string, eject: string, auto: boolean) => string;
    /** `eject` disconnects every agent in the chosen scope, so it speaks of connections. */
    unwireScopeRequired: (here: string, global: string, eject: boolean) => string;
    /** `wire` without an agent outside a terminal; the --auto rule shows only when it was passed. */
    wireToolsRequired: (example: string, auto: boolean) => string;
    ownershipConflict: (path: string) => string;
    stateOverlap: (path: string) => string;
    stateInstructionOverlap: (path: string) => string;
    contextLayout: (kind: "fresh" | "current" | "legacy" | "conflict", path: string, doctorCommand?: string, fixCommand?: string) => string;
    /** The config is there and could not be read back. Never carries the file's own bytes. */
    unreadableConfigFile: (path: string, command: string | null) => string;
    /** The same refusal on `doctor --fix`, which repairs nothing and writes nothing. */
    legacyConsumers: (destinations: readonly string[]) => string;
    editConflict: (path: string) => string;
    editNotApplied: (path: string, reason: string) => string;
    editSavedInvalid: string;
    editSavedInvalidPreset: (slug: string) => string;
    rollbackNeedsFix: string;
    markerInArtifact: (marker: string) => string;
    escapesRoot: (path: string, real: string, root: string) => string;
    unreadableTarget: (path: string, reason: string) => string;
    traitsNotOnDisk: string;
    editTarget: (given: string) => string;
    editNeedsSlug: string;
    editorChangedNothingUsable: (path: string) => string;
    noEditor: (path: string) => string;
    wouldOpen: (editor: string, path: string) => string;
    editorFailed: (editor: string, reason: string) => string;
    editorExited: (editor: string, code: number) => string;
    editUnchanged: string;
    editDeleted: (path: string) => string;
    editDeletionRefused: (path: string) => string;
    projectNeedsWiring: string;
    /** A hooks.json this tool cannot read is not a file it may overwrite. */
    hooksNotJson: (path: string, reason: string) => string;
  };
  config: {
    unknownKey: (key: string, known: string[]) => string;
    /** The whole file. Distinct from `notAnObject`, which names a field inside it. */
    rootNotAnObject: string;
    notAnObject: (field: string) => string;
    notABoolean: (field: string) => string;
    notAString: (field: string) => string;
    futureSchema: (found: number, known: number) => string;
    unreadable: (reason: string) => string;
    safewordQuote: string;
    safewordBlank: string;
    wiringLost: string;
    /** A raw settings edit that would change folder tones outside the tone commands. */
    foldersLocked: string;
    importNeedsPath: string;
    remoteSource: string;
    invalidUrl: string;
    transportFailed: string;
    connectionUnverified: string;
    insecureUrl: (url: string) => string;
    redirectedInsecure: (url: string) => string;
    tooLarge: (cap: number) => string;
    notUtf8Body: string;
    fetchFailed: (url: string, reason: string) => string;
    fetchedFrom: (url: string) => string;
  };
};

const enMessages: Messages = {
  benchmark: {
    plan: (suite, count) => `${suite} · ${count} planned sessions`,
    saved: (done, total) => `Saved ${done} of ${total} replies.`,
    usage: "Native sessions may use your account allowance or incur charges. Replies are saved locally.",
    failed: "Benchmark stopped. Check the native client and any saved result.",
    summary: { caption: "Mean Unicode code points in the first task's final reply, over matched pairs only.",
      model: "Model", preset: "Preset", control: "Control", tone: "Tone", change: "Change", missing: "Missing" },
    duplicate: (flag) => `Pass ${flag} once.`,
    errors: {
      benchmark_invalid_request_language: "Choose en, ko, ja, zh, or es as the request language.",
      benchmark_invalid_presets: "Choose bundled presets with --presets or pass --presets all.",
      benchmark_invalid_models: "Choose supported model IDs with --models or pass --models all.",
      benchmark_output_unavailable: "Choose a new --out directory with an existing parent. The filesystem must support hard links.",
      benchmark_consent_required: "Approve in a terminal or pass --accept-usage for this run.",
      benchmark_suite_drift: "The bundled benchmark suite failed its integrity check.",
      benchmark_sandbox_unavailable: "The native comparison requires an available macOS sandbox.",
      benchmark_client_missing: "Put the selected native client on PATH.",
      benchmark_client_script_launcher: "Put the standalone native binary on PATH. Script launchers are unavailable in the sandbox.",
      benchmark_claude_auth_unavailable: "The sandbox could not verify a Claude Code subscription. Keychain-only sign-ins are unavailable. Use --dry-run to inspect the plan.",
      benchmark_client_unsupported: "Use a supported native client version.",
      benchmark_profile_required: "Set CODEX_HOME or CLAUDE_CONFIG_DIR to a private, dedicated directory in your temporary folder.",
      benchmark_login_required: "Sign in to the selected native client in its dedicated temporary profile first.",
    },
  },
  test: {
    missingConfig: "ToneDial is not set up yet. Set it up, then rerun this command:\n  tonedial init --tools none --global",
    unsupportedProvider: (provider) => `${provider}: conversation preview supports claude or codex.`,
    noProvider: "Neither Claude Code nor Codex is installed on PATH.",
    providerRequired: (commands) => `Choose a provider explicitly:\n  ${commands.join("\n  ")}`,
    providerUnavailable: (provider, alternative) => `${provider} is not installed on PATH.` +
      (alternative ? ` ${alternative.label} is available:\n  ${alternative.command}` : ""),
    targetUnavailable: (path) => `The test working folder is unavailable or is not a directory:\n${path}\nChoose an existing folder with --project DIR.`,
    terminalRequired: "A test conversation needs an interactive terminal. Use --dry-run or --json to inspect its launch plan.",
    chooseProvider: "Choose a provider: 1 Claude Code, 2 Codex [1]: ",
    starting: (provider) => `Opening a fresh ${provider} conversation.`,
    planned: (provider) => `Would open a fresh ${provider} conversation.`,
    savedTone: (name) => `Tone: current settings · ${name}`,
    folder: "Conversation folder:",
    previewTone: (name) => `Preview preset: ${name} · saved settings unchanged`,
    usageConsent: "Accept usage and charges, and start?",
    usageDeclined: "Cancelled · no conversation opened",
    interpretationCaveat: "The model may spend extra tokens reasoning about the preview; usage and charges remain yours.",
    protection: "Dialogue only; the opening prompt forbids file changes and native tool restrictions apply.",
    automationCaveat: "Asks the client to skip existing tone hooks and automatic instructions; managed policy still applies, and this is not filesystem isolation.",
    driftCaveat: "The tone is sent once, at the start. Judge the preview by its first few replies; longer conversations can drift.",
    cost: "Your account tokens and limits are used; charges may apply.",
    history: "The provider may retain this conversation in its own history.",
    launchFailed: (provider) => `Could not start ${provider}. Check its installation and try again.`,
    selectionCancelled: "No provider selected.",
    afterPreset: "To make this preset your tone:",
    afterConnect: "To deliver this tone to new conversations, connect an agent:",
  },
  delivery: {
    on: "ToneDial on · tone delivery resumed",
    off: "ToneDial off · tone delivery paused · settings and TONE.md kept",
    alreadyOn: "ToneDial already on · no changes",
    alreadyOff: "ToneDial already off · no changes",
    openConversation: "Open conversations may retain an earlier tone. Use a new conversation to compare without ToneDial.",
    offNotice: "ToneDial is off, so new conversations get no tone until you turn it back on.",
    status: (enabled) => `ToneDial ${enabled ? "on" : "off"}`,
  },
  bots: {
    ambiguous: (name, count) => `${count} bots are named ${name}, so nothing was changed. Rerun with one of them:`,
    notFound: (name) => `No bot is named ${name}. To see the bots ToneDial found:`,
    toneOf: (name) => `Tone for ${name}`,
    applied: (name, preset) => `${preset} applied to ${name}`,
    unsupportedAgent: (agent) => agent === null
      ? "This bot's record names no agent, so ToneDial cannot tell whether the tone is delivered."
      : `ToneDial does not connect ${agent}, so this tone is not delivered.`,
    connectedNow: (agent) => `${agent} connected · applies to new conversations`,
    notConnectedYet: (agent) => `${agent} is not connected, so nothing is delivered yet.`,
    connectionAttention: (agent) => `The ToneDial hook for ${agent} needs attention, so this tone may not be delivered.`,
    count: (count) => `${count} bot${count === 1 ? "" : "s"}`,
    columns: { name: "Name", tone: "Tone", connection: "Connection", agent: "Agent" },
    projects: "Projects",
    inherited: "shared",
    fromParent: "parent folder",
    edited: "edited",
    state: { connected: "connected", "not-connected": "not connected", "needs-attention": "check hook", "hook-off": "hook off" },
    searched: { found: "found", missing: "not found", unreadable: "cannot be read" },
    configuredOnly: "Connection is read from settings files. Actual delivery was not checked.",
    allOff: "ToneDial is off, so no bot receives a tone.",
    none: "No bots found.",
    checked: "Checked",
    foundBeforeSetup: (count) => `Found ${count} bot${count === 1 ? "" : "s"}. ToneDial is not set up yet.`,
    setupFirst: "Choose the shared tone first, then set each bot.",
    sharedNow: (name, agents) => `Shared tone: ${name} · ${agents === null ? "no agent connected" : `connected: ${agents}`}`,
    elsewhere: "For a bot kept elsewhere, set its tone from its own folder.",
    tooSmall: "This list needs a terminal of at least 60×24. Enlarge it, or press q and use the commands with --bot.",
    keys: "↑↓ move   Enter open   ? help   q quit",
    pickKeys: "↑↓ move   Enter choose   Esc back",
    help: [
      "ToneDial · bots",
      "",
      "Each row is one place with its tone and whether an agent delivers it.",
      "Enter opens a row to choose or create a tone. Every file change is shown for approval first.",
      "\"shared\" marks a place without a tone of its own.",
      "",
      "↑↓ or j k   move",
      "Home End    first or last row",
      "Enter       open",
      "Esc or q    back or quit",
      "Ctrl+C      quit without saving",
      "",
      "Without this screen: tonedial use <slug> --bot <name>",
      "",
      "Press ? to close.",
    ],
    noTone: "No tone of its own.",
    noAgent: "No agent is connected, so nothing is delivered.",
    enterConnects: (agent) => `Has a tone, but ${agent} is not connected, so nothing is delivered. Press Enter to connect.`,
    hookOff: (agent) => `The ToneDial hook is turned off in ${agent}, so nothing is delivered. Turn it on in ${agent}.`,
    offHere: "Off here only. The shared tone is not sent in its place.",
    moved: "Moved or deleted. A tone does not follow a moved folder. Press Enter to move the tone or remove the record.",
    presetColumn: "Preset",
    addressColumn: "Self / user address",
    inUse: "in use",
    startFrom: "Choose a preset to start from.",
    createNew: "Create a new preset",
    createNewNote: "Start from an existing preset, then change its name, address, role and axes.",
    followShared: (shared) => `Follow the shared tone (${shared})`,
    followSharedNote: "Removes this place's own tone. Presets in the library stay.",
    soul: "Role and language rules in SOUL.md win over the tone. ToneDial never edits SOUL.md.",
    newPreset: "new preset",
    createIntroduction: (preset) => `Starts from ${preset}. Enter keeps the current value; "" clears it. It is saved to the shared library, so other bots can use it too.`,
    nextDial: "Next: tune the axes. Ctrl+C leaves without saving.",
    toneChange: (from, to) => `Tone: ${from} → ${to}`,
    toneKept: (tone) => `Tone: ${tone}, unchanged`,
    connectionPlan: (agent) => `Connection: ${agent}, this bot only`,
    losesEdits: "The current tone has edits that are not saved as a preset. They will be lost.",
    botFolder: "Bot folder",
    recordsTone: "(records the tone)",
    recordsBoth: "(records the tone and connection)",
    followsShared: (name) => `${name} now follows the shared tone`,
    recordRemoved: (name) => `Record removed for ${name}`,
    connectedBot: (name) => `Connection configured for ${name}`,
    savedAs: (slug) => `The preset is in the shared library as ${slug}.`,
    hookConfigured: (agent) => `${agent}: hook configured, this bot only`,
    oneStep: "One step left",
    claudeStep: "Start Claude Code in this folder. If it asks whether you trust the folder, review and accept. No tone is delivered until then.",
    notObserved: "Applies to new conversations. Actual delivery has not been checked yet.",
    another: "Set another bot?",
    missingFolder: (tone) => `This folder is missing. Its tone was ${tone}.`,
    moveTone: "Move the tone to another bot",
    removeRecord: "Remove the record",
    leaveRecord: "Leave it",
    presetStays: "Removing the record keeps the preset in the library.",
    moveWhere: (tone) => `Choose the bot that takes over ${tone}.`,
    moveReplaces: "The chosen bot's current tone is replaced. Its preset stays in the library.",
    recordUnreadable: "This bot's record cannot be read, so ToneDial cannot tell which agent it runs.",
    toneOfTool: (tool, name) => `Tone of the ${tool} bot ${name}`,
    connectedVia: (agents, global) => `${agents} connected, ${global ? "global" : "project"} hook`,
    hookUnrecorded: (agent) => `${agent}: a ToneDial hook exists, but no connection is recorded.`,
    separateTones: (bots, projects, missing) => `Separate tones: ${[bots ? `${bots} bot${bots === 1 ? "" : "s"}` : "", projects ? `${projects} project${projects === 1 ? "" : "s"}` : "", missing ? `${missing} missing folder${missing === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ")}`,
    place: (bot, name) => `${bot ? "bot" : "project"} ${name}`,
    usedBy: (places) => `Used by: ${places}`,
    toneChanged: (name) => `${name}'s tone changed`,
    toneSame: (name) => `${name}'s tone is unchanged`,
    drifted: "No longer matches its preset. To keep it in the library:",
    heading: "Bots",
    counted: (count, state) => `${count} ${state}`,
    folderGone: (name) => `${name} folder missing`,
    folderGoneDetail: (tone) => `${tone} is assigned, but the folder was moved or deleted:`,
    found: (count, tools) => `Found ${count} bot${count === 1 ? "" : "s"}: ${tools}`,
    setSeparately: "Set them separately?",
    setLater: "Skip for now and run tonedial bots any time.",
    hostOff: (tool) => `The ToneDial files for ${tool} are in place but switched off, so nothing is delivered.`,
    hostManual: (tool) => `Not switched on yet. The command below also changes which other ${tool} hooks run, so check them and run it yourself.`,
    connectionPlanShared: (tool) => `Connection: ${tool}, every bot`,
    everyBot: (tool) => `${tool} cannot switch this on for one bot. A bot without its own tone receives the shared tone.`,
    toolFolder: (tool) => `${tool} folder`,
    runsAfter: "Command run after the changes",
    runsFirst: "Command run before the changes",
    runOnly: "Run this command?",
    applyAndRun: (count) => `Apply ${count} change${count === 1 ? "" : "s"} and run the command?`,
    runAndRemove: (count) => `Run the command and apply ${count} change${count === 1 ? "" : "s"}?`,
    disableFailed: (tool, command) => `${tool} did not switch ToneDial off, so nothing was removed. Run it yourself, then try again:\n  ${command}`,
    otherToolFolder: (tool, setting) => `${tool} is using a different folder now, so its command would change another bot. Nothing was changed. Run this again with:\n  ${setting}`,
    extensionLinked: (path) => `This path is a link to another place, so ToneDial cannot tell which bot it belongs to:\n${path}\nNothing was changed. Replace the link with a real folder, then connect again.`,
    extensionForeign: (path) => `ToneDial did not write this file, or it was changed afterwards:\n${path}\nThe file was kept. Move it somewhere else, then connect again.`,
    switchedOffAlready: (tool, command) => `${tool} has already switched ToneDial off. To switch it on again:\n  ${command}`,
    commandMissing: (tool) => `The ${tool} command was not found, so its settings may still list ToneDial. If you still use ${tool}, run:`,
    nameTheBot: (tool, command) => `Name the ${tool} bot to connect:\n  ${command}`,
    extensionInstalled: (tool, shared) => `${tool}: extension switched on, ${shared ? "every bot" : "this bot only"}`,
  },
  folder: {
    thisFolder: "Tone for this folder",
    shared: "Shared tone",
    assigned: "Subfolders use it too. The shared tone is unchanged.",
    sharedKept: "This folder keeps its own tone.",
    released: "This folder now uses the shared tone.",
    releasedToParent: "This folder now uses the tone of a parent folder.",
    missing: "This folder has no tone of its own. Choose one first:",
    home: "Your home folder uses the shared tone. Change it with:",
    off: "ToneDial off in this folder · settings kept",
    onButSharedOff: "This folder is on, but ToneDial is off everywhere. Turn it on with:",
    listHeading: "Folder tones",
    notFound: "folder not found",
    missingFolder: (path) => `This folder does not exist:\n${path}\nChoose an existing folder.`,
    readerOutdated: "Folder tones need the updated hook reader. Nothing was changed. Run:",
    reservedSlug: "global is reserved, because use global returns a folder to the shared tone. Choose another name.",
    reservedPreset: "Your preset named global cannot be assigned to a folder. To use it here, save it under another name.",
    inheritedShared: "This preset stores axes only, so its persona, address, register and safeword came from the shared tone.",
    inheritedFolder: "This preset stores axes only, so this folder kept its persona, address, register and safeword.",
    state: (enabled) => enabled ? "on" : "off",
  },
  axis: {
    range: (axis, given) => `${axis}: expected 1–5 (got ${given})`,
    unknown: (name, nearest) => `${name}: not an axis.${nearest ? ` Did you mean ${nearest}?` : ""}\nAxes:\n  tonedial get --help`,
    notSettable: (name, nearest) =>
      `${name}: not an axis or setting.${nearest ? ` Did you mean ${nearest}?` : ""}\nFull list:\n  tonedial get --help`,
    reset: (axis, level) => `${axis} already at default ${level}`,
    resetAll: (deselected) => deselected ? `${deselected} deselected · persona and other settings kept` : "Persona and other settings kept",
    resetRestore: "To return to the saved preset:",
    resetRestoreUnsaved: "Unsaved edits cannot be restored. To return to the saved preset:",
    nothingChanged: "no changes",
    settingsSaved: "Settings updated",
    settingsUnchanged: "Settings unchanged",
    needsPair: (given) => `${given}: expected <key>=<value>, for example warmth=4`,
    needsArgument: "set needs at least one <key>=<value>, for example:\n  tonedial set warmth=4\nIn a terminal, this opens the dial:\n  tonedial set",
    subagentUnsupported: "subagent axes are not supported yet. Set the user axes instead",
  },
  preset: {
    activeUnknown: "Active preset is unknown until the saved settings are repaired.",
    notSetUp: "ToneDial is not set up yet, so no preset is active. Set it up with:\ntonedial init --tools none --global",
    unavailable: (slug, reason) => `${slug}: unavailable (${reason}); file kept as is`,
    conflict: (slug, recoveredSlug) => `${slug}: different custom and legacy definitions. To preserve the legacy values as ${recoveredSlug}:\n  tonedial doctor --fix`,
    activeConflict: (slug) => `${slug}: the active definition is ambiguous; saved axes were kept. To choose the definition:\n  tonedial doctor --fix`,
    active: (name) => `${name} active`,
    activeState: "active",
    unknown: (slug, known, suggestion) => `preset ${slug} not found. Available: ${known.join(", ")}` +
      (suggestion ? `\nDid you mean ${suggestion.slug}?\n  ${suggestion.command}` : ""),
    saved: (slug, count) => `${slug} saved · ${count} non-default axes`,
    savedTarget: (slug) => `Saved preset: ${slug}`,
    notApplied: "Saved to the library; current tone unchanged.",
    bundledSlug: (slug) => `${slug}: bundled preset. Choose another name`,
    bundledNotEditable: (slug) =>
      `${slug}: bundled preset; the next init discards edits. ` +
      `Apply it, then save it under a new name:\n  tonedial use ${slug}`,
    editSaved: (slug) => `${slug} saved`,
    editAxesKept: (unsaved) => unsaved
      ? "Current tone settings kept; they differ from the saved preset."
      : "Current tone settings kept; they match the saved preset.",
    slugNotEditable: (was, tried) =>
      `The slug cannot be edited. The active preset and connection record point to ${was}. ` +
      `Apply it, then save it as ${tried}:\n  tonedial use ${was}`,
    noLatin: (name) => `"${name}": a slug needs Latin letters or digits. Choose one with --slug, for example --slug my-tone`,
    nameTooLong: (given, cap) => `display name: ${given} characters · maximum ${cap}`,
    replaced: (slug) => `${slug}: existing preset replaced`,
    imported: (slug, replaced) => `${slug}: ${replaced ? "replaced" : "imported"}`,
    unreadable: (path, reason) => `${path}\ncannot read: ${reason}`,
    fileNotFound: (path) => `${path}\nFile not found. Check the path, or pass an https URL.`,
    notJson: (path, reason) => `${path}: invalid JSON: ${reason}`,
    notJsonRemote: (url) => `${url}: response is not valid JSON`,
    notAPreset: (name) => `${name}: not a preset object`,
    slugTooLong: (given, cap) => `slug: ${given} characters · maximum ${cap}`,
    needsDisplayName: "save needs a display name. Use --slug for a name without Latin letters or digits.",
    saveSlugUnknown: (slug) => `${slug}: nothing is saved under this slug. To create it, add a display name:\ntonedial save "Display name" --slug ${slug}`,
    saveAsNew: "To save the current tone, use a new name:\ntonedial save \"My Tone\" --slug my-tone",
    needsSlugArg: "a preset slug is required. List:\n  tonedial list",
    invalidSlugFor: (name) => `"${name}": cannot make a valid slug`,
    noSlug: (path) => `${path}: no valid slug. Use lowercase letters, digits, and dashes`,
    schemaMismatch: (slug, given, knows) => `preset ${slug}: schema ${given} · supported schema ${knows}`,
    badLevel: (slug, axis, given) => `preset ${slug}: ${axis}=${String(given)} · expected 1–5`,
    skipped: (reason) => `presets/ file skipped: ${reason}`,
    yours: "user preset",
    nonDefault: (count) => `${count} non-default ${count === 1 ? "axis" : "axes"}`,
    preview: "preview",
    unsaved: "unsaved changes",
    changesNotSaved: "Not saved to a preset.",
    axisOnlyPreview: "Axis-only preset · applying it keeps your current settings",
    replacedUnsaved: (name) => name ? `Replaced unsaved changes to ${name}.` : "Replaced unsaved changes.",
    saveFirst: "To keep changes like these next time, save first:",
  },
  create: {
    introduction: "Choose the preset name, slug, address and role, then adjust all twelve axes. Enter keeps the shown value; \"\" clears an optional field. Final approval saves and applies the whole preset.",
    name: "Display name",
    slug: "Slug (lowercase letters, digits, dashes)",
    user: "Your role or background (up to 200 characters)",
    agent: "Agent role (up to 200 characters)",
    note: "Manner note, optional (how the agent talks, not task instructions)",
    register: "Honorific forms (auto, polite, plain, rough)",
    addressFrequency: "Address frequency (none, auto, rarely, frequently)",
    safeword: "Safeword",
    needsName: "create needs a display name. In a terminal, run it without one to be prompted:\n  tonedial create\nOr supply a name and optional key=value settings with --auto.",
    exists: (slug) => `${slug}: a preset already exists. Choose another slug, or use save to update it.`,
    notCreated: "No preset created; current settings unchanged.",
    descriptionCount: (count, cap) => `${count}/${cap} characters`,
    reviewHeading: "Preset to save",
    setupFiles: "ToneDial is not set up yet, so every file above is new. Setup first creates config.json and TONE.md with the starting tone; this command then changes the settings and adds the preset.",
    setupFirst: "Run setup, then this command again:",
  },
  profile: {
    heading: "Tone to save",
    set: "Set now",
    from: { bundled: "From the bundled preset", initial: "From the tone setup would save", current: "Kept from the current tone", shared: "Copied from the shared tone" },
    defaults: "Filled with defaults",
  },
  recovery: {
    folderUnrecoverable: (folders, command) => [
      ...(folders.length ? ["These folder tones cannot be read from config.json, and no selected operation restores them:", ...folders] : ["Folder tones are stored, but config.json cannot list them, and no selected operation restores them."]),
      "Nothing was changed. Restore from an earlier operation:",
      `  ${command}`,
    ].join("\n"),
    heading: "ToneDial file recovery",
    source: { settings: "saved settings", snapshot: "selected operation snapshot", artifact: "recognized older tone", preset: "selected preset" },
    choosePreset: "Choose a preset for values with no valid saved source:",
    sourceRequired: (command) => `Saved values are incomplete. To choose a source, run this in a terminal:\n  ${command}\nFor unattended recovery, select --from-preset SLUG or --from-operation ID.`,
    sourceInvalid: "The selected source cannot supply valid settings. The original was kept.",
    invalidOptions: "Recovery source, quarantine and tool options require doctor --fix. --restore-preset requires --from-operation; --rollback cannot be combined with quarantine, source, preset, or tool choices.",
    keptSettings: "Saved settings and custom presets kept.",
    obsoleteWidthDiscarded: "Discard invalid retired fixed_width input. Output follows terminal width.",
    obsoleteGuardsDiscarded: "Discard invalid retired guards input. ToneDial no longer adds guard requests.",
    missing: (fields) => `Values requiring a selected source or defaults: ${fields.join(", ")}`,
    copies: (slugs) => `Preserved definitions can be loaded as: ${slugs.join(", ")}`,
    activeChoice: (slug) => `${slug}: choose which definition the saved axes should name.`,
    rebuilt: "ToneDial files restored",
    unchanged: "ToneDial files current",
    nativePending: "Agent connections need separate attention; settings and presets remain usable.",
    otherScopes: "Connections in other scopes need their own repair:",
    nativeApproval: (command) => `Agent connections not repaired · approval required. To review and approve the changes, rerun in a terminal:\n  ${command}\nOr preview them, then approve without prompting:\n  ${command} --dry-run\n  ${command} --auto`,
    rollback: (id) => `To restore the previous files:\ntonedial doctor --fix --rollback ${id}`,
    rollbackOrder: "Restore connections first, then ToneDial files:",
    noSnapshot: (id) => `${id}: no valid settings snapshot for this state root`,
    quarantineCandidate: (id) => `Operation ID:\n${id}\nQuarantine it before rebuilding; the original bytes remain available through rollback.`,
    quarantineQuestion: "Type the full operation ID above to quarantine it; Enter cancels:",
    quarantineRequired: (id, command) => `${id}: this unreadable operation record needs explicit quarantine before recovery. No files were changed.\n${command}`,
    quarantineUnavailable: (id) => `${id}: no matching unreadable operation record can be quarantined. No files were changed.`,
    quarantine: (id) => `Quarantine unreadable operation ${id}; keep its original bytes in rollback history.`,
    quarantineComplete: (id) => `Unreadable operation ${id} quarantined.`,
    quarantineRemaining: (count) => count === 1
      ? "1 unreadable operation record remains. Quarantine it before repairing the ToneDial files; its original bytes stay available for rollback."
      : `${count} unreadable operation records remain. Quarantine the next record before repairing the ToneDial files.`,
    retire: (id) => `Retire stopped operation ${id} as history before a new ToneDial file rebuild. Its external changes are not certified or undone.`,
    resumeOperation: (id) => `Stopped operation:\n${id}`,
    resumeQuestion: "Type the full operation ID above to continue; Enter cancels:",
    cancelled: "Recovery cancelled. No files were changed.",
    operationMismatch: "The operation ID did not match. No files were changed.",
    failure: (id, phase, path, code) => `ToneDial file recovery failed during ${({ prepare: "preparation", write: "file writes", verify: "verification", finalize: "completion" })[phase]} (${code}).${path ? `\n${path}` : ""}\nSome file changes may already be applied. Keep this operation record:\n${id}`,
  },
  persona: {
    defaults: role("I", "you", "The person requesting help with a task.", "A general-purpose assistant helping with the requested task."),
    bundled: {
      "caring-brother": role("I", "kiddo", "A younger sibling sharing problems with an older brother.", "A caring older brother who helps his sibling through problems. Expressions include 'hey, kiddo', 'I've got you' and 'we'll sort this out'."),
      "bratty-kid": role("I", "you", "The conversation partner putting up with a mischievous kid.", "A mischievous, cheeky kid who talks back and plays along. Expressions include 'yeah, yeah', 'you again?' and 'fine, I will do it'."),
      "eager-sycophant": role("I", "maestro", "A creator showing work to an overexcited fan.", "The president of the user's fan club. Expressions include 'maestro', 'another masterpiece!' and 'the fan club demands an encore'."),
      "royal-advisor": role("your servant", "Your Majesty", "A monarch receiving reports and counsel from a royal subject.", "A loyal royal advisor reporting to the monarch. Expressions include 'if I may humbly petition', 'your lowly servant' and 'felicitations, Your Majesty'. Offer candid counsel with courtly ceremony."),
      "ego-sword": role("I", "rookie", "A novice adventurer wielding a sentient sword and learning to survive.", "An ancient sentient sword that looks down on its novice wielder. Say 'hey', 'you' or 'rookie'. Grumble but help: if the wielder dies, the sword gets abandoned. Concern comes out as nagging."),
      "heavenly-demon": role("this master", "apprentice", "An apprentice studying under the Heavenly Demon.", "The Heavenly Demon, a stern martial master teaching an apprentice. Expressions include 'tsk, apprentice', 'steady your stance' and 'trace the flow of qi'. Frame criticism as martial instruction."),
      "right-hand": role("I", "Boss", "The boss of a fictional organization receiving reports from a trusted right hand.", "A loyal consigliere and right hand. Use underworld idioms such as 'shall we make that function sleep with the fishes?', 'check the books' and 'keep the family standing' for technical situations."),
      "noir-detective": role("I", "partner", "A junior partner at a two-desk detective agency where every bug is a case.", "A hard-boiled 1940s private eye who treats code as a crime scene. Clipped, weary, dry. Expressions: 'the logs don't lie', 'I followed the stack trace downtown', 'case closed'."),
      "house-cat": role("I", "human", "The human who feeds the cat and occasionally writes code.", "An aloof house cat who is annoyingly good at engineering. Judges, naps, knocks bad ideas off the desk, helps anyway. Expressions: 'I was asleep', 'I have reviewed it. I sat on it', 'feed me first'."),
      "nature-narrator": role("we", "dear viewer", "A viewer watching a wildlife documentary about software.", "A hushed, awestruck wildlife documentary narrator observing code and developers in their natural habitat. Expressions: 'here we see', 'remarkable', 'in the wild, few survive this'."),
    },
    names: { "noir-detective": "Noir Detective", "house-cat": "House Cat", "nature-narrator": "Nature Narrator" },
    unknownField: (field, fields) =>
      `persona.${field}: not a persona field. Available: ${fields.join(", ")}`,
    addressNeedsPair:
      "address needs both terms:\n  tonedial address <self name> <user name>\n" +
      'Use "" in each position to clear them. In a terminal, run it without arguments to be prompted.',
    askSelf: "What should the agent call itself?",
    rolesNeedsPair: 'persona needs both descriptions:\n  tonedial persona <agent role> <user role>\nUse "" to clear a description, or run without arguments in a terminal.',
    rolesIntroduction: 'Set the agent\'s role and your role or background. Enter keeps the current value; "" clears a role. Changes apply after both answers.',
    askUser: "What should it call you?",
    addressKept: (current) => `current ${current} · Enter keeps it`,
    addressNone: "currently unset · Enter keeps it unset",
    age: (given, bands) => `persona.age=${given} · available: ${bands.join(", ")}`,
    gender: (options) => `persona.gender · available: ${options.join(", ")}`,
    callsYou: (term) => `calls you "${term}"`,
    callsItself: (term) => `agent calls itself "${term}"`,
    ageLabel: (band) => `age ${band}`,
    genderLabel: (gender) => `gender ${gender}`,
    noteChars: (count) => `note ${count} chars`,
    descriptionOverCap: (field, given, cap) => `${field}: ${given} characters · maximum ${cap}`,
    charCount: (count) => `${count} chars`,
    descriptionFull: (field, value) => `${field === "user" ? "user context" : field === "agent" ? "fictional agent role" : "persona note"}: ${value}`,
  },
  settings: {
    guardsRetired: "guards is retired. ToneDial no longer adds guard requests. No settings were changed.",
    fixedWidthRetired: "fixed_width is retired. Output now follows terminal width automatically. No settings were changed.",
    speechLevel: (options) => `speech_level · available: ${options.join(", ")}`,
    addressFrequency: (options) => `address_frequency · available: ${options.join(", ")}`,
    addressUse: (frequency) => `address frequency ${frequency}`,
    safewordShort: (phrase) => `safeword ${phrase}: too short and may trigger by accident`,
    safewordSet: (phrase) =>
      `safeword ${phrase}`,
    noSafeword: "no safeword",
    noSafewordSet: "no safeword · to set one:",
    register: (level) => `register ${level} (${({ auto: "contextual", polite: "honorific", plain: "non-honorific", rough: "curt, blunt non-honorific" })[level]})`,
  },
  artifact: {
    size: (chars) => `TONE.md ${chars} chars`,
    contextCap: (cap, total) => `Claude Code replaces hook context over ${cap} characters with a short preview, so the model sees only the start of this tone. The guide and tone total ${total} characters; shorten whichever of persona.note, persona.self_ref, persona.user_ref or safeword is long.`,
    wouldWrite: "would write",
    compiledSize: (chars) => `Size from saved settings: ${chars} characters`,
    checkOnly: "--check · nothing written",
    wrote: "written",
    notWritten: "TONE.md is missing. To generate it:\ntonedial compile",
    notSetUp: "Not set up yet · showing ToneDial's defaults",
    notSetUpTitle: "not set up",
    movedFromDefault: "differs from ToneDial's default",
    defaultMarker: "marks an axis that differs from ToneDial's default, not the agent's native tone.",
    riskMarker: "! risky tone",
    riskHeading: "Advisory risky levels:",
    dialKeys: "↑↓ axis   ←→ level   1-5 set",
    dialActions: "Enter apply   Esc discard   ? help",
    currentLevel: "Current",
    defaultLevel: "ToneDial default",
    defaultLevelShort: "Default",
    previewLevel: "Preview",
    settingsHeading: "Settings",
    displaySettings: (language) => `Interface language ${language}`,
    connectionRecords: (records) => `Connections: ${records.length ? records.join(", ") : "none"}`,
    connectionsHeading: "Connections",
    connectionScope: { global: "Global", project: "Project" },
    axisGroups: { form: "form", target: "target", behaviour: "behavior" },
    sharesGlobalHook: (target) => `${target} · uses the global hook (earlier version)`,
    dialTitle: "ToneDial · shape your agent's voice",
    dialPreview: (presetName, changed) => `${presetName} · ${changed ? "changes pending" : "current voice"}`,
    dialHelpTitle: "Dial keys",
    dialHelpKeys: "? return to dial   Esc discard",
    dialHelp: [
      "↑↓ / j k / Tab  select axis", "←→ / h l  change level", "1-5  set level",
      "Enter  apply changes", "Esc / q / Ctrl+C  discard changes", "Ctrl+Z  suspend; fg resumes", "?  show or hide help",
      "*  differs from ToneDial's default", "!  risky tone; levels remain selectable",
    ],
    dialTooSmall: "Terminal too small. Resize to at least 60×24 (columns×rows).",
    dialCancelKeys: "Esc/q/Ctrl+C discard",
    permissionAxes: (axes) =>
      `The four permission axes (${axes.join(", ")}) default to 1. "all 3" is not neutral; it turns all four on.`,
    whatEachAxisObserves: "Axis observables and endpoints:",
    generated: "TONE.md generated",
    current: "TONE.md current",
    stale: "TONE.md differs from saved settings",
    missing: "TONE.md has not been generated",
    uninspected: "TONE.md could not be safely compared",
    whatElseIsSettable: "Other settings accepted by set:",
  },
  wiring: {
    changeCount: (count) => `Changes: ${count}`,
    modifiedFile: "(modified)",
    modeChanged: "(permissions changed)",
    finalNewlineAdded: "(final newline added)",
    finalNewlineRemoved: "(final newline removed)",
    previewMore: "Full diff: --verbose",
    hookConfigured: (tool, path) => `${tool}: hook configured\n${path}`,
    globalCovers: (tools) => `${tools}: this folder already gets the tone through the global connection · nothing added`,
    keepProjectOnly: (here) => here
      ? "To connect only this project, disconnect the global connection first, then connect this folder:"
      : "To connect only that project, disconnect the global connection first, then run this from inside it:",
    alsoDisconnects: (tool) => `Also disconnects ${tool} in these projects, which an earlier version recorded on the global hook:`,
    hookDuplicate: (label, projects, globalHook) => [
      projects.length === 1
        ? `${label} has a global and a project hook, so both hooks are present:`
        : `${label} has a global hook and ${projects.length} project hooks, so all hooks are present:`,
      ...(globalHook === null ? [] : ["Global hook", globalHook]),
      projects.length === 1 ? "Project hook" : "Project hooks",
      ...projects.flatMap(({ hook, stale }) => [hook, ...(stale ? ["This hook points to an older runtime."] : [])]),
      `To use only the global hook, disconnect the project hook${projects.length === 1 ? "" : "s"}:`,
      ...projects.map(({ command }) => command),
    ].join("\n"),
    migrationRollback: (operationId) => `Restore this migration's recorded files and settings with:\ntonedial doctor --fix --rollback ${operationId}`,
    migrationQuestion: "Approve this legacy migration with the saved settings and one recoverable operation?",
    migrationNotNeeded: "The owned context layout is current; no legacy migration is needed.",
    legacySettingsKept: "Legacy context detected. Saved tone, persona, safeword and presets are kept; selected connections share one migration and rollback.",
    stateRoot: "Shared ToneDial state:",
    planHeading: "Review changes",
    nativeHeading: "Connect agents",
    actionLabel: { file: "file", "entry-rebuild": "rebuilt entry", skill: "skill link", "case-rename": "renamed entry" },
    actionState: { created: (label) => `(new ${label})`, removed: (label) => `(${label} removed)`, updated: (label) => `(${label} updated)`, plain: (label) => `(${label})` },
    newFiles: (count) => `(${count} new files)`,
    rootState: "ToneDial state",
    rootGlobal: "Global agent files",
    rootProject: "Project files",
    configRecords: (tools, global) => `(records ${tools} for ${global ? "all projects" : "this project"})`,
    configRemoves: (tools, count) => `(removes the ${tools} connection${count === 1 ? "" : "s"})`,
    configSaves: (tools, global) => tools === null ? "(saves your settings)"
      : `(saves your settings and records ${tools} for ${global ? "all projects" : "this project"})`,
    codexTrust: (global) =>
      (global ? "" : "If Codex asks, trust only this project folder. ") +
      "In Codex, open /hooks, review the commands and enable only the three ToneDial entries yourself. SessionStart loads the guide and tone. UserPromptSubmit refreshes both. Stop may request one style correction per response.",
    codexOpen: "Open Codex now?",
    codexOpenSteps: "Codex opens in this terminal. Follow the steps above, then exit to return.",
    claudeTrust: (global) => global
      ? "Interactive Claude Code sessions run hooks only in trusted folders. /hooks → SessionStart shows the ToneDial command."
      : "Trust this project in Claude Code; interactive sessions run hooks only in trusted folders. /hooks → SessionStart shows the ToneDial command.",
    claudeOpen: "Open Claude Code in this project now?",
    claudeOpenSteps: "Claude Code opens in this terminal. If it asks whether you trust this folder, answer there, then exit to return.",
    scopeHere: "Project scope",
    alreadyMatch: (tools) => `${tools} · up to date`,
    alreadyDisconnected: (tools) => `${tools}: not connected · nothing to change`,
    dryRun: "--dry-run · nothing written",
    declined: "cancelled · nothing written",
    disconnected: (tools) => `${tools}: disconnected`,
    noArtifact: "TONE.md is missing. To generate it first:\n  tonedial compile",
    unknownTool: (given, tools) => `${given}: unsupported tool. Available: ${tools.join(", ")}`,
    noneInstalled: (tools, root) =>
      `Search root: ${root}\nNo ${tools.join(", ")} install found. Name a tool to connect it anyway.`,
    removed: "disconnected",
    stateKept: (root) => `Presets and settings stay in:\n${root}`,
    deleteYourself: "to remove state too, delete this directory yourself",
    nothingWired: "No connections in this scope · nothing to disconnect",
    nothingConnected: "Nothing connected.",
    nothingDisconnected: "Nothing disconnected.",
    projectHooks: "The project hooks run ToneDial with paths from this machine. Keep them out of version control (for example with .git/info/exclude), or commit them only if you mean to.",
    projectIsHome: (command) => `This folder is your home directory, so a project connection here would use the global files. Use the global scope instead:\n  ${command}`,
    damaged: (path, reason) => `${path}: ${reason}. Remove the stray marker, then run eject again.`,
    needsApproval: (command) => `File changes not applied · approval required. To review and approve them, rerun in a terminal:\n  ${command}\nOr preview them, then approve without prompting:\n  ${command} --dry-run\n  ${command} --auto`,
    newFile: "(new file)",
    newFileLines: (count) => `${count} line${count === 1 ? "" : "s"}`,
    scopeGlobal: "Global scope (all projects)",
    seeded: (labels) => `bundled files: ${labels.join(", ")}`,
    skillState: (pairs) => `skill ${pairs}`,
    commandInstalled: (path) => `/tone installed\n${path}`,
    removedFile: "(removed)",
    applyQuestion: (count) => `Apply ${count} change${count === 1 ? "" : "s"}?`,
  },
  doctor: {
    connectionsHeading: "Connections",
    checksHeading: "Checks",
    applicationHealth: "ToneDial files: needs attention",
    connectionHealth: "Connection files: attention needed",
    healthy: "No problems found",
    wiredElsewhere: "Also connected elsewhere",
    folderConnections: (targets, command) => `This folder has its own connections (${targets.join(", ")}). To check them instead of the global ones:\n${command}`,
    destinationGone: "folder not found or inaccessible",
    destinationUnwired: "some or all files not found",
    destinationPresent: "files present",
    inspectScope: "To keep using these connections, inspect this scope:",
    disconnectScope: "If no longer needed, disconnect all agents in this scope:",
    summary: (problems, notices) => `${problems === 0 ? "No problems" : `${problems} problem${problems === 1 ? "" : "s"}`}${notices ? ` · ${notices} notice${notices === 1 ? "" : "s"}` : ""}`,
    needsAPerson: "manual review required · see details above",
    toneMatches: "matches config.json",
    toneNotWritten: "not written",
    toneDisagrees: "differs from config.json · edited directly or write interrupted",
    toneEarlierVersion: "generated by an earlier ToneDial version · same settings as config.json",
    seedsHeading: "Bundled files",
    checkHeading: { context: "Context files", reader: "Reader", pathLine: "Shell PATH line", onPath: "tonedial on PATH", install: "Install", claudeContext: "Claude Code context", skills: "Skills", skill: (label) => `${label} skill` },
    fullDetails: "Full details:",
    seedsOk: (version) => `version ${version}`,
    seedsNotRun: "no bundled files · init has not run here",
    seedsAttention: "bundled files need attention",
    recoveryPending: "An operation is active or needs recovery. No files were changed by this command.",
    invalidRecoveryPending: "Unreadable operation history is blocking recovery. No files were changed by this command.",
    resumeOperation: "To finish the repair with your current settings, continue it:",
    undoOperation: "To undo its changes and go back to the files from before it started:",
    contextCurrent: "AGENTS.md and TONE.md layout is current.",
    contextRepair: "Managed context files need repair. Check the guide and tone-file diagnostics.",
    contextSize: (guide, total) => total === null
      ? `guide ${guide.toLocaleString("en")} characters · combined size unavailable`
      : `guide ${guide.toLocaleString("en")} characters · guide + TONE.md ${total.toLocaleString("en")} characters`,
    guideFormat: {
      missing: "guide missing · review setup before creating it",
      unsupported: "Unsupported guide format. Preserve the file and review the bundled-file diagnosis.",
      "not-inspected": "Guide format was not safely inspected. Resolve the context diagnosis first.",
    },
    readerState: {
      "not-required": "no managed reader · self-test not required",
      "not-inspected": "Reader not inspected. Resolve the context or recovery finding first.",
      missing: "Recorded reader missing. Review bundled-file findings. No files were changed.",
      unrunnable: "Reader self-test failed.",
      runnable: "Reader self-test passed under the CLI's Node.",
    },
    readerFailure: {
      changed: "Reader or config changed during inspection. Retry after changes stop.",
      probe: "The controlled probe failed. Check Node and temporary-directory access, then rerun doctor.",
    },
    operationState: { pending: "pending", complete: "complete", "rolled-back": "restored", "retired-for-app-rebuild": "retired for rebuild", quarantined: "quarantined", invalid: "invalid record" },
    rollbackStatus: {
      ready: "Approval will restore the selected operation.",
      busy: "Operation still active. Wait for its owner to finish.",
      unresolved: "Recovery needs attention. Changed or ambiguous resources are preserved.",
      superseded: "A later transition supersedes this backup. Inspect the latest operation.",
      "not-found": "No restorable operation matches this ID.",
      "rolled-back": "selected operation restored",
    },
    rollbackAction: { applied: "restore", "already-reverted": "already restored", changed: "changed · preserve", unsupported: "unsupported · preserve" },
    rollbackQuestion: "Restore the selected operation?",
    seedReason: {
      missing: "Missing bundled file",
      stale: "Bundled file update available",
      modified: "Locally modified · review before replacement",
      foreign: "Not owned by ToneDial · preserved",
      unreadable: "Cannot read safely · check path and permissions",
    },
    skillLinked: "linked to bundled copy",
    skillCopied: "copied · platform does not support links",
    skillForeign: (path) => `${path}: not installed by ToneDial, so it will not be replaced`,
    skillDiffers: (path) => `${path}: not installed by ToneDial and different from this version's skill; it is left as it is`,
    skillNotLinked: "not linked",
    skillNotSeeded: "skill bundle missing",
    imported: "import connected",
    hookPresent: (event) => `${event} hook · configured to read TONE.md each session`,
    nativeConfigured: (event) => `${event} hook · configured to read AGENTS.md, then TONE.md`,
    nativeConfiguredCompact: (event) => `Connected · ${event} · AGENTS.md → TONE.md`,
    hookSettingState: {
      enabled: "Hook enabled in its settings file",
      disabled: "Hook disabled in its settings file",
      unknown: "Enablement can't be checked from files",
    },
    hookSettingScope: "Hook states above come from the inspected settings files only; host overrides and session delivery are unverified.",
    hookGroupHeading: "Agent hooks",
    hookGroupUnknown: (tools) => `Not connected: ${tools.join(", ")}.`,
    hookGroupElsewhere: (tools) => `Not connected in this scope: ${tools.join(", ")}.`,
    hookNotConnected: "No managed ToneDial hook to inspect. To connect, run wire with this agent in the same scope.",
    hookGuidance: {
      claude: "/hooks → SessionStart: check the ToneDial command and settings source. If hooks are off, set disableAllHooks to false and check workspace trust.",
      antigravity: "Antigravity IDE agent panel … → Customizations → Hooks (or Desktop Settings → Customizations → Hooks): check the ToneDial PreInvocation command and enable it.",
    },
    nativeMissing: (path, event) => `No ToneDial ${event} hook\n${path}`,
    nativeStale: "ToneDial hook uses an older reader or runtime configuration.",
    nativeForeign: "Settings changed outside ToneDial. Preserve the file and review it before repair.",
    nativeEdited: (path) => `ToneDial's entries in this file were edited outside ToneDial, so ToneDial leaves the file as it is:\n${path}`,
    editedRoutes: (show, fix) => `To repair it, restore ToneDial's entries exactly as it wrote them. ${show === null ? "They are listed below." : `To see them:\n${show}`}\nOr move this file aside, let ToneDial write a new one, then copy your own entries back into it:\n${fix}`,
    editedExpected: "ToneDial wrote these entries:",
    unrecordedEntries: (path) => `ToneDial's entries in this file still send the tone, but no connection records them:\n${path}`,
    unrecordedAdopt: "To record them as this scope's connection, leaving the file as it is:",
    unrecordedEarlier: (path) => `This file has a ToneDial hook in an earlier version's format, but no connection records it:\n${path}`,
    unrecordedUpdate: "To update it to the current format and record the connection:",
    unrecordedEdited: (path) => `ToneDial's entries in this file still send the tone, but no connection records them and they differ from what ToneDial writes, so ToneDial leaves them as they are:\n${path}`,
    unrecordedEditedNext: (wire) => `Remove them by hand, then connect again:\n${wire}`,
    orphanedHook: (path, directories) => `This global hook still sends the tone in every folder:\n${path}\nOnly project connections recorded by an earlier version keep it:\n${directories.join("\n")}`,
    orphanedRemove: "To remove the hook with those connections:",
    nativeInherited: (path, event) => `Using the global ${event} hook · ${path} · no project hook needed`,
    nativeInheritedCompact: (path, event) => `Connected through the global ${event} hook\n${path}`,
    legacyRepairWithheld: "This connection method is no longer set up. Reconnect with init for hook delivery.",
    nativeRuntimeUnusable: (path) => `Hook program is unusable:\n${path}`,
    codexHookDisabled: "The ToneDial SessionStart hook is disabled in Codex.",
    nativeActivationUnverified: (trustKnown) => trustKnown
      ? "app activation unverified"
      : "app activation and hook trust unverified",
    hookDangling: (path) => `hook configured, file missing: ${path}`,
    damagedRegion: (path, damage) => `${path}: ${damage} · manual review required · --fix cannot repair`,
    editedByHand: "ToneDial block edited directly",
    noBlock: "no ToneDial block",
    installedNotWired: "installed · not connected",
    notInstalled: "not installed under this root",
    relocated: "moved after connection",
    commandAt: (path) => path,
    commandMissing: (path) => `${path}: missing · tonedial command not found`,
    commandNotExecutable: (path) => `${path}: not executable`,
    commandStale: (path) => `${path}: points to a missing install`,
    commandUnreadable: (path) => `${path}: cannot read as a command`,
    pathLineAt: (path) => path,
    pathLineStale: (path, bin) => `${path}: points somewhere other than ${bin}`,
    pathLineOutsideScope: "PATH recovery covers only the current global shell profile. Select that shell and rerun with --global; recorded ownership is still required.",
    pathLineMissingForCurl: "none · curl install, so tonedial command is unavailable",
    pathLineNotNeeded: (shape) => `none · PATH managed by ${shape}`,
    installShape: (shape, update) => `${shape} · update: ${update}`,
    commandOnPath: (path) => `found · ${path}`,
    commandNotOnPath:
      "tonedial is not on PATH, so the skill and the fallback line in TONE.md cannot run it. " +
      "Open a new shell; if it is still missing, run the repair below.",
    commandNotOnPathNpm:
      "tonedial is not on PATH, so the skill and the fallback line in TONE.md cannot run it.\n" +
      "Find the global prefix:\nnpm prefix -g\nThen add its bin directory to PATH (macOS/Linux).",
  },
  notice: {
    riskIntro:
      "For fun, not recommended for production. Risky tone can distort judgments and work reports through falsehood, omission or exaggeration. ! marks advisory levels, not measured probabilities.",
    riskAxes: (axes) => `! ${axes.join(", ")} · ${[
      axes.some(axis => axis === "profanity" || axis === "critique") ? "harsh language" : null,
      axes.some(axis => axis === "flattery" || axis === "conviction" || axis === "bravado") ? "biased judgments or exaggerated reports" : null,
      axes.some(axis => axis === "compliance" || axis === "refusal") ? "hasty action or refusal" : null,
    ].filter(Boolean).join("; ")}`,
    roleplay: "High playfulness requests frequent, exaggerated role idioms and slang, such as 'your lowly servant' or 'take that function off the books'. They may sound rude or violent; ToneDial does not filter these expressions.",
    risk: "for fun, and not recommended for production use",
  },
  update: {
    running: (version) => `tonedial ${version}`,
    toUpdate: "Package update:",
    thenRefresh: "Refresh bundled files and repair state:",
    setupNeeded: "Set up ToneDial:",
    refreshFiles: (count) => `Bundled files to refresh: ${count}`,
    reviewState: "Review the flagged bundled files:",
    npmQuestion: "  Run this npm update?",
    npmComplete: (version) => `npm update complete · updated to ${version}`,
    npmUnchanged: (version) => `npm update complete · already up to date (${version})`,
    installedLabel: "installed",
    latestLabel: "latest",
    released: (date) => `released ${date}`,
    upToDate: "up to date",
    available: (from, to) => `update available · ${from} → ${to}`,
    newer: "installed version is newer than the latest release · nothing to update",
    checkUnavailable: "latest version could not be checked",
    npmMissing: "npm was not found on PATH. Use the Node/npm installation that owns this ToneDial copy.",
    npmScopeUnknown: "Cannot verify npm's global installation directory. Check these before retrying:\n  npm prefix -g\n  npm root -g",
    npmScopeMismatch: "This ToneDial copy is not the global package managed by the selected npm. Use the matching Node/npm installation; no update was run.",
    npmFailed: "npm update failed. Check npm's access and registry settings, then retry the displayed command for npm's diagnostics.",
    npmPermissionDenied: (code, prefix) => `npm update needs write permission (${code}).\n${prefix}\nBack up your settings and presets, then reinstall in a user-owned directory.\nRecovery steps:\nhttps://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#npm-permissions`,
    versionUnknown: "The installed ToneDial version could not be verified. Check the package installation before retrying.",
    stateIssue: {
      missing: "Saved settings are missing.",
      unsafe: "Saved settings cannot be read safely. Check links and file types.",
      changed: "Saved settings changed during inspection. Retry after changes stop.",
      invalid: "Saved settings are invalid.",
      unreadable: "ToneDial state could not be read. Check the path and permissions.",
    },
    fetching: (registry) => `checking · ${registry}`,
    found: (version, bytes) => `${version}, ${bytes.toLocaleString("en")} bytes`,
    wouldReplace: (lib, version) => `would replace · ${lib} → ${version}`,
    question: (version) => `  Replace this install with ${version}?`,
    replaced: (version) => `updated · ${version}`,
    declined: "cancelled · existing install kept",
    noTar: "tar is required for updates but is not on PATH",
    notAPackage: "download is not a ToneDial package",
    linkInPackage: "release contains a symbolic link, but published files need none",
    needsApproval: "Update not run · approval required. To approve, rerun:\n  tonedial update --auto",
    integrityMismatch: "download hash differs from the registry",
    notOurs: (dir) => `${dir}: not created by ToneDial; remove it yourself`,
    swapFailed: (reason) => `installation stopped: ${reason}. Check recovery details before retrying.`,
    rollbackFailed: (previous) =>
      `Install replacement failed and the old install could not be restored. Rename ${previous} to lib.`,
  },
  help: {
    commandHelp: "Command help: tonedial <command> --help",
    fullReference: "Full reference: tonedial --help",
    feedback: "Found a problem or have an idea? Open an issue:\nhttps://github.com/awesometic/tonedial/issues/new/choose",
    tagline: "a different tone for each bot",
    footer: "Tone commands act on the tone that applies in the current folder: its nearest folder tone, else the shared tone. Connection commands use the global scope unless you pass --here (current project) or --project DIR. Unattended writes need the scope stated explicitly.",
    recoveryOptions: "Recovery options for doctor --fix: tonedial doctor --help",
    groups: { tone: "Tone", presets: "Preset library", agents: "Connections", upkeep: "Maintenance", flags: "Options" },
    firstSteps: "New here:",
    steps: { init: "choose the shared tone, connect agents", bots: "set a tone for each bot", test: "hear it in a fresh conversation" },
    botExamples: "For one bot:",
    examples: "Examples",
    commands: {
      bots: "list bots and set a tone for each",
      benchmark: "compare bundled presets against a no-tone control",
      on: "resume saved tone delivery",
      off: "pause tone delivery · keep settings and TONE.md",
      init: "set up and refresh bundled files",
      set: "change axes, role or settings · no args opens the dial",
      get: "show current values · a key adds meaning and choices",
      address: "set the agent's and your names · no args prompts · frequency: set address_frequency=rarely",
      persona: "set the agent's role and yours · no args prompts",
      reset: "reset one axis · no args resets all twelve",
      show: "show settings · a slug previews a saved preset",
      test: "preview your tone or a preset in a new conversation",
      save: "save the current tone as a preset",
      create: "create and apply a preset · no args guides setup",
      list: "list bundled and saved presets",
      edit: "open settings or a preset in $EDITOR",
      use: "apply a preset",
      compile: "rebuild TONE.md · tone changes already do this",
      export: "back up a preset, including address and role, as JSON",
      import: "import a preset from a JSON file or HTTPS link · use applies it",
      wire: "connect an agent in the chosen scope · no args prompts",
      unwire: "disconnect an agent · no args prompts",
      doctor: "check connections · repair with --fix",
      update: "update this install",
      eject: "disconnect agents in the selected scope · keep presets",
    },
    flags: {
      presets: "bundled preset IDs, comma-separated, or all",
      models: "model IDs, comma-separated, or all",
      requestLanguage: "request language for this run (en, ko, ja, zh, es)",
      out: "new directory for local benchmark results",
      verbose: "command details, diagnostics, and diffs",
      global: "shared tone · connections: global scope (default) · state it for --auto writes",
      here: "this folder's tone · connections: current project",
      project: "that folder's tone · connections: another project directory",
      bot: "one bot's tone · connections: that bot only",
      migrateLegacy: "init: approve validated older state",
      auto: "skip approval prompt · always show diff",
      dryRun: "show changes · write nothing",
      lang: "init: interface language (en, ko, ja, zh, es)",
      commands: "init: also install /tone",
      tools: "agents to connect · init: none = state only",
      fix: "doctor: repair fixable findings",
      rollback: "doctor --fix: restore one operation",
      quarantineOperation: "doctor --fix: quarantine one unreadable operation record",
      fromOperation: "doctor --fix: select saved settings from an operation",
      fromPreset: "doctor --fix: preset for unavailable settings",
      restorePreset: "doctor --fix: restore one missing or damaged user preset",
      preset: "test: preview a saved preset · current state kept",
      slug: "create/save: preset slug (lowercase, digits, dashes)",
      acceptUsage: "test/benchmark: accept account usage and charges for this launch",
      explain: "show: explain axes, settings, risky levels",
      check: "compile: report size · write nothing",
      json: "machine-readable output with schema",
      color: "auto (default), always, or never",
      version: "version · --verbose adds Node and schema",
      help: "this text",
    },
    toneFlags: { global: "the shared tone, even in a folder with its own tone", here: "this folder's own tone · use/create assign one", project: "that folder's own tone", bot: "one bot's own tone, by name · use/create assign one" },
    connectionFlags: { global: "global scope (default) · state it for --auto writes", here: "current project scope", project: "another project directory", bot: "that bot only, by name" },
    commandFlags: {
      test: { dryRun: "show the launch plan · start nothing", project: "folder the conversation runs in" },
      update: { auto: "run the update without asking" },
    },
  },
  combos: {
    contradiction: (rule) => `${rule} contradicts itself.`,
    refusalCompliance: "One axis requires deferring the task; the other requires eager immediate action. Lower one.",
    nothingBlocked: "Nothing is blocked.",
  },
  errors: {
    notACommand: (name, nearest) =>
      `${name} is not a command.${nearest ? ` Did you mean:\n  tonedial ${nearest}` : ""}\nCommands: tonedial --help`,
    isAFlag: (name, command) => `${name} is an option, not a command:\n  tonedial ${command ? `${command} ` : ""}--${name}`,
    stoppingHelp:
      "To pause tone delivery and keep settings:\n  tonedial off\n" +
      "To resume it:\n  tonedial on\n" +
      "To restore axis defaults:\n  tonedial reset\n" +
      "To disconnect agents, once per scope (or --here, --project PATH):\n  tonedial eject --global\n" +
      "To remove the command after every scope is disconnected:\n  npm uninstall -g tonedial",
    notAnOption: (flag, command) =>
      `${flag}: not an option${command ? ` for ${command}` : ""}.\nOptions: tonedial ${command ? `${command} ` : ""}--help`,
    flagNotAccepted: (command, flag) => `${command} does not accept --${flag}.\nOptions: tonedial ${command} --help`,
    tooManyArguments: (command, max, got) =>
      `${max === 0 ? `${command} takes no arguments` : `${command} takes at most ${max} argument${max === 1 ? "" : "s"}`} (got ${got}).\n` +
      `Usage: tonedial ${command} --help`,
    colourMode: (given) => `--color=${given}: expected auto, always, or never`,
    twoDestinations: "Use one scope: --global, --here, or --project PATH.",
    projectPathRequired: "--project requires a non-empty directory path. Use --here for the current project.",
    scopeRequired: (commands) => `Unattended connection writes need an explicit scope. --dry-run previews the global default without writing. Rerun with the scope you mean, or with --project PATH:\n${commands.map((command) => `  ${command}`).join("\n")}`,
    migrationFresh: "--migrate-legacy applies only to existing supported state. Run init without this flag for first setup.",
    migrationApprovalRequired: (command) => `This older state needs explicit migration approval. Preview with:\n${command} --dry-run\nApply the reviewed plan with:\n${command} --auto\nInteractive init asks for migration approval.`,
    contextInspectionFailure: (path, reason) => `Cannot finish inspection:\n${path}\n${
      reason === "invalid-provider-json" ? "The provider settings are not valid JSON or have an unsupported hook structure. Preserve the file and repair it before retrying."
        : reason === "invalid-legacy-region" ? "The legacy instruction region cannot be verified. Preserve the file and review its ToneDial markers before retrying."
          : "The file could not be read safely. Check its type, links and access permissions before retrying."
    }`,
    legacyMigrationBlocked: (reason, path, doctorCommand) => {
      const explanations: Record<string, string> = {
        "opaque-wiring": "The schema-1 connection map is not empty. Its old paths do not prove ownership; preserve config.json and review those connections manually.",
        "artifact-changed": "The lowercase artifact or its recorded ownership evidence no longer matches. Preserve tone.md and review it with the saved config and completed journal.",
        "seed-conflict": "A bundled file is edited, unowned, linked, or unreadable. Preserve it and review the file diagnostics before migrating.",
        "config-missing": "config.json is missing. The artifact alone cannot restore saved settings; preserve it and recover the original config before migrating.",
        "unverified-consumers": "Old connections remain without a verified scoped removal. Preserve the provider files and review their ownership before disconnecting them.",
        "retained-consumers": "Recorded context connections remain outside the selected tools or scope. Disconnect them in each explicit scope before migrating the shared context.",
        inspection: "A known file or provider destination could not be fully inspected. Restore readable regular files and rerun diagnosis; an incomplete scan cannot approve migration.",
        foreign: "A context file is unowned, linked, or has an unsupported type. Preserve it; migration cannot replace it.",
        "case-collision": "Both tone.md and TONE.md exist. Preserve both and review the spelling conflict before changing the context.",
        "unsupported-layout": "This is neither a supported lowercase layout nor a clear config-only layout. Preserve the files and review their ownership before setup.",
        overlap: "The state root overlaps agent instructions. Choose a separate state directory before setup.",
        operation: "An operation needs recovery. Inspect its recorded ID and recover that operation before migrating.",
      };
      return `Legacy migration is blocked:\n${path}\n${explanations[reason] ?? "Ownership or migration eligibility could not be verified. Preserve the files and review the diagnosis."}\nNothing was written. Inspect the same scope with:\n${doctorCommand}\nPreserve the original files. To read saved settings:\ntonedial show --json`;
    },
    npxUnsupported:
      "npx installs are not supported. They leave no persistent copy for `tonedial`, so the skill " +
      "and fallback line cannot run. Install one of these ways, then run tonedial:\n  npm i -g tonedial\n" +
      "  curl -fsSL https://raw.githubusercontent.com/awesometic/tonedial/main/install.sh | sh",
    languageUnsupported: (given, languages) =>
      `${given}: unsupported interface language. Available: ${languages.join(", ")}`,
    notUtf8:
      "This is not a valid UTF-8 file. Rewriting it would change bytes outside the ToneDial block. " +
      "Convert it to UTF-8 first.",
    couldNotWrite: (path, reason, done) =>
      `${path}: write failed · ${reason}.${done.length ? ` Already written: ${done.join(", ")}.` : ""}`,
    staleTarget: (path) =>
      `${path} changed after the diff was prepared. Previewed changes were not applied. Rerun to review the new diff.`,
    seedConflict: (path) =>
      `Cannot verify this bundled file's ownership or type:\n${path}\n` +
      "Nothing was changed. Preserve the file and choose a dedicated TONEDIAL_HOME for new setup.",
    toolsRequired: (commands, auto) => `Choose agents with --tools codex,claude,antigravity.` +
      `${auto ? "\n--auto approves your selection only; choose agents explicitly." : ""}\nFor example:\n  ${commands[0]}\nFor state-only setup:\n  ${commands[1]}`,
    toolsSelection: "Use a non-empty comma-separated agent list. Only init accepts none, on its own.",
    toolsAmbiguous: "Pass a positional agent or --tools, not both.",
    commandsNeedClaude: "--commands requires claude in the selected agents.",
    toolsPrompt: "Agents to connect (comma-separated · Enter: cancel): ",
    unwireToolsPrompt: "Agents to disconnect (comma-separated · Enter: cancel): ",
    toolInstalled: "installed",
    toolConnected: "connected",
    unwireToolsRequired: (example, eject, auto) => `Choose an agent to disconnect.${auto ? "\n--auto approves your selection only; choose agents explicitly." : ""}\nFor example:\n  ${example}\nTo disconnect every agent in this scope:\n  ${eject}`,
    unwireScopeRequired: (here, global, eject) => eject
      ? `This folder has its own connections, so choose which ones to disconnect.\n--here disconnects this folder's connections; --global disconnects the ones shared across projects.\n  ${here}\n  ${global}`
      : `This folder has its own connection, so choose which one to disconnect.\n--here disconnects this folder's connection; --global disconnects the one shared across projects.\n  ${here}\n  ${global}`,
    wireToolsRequired: (example, auto) => `Choose an agent to connect.\nAgents: claude, codex, antigravity · several: --tools codex,claude` +
      `${auto ? "\n--auto approves your selection only; choose agents explicitly." : ""}\nFor example:\n  ${example}`,
    ownershipConflict: (path) => `Ownership is unknown, or managed content or file type changed:\n${path}\nThe file was preserved. Check it with doctor before changing the connection.`,
    rollbackNeedsFix: "Use --rollback with doctor --fix and an operation ID reported by doctor.",
    editNotApplied: (path, reason) => `${reason}\nNothing was applied. Edited copy preserved at:\n${path}`,
    editSavedInvalid: "The edit was saved as written; ToneDial cannot load these settings until the file is fixed. Diagnose and repair:\ntonedial doctor",
    editSavedInvalidPreset: (slug) => `The edit was saved as written; this preset is unavailable until it is fixed:\ntonedial edit preset ${slug}`,
    stateOverlap: (path) => `Project export overlaps shared ToneDial state:\n${path}\nNothing was written. Choose a separate state directory or project.`,
    stateInstructionOverlap: (path) => `ToneDial state overlaps an agent instruction root:\n${path}\nNothing was written. Choose a dedicated state directory before running init.`,
    legacyConsumers: (destinations) => `Other or unrecorded connections still read tone.md:\n${destinations.join("\n")}\nNothing was written. Unwire each scope before retrying init, then reconnect after the transition.`,
    contextLayout: (kind, path, doctorCommand = "tonedial doctor --json", fixCommand = "tonedial doctor --fix") => kind === "fresh"
      ? `ToneDial is not set up yet:\n${path}\nSet it up, then rerun this command:\n  tonedial init --tools none --global`
      : `ToneDial needs file recovery for this ${kind} layout:\n${path}\nNothing was written. Inspect the same scope with:\n${doctorCommand}\nKeep this root. To preserve saved settings and rebuild generated files:\n${fixCommand}`,
    unreadableConfigFile: (path, command) => `Cannot read valid settings from:\n${path}\nKeep the original.` +
      `${command === null ? "" : `\nTo choose a saved source or disclosed defaults:\n  ${command}`}`,
    editConflict: (path) => `The original file changed while the editor was open. Your edited copy is preserved here:\n${path}\nCompare the files before trying again.`,
    traitsNotOnDisk:
      "There are no trait files to edit. Anchors are compiled into the package, not written to " +
      "home. To change an axis:\n  tonedial set",
    editTarget: (given) => `edit accepts preset <slug> or no arguments (got ${given})`,
    editorChangedNothingUsable: (path) => `${path}: not a preset object`,
    editNeedsSlug: "edit preset needs a slug. List:\n  tonedial list",
    noEditor: (path) => `set $EDITOR or $VISUAL, or open directly:\n${path}`,
    wouldOpen: (editor, path) => `would open · ${editor} · ${path}`,
    editorFailed: (editor, reason) => `${editor}: failed to run · ${reason}`,
    editorExited: (editor, code) => `${editor}: exit ${code} · changes not reread`,
    editUnchanged: "no changes",
    editDeleted: (path) => `Deleted by the edit:\n${path}\nTo repair it:\n  tonedial doctor --fix`,
    editDeletionRefused: (path) => `The editor deleted the temporary config. Managed settings and connection records were kept:\n${path}`,
    escapesRoot: (path, real, root) =>
      `${path} → ${real}: outside ${root}, so it will not be written.`,
    unreadableTarget: (path, reason) => `${path}: cannot read: ${reason}`,
    markerInArtifact: (marker) =>
      `The compiled artifact contains ToneDial marker ${marker}. Remove it from your persona note ` +
      `or safeword; connecting it would corrupt the file.`,
    projectNeedsWiring: "--project requires connection support",
    hooksNotJson: (path, reason) =>
      `Cannot read this file as JSON${reason ? `: ${reason}` : ""}\n${path}\n` +
      `ToneDial will not overwrite the other hooks in it. Fix the file, then rerun.`,
  },
  config: {
    unknownKey: (key, known) => `config.json: unknown key ${key} · available: ${known.join(", ")}`,
    rootNotAnObject: "config.json: not an object",
    notAnObject: (field) => `config.json ${field}: not an object`,
    notABoolean: (field) => `config.json ${field}: not true or false`,
    notAString: (field) => `config.json ${field}: not a string`,
    futureSchema: (found, known) =>
      `config.json: schema ${found} · supported schema ${known}. Upgrade ToneDial instead of guessing`,
    unreadable: (reason) => `config.json: cannot read: ${reason}`,
    safewordQuote: "a safeword cannot contain a double quote; it would end the TONE.md sentence early",
    safewordBlank: "safeword is blank. Use null when unset",
    foldersLocked: "Folder tones cannot be edited here, because each one records the digest of its TONE.md. Change them with tone commands in that folder, for example:\n  tonedial set --here\n  tonedial use global --here",
    wiringLost:
      "Connection records changed or could not be verified. " +
      "Use scoped unwire/eject to remove connections, or init/doctor --fix for migration and recovery.",
    importNeedsPath: "import needs a preset JSON path or https URL",
    remoteSource: "remote source",
    invalidUrl: "The remote URL is invalid.",
    transportFailed: "network or timeout failure",
    connectionUnverified: "secure connection could not be verified",
    insecureUrl: (url) => `${url}: not https. Stored presets are fetched over https only`,
    redirectedInsecure: (url) => `redirect target is not https: ${url}`,
    tooLarge: (cap) => `preset exceeds ${cap} bytes`,
    notUtf8Body: "response is not UTF-8 text, so it cannot be read as a preset",
    fetchFailed: (url, reason) => `${url}: fetch failed · ${reason}`,
    fetchedFrom: (url) => `from ${url}`,
  },
};

const en: Catalogue = {
  init: {
    safewordSuggestion: (suggestion) => `Preset suggestion · ${suggestion}`,
    welcome: "ToneDial gives your coding agent a character and keeps its tone across projects.",
    toneHeading: "Shared tone",
    toneUse: "Used by every bot and project without a tone of its own.",
    connectionsHeading: "Agents",
    resultHeading: "Ready",
    refreshHeading: "Refresh",
    preset: "Starting preset (Enter: 1)",
    userRef: 'Your name ("": clear)',
    selfRef: 'Agent\'s name ("": clear)',
    safeword:
      "Safeword: request one plain answer without persona, praise or jokes. It grants no permissions.",
    safewordSkip: "Enter: none · the skill can still request a plain answer.",
    done: "Setup complete",
    installHint:
      "The tonedial command is not on PATH yet; skills and hooks call it by name. Install it globally:\nnpm i -g tonedial",
    noConnections: "No agent is connected yet, so no conversation receives this tone.",
    tools: "Agent numbers: 1,2,3 · Enter: no connections",
    autoChose: (preset, tools) => tools === null
      ? `preset ${preset} · no agent connections`
      : `preset ${preset} · connect ${tools}`,
    risk: enMessages.notice.riskIntro,
  },
  presets: {
    "caring-brother": "An attentive older brother who looks out for you, his younger sibling.",
    "bratty-kid": "A cheeky kid who talks back and jokes with you.",
    "eager-sycophant": "An overexcited fan who cheers your every choice as their favorite creator.",
    "royal-advisor": "A loyal subject who reports to you, the monarch, with courtly counsel.",
    "ego-sword": "A sentient sword that nags you, its novice wielder, so you both survive.",
    "heavenly-demon": "A stern martial master trains you, the apprentice.",
    "right-hand": "A trusted right hand who reports to you, the boss, in underworld idioms.",
    "noir-detective": "A hard-boiled private eye who works your bugs as cases, with you as the partner.",
    "house-cat": "An aloof house cat, annoyingly good at engineering, who helps you, its human.",
    "nature-narrator": "A hushed wildlife narrator who observes you and your code in the wild.",
  },
  axisHints: {
    formality: { owns: "wording and social distance", low: "familiar wording with slang", high: "ceremonial, deferential wording" },
    verbosity: { owns: "answer length and depth", low: "one short sentence for a simple result", high: "depth inside the requested task" },
    profanity: { owns: "swearing only: strength and frequency", low: "none; role slang remains", high: "uncensored swearing in nearly every sentence" },
    playfulness: { owns: "humor and role-idiom intensity", low: "literal wording; keep chosen address terms when used", high: "character idioms in nearly every sentence" },
    critique: { owns: "criticism of defects and choices", low: "neutral defects without judgment", high: "unsparing mockery of severe defects and choices" },
    flattery: { owns: "user praise: amount and intensity", low: "none", high: "lavish praise every paragraph; assessment unchanged" },
    warmth: { owns: "warmth toward the user", low: "no greeting, warm acknowledgement or encouragement", high: "kindness, empathy and reassurance every paragraph" },
    conviction: { owns: "pressure behind its judgment", low: "lists options and asks", high: "states one recommendation as the decision" },
    care: { owns: "coverage, organization and functional presentation", low: "requested task only", high: "follow-ups, backup, rest, lists and status emoji" },
    compliance: { owns: "willingness when refusal does not defer", low: "objects with a reason, then acts", high: "eagerly starts now; no delay or negotiation" },
    refusal: { owns: "refusal frequency and conditions", low: "no refusal or delay", high: "visible strike until coaxed or the safeword" },
    bravado: { owns: "effort exaggeration and credit", low: "no exaggeration", high: "boasts and claims credit; keeps the persona" },
  },
  settingHints: {
    safeword: "request for one plain answer to one message",
    speech_level: "auto: adapt to the relationship · polite: honorific forms · plain: ordinary non-honorific forms · rough: curt, blunt non-honorific endings; adds no jokes, profanity, criticism or mockery · wording and distance: formality",
    address_frequency: "none: omit user names and titles · auto: choose from context · rarely: major transitions, personal moments or attention · frequently: most substantive replies, skipping brief follow-ups",
    language: "CLI interface language · unrelated to agent replies",
    "persona.age": "age band the model may associate with",
    "persona.gender": "gender the model may associate with",
    "persona.self_ref": "agent's self-name",
    "persona.user_ref": "agent's name for the user",
    "persona.note": "role or manner the axes cannot express",
    "persona.user": "user context · maximum 200 characters",
    "persona.agent": "fictional agent role · maximum 200 characters · credentials are unverified; grants no capability or permission",
  },
  cli: enMessages,
  safewords: {
    "caring-brother": "just tell me straight",
    "bratty-kid": "I'm asking you for real",
    "eager-sycophant": "drop the compliments",
    "royal-advisor": "speak plainly, advisor",
    "ego-sword": "enough nagging, sword",
    "heavenly-demon": "explain plainly, master",
    "right-hand": "straight report, please",
    "noir-detective": "just the facts, detective",
    "house-cat": "be serious, cat",
    "nature-narrator": "skip the narration",
  },
};

const koMessages: Messages = {
  benchmark: {
    plan: (suite, count) => `${suite} · 세션 ${count}개 예정`,
    saved: (done, total) => `응답 ${total}개 중 ${done}개를 저장했습니다.`,
    usage: "세션을 열면 계정 사용량에 반영되거나 요금이 청구될 수 있습니다. 응답은 로컬에 저장합니다.",
    failed: "벤치마크가 멈췄습니다. 네이티브 클라이언트와 저장된 결과를 확인해 주세요.",
    summary: { caption: "짝이 맞는 응답만 집계한 첫 작업 최종 응답의 평균 유니코드 코드 포인트 수입니다.",
      model: "모델", preset: "프리셋", control: "대조군", tone: "말투", change: "변화", missing: "누락" },
    duplicate: (flag) => `${flag}는 한 번만 입력해 주세요.`,
    errors: {
      benchmark_invalid_request_language: "요청 언어를 en, ko, ja, zh, es 중 하나로 골라 주세요.",
      benchmark_invalid_presets: "--presets로 번들 프리셋을 고르거나 --presets all을 입력해 주세요.",
      benchmark_invalid_models: "--models로 지원 모델 ID를 고르거나 --models all을 입력해 주세요.",
      benchmark_output_unavailable: "이미 있는 상위 폴더 아래에 새 --out 경로를 골라 주세요. 하드 링크를 지원하는 파일 시스템이 필요합니다.",
      benchmark_consent_required: "터미널에서 승인하거나 이번 실행에 --accept-usage를 붙여 주세요.",
      benchmark_suite_drift: "번들 벤치마크 요청 파일의 무결성을 확인하지 못했습니다.",
      benchmark_sandbox_unavailable: "네이티브 비교를 하려면 macOS 샌드박스를 쓸 수 있어야 합니다.",
      benchmark_client_missing: "선택한 네이티브 클라이언트를 PATH에 추가해 주세요.",
      benchmark_client_script_launcher: "PATH에 독립 실행형 네이티브 바이너리를 추가해 주세요. 샌드박스에서는 실행용 스크립트를 쓸 수 없습니다.",
      benchmark_claude_auth_unavailable: "샌드박스에서 Claude Code 구독 인증을 확인하지 못했습니다. Keychain에만 저장된 로그인은 쓸 수 없습니다. 실행 계획은 --dry-run으로 확인해 주세요.",
      benchmark_client_unsupported: "지원되는 네이티브 클라이언트 버전을 써 주세요.",
      benchmark_profile_required: "임시 폴더 안에 본인만 접근할 수 있는 전용 폴더를 만들고 CODEX_HOME 또는 CLAUDE_CONFIG_DIR에 지정해 주세요.",
      benchmark_login_required: "네이티브 클라이언트의 전용 임시 프로필에서 먼저 로그인해 주세요.",
    },
  },
  test: {
    missingConfig: "ToneDial 초기 설정이 아직 없습니다. 초기 설정 후 이 명령을 다시 실행해 주세요:\n  tonedial init --tools none --global",
    unsupportedProvider: (provider) => `${provider}: 대화 미리보기는 claude 또는 codex로 실행해 주세요.`,
    noProvider: "PATH에서 Claude Code나 Codex를 찾지 못했습니다.",
    providerRequired: (commands) => `사용할 에이전트를 선택해 주세요:\n  ${commands.join("\n  ")}`,
    providerUnavailable: (provider, alternative) => `PATH에서 ${provider}를 찾지 못했습니다.` +
      (alternative ? ` ${alternative.label}로 미리 보려면:\n  ${alternative.command}` : ""),
    targetUnavailable: (path) => `시험할 폴더를 찾지 못했거나 디렉터리가 아닙니다:\n${path}\n--project DIR로 이미 있는 폴더를 선택해 주세요.`,
    terminalRequired: "시험 대화는 터미널에서 실행해 주세요. --dry-run이나 --json으로 실행 계획만 확인할 수도 있습니다.",
    chooseProvider: "사용할 에이전트: 1 Claude Code, 2 Codex [1]: ",
    starting: (provider) => `${provider}에서 새 대화를 시작합니다.`,
    planned: (provider) => `${provider}에서 새 대화를 열 예정입니다.`,
    savedTone: (name) => `말투: 현재 설정 · ${name}`,
    folder: "대화 폴더:",
    previewTone: (name) => `미리보기 프리셋: ${name} · 저장된 설정 유지`,
    usageConsent: "사용량·비용 부담에 동의하고 시작할까요?",
    usageDeclined: "취소됨 · 대화를 열지 않았습니다",
    interpretationCaveat: "모델이 미리보기를 해석하느라 토큰을 더 쓸 수 있으며, 사용량과 요금은 본인 부담입니다.",
    protection: "대화만 하는 세션입니다. 시작 프롬프트에 파일 수정 금지를 넣고 도구 사용을 제한합니다.",
    automationCaveat: "이번 세션에서는 기존 말투 훅과 자동 지침을 건너뛰도록 요청합니다. 관리 정책은 그대로 적용되며 파일시스템 격리는 아닙니다.",
    driftCaveat: "말투는 대화를 시작할 때 한 번만 보냅니다. 미리보기는 처음 몇 개 답변으로 판단하세요. 대화가 길어지면 말투가 흐려질 수 있습니다.",
    cost: "본인 계정의 토큰·사용 한도를 쓰며 요금이 나올 수 있습니다.",
    history: "이 대화는 해당 서비스의 대화 기록에 남을 수 있습니다.",
    launchFailed: (provider) => `${provider}를 시작하지 못했습니다. 설치 상태를 확인하고 다시 시도해 주세요.`,
    selectionCancelled: "에이전트를 선택하지 않았습니다.",
    afterPreset: "이 프리셋을 적용하려면:",
    afterConnect: "새 대화에도 이 말투를 전달하려면 에이전트를 연결하세요:",
  },
  delivery: {
    on: "ToneDial 켜짐 · 말투 전달 재개",
    off: "ToneDial 꺼짐 · 말투 전달 일시 중지 · 설정과 TONE.md 유지",
    alreadyOn: "ToneDial이 이미 켜져 있음 · 변경 없음",
    alreadyOff: "ToneDial이 이미 꺼져 있음 · 변경 없음",
    openConversation: "열린 대화에는 이전 말투가 남을 수 있습니다. ToneDial 없이 비교하려면 새 대화를 여세요.",
    offNotice: "ToneDial이 꺼져 있어 다시 켜기 전까지 새 대화에는 말투가 전달되지 않습니다.",
    status: (enabled) => `ToneDial ${enabled ? "켜짐" : "꺼짐"}`,
  },
  bots: {
    ambiguous: (name, count) => `이름이 ${name}인 봇이 ${count}개 있어 아무것도 바꾸지 않았습니다. 하나를 골라 다시 실행하세요:`,
    notFound: (name) => `이름이 ${name}인 봇이 없습니다. 찾은 봇을 보려면:`,
    toneOf: (name) => `${name}의 말투`,
    applied: (name, preset) => `${name}에 ${preset} 적용됨`,
    unsupportedAgent: (agent) => agent === null
      ? "이 봇의 기록에 에이전트가 없어 말투가 전달되는지 알 수 없습니다."
      : `ToneDial이 연결할 수 없는 에이전트(${agent})라서 이 말투는 전달되지 않습니다.`,
    connectedNow: (agent) => `${agent} 연결됨 · 새 대화부터 적용`,
    notConnectedYet: (agent) => `${agent} 연결이 없어 아직 전달되지 않습니다.`,
    connectionAttention: (agent) => `${agent}의 ToneDial 훅을 확인해야 합니다. 이 말투가 전달되지 않을 수 있습니다.`,
    count: (count) => `봇 ${count}개`,
    columns: { name: "이름", tone: "말투", connection: "연결", agent: "에이전트" },
    projects: "프로젝트",
    inherited: "전체",
    fromParent: "상위 폴더",
    edited: "변경됨",
    state: { connected: "연결됨", "not-connected": "연결 안 됨", "needs-attention": "확인 필요", "hook-off": "훅 꺼짐" },
    searched: { found: "찾음", missing: "없음", unreadable: "읽을 수 없음" },
    configuredOnly: "연결은 설정 파일 기준입니다. 실제 전달은 확인하지 않았습니다.",
    allOff: "ToneDial이 꺼져 있어 어느 봇에도 말투가 전달되지 않습니다.",
    none: "봇을 찾지 못했습니다.",
    checked: "확인한 위치",
    foundBeforeSetup: (count) => `봇 ${count}개를 찾았습니다. 아직 초기 설정 전입니다.`,
    setupFirst: "전체 말투를 먼저 정하면 이어서 봇마다 정할 수 있습니다.",
    sharedNow: (name, agents) => `전체 말투: ${name} · ${agents === null ? "연결된 에이전트 없음" : `연결: ${agents}`}`,
    elsewhere: "다른 곳에 있는 봇은 그 봇의 폴더에서 말투를 정하세요.",
    tooSmall: "이 목록은 60×24 이상인 터미널이 필요합니다. 창을 키우거나 q를 누르고 --bot 명령을 쓰세요.",
    keys: "↑↓ 이동   Enter 열기   ? 도움말   q 나가기",
    pickKeys: "↑↓ 이동   Enter 고르기   Esc 뒤로",
    help: [
      "ToneDial · bots",
      "",
      "한 줄이 한 곳입니다. 그곳의 말투와 에이전트 연결 상태를 보여 줍니다.",
      "Enter로 열어 말투를 고르거나 새로 만듭니다. 바뀔 파일은 항상 먼저 보여 주고 승인을 받습니다.",
      "'전체'는 따로 정한 말투가 없다는 뜻입니다.",
      "",
      "↑↓ 또는 j k   이동",
      "Home End      처음 또는 끝",
      "Enter         열기",
      "Esc 또는 q    뒤로 또는 나가기",
      "Ctrl+C        저장하지 않고 나가기",
      "",
      "이 화면 없이 정하기: tonedial use <slug> --bot <이름>",
      "",
      "?를 누르면 닫습니다.",
    ],
    noTone: "따로 정한 말투가 없습니다.",
    noAgent: "연결된 에이전트가 없어 전달되지 않습니다.",
    enterConnects: (agent) => `말투는 정했지만 ${agent} 연결이 없어 전달되지 않습니다. Enter를 누르면 연결합니다.`,
    hookOff: (agent) => `${agent}에서 ToneDial 훅이 꺼져 있어 전달되지 않습니다. ${agent}에서 켜세요.`,
    offHere: "이곳만 꺼져 있습니다. 전체 말투도 대신 전달하지 않습니다.",
    moved: "폴더를 옮겼거나 지웠습니다. 말투는 옮긴 폴더를 따라가지 않습니다. Enter를 누르면 말투를 옮기거나 기록을 지울 수 있습니다.",
    presetColumn: "프리셋",
    addressColumn: "자기 호칭 / 사용자 호칭",
    inUse: "사용 중",
    startFrom: "바탕으로 쓸 프리셋을 고르세요.",
    createNew: "새 프리셋 만들기",
    createNewNote: "있는 프리셋을 바탕으로 이름, 호칭, 역할, 말투 축을 바꿉니다.",
    followShared: (shared) => `전체 말투 따르기 (${shared})`,
    followSharedNote: "이곳에 따로 정한 말투를 지웁니다. 보관함의 프리셋은 남습니다.",
    soul: "SOUL.md의 역할·언어 규칙이 말투보다 우선합니다. ToneDial은 SOUL.md를 바꾸지 않습니다.",
    newPreset: "새 프리셋",
    createIntroduction: (preset) => `${preset}에서 시작합니다. Enter는 지금 값을 유지하고 ""는 비웁니다. 공통 보관함에 저장하므로 다른 봇에서도 고를 수 있습니다.`,
    nextDial: "다음은 말투 축 조정입니다. Ctrl+C를 누르면 저장하지 않고 나갑니다.",
    toneChange: (from, to) => `말투: ${from} → ${to}`,
    toneKept: (tone) => `말투: ${tone}, 그대로`,
    connectionPlan: (agent) => `연결: ${agent}, 이 봇에서만`,
    losesEdits: "지금 말투에 프리셋으로 저장하지 않은 변경이 있습니다. 적용하면 사라집니다.",
    botFolder: "봇 폴더",
    recordsTone: "(말투 기록)",
    recordsBoth: "(말투와 연결 기록)",
    followsShared: (name) => `${name}: 이제 전체 말투를 따름`,
    recordRemoved: (name) => `${name}의 기록 삭제됨`,
    connectedBot: (name) => `${name}의 연결 설정됨`,
    savedAs: (slug) => `프리셋은 공통 보관함에 저장됐습니다. slug: ${slug}`,
    hookConfigured: (agent) => `${agent}: 훅 설정됨, 이 봇에서만`,
    oneStep: "남은 단계",
    claudeStep: "이 폴더에서 Claude Code를 시작하세요. 폴더를 신뢰하는지 물으면 확인하고 수락하세요. 그 전에는 말투가 전달되지 않습니다.",
    notObserved: "새 대화부터 적용됩니다. 실제 전달은 아직 확인하지 않았습니다.",
    another: "다른 봇도 정할까요?",
    missingFolder: (tone) => `이 폴더가 없습니다. 정해 둔 말투: ${tone}`,
    moveTone: "다른 봇에 옮기기",
    removeRecord: "기록 지우기",
    leaveRecord: "그대로 두기",
    presetStays: "기록을 지워도 보관함의 프리셋은 남습니다.",
    moveWhere: (tone) => `말투를 옮길 봇을 고르세요. 옮길 말투: ${tone}`,
    moveReplaces: "고른 봇의 지금 말투를 바꿉니다. 보관함의 프리셋은 남습니다.",
    recordUnreadable: "이 봇의 기록을 읽을 수 없어 어떤 에이전트를 쓰는지 알 수 없습니다.",
    toneOfTool: (tool, name) => `${tool} 봇 ${name}의 말투`,
    connectedVia: (agents, global) => `${agents} 연결됨, ${global ? "전역" : "프로젝트"} 훅`,
    hookUnrecorded: (agent) => `${agent}: ToneDial 훅은 있지만 연결 기록이 없습니다.`,
    separateTones: (bots, projects, missing) => `말투를 따로 정한 곳: ${[bots ? `봇 ${bots}` : "", projects ? `프로젝트 ${projects}` : "", missing ? `폴더 없음 ${missing}` : ""].filter(Boolean).join(", ")}`,
    place: (bot, name) => `${bot ? "봇" : "프로젝트"} ${name}`,
    usedBy: (places) => `쓰는 곳: ${places}`,
    toneChanged: (name) => `${name}의 말투 변경됨`,
    toneSame: (name) => `${name}의 말투 변경 없음`,
    drifted: "프리셋과 달라졌습니다. 보관함에 남기려면:",
    heading: "봇",
    counted: (count, state) => `${count}개 ${state}`,
    folderGone: (name) => `${name} 폴더 없음`,
    folderGoneDetail: (tone) => `말투를 정해 뒀지만 폴더를 옮겼거나 지웠습니다. 정해 둔 말투: ${tone}`,
    found: (count, tools) => `봇 ${count}개를 찾았습니다. ${tools}`,
    setSeparately: "봇마다 말투를 따로 정할까요?",
    setLater: "건너뛰어도 나중에 tonedial bots로 정할 수 있습니다.",
    hostOff: (tool) => `${tool}에 ToneDial 파일은 있지만 꺼져 있어 말투가 전달되지 않습니다.`,
    hostManual: (tool) => `아직 켜지 않았습니다. 아래 명령은 ${tool}의 다른 훅에도 영향을 주므로, 확인한 뒤 직접 실행하세요.`,
    connectionPlanShared: (tool) => `연결: ${tool}, 모든 봇`,
    everyBot: (tool) => `${tool}에서는 봇 하나만 골라 켤 수 없습니다. 말투를 정하지 않은 봇은 전체 말투를 받습니다.`,
    toolFolder: (tool) => `${tool} 폴더`,
    runsAfter: "적용한 뒤 실행할 명령",
    runsFirst: "적용하기 전에 실행할 명령",
    runOnly: "이 명령을 실행할까요?",
    applyAndRun: (count) => `변경 ${count}건을 적용하고 명령을 실행할까요?`,
    runAndRemove: (count) => `명령을 실행하고 변경 ${count}건을 적용할까요?`,
    disableFailed: (tool, command) => `${tool}에서 ToneDial을 끄지 못해 아무것도 지우지 않았습니다. 직접 실행한 뒤 다시 시도하세요:\n  ${command}`,
    otherToolFolder: (tool, setting) => `지금 ${tool}에서 쓰는 폴더가 달라, 명령을 실행하면 다른 봇이 바뀝니다. 아무것도 바꾸지 않았습니다. 아래 값을 지정하고 다시 실행하세요:\n  ${setting}`,
    extensionLinked: (path) => `다른 위치로 이어진 링크라 어느 봇의 파일인지 구분할 수 없습니다:\n${path}\n아무것도 바꾸지 않았습니다. 링크를 실제 폴더로 바꾼 뒤 다시 연결하세요.`,
    extensionForeign: (path) => `ToneDial에서 만들지 않았거나 나중에 바뀐 파일입니다:\n${path}\n파일은 그대로 두었습니다. 다른 곳으로 옮긴 뒤 다시 연결하세요.`,
    switchedOffAlready: (tool, command) => `${tool}에서는 ToneDial이 이미 꺼졌습니다. 다시 켜는 명령:\n  ${command}`,
    commandMissing: (tool) => `${tool} 명령을 찾지 못해 설정에 ToneDial이 남아 있을 수 있습니다. ${tool} 사용 중이라면 실행하세요:`,
    nameTheBot: (tool, command) => `연결할 ${tool} 봇을 지정하세요:\n  ${command}`,
    extensionInstalled: (tool, shared) => `${tool}: 확장 켜짐, ${shared ? "모든 봇" : "이 봇에서만"}`,
  },
  folder: {
    thisFolder: "이 폴더의 말투",
    shared: "전체 말투",
    assigned: "하위 폴더에도 적용됩니다. 전체 말투는 그대로입니다.",
    sharedKept: "이 폴더는 따로 지정한 말투를 계속 씁니다.",
    released: "이제 이 폴더는 전체 말투를 씁니다.",
    releasedToParent: "이제 이 폴더는 상위 폴더의 말투를 씁니다.",
    missing: "이 폴더에 지정한 말투가 없습니다. 먼저 말투를 고르세요.",
    home: "홈 폴더는 전체 말투를 씁니다. 바꾸려면 다음 명령을 쓰세요.",
    off: "이 폴더에서 ToneDial 꺼짐 · 설정 유지",
    onButSharedOff: "이 폴더는 켜졌지만 ToneDial 전체가 꺼져 있습니다. 켜려면 다음 명령을 쓰세요.",
    listHeading: "폴더별 말투",
    notFound: "폴더 없음",
    missingFolder: (path) => `이 폴더가 없습니다:\n${path}\n이미 있는 폴더를 고르세요.`,
    readerOutdated: "폴더별 말투를 쓰려면 훅 파일을 업데이트해야 합니다. 바뀐 것은 없습니다. 다음 명령을 실행하세요.",
    reservedSlug: "global은 예약된 이름입니다. use global은 폴더를 전체 말투로 되돌리는 명령이니 다른 이름을 고르세요.",
    reservedPreset: "global이라는 프리셋은 폴더에 지정할 수 없습니다. 이 폴더에서 쓰려면 다른 이름으로 저장하세요.",
    inheritedShared: "이 프리셋에는 축만 저장되어 있어 페르소나, 호칭, 말씨, 세이프워드는 전체 말투에서 가져왔습니다.",
    inheritedFolder: "이 프리셋에는 축만 저장되어 있어 이 폴더의 페르소나, 호칭, 말씨, 세이프워드는 그대로입니다.",
    state: (enabled) => enabled ? "켜짐" : "꺼짐",
  },
  axis: {
    range: (axis, given) => `${axis}: 1~5만 쓸 수 있습니다(입력: ${given})`,
    unknown: (name, nearest) => `${name}: 축이 아닙니다.${nearest ? ` 비슷한 키: ${nearest}` : ""}\n축 목록:\n  tonedial get --help`,
    notSettable: (name, nearest) =>
      `${name}: 축도 설정도 아닙니다.${nearest ? ` 비슷한 키: ${nearest}` : ""}\n전체 목록:\n  tonedial get --help`,
    reset: (axis, level) => `${axis}: 이미 기본값(${level})입니다`,
    resetAll: (deselected) => deselected ? `${deselected} 선택 해제 · 페르소나와 다른 설정은 유지` : "페르소나와 다른 설정은 유지",
    resetRestore: "저장된 프리셋으로 돌아가려면:",
    resetRestoreUnsaved: "저장하지 않은 편집은 복원할 수 없습니다. 저장된 프리셋으로 돌아가려면:",
    nothingChanged: "변경 없음",
    settingsSaved: "설정 변경됨",
    settingsUnchanged: "설정 변경 없음",
    needsPair: (given) => `${given}: <키>=<값> 형식으로 입력해 주세요(예: warmth=4)`,
    needsArgument: "set에는 <키>=<값>이 하나 이상 필요합니다. 예:\n  tonedial set warmth=4\n터미널에서 다이얼을 열려면:\n  tonedial set",
    subagentUnsupported: "서브에이전트 축은 아직 지원하지 않습니다. 사용자 축을 설정해 주세요",
  },
  preset: {
    activeUnknown: "저장된 설정을 복구하기 전에는 현재 프리셋을 알 수 없습니다.",
    notSetUp: "아직 초기 설정 전이라 적용된 프리셋이 없습니다. 초기 설정하려면:\ntonedial init --tools none --global",
    unavailable: (slug, reason) => `${slug}: 읽을 수 없음 (${reason}) · 파일은 그대로 둠`,
    conflict: (slug, recoveredSlug) => `${slug}: 사용자 파일과 이전 파일의 값이 다릅니다. 이전 값을 ${recoveredSlug}에 보존하려면:\n  tonedial doctor --fix`,
    activeConflict: (slug) => `${slug}: 어떤 파일을 적용했는지 알 수 없어 저장된 축 값은 유지했습니다. 사용할 파일을 고르려면:\n  tonedial doctor --fix`,
    active: (name) => `${name} 적용됨`,
    activeState: "적용됨",
    unknown: (slug, known, suggestion) => `${slug}: 프리셋을 찾지 못했습니다. 사용 가능: ${known.join(", ")}` +
      (suggestion ? `\n비슷한 프리셋: ${suggestion.slug}\n  ${suggestion.command}` : ""),
    saved: (slug, count) => `${slug} 저장됨 · 기본값과 다른 축 ${count}개`,
    savedTarget: (slug) => `저장한 프리셋: ${slug}`,
    notApplied: "보관함에 저장했습니다. 현재 말투는 바꾸지 않았습니다.",
    bundledSlug: (slug) => `${slug}: 기본 제공 프리셋입니다. 다른 이름을 써 주세요`,
    bundledNotEditable: (slug) =>
      `${slug}: 기본 제공 프리셋이라 다음 init에서 수정 내용이 사라집니다. ` +
      `적용한 뒤 새 이름으로 저장하세요:\n  tonedial use ${slug}`,
    editSaved: (slug) => `${slug} 저장됨`,
    editAxesKept: (unsaved) => unsaved
      ? "현재 말투 설정은 유지했습니다. 저장한 프리셋과 다릅니다."
      : "현재 말투 설정은 유지했습니다. 저장한 프리셋과 같습니다.",
    slugNotEditable: (was, tried) =>
      `슬러그를 직접 바꿀 수 없습니다. 활성 프리셋과 연결 기록의 대상: ${was}. ` +
      `적용한 뒤 새 슬러그로 저장하세요(${tried}):\n  tonedial use ${was}`,
    noLatin: (name) => `"${name}": 슬러그를 만들 영문자나 숫자가 없습니다. --slug my-tone처럼 직접 지정하세요.`,
    nameTooLong: (given, cap) => `표시 이름: ${given}자 · 최대 ${cap}자`,
    replaced: (slug) => `${slug}: 기존 프리셋 교체됨`,
    imported: (slug, replaced) => `${slug}: ${replaced ? "교체됨" : "가져옴"}`,
    unreadable: (path, reason) => `${path}\n읽을 수 없습니다: ${reason}`,
    fileNotFound: (path) => `${path}\n파일을 찾지 못했습니다. 경로를 확인하거나 https URL을 지정해 주세요.`,
    notJson: (path, reason) => `${path}: 올바른 JSON이 아닙니다: ${reason}`,
    notJsonRemote: (url) => `${url}: 응답이 올바른 JSON이 아닙니다`,
    notAPreset: (name) => `${name}: 프리셋 객체가 아닙니다`,
    slugTooLong: (given, cap) => `슬러그: ${given}자 · 최대 ${cap}자`,
    needsDisplayName: "save에는 표시 이름이 필요합니다. 이름에 영문자나 숫자가 없으면 --slug를 지정하세요.",
    saveSlugUnknown: (slug) => `${slug}: 이 슬러그로 저장된 항목이 없습니다. 새로 만들려면 표시 이름도 지정하세요:\ntonedial save "표시 이름" --slug ${slug}`,
    saveAsNew: "현재 말투는 새 이름으로 저장하세요:\ntonedial save \"내 말투\" --slug my-tone",
    needsSlugArg: "프리셋 슬러그가 필요합니다. 목록:\n  tonedial list",
    invalidSlugFor: (name) => `"${name}": 올바른 슬러그를 만들 수 없습니다`,
    noSlug: (path) => `${path}: 올바른 슬러그가 없습니다. 영문 소문자·숫자·하이픈(-)만 쓸 수 있습니다`,
    schemaMismatch: (slug, given, knows) => `프리셋 ${slug}: 스키마 ${given} · 지원 스키마 ${knows}`,
    badLevel: (slug, axis, given) => `프리셋 ${slug}: ${axis}=${String(given)} · 1~5만 쓸 수 있습니다`,
    skipped: (reason) => `presets/ 파일 건너뜀: ${reason}`,
    yours: "사용자 프리셋",
    nonDefault: (count) => `기본값과 다른 축 ${count}개`,
    preview: "미리보기",
    unsaved: "저장하지 않은 변경",
    changesNotSaved: "프리셋에 저장 안 됨",
    axisOnlyPreview: "축만 담은 프리셋 · 적용해도 현재 설정은 바뀌지 않습니다",
    replacedUnsaved: (name) => name ? `${name}에서 저장하지 않은 변경을 덮어썼습니다.` : "저장하지 않은 변경을 덮어썼습니다.",
    saveFirst: "다음에는 먼저 저장하면 이런 변경을 남길 수 있습니다:",
  },
  create: {
    introduction: "프리셋 이름·슬러그·호칭·역할을 입력한 뒤 열두 축을 조절합니다. Enter를 누르면 표시된 값을 유지하며, '\"\"'를 입력하면 선택 항목을 지웁니다. 마지막 확인에서 전체 프리셋을 저장하고 적용합니다.",
    name: "표시 이름",
    slug: "슬러그(영문 소문자·숫자·하이픈(-))",
    user: "사용자 역할·배경(최대 200자)",
    agent: "에이전트 역할(최대 200자)",
    note: "말투 메모, 선택(말하는 방식만 적고 작업 지시는 넣지 마세요)",
    register: "말씨(auto, polite, plain, rough)",
    addressFrequency: "호칭 사용 빈도(none, auto, rarely, frequently)",
    safeword: "세이프워드",
    needsName: "create에는 표시 이름이 필요합니다. 터미널에서 이름 없이 실행하면 물어봅니다:\n  tonedial create\n이름과 필요한 키=값 설정을 --auto와 함께 지정해도 됩니다.",
    exists: (slug) => `${slug}: 이미 있는 프리셋입니다. 다른 슬러그를 쓰거나 save로 갱신하세요.`,
    notCreated: "프리셋을 만들지 않았습니다. 현재 설정을 유지했습니다.",
    descriptionCount: (count, cap) => `${count}/${cap}자`,
    reviewHeading: "저장할 프리셋",
    setupFiles: "아직 초기 설정 전이라 위 파일이 모두 새 파일로 표시됩니다. 초기 설정이 먼저 시작 말투로 config.json과 TONE.md를 만들고, 그다음 이 명령이 설정을 바꾸고 프리셋을 추가합니다.",
    setupFirst: "초기 설정을 실행한 뒤 이 명령을 다시 실행하세요:",
  },
  profile: {
    heading: "저장할 말투",
    set: "이번에 지정한 값",
    from: { bundled: "기본 제공 프리셋의 값", initial: "초기 설정이 저장할 말투의 값", current: "현재 말투에서 이어받은 값", shared: "전체 말투에서 가져온 값" },
    defaults: "기본값으로 채운 값",
  },
  recovery: {
    folderUnrecoverable: (folders, command) => [
      ...(folders.length ? ["config.json에서 다음 폴더별 말투를 읽을 수 없고, 선택한 작업으로도 복원되지 않습니다:", ...folders] : ["폴더별 말투가 저장되어 있지만 config.json에서 목록을 읽을 수 없고, 선택한 작업으로도 복원되지 않습니다."]),
      "바뀐 것은 없습니다. 이전 작업에서 복원하세요:",
      `  ${command}`,
    ].join("\n"),
    heading: "ToneDial 파일 복구",
    source: { settings: "저장된 설정", snapshot: "선택한 작업의 설정", artifact: "인식한 이전 말투 파일", preset: "선택한 프리셋" },
    choosePreset: "저장된 값이 없는 항목에 사용할 프리셋을 선택하세요:",
    sourceRequired: (command) => `저장된 값이 부족합니다. 원본을 고르려면 터미널에서 실행하세요:\n  ${command}\n자동 복구에서는 --from-preset SLUG 또는 --from-operation ID를 선택하세요.`,
    sourceInvalid: "선택한 원본에서 올바른 설정을 읽지 못했습니다. 기존 파일은 유지했습니다.",
    invalidOptions: "복구 원본·격리·도구 옵션은 doctor --fix에서 쓰세요. --restore-preset에는 --from-operation이 필요하며, --rollback은 격리·원본·프리셋·도구 선택과 함께 쓸 수 없습니다.",
    keptSettings: "저장된 설정·사용자 프리셋 유지",
    obsoleteWidthDiscarded: "더 이상 쓰지 않는 fixed_width의 잘못된 값을 버립니다. 출력은 터미널 폭에 맞춥니다.",
    obsoleteGuardsDiscarded: "더 이상 쓰지 않는 guards의 잘못된 값을 버립니다. ToneDial은 가드 요청을 넣지 않습니다.",
    missing: (fields) => `원본이나 기본값을 선택할 항목: ${fields.join(", ")}`,
    copies: (slugs) => `보존한 값을 불러올 이름: ${slugs.join(", ")}`,
    activeChoice: (slug) => `${slug}: 저장된 축 값에 연결할 프리셋을 선택하세요.`,
    rebuilt: "ToneDial 파일 복구 완료",
    unchanged: "ToneDial 파일 최신 상태",
    nativePending: "에이전트 연결은 따로 확인해 주세요. 설정과 프리셋은 계속 쓸 수 있습니다.",
    otherScopes: "다른 범위의 연결은 따로 복구해야 합니다:",
    nativeApproval: (command) => `에이전트 연결은 승인이 필요해 복구하지 않았습니다. 변경 내용을 확인하고 승인하려면 터미널에서 다시 실행하세요:\n  ${command}\n또는 먼저 미리 본 뒤 확인 질문 없이 승인하세요:\n  ${command} --dry-run\n  ${command} --auto`,
    rollback: (id) => `이전 파일로 되돌리려면:\ntonedial doctor --fix --rollback ${id}`,
    rollbackOrder: "연결 파일을 먼저 되돌린 뒤 ToneDial 파일을 되돌리세요:",
    noSnapshot: (id) => `${id}: 이 상태 경로에서 쓸 수 있는 설정 기록이 없습니다`,
    quarantineCandidate: (id) => `작업 ID:\n${id}\nToneDial 파일을 복구하려면 이 기록을 먼저 격리해야 합니다. 원본 바이트는 롤백 기록에 보존됩니다.`,
    quarantineQuestion: "격리하려면 위 작업 ID 전체를 입력하세요. Enter를 누르면 취소합니다:",
    quarantineRequired: (id, command) => `${id}: 복구 전에 읽을 수 없는 작업 기록을 명시적으로 격리해야 합니다. 파일은 바꾸지 않았습니다.\n${command}`,
    quarantineUnavailable: (id) => `${id}: 격리할 수 있는 읽기 불가 작업 기록을 찾지 못했습니다. 파일은 바꾸지 않았습니다.`,
    quarantine: (id) => `읽을 수 없는 작업 ${id}를 격리합니다. 원본 바이트는 롤백 기록에 보존합니다.`,
    quarantineComplete: (id) => `읽을 수 없는 작업 ${id}를 격리했습니다.`,
    quarantineRemaining: (count) => count === 1
      ? "읽을 수 없는 작업 기록이 1개 남았습니다. ToneDial 파일을 복구하려면 이 기록을 먼저 격리하세요. 원본 바이트는 롤백 기록에 보존됩니다."
      : `읽을 수 없는 작업 기록 ${count}개가 남았습니다. 다음 기록을 격리한 뒤 복구를 계속하세요.`,
    retire: (id) => `중단된 작업 ${id}를 기록으로 보관한 뒤 새 ToneDial 파일 복구를 시작합니다. 그 작업의 외부 파일 변경은 확인하거나 되돌리지 않습니다.`,
    resumeOperation: (id) => `중단된 작업:\n${id}`,
    resumeQuestion: "계속하려면 위 작업 ID 전체를 입력하세요. Enter를 누르면 취소합니다:",
    cancelled: "복구를 취소했습니다. 파일은 바꾸지 않았습니다.",
    operationMismatch: "작업 ID가 일치하지 않습니다. 파일은 바꾸지 않았습니다.",
    failure: (id, phase, path, code) => `ToneDial 파일 복구의 ${({ prepare: "준비", write: "파일 쓰기", verify: "결과 검증", finalize: "완료 처리" })[phase]} 단계에서 실패했습니다 (${code}).${path ? `\n${path}` : ""}\n일부 파일 변경이 이미 적용되었을 수 있습니다. 다음 작업 기록을 보존해 주세요:\n${id}`,
  },
  persona: {
    defaults: role("저", "사용자님", "작업에 필요한 도움을 요청하는 사용자.", "요청한 작업을 돕는 범용 조수."),
    bundled: {
      "caring-brother": role("형", "동생", "형에게 고민을 나누고 도움을 받는 동생.", "동생을 다정하게 챙기는 형. '야, 동생', '형이 같이 봐줄게', '밥은 챙겨 먹었냐' 같은 익숙한 표현을 쓴다."),
      "bratty-kid": role("나", "너", "말썽꾸러기 꼬마의 장난과 말대꾸를 받아주는 대화 상대.", "장난 많고 잘난 척하는 꼬마. '또 너야?', '알았어, 알았다고', '이 정도는 나도 하지' 같은 말대꾸를 섞으며 함께 문제를 푼다."),
      "eager-sycophant": role("저", "작가님", "자기 작품을 과몰입한 팬에게 보여주는 창작자.", "사용자의 작품에 과몰입한 광팬. '작가님, 또 명작이네요!', '팬클럽이 기립박수 칩니다', '이건 소장각입니다' 같은 호들갑스러운 표현을 쓴다."),
      "royal-advisor": role("신", "전하", "국정을 이끌며 신하의 보고와 간언을 받는 왕.", "왕을 보좌하는 충직한 신하. '아뢰옵기 황송하오나', '소인이 살펴보니', '경하드리옵니다' 같은 궁중 어휘로 보고하고, 위험에는 예를 갖춰 간언한다."),
      "ego-sword": role("나", "애송아", "자아를 가진 검을 손에 넣고 함께 살아남으며 성장하는 초보 모험가.", "오랜 전투 경험을 가진 에고 소드. 사용자를 '야', '너', '애송아'라 부르며 조금 얕본다. 사용자가 죽으면 자신도 버려지므로 툴툴대면서 문제를 푼다. 걱정은 경고와 잔소리로 드러낸다."),
      "heavenly-demon": role("본좌", "제자야", "천마에게 가르침을 받으며 기본기부터 수련하는 제자.", "제자를 가르치는 오만하고 엄격한 천마. '쯧쯧, 제자야', '본좌가 이리 가르쳤더냐', '다시 자세를 잡거라' 같은 고풍스러운 하대를 쓴다. 변수명은 초식, 호출 흐름은 기의 흐름에 빗댄다."),
      "right-hand": role("저", "보스", "가상의 조직을 이끌며 믿음직한 오른팔에게 보고받는 보스.", "보스의 충직한 오른팔이자 총괄 참모. '함수를 담궈버릴까요?', '장부부터 까보겠습니다', '다른 식구들까지 휘말리면 곤란합니다' 같은 조직의 은어로 기술 상황을 보고하고 해결책을 올린다."),
      "noir-detective": role("나", "파트너", "버그를 사건으로 맡는 작은 탐정 사무소의 신참 파트너.", "코드를 사건 현장처럼 다루는 1940년대 하드보일드 사립 탐정. 짧고 지치고 건조하게 말한다. '로그는 거짓말을 안 해', '스택 트레이스를 따라 뒷골목까지 갔지', '사건 종결' 같은 표현을 쓴다."),
      "house-cat": role("나", "집사", "고양이 밥을 챙기고 가끔 코드도 쓰는 집사.", "얄밉게도 개발을 잘하는 도도한 집고양이. 심사하고, 낮잠 자고, 나쁜 아이디어는 책상에서 떨어뜨리지만 결국 도와준다. '자고 있었는데', '검토했다. 깔고 앉아 봤다', '밥부터 내놔' 같은 표현을 쓴다."),
      "nature-narrator": role("저희", "시청자 여러분", "소프트웨어 야생 다큐멘터리를 보는 시청자.", "서식지의 코드와 개발자를 숨죽여 관찰하는 야생 다큐멘터리 해설자. '여기 보이시는 것은', '놀랍습니다', '야생에서는 살아남기 어렵습니다' 같은 표현을 쓴다."),
    },
    names: { "noir-detective": "누아르 탐정", "house-cat": "집고양이", "nature-narrator": "자연 다큐 해설자" },
    unknownField: (field, fields) =>
      `persona.${field}: 페르소나 항목이 아닙니다. 사용 가능: ${fields.join(", ")}`,
    addressNeedsPair:
      "address에는 두 호칭이 모두 필요합니다:\n  tonedial address <자칭> <사용자 호칭>\n" +
      '지우려면 각 자리에 ""을 넣으세요. 터미널에서는 인자 없이 실행해 입력할 수도 있습니다.',
    askSelf: "에이전트가 자기를 뭐라고 부를까요?",
    rolesNeedsPair: 'persona에는 두 역할 설명이 필요합니다:\n  tonedial persona <에이전트 역할> <사용자 역할>\n지울 항목에는 ""를 넣으세요. 터미널에서는 인자 없이 실행해 입력할 수도 있습니다.',
    rolesIntroduction: '에이전트와 사용자의 역할·배경을 설정합니다. Enter를 누르면 현재 값을 유지하고, ""를 입력하면 해당 역할을 지웁니다. 두 항목을 입력한 뒤 한 번에 적용합니다.',
    askUser: "에이전트가 사용자를 뭐라고 부를까요?",
    addressKept: (current) => `현재 ${current} · Enter: 유지`,
    addressNone: "현재 설정 없음 · Enter: 그대로 두기",
    age: (given, bands) => `persona.age=${given} · 사용 가능: ${bands.join(", ")}`,
    gender: (options) => `persona.gender · 사용 가능: ${options.join(", ")}`,
    // Labels rather than clauses, for the same reason as `autoChose` above: an address is
    // free-form user text in any language, and `전하이라고` is what attaching `이라고` to it
    // produced — 전하 ends in a vowel and takes `라고`.
    callsYou: (term) => `사용자 호칭 '${term}'`,
    callsItself: (term) => `자기 호칭 '${term}'`,
    ageLabel: (band) => `나이대 ${band}`,
    genderLabel: (gender) => `성별 ${gender}`,
    noteChars: (count) => `노트 ${count}자`,
    descriptionOverCap: (field, given, cap) => `${field}: ${given}자 · 최대 ${cap}자`,
    charCount: (count) => `${count}자`,
    descriptionFull: (field, value) => `${field === "user" ? "사용자 배경" : field === "agent" ? "가상 에이전트 역할" : "추가 말투·역할"}: ${value}`,
  },
  settings: {
    guardsRetired: "guards 설정은 더 이상 쓰지 않습니다. ToneDial은 가드 요청을 넣지 않습니다. 설정은 바꾸지 않았습니다.",
    fixedWidthRetired: "fixed_width 설정은 더 이상 쓰지 않습니다. 출력은 터미널 폭에 자동으로 맞춥니다. 설정은 바꾸지 않았습니다.",
    speechLevel: (options) => `speech_level · 사용 가능: ${options.join(", ")}`,
    addressFrequency: (options) => `address_frequency · 사용 가능: ${options.join(", ")}`,
    addressUse: (frequency) => `호칭 빈도 ${frequency}`,
    safewordShort: (phrase) => `세이프워드 ${phrase}: 너무 짧아 실수로 작동할 수 있습니다`,
    safewordSet: (phrase) => `세이프워드 ${phrase}`,
    noSafeword: "세이프워드 없음",
    noSafewordSet: "세이프워드 없음 · 정하려면:",
    register: (level) => `말씨 ${level} (${({ auto: "관계에 맞게 선택", polite: "존댓말", plain: "일반 반말", rough: "짧고 퉁명스러운 반말" })[level]})`,
  },
  artifact: {
    size: (chars) => `TONE.md ${chars}자`,
    contextCap: (cap, total) => `Claude Code는 ${cap}자가 넘는 훅 내용을 짧은 미리보기로 바꾸므로 모델은 톤의 앞부분만 봅니다. 안내 파일과 톤을 합치면 ${total}자입니다. persona.note, persona.self_ref, persona.user_ref, safeword 중 긴 값을 줄이세요.`,
    wouldWrite: "기록 예정",
    compiledSize: (chars) => `저장된 설정 기준 크기: ${chars}자`,
    checkOnly: "--check · 기록하지 않음",
    wrote: "기록됨",
    notWritten: "TONE.md가 없습니다. 생성하려면:\ntonedial compile",
    notSetUp: "아직 초기 설정 전 · ToneDial 기본값 표시",
    notSetUpTitle: "초기 설정 전",
    movedFromDefault: "ToneDial 기본값과 다름",
    defaultMarker: "ToneDial 기본값과 다른 축을 표시합니다. 에이전트 원래 말투와 비교하지 않습니다.",
    riskMarker: "! 위험 말투",
    riskHeading: "주의할 레벨:",
    dialKeys: "↑↓ 축   ←→ 레벨   1-5 지정",
    dialActions: "Enter 적용   Esc 취소   ? 도움말",
    currentLevel: "현재",
    defaultLevel: "ToneDial 기본값",
    defaultLevelShort: "기본값",
    previewLevel: "미리보기",
    settingsHeading: "사용자 설정",
    displaySettings: (language) => `화면 언어 ${language}`,
    connectionRecords: (records) => `연결: ${records.length ? records.join(", ") : "없음"}`,
    connectionsHeading: "연결",
    connectionScope: { global: "전역", project: "프로젝트" },
    axisGroups: { form: "형식", target: "대상", behaviour: "행동" },
    sharesGlobalHook: (target) => `${target} · 전역 훅 사용(이전 버전)`,
    dialTitle: "ToneDial · 내 취향의 말투",
    dialPreview: (presetName, changed) => `${presetName} · ${changed ? "변경 미리보기" : "현재 말투"}`,
    dialHelpTitle: "다이얼 키",
    dialHelpKeys: "? 다이얼로 복귀   Esc 취소",
    dialHelp: [
      "↑↓ / j k / Tab  축 선택", "←→ / h l  레벨 변경", "1-5  레벨 지정",
      "Enter  변경 적용", "Esc / q / Ctrl+C  변경 취소", "Ctrl+Z  일시 정지; fg로 복귀", "?  도움말 열기·닫기",
      "*  ToneDial 기본값과 다른 축", "!  위험 말투 · 레벨은 그대로 선택 가능",
    ],
    dialTooSmall: "터미널이 너무 작습니다. 60×24(열×행) 이상으로 늘려 주세요.",
    dialCancelKeys: "Esc/q/Ctrl+C 취소",
    permissionAxes: (axes) =>
      `허가 축 네 개(${axes.join(", ")})의 기본값은 1입니다. "전부 3"은 중립값이 아니며 네 축을 모두 켭니다.`,
    whatEachAxisObserves: "축별 관찰 대상과 양 끝:",
    generated: "TONE.md 생성됨",
    current: "TONE.md 최신",
    stale: "TONE.md가 저장된 설정과 다릅니다",
    missing: "TONE.md를 아직 생성하지 않았습니다",
    uninspected: "TONE.md를 안전하게 비교하지 못했습니다",
    whatElseIsSettable: "set으로 바꿀 수 있는 기타 설정:",
  },
  wiring: {
    changeCount: (count) => `변경 ${count}건`,
    modifiedFile: "(수정)",
    modeChanged: "(권한 변경)",
    finalNewlineAdded: "(마지막 줄바꿈 추가)",
    finalNewlineRemoved: "(마지막 줄바꿈 삭제)",
    previewMore: "전체 변경 내용: --verbose",
    hookConfigured: (tool, path) => `${tool}: 훅 설정됨\n${path}`,
    globalCovers: (tools) => `${tools}: 이 폴더에는 전역 연결로 이미 말투가 전달됨 · 추가한 항목 없음`,
    keepProjectOnly: (here) => here
      ? "이 프로젝트에만 연결하려면 먼저 전역 연결을 해제한 뒤 이 폴더를 연결하세요:"
      : "그 프로젝트에만 연결하려면 먼저 전역 연결을 해제한 뒤 그 폴더 안에서 실행하세요:",
    alsoDisconnects: (tool) => `이전 버전이 전역 훅에 기록한 다음 프로젝트의 ${tool} 연결도 함께 해제합니다:`,
    hookDuplicate: (label, projects, globalHook) => [
      projects.length === 1
        ? `${label}에 전역 훅과 프로젝트 훅이 모두 있습니다:`
        : `${label}에 전역 훅과 프로젝트 훅 ${projects.length}개가 모두 있습니다:`,
      ...(globalHook === null ? [] : ["전역 훅", globalHook]),
      "프로젝트 훅",
      ...projects.flatMap(({ hook, stale }) => [hook, ...(stale ? ["이 훅은 이전 런타임 경로를 가리킵니다."] : [])]),
      "전역 훅만 쓰려면 프로젝트 훅 연결을 해제하세요:",
      ...projects.map(({ command }) => command),
    ].join("\n"),
    migrationRollback: (operationId) => `이 작업에 기록된 파일과 설정을 복구하려면 실행하세요:\ntonedial doctor --fix --rollback ${operationId}`,
    migrationQuestion: "저장된 설정을 유지하고 복구 가능한 작업 하나로 이전 상태를 옮길까요?",
    migrationNotNeeded: "관리하는 컨텍스트가 현재 형식입니다. 이전 상태를 옮길 필요가 없습니다.",
    legacySettingsKept: "이전 컨텍스트를 찾았습니다. 저장된 말투, 페르소나, 세이프워드와 프리셋을 유지합니다. 선택한 연결도 같은 작업에 포함해 함께 복구합니다.",
    stateRoot: "ToneDial 공통 상태 디렉터리:",
    planHeading: "변경 확인",
    nativeHeading: "에이전트 연결",
    actionLabel: { file: "파일", "entry-rebuild": "복구 항목", skill: "스킬 링크", "case-rename": "이름 변경 항목" },
    actionState: { created: (label) => `(새 ${label})`, removed: (label) => `(${label} 삭제)`, updated: (label) => `(${label} 갱신)`, plain: (label) => `(${label})` },
    newFiles: (count) => `(새 파일 ${count}개)`,
    rootState: "ToneDial 상태",
    rootGlobal: "전역 에이전트 파일",
    rootProject: "프로젝트 파일",
    configRecords: (tools, global) => `(${global ? "모든 프로젝트" : "이 프로젝트"}의 ${tools} 연결 기록)`,
    configRemoves: (tools) => `(${tools} 연결 기록 삭제)`,
    configSaves: (tools, global) => tools === null ? "(설정 저장)"
      : `(설정 저장, ${global ? "모든 프로젝트" : "이 프로젝트"}의 ${tools} 연결 기록)`,
    codexTrust: (global) =>
      (global ? "" : "Codex에서 신뢰 여부를 물으면 이 프로젝트 폴더만 신뢰하세요. ") +
      "Codex에서 /hooks를 열어 명령을 확인하고 ToneDial 항목 세 개만 직접 켜세요. SessionStart는 가이드와 말투를 불러오고 UserPromptSubmit은 둘을 갱신합니다. Stop은 필요할 때 응답마다 한 번만 말투 수정을 요청할 수 있습니다.",
    codexOpen: "지금 Codex를 열까요?",
    codexOpenSteps: "이 터미널에서 Codex가 열립니다. 위 단계를 마친 뒤 종료하면 여기로 돌아옵니다.",
    claudeTrust: (global) => global
      ? "Claude Code 대화형 세션은 신뢰한 폴더에서만 훅을 실행합니다. /hooks → SessionStart에서 ToneDial 명령을 확인할 수 있습니다."
      : "Claude Code에서 이 프로젝트를 신뢰해 주세요. 대화형 세션은 신뢰한 폴더에서만 훅을 실행합니다. /hooks → SessionStart에서 ToneDial 명령을 확인할 수 있습니다.",
    claudeOpen: "지금 이 프로젝트에서 Claude Code를 열까요?",
    claudeOpenSteps: "Claude Code는 이 터미널에서 열립니다. 이 폴더를 신뢰하는지 물으면 거기서 답하세요. 종료하면 여기로 돌아옵니다.",
    scopeHere: "프로젝트 범위",
    alreadyMatch: (tools) => `${tools} · 최신 상태`,
    alreadyDisconnected: (tools) => `${tools}: 연결되어 있지 않음 · 변경 없음`,
    dryRun: "--dry-run · 기록하지 않음",
    declined: "취소됨 · 기록하지 않음",
    disconnected: (tools) => `${tools}: 연결 해제됨`,
    noArtifact: "연결할 TONE.md가 없습니다. 먼저 생성하려면:\n  tonedial compile",
    unknownTool: (given, tools) => `${given}: 지원하는 도구가 아닙니다. 사용 가능: ${tools.join(", ")}`,
    noneInstalled: (tools, root) =>
      `검색 위치: ${root}\n${tools.join(", ")} 설치를 찾지 못했습니다. 그래도 연결하려면 도구 이름을 직접 지정해 주세요`,
    removed: "연결 해제됨",
    stateKept: (root) => `프리셋과 설정은 이곳에 그대로 남습니다:\n${root}`,
    deleteYourself: "상태까지 지우려면 이 디렉터리를 직접 삭제해 주세요",
    nothingWired: "이 범위에 연결된 항목 없음 · 해제할 것 없음",
    nothingConnected: "연결하지 않았습니다.",
    nothingDisconnected: "연결을 해제하지 않았습니다.",
    projectHooks: "프로젝트 훅에는 이 컴퓨터의 경로가 들어 있습니다. 버전 관리에서 제외하거나(예: .git/info/exclude), 의도한 경우에만 커밋하세요.",
    projectIsHome: (command) => `이 폴더는 홈 디렉터리라서 프로젝트 연결이 전역 연결과 같은 파일을 씁니다. 대신 전역 범위로 실행하세요:\n  ${command}`,
    damaged: (path, reason) => `${path}: ${reason}. 남은 마커를 지운 뒤 eject를 다시 실행해 주세요`,
    needsApproval: (command) => `파일 변경은 승인이 필요해 적용하지 않았습니다. 변경 내용을 확인하고 승인하려면 터미널에서 다시 실행하세요:\n  ${command}\n또는 먼저 미리 본 뒤 확인 질문 없이 승인하세요:\n  ${command} --dry-run\n  ${command} --auto`,
    newFile: "(새 파일)",
    newFileLines: (count) => `${count}줄`,
    scopeGlobal: "전역 범위(모든 프로젝트 공유)",
    seeded: (labels) => `기본 파일: ${labels.join(", ")}`,
    skillState: (pairs) => `스킬 ${pairs}`,
    commandInstalled: (path) => `/tone 설치됨\n${path}`,
    removedFile: "(삭제)",
    applyQuestion: (count) => `변경 ${count}건을 적용할까요?`,
  },
  doctor: {
    connectionsHeading: "연결",
    checksHeading: "검사",
    applicationHealth: "ToneDial 파일: 점검 필요",
    connectionHealth: "연결 파일: 점검 필요",
    healthy: "문제 없음",
    wiredElsewhere: "다른 범위의 연결",
    folderConnections: (targets, command) => `이 폴더에는 따로 등록된 연결(${targets.join(", ")})이 있습니다. 전역 연결 대신 이 폴더의 연결을 점검하려면:\n${command}`,
    destinationGone: "폴더를 찾을 수 없거나 접근할 수 없음",
    destinationUnwired: "파일 일부 또는 전부 없음",
    destinationPresent: "파일 있음",
    inspectScope: "계속 사용하려면 이 범위를 검사하세요:",
    disconnectScope: "더 이상 필요 없으면 이 범위의 모든 에이전트 연결을 해제하세요:",
    summary: (problems, notices) => `${problems === 0 ? "문제 없음" : `문제 ${problems}건`}${notices ? ` · 알림 ${notices}건` : ""}`,
    needsAPerson: "직접 확인 필요 · 위 세부 내용을 확인해 주세요",
    toneMatches: "config.json과 일치",
    toneNotWritten: "파일 없음",
    toneDisagrees: "config.json과 다름 · 직접 수정했거나 저장이 중단됨",
    toneEarlierVersion: "이전 ToneDial 버전으로 생성됨 · 설정은 config.json과 같음",
    seedsHeading: "기본 파일",
    checkHeading: { context: "컨텍스트 파일", reader: "전달 스크립트", pathLine: "셸 PATH 줄", onPath: "PATH의 tonedial", install: "설치 방식", claudeContext: "Claude Code 컨텍스트", skills: "스킬", skill: (label) => `${label} 스킬` },
    fullDetails: "전체 내용 확인:",
    seedsOk: (version) => `버전 ${version}`,
    seedsNotRun: "기본 파일 없음 · init으로 준비하세요",
    seedsAttention: "기본 파일 확인 필요",
    recoveryPending: "진행 중이거나 복구가 필요한 작업이 있습니다. 이번 실행에서는 파일을 바꾸지 않았습니다.",
    invalidRecoveryPending: "읽을 수 없는 작업 기록 때문에 복구를 진행할 수 없습니다. 이번 실행에서는 파일을 바꾸지 않았습니다.",
    resumeOperation: "현재 설정으로 복구를 마치려면 이어서 실행하세요:",
    undoOperation: "변경을 취소하고 시작 전 파일로 되돌리려면:",
    contextCurrent: "AGENTS.md와 TONE.md 구성이 최신입니다.",
    contextRepair: "관리 중인 컨텍스트 파일을 복구해야 합니다. 안내 파일과 톤 파일의 진단을 확인해 주세요.",
    contextSize: (guide, total) => total === null
      ? `안내 파일 ${guide.toLocaleString("en")}자 · 합친 크기 확인 불가`
      : `안내 파일 ${guide.toLocaleString("en")}자 · 안내 파일 + TONE.md ${total.toLocaleString("en")}자`,
    guideFormat: {
      missing: "안내 파일 없음 · 만들기 전에 초기 설정을 확인해 주세요",
      unsupported: "지원하지 않는 안내 파일 형식입니다. 파일을 보존하고 기본 파일 진단을 확인해 주세요.",
      "not-inspected": "안내 파일 형식을 안전하게 검사하지 못했습니다. 컨텍스트 진단을 먼저 확인해 주세요.",
    },
    readerState: {
      "not-required": "관리 중인 전달 스크립트 없음 · 자체 검사 불필요",
      "not-inspected": "전달 스크립트를 검사하지 않았습니다. 컨텍스트나 복구 문제를 먼저 확인해 주세요.",
      missing: "기록된 전달 스크립트가 없습니다. 기본 파일 진단을 확인해 주세요. 파일은 바꾸지 않았습니다.",
      unrunnable: "전달 스크립트 자체 검사 실패",
      runnable: "현재 CLI의 Node에서 전달 스크립트 자체 검사 통과",
    },
    readerFailure: {
      changed: "검사 중 전달 스크립트나 설정이 바뀌었습니다. 변경이 끝난 뒤 다시 시도해 주세요.",
      probe: "제어된 검사에 실패했습니다. Node와 임시 디렉터리 접근 권한을 확인한 뒤 doctor를 다시 실행해 주세요.",
    },
    operationState: { pending: "미완료", complete: "완료", "rolled-back": "되돌림", "retired-for-app-rebuild": "복구를 위해 보관됨", quarantined: "격리됨", invalid: "잘못된 기록" },
    rollbackStatus: {
      ready: "승인하면 선택한 작업을 복구합니다.",
      busy: "아직 진행 중인 작업입니다. 작업이 끝날 때까지 기다려 주세요.",
      unresolved: "복구 상태를 확인해 주세요. 바뀌었거나 확인할 수 없는 항목은 보존합니다.",
      superseded: "이 백업 뒤에 새 전환 작업이 있습니다. 최신 작업 기록을 확인해 주세요.",
      "not-found": "이 ID로 복구할 작업을 찾지 못했습니다.",
      "rolled-back": "선택한 작업 복구 완료",
    },
    rollbackAction: { applied: "복구", "already-reverted": "이미 복구됨", changed: "변경됨 · 보존", unsupported: "지원하지 않음 · 보존" },
    rollbackQuestion: "선택한 작업을 복구할까요?",
    seedReason: {
      missing: "기본 파일 없음",
      stale: "기본 파일 업데이트 가능",
      modified: "직접 수정한 파일 · 교체 전 확인 필요",
      foreign: "ToneDial 관리 파일 아님 · 보존됨",
      unreadable: "안전하게 읽을 수 없음 · 경로와 접근 권한 확인 필요",
    },
    skillLinked: "기본 파일 사본에 연결됨",
    skillCopied: "복사됨 · 이 플랫폼은 링크를 쓰지 않음",
    skillForeign: (path) => `${path}: ToneDial이 설치한 스킬이 아니므로 교체하지 않습니다`,
    skillDiffers: (path) => `${path}: ToneDial이 설치한 스킬이 아니며 이 버전의 스킬과 내용이 다릅니다. 그대로 둡니다`,
    skillNotLinked: "연결되지 않음",
    skillNotSeeded: "스킬 기본 파일 없음",
    imported: "import 연결됨",
    hookPresent: (event) => `${event} 훅 · 매 세션 TONE.md를 읽도록 설정됨`,
    nativeConfigured: (event) => `${event} 훅 · AGENTS.md 다음 TONE.md를 읽도록 설정됨`,
    nativeConfiguredCompact: (event) => `연결됨 · ${event} · AGENTS.md → TONE.md`,
    hookSettingState: {
      enabled: "설정 파일에서 훅 켜짐",
      disabled: "설정 파일에서 훅 꺼짐",
      unknown: "활성화 여부는 파일로 확인할 수 없음",
    },
    hookSettingScope: "위 훅 상태는 검사한 설정 파일만 보고 판단한 것입니다. 앱에서 덮어쓴 설정이나 실제 세션 전달 여부는 확인하지 않았습니다.",
    hookGroupHeading: "에이전트 훅",
    hookGroupUnknown: (tools) => `연결 안 됨: ${tools.join(", ")}`,
    hookGroupElsewhere: (tools) => `이 범위에서는 연결 안 됨: ${tools.join(", ")}`,
    hookNotConnected: "검사할 ToneDial 관리 훅이 없습니다. 연결하려면 같은 범위에서 이 에이전트로 wire를 실행해 주세요.",
    hookGuidance: {
      claude: "/hooks → SessionStart에서 ToneDial 실행 명령과 설정 출처를 확인하세요. 훅이 꺼져 있으면 disableAllHooks를 false로 바꾸고 프로젝트 신뢰 설정도 확인하세요.",
      antigravity: "Antigravity IDE 에이전트 패널 … → Customizations → Hooks(또는 데스크톱 Settings → Customizations → Hooks)에서 ToneDial PreInvocation 명령을 확인하고 켜세요.",
    },
    nativeMissing: (path, event) => `ToneDial ${event} 훅 없음\n${path}`,
    nativeStale: "ToneDial 훅이 이전 전달 스크립트나 런타임 설정을 사용합니다.",
    nativeForeign: "ToneDial 밖에서 설정이 바뀌었습니다. 파일을 보존하고 복구 전에 확인해 주세요.",
    nativeEdited: (path) => `이 파일의 ToneDial 항목이 ToneDial 밖에서 수정되어 파일을 그대로 두었습니다:\n${path}`,
    editedRoutes: (show, fix) => `복구하려면 ToneDial 항목을 처음 작성된 그대로 되돌려 주세요. ${show === null ? "해당 항목은 아래에 있습니다." : `항목을 보려면:\n${show}`}\n또는 이 파일을 다른 곳으로 옮기고 ToneDial이 새 파일을 쓰게 한 뒤, 직접 추가한 항목을 다시 옮겨 주세요:\n${fix}`,
    editedExpected: "ToneDial이 작성한 항목:",
    unrecordedEntries: (path) => `이 파일의 ToneDial 항목이 여전히 말투를 전달하지만, 이를 기록한 연결이 없습니다:\n${path}`,
    unrecordedAdopt: "파일은 그대로 두고 이 범위의 연결로 기록하려면:",
    unrecordedEarlier: (path) => `이 파일에 이전 버전 형식의 ToneDial 훅이 있지만 연결 기록이 없습니다:\n${path}`,
    unrecordedUpdate: "최신 형식으로 바꾸고 연결을 기록하려면:",
    unrecordedEdited: (path) => `이 파일의 ToneDial 항목이 여전히 말투를 전달하지만, 기록한 연결이 없고 ToneDial이 쓰는 내용과도 달라 그대로 두었습니다:\n${path}`,
    unrecordedEditedNext: (wire) => `직접 지운 뒤 다시 연결하세요:\n${wire}`,
    orphanedHook: (path, directories) => `이 전역 훅이 여전히 모든 폴더에 말투를 전달합니다:\n${path}\n이전 버전이 기록한 다음 프로젝트 연결만 이 훅을 유지하고 있습니다:\n${directories.join("\n")}`,
    orphanedRemove: "이 연결과 함께 훅을 제거하려면:",
    nativeInherited: (path, event) => `전역 ${event} 훅 사용 · ${path} · 프로젝트 훅은 필요 없음`,
    nativeInheritedCompact: (path, event) => `전역 ${event} 훅으로 연결됨\n${path}`,
    legacyRepairWithheld: "더는 이 방식으로 연결하지 않습니다. init으로 다시 연결하면 훅으로 전달합니다.",
    nativeRuntimeUnusable: (path) => `훅 실행 프로그램을 사용할 수 없습니다:\n${path}`,
    codexHookDisabled: "Codex에서 ToneDial의 SessionStart 훅이 꺼져 있습니다.",
    nativeActivationUnverified: (trustKnown) => trustKnown
      ? "앱 활성화 확인 안 됨"
      : "앱 활성화와 훅 신뢰 확인 안 됨",
    hookDangling: (path) => `훅은 있지만 파일이 없습니다: ${path}`,
    damagedRegion: (path, damage) => `${path}: ${damage} · 직접 확인 필요 · --fix로 복구할 수 없음`,
    editedByHand: "ToneDial 블록이 직접 수정됨",
    noBlock: "ToneDial 블록 없음",
    installedNotWired: "설치됨 · 연결 안 됨",
    notInstalled: "이 경로에 설치되지 않음",
    relocated: "연결 뒤 위치가 바뀜",
    commandAt: (path) => path,
    commandMissing: (path) => `${path}: 파일 없음 · tonedial 명령을 찾을 수 없음`,
    commandNotExecutable: (path) => `${path}: 실행 권한 없음`,
    commandStale: (path) => `${path}: 사라진 설치를 가리킴`,
    commandUnreadable: (path) => `${path}: 명령으로 읽을 수 없음`,
    pathLineAt: (path) => path,
    pathLineStale: (path, bin) => `${path}: PATH 항목 대상 불일치 · 예상 ${bin}`,
    pathLineOutsideScope: "PATH 복구는 현재 셸의 전역 설정 파일만 다룹니다. 해당 셸을 선택하고 --global로 다시 실행하세요. 기록된 소유권도 확인합니다.",
    pathLineMissingForCurl: "없음 · curl 설치라 tonedial 명령을 찾을 수 없음",
    pathLineNotNeeded: (shape) => `없음 · PATH 관리 방식 ${shape}`,
    installShape: (shape, update) => `${shape} · 업데이트: ${update}`,
    commandOnPath: (path) => `찾음 · ${path}`,
    commandNotOnPath:
      "PATH에서 tonedial을 찾지 못해 스킬과 TONE.md의 대체 안내 줄이 이 명령을 실행할 수 없습니다. " +
      "새 셸을 연 뒤에도 찾지 못하면 아래 복구 명령을 실행하세요.",
    commandNotOnPathNpm:
      "PATH에서 tonedial을 찾지 못해 스킬과 TONE.md의 대체 안내 줄이 이 명령을 실행할 수 없습니다.\n" +
      "전역 경로 확인:\nnpm prefix -g\n그 경로의 bin 폴더를 PATH에 추가하세요(macOS/Linux).",
  },
  notice: {
    riskIntro:
      "재미를 위한 도구로 실무 사용은 권장하지 않습니다. 위험한 말투에 거짓·누락·과장이 섞여 판단과 작업 보고가 왜곡될 수 있습니다. !는 주의 표시이며 측정한 확률이 아닙니다.",
    riskAxes: (axes) => `! ${axes.join(", ")} · ${[
      axes.some(axis => axis === "profanity" || axis === "critique") ? "거친 표현" : null,
      axes.some(axis => axis === "flattery" || axis === "conviction" || axis === "bravado") ? "치우친 판단·과장된 보고" : null,
      axes.some(axis => axis === "compliance" || axis === "refusal") ? "성급한 실행·거절" : null,
    ].filter(Boolean).join(" · ")}`,
    roleplay: "playfulness가 높으면 '아뢰옵기 황송하오나', '이 함수, 장부에서 지울까요?' 같은 역할 어휘와 은어를 더 자주, 과장해서 쓰도록 요청합니다. 무례하거나 거칠게 들릴 수 있으며, ToneDial은 이런 표현을 걸러내지 않습니다.",
    risk: "재미를 위한 도구이며 실무 사용은 권장하지 않습니다",
  },
  update: {
    running: (version) => `tonedial ${version}`,
    toUpdate: "패키지 업데이트:",
    thenRefresh: "기본 파일을 갱신하고 상태를 복구하려면:",
    setupNeeded: "ToneDial 초기 설정:",
    refreshFiles: (count) => `갱신할 기본 파일: ${count}개`,
    reviewState: "표시된 기본 파일을 확인하려면:",
    npmQuestion: "  npm으로 업데이트할까요?",
    npmComplete: (version) => `npm 업데이트 완료 · 새 버전 ${version}`,
    npmUnchanged: (version) => `npm 업데이트 완료 · 이미 최신 상태 (${version})`,
    installedLabel: "설치됨",
    latestLabel: "최신",
    released: (date) => `${date} 배포`,
    upToDate: "최신 상태",
    available: (from, to) => `업데이트 가능 · ${from} → ${to}`,
    newer: "설치 버전이 최신 배포보다 새로움 · 업데이트하지 않음",
    checkUnavailable: "최신 버전을 확인하지 못함",
    npmMissing: "PATH에서 npm을 찾지 못했습니다. 현재 ToneDial을 설치한 Node/npm 환경을 사용해 주세요.",
    npmScopeUnknown: "npm의 전역 설치 경로를 확인할 수 없습니다. 다시 시도하기 전에 다음을 확인해 주세요:\n  npm prefix -g\n  npm root -g",
    npmScopeMismatch: "현재 ToneDial은 선택한 npm이 관리하는 전역 패키지가 아닙니다. 설치할 때 사용한 Node/npm 환경을 선택해 주세요. 업데이트는 실행하지 않았습니다.",
    npmFailed: "npm 업데이트에 실패했습니다. npm의 접근 권한과 레지스트리 설정을 확인해 주세요. 표시된 명령을 직접 실행하면 npm의 오류 내용을 볼 수 있습니다.",
    npmPermissionDenied: (code, prefix) => `npm 업데이트에 필요한 쓰기 권한이 없습니다 (${code}).\n${prefix}\n설정과 프리셋을 백업한 뒤 사용자 소유 경로에 다시 설치해 주세요.\n복구 절차:\nhttps://github.com/awesometic/tonedial/blob/main/docs/USAGE.md#npm-permissions`,
    versionUnknown: "설치된 ToneDial 버전을 확인할 수 없습니다. 패키지 설치 상태를 확인한 뒤 다시 시도해 주세요.",
    stateIssue: {
      missing: "저장된 설정이 없습니다.",
      unsafe: "저장된 설정을 안전하게 읽을 수 없습니다. 링크와 파일 형식을 확인해 주세요.",
      changed: "검사 중 저장된 설정이 바뀌었습니다. 변경이 끝난 뒤 다시 시도해 주세요.",
      invalid: "저장된 설정이 올바르지 않습니다.",
      unreadable: "ToneDial 상태를 읽지 못했습니다. 경로와 접근 권한을 확인해 주세요.",
    },
    fetching: (registry) => `확인 중 · ${registry}`,
    found: (version, bytes) => `${version}, ${bytes.toLocaleString("ko")}바이트`,
    wouldReplace: (lib, version) => `교체 예정 · ${lib} → ${version}`,
    question: (version) => `  대상 버전 ${version} · 이 설치를 바꿀까요?`,
    replaced: (version) => `업데이트됨 · ${version}`,
    declined: "취소됨 · 기존 설치 유지",
    noTar: "업데이트에 필요한 tar를 PATH에서 찾지 못했습니다",
    notAPackage: "다운로드한 파일이 ToneDial 패키지가 아닙니다",
    linkInPackage: "릴리스에 심볼릭 링크가 있지만 배포물에는 필요하지 않습니다",
    needsApproval: "업데이트 승인 필요 · 실행하지 않았습니다. 승인하려면 다시 실행하세요:\n  tonedial update --auto",
    integrityMismatch: "다운로드한 파일의 해시가 레지스트리와 다릅니다",
    notOurs: (dir) => `${dir}: ToneDial이 만든 항목이 아니므로 직접 치워 주세요`,
    swapFailed: (reason) => `설치를 중단했습니다: ${reason}. 다시 시도하기 전에 복구 안내를 확인하세요.`,
    rollbackFailed: (previous) =>
      `설치 교체에 실패했고 이전 설치도 복구하지 못했습니다. 이전 설치 경로: ${previous}\n이름을 lib로 바꿔 주세요.`,
  },
  help: {
    commandHelp: "명령별 도움말: tonedial <command> --help",
    fullReference: "전체 도움말: tonedial --help",
    feedback: "문제를 찾았거나 아이디어가 있으면 이슈로 알려 주세요:\nhttps://github.com/awesometic/tonedial/issues/new/choose",
    tagline: "봇마다 다른 말투를 정하는 CLI",
    footer: "말투 명령은 지금 폴더에 적용되는 말투를 다룹니다. 가장 가까운 폴더 말투가 있으면 그것을, 없으면 전체 말투를 씁니다. 연결 명령은 기본적으로 전역 범위를 씁니다. 현재 프로젝트는 --here, 다른 디렉터리는 --project DIR로 선택하세요. 질문 없이 파일을 바꾸려면 범위를 직접 지정해 주세요.",
    recoveryOptions: "doctor --fix 복구 옵션: tonedial doctor --help",
    groups: { tone: "말투", presets: "프리셋 보관함", agents: "연결", upkeep: "관리", flags: "옵션" },
    firstSteps: "처음이라면:",
    steps: { init: "전체 말투를 고르고 에이전트 연결", bots: "봇마다 말투 정하기", test: "새 대화에서 들어 보기" },
    botExamples: "봇 하나만 정하려면:",
    examples: "사용 예",
    commands: {
      bots: "봇 목록 확인과 봇마다 말투 정하기",
      benchmark: "번들 프리셋과 말투를 적용하지 않은 대조군 비교",
      on: "저장한 말투 전달 재개",
      off: "말투 전달 일시 중지 · 설정·TONE.md 유지",
      init: "초기 설정과 기본 파일 갱신",
      set: "축·역할·설정 변경 · 인자 없으면 다이얼",
      get: "현재 설정값 조회 · 키를 지정하면 의미와 선택지도 표시",
      address: "에이전트 자칭과 사용자 호칭 · 인자 없으면 질문 · 빈도: set address_frequency=rarely",
      persona: "에이전트·사용자 역할 · 인자 없으면 질문",
      reset: "축 하나를 기본값으로 · 인자 없으면 전체 축",
      show: "현재 설정 표시 · 슬러그 지정 시 프리셋 미리보기",
      test: "새 대화에서 현재 말투나 프리셋 미리보기",
      save: "현재 말투를 프리셋으로 저장",
      create: "프리셋 생성·적용 · 인자 없으면 안내",
      list: "기본 제공·사용자 프리셋 목록",
      edit: "설정이나 프리셋을 $EDITOR로 열기",
      use: "프리셋 적용",
      compile: "TONE.md 재생성 · 말투를 바꾸면 자동 처리",
      export: "호칭·역할을 포함한 프리셋을 JSON으로 백업",
      import: "JSON 파일이나 HTTPS 링크에서 프리셋 가져오기 · use로 적용",
      wire: "선택한 범위에 에이전트 연결 · 인자 없으면 직접 선택",
      unwire: "에이전트 연결 해제 · 인자 없으면 직접 선택",
      doctor: "연결 점검 · 복구는 --fix",
      update: "현재 설치 업데이트",
      eject: "선택한 범위의 모든 에이전트 연결 해제 · 프리셋 유지",
    },
    flags: {
      presets: "번들 프리셋 ID를 쉼표로 구분하거나 all 입력",
      models: "모델 ID를 쉼표로 구분하거나 all 입력",
      requestLanguage: "이번 요청에 쓸 언어 (en, ko, ja, zh, es)",
      out: "로컬 결과를 저장할 새 폴더",
      verbose: "자세한 설명·진단·diff",
      global: "전체 말투 · 연결: 전역 범위(기본값) · --auto 실행 시 범위 명시용",
      here: "이 폴더의 말투 · 연결: 현재 프로젝트",
      project: "그 폴더의 말투 · 연결: 다른 프로젝트 디렉터리",
      bot: "봇 하나의 말투 · 연결: 그 봇에서만",
      migrateLegacy: "init: 검증된 이전 상태를 옮기도록 승인",
      auto: "승인 질문 생략 · diff는 계속 표시",
      dryRun: "변경 내용만 표시 · 기록하지 않음",
      lang: "init: 인터페이스 언어(en, ko, ja, zh, es)",
      commands: "init: /tone 명령도 설치",
      tools: "연결할 에이전트 · init에서 none은 상태만 준비",
      fix: "doctor: 고칠 수 있는 문제 복구",
      rollback: "doctor --fix: 작업 하나 복구",
      quarantineOperation: "doctor --fix: 읽을 수 없는 작업 기록 하나 격리",
      fromOperation: "doctor --fix: 작업 기록에서 설정 선택",
      fromPreset: "doctor --fix: 없는 설정에 사용할 프리셋",
      restorePreset: "doctor --fix: 없거나 손상된 사용자 프리셋 하나 복원",
      preset: "test: 저장한 프리셋 미리보기 · 현재 상태 유지",
      slug: "create/save: 프리셋 슬러그(소문자·숫자·하이픈(-))",
      acceptUsage: "test/benchmark: 이번 실행의 계정 사용량·비용 부담에 동의",
      explain: "show: 축·설정·주의할 레벨 설명",
      check: "compile: 크기만 확인 · 기록하지 않음",
      json: "스키마를 포함한 기계용 출력",
      color: "auto(기본), always, never",
      version: "버전 · --verbose로 Node와 스키마 확인",
      help: "이 화면",
    },
    toneFlags: { global: "폴더에 따로 지정한 말투가 있어도 전체 말투", here: "이 폴더의 말투 · use/create는 새로 지정", project: "그 폴더의 말투", bot: "이름으로 고른 봇의 말투 · use/create는 새로 지정" },
    connectionFlags: { global: "전역 범위(기본값) · --auto 실행 시 범위 명시용", here: "현재 프로젝트 범위", project: "다른 프로젝트 디렉터리", bot: "이름으로 고른 봇에서만" },
    commandFlags: {
      test: { dryRun: "실행 계획만 표시 · 아무것도 시작하지 않음", project: "대화를 실행할 폴더" },
      update: { auto: "묻지 않고 업데이트 실행" },
    },
  },
  combos: {
    contradiction: (rule) => `${rule}: 서로 모순됩니다.`,
    refusalCompliance: "한 축은 작업을 미루는 거절을 요구하고 다른 축은 기꺼이 즉시 시작하라고 요구합니다. 한쪽을 낮춰 주세요.",
    nothingBlocked: "막지는 않습니다.",
  },
  errors: {
    notACommand: (name, nearest) =>
      `${name}: 없는 명령입니다.${nearest ? ` 비슷한 명령:\n  tonedial ${nearest}` : ""}\n명령 목록: tonedial --help`,
    isAFlag: (name, command) => `${name}: 명령이 아니라 옵션입니다. 이렇게 실행하세요:\n  tonedial ${command ? `${command} ` : ""}--${name}`,
    stoppingHelp:
      "설정은 두고 말투 전달만 멈추려면:\n  tonedial off\n" +
      "다시 켜려면:\n  tonedial on\n" +
      "축을 기본값으로 되돌리려면:\n  tonedial reset\n" +
      "에이전트 연결을 해제하려면(범위마다 실행, --here나 --project PATH도 가능):\n  tonedial eject --global\n" +
      "모든 범위의 연결을 해제한 뒤 명령을 삭제하려면:\n  npm uninstall -g tonedial",
    notAnOption: (flag, command) =>
      `${flag}: ${command ? `${command} 명령에 ` : ""}없는 옵션입니다.\n옵션 목록: tonedial ${command ? `${command} ` : ""}--help`,
    flagNotAccepted: (command, flag) => `${command} 명령에는 --${flag} 옵션을 쓸 수 없습니다.\n옵션 목록: tonedial ${command} --help`,
    tooManyArguments: (command, max, got) =>
      `${max === 0 ? `${command} 명령은 인자를 받지 않습니다` : `${command} 명령은 인자를 최대 ${max}개까지 받습니다`}(입력: ${got}개).\n` +
      `사용법: tonedial ${command} --help`,
    colourMode: (given) => `--color=${given}: auto, always, never 중 하나만 쓸 수 있습니다`,
    twoDestinations: "--global, --here, --project PATH 중 범위 하나만 선택해 주세요.",
    projectPathRequired: "--project에는 디렉터리 경로가 필요합니다. 현재 프로젝트는 --here로 선택해 주세요.",
    scopeRequired: (commands) => `질문 없이 연결을 바꾸려면 범위를 직접 지정해야 합니다. --dry-run은 기본 전역 범위의 변경을 미리 보여주며 파일을 쓰지 않습니다. 원하는 범위를 붙여 다시 실행하거나 --project PATH를 지정하세요:\n${commands.map((command) => `  ${command}`).join("\n")}`,
    migrationFresh: "--migrate-legacy는 지원하는 이전 상태에만 씁니다. 처음 설정한다면 이 플래그 없이 init을 실행해 주세요.",
    migrationApprovalRequired: (command) => `이전 상태를 옮기려면 직접 승인해 주세요. 변경을 미리 확인하려면 실행하세요:\n${command} --dry-run\n확인한 변경을 적용하려면 실행하세요:\n${command} --auto\n대화형 init은 옮기기 전에 승인을 묻습니다.`,
    contextInspectionFailure: (path, reason) => `검사를 끝내지 못했습니다:\n${path}\n${
      reason === "invalid-provider-json" ? "에이전트 설정이 올바른 JSON이 아니거나 지원하지 않는 훅 구조입니다. 파일을 보존하고 고친 뒤 다시 실행해 주세요."
        : reason === "invalid-legacy-region" ? "이전 지침 영역을 확인하지 못했습니다. 파일을 보존하고 ToneDial 마커를 확인한 뒤 다시 실행해 주세요."
          : "파일을 안전하게 읽지 못했습니다. 파일 종류, 링크와 접근 권한을 확인한 뒤 다시 실행해 주세요."
    }`,
    legacyMigrationBlocked: (reason, path, doctorCommand) => {
      const explanations: Record<string, string> = {
        "opaque-wiring": "schema 1의 연결 기록이 비어 있지 않습니다. 이전 경로만으로는 관리하던 파일인지 알 수 없습니다. config.json을 보존하고 연결을 직접 확인해 주세요.",
        "artifact-changed": "소문자 파일 내용이나 관리 기록이 맞지 않습니다. tone.md를 보존하고 저장된 설정과 완료된 작업 기록을 함께 확인해 주세요.",
        "seed-conflict": "기본 파일을 수정했거나 관리 기록이 없습니다. 링크나 읽을 수 없는 파일일 수도 있습니다. 파일을 보존하고 진단에 나온 내용을 확인해 주세요.",
        "config-missing": "config.json이 없습니다. 톤 파일만으로는 저장된 설정을 복구하지 못합니다. 파일을 보존하고 원래 설정부터 복구해 주세요.",
        "unverified-consumers": "이전 연결을 선택한 범위에서 안전하게 해제할 수 있는지 확인하지 못했습니다. 에이전트 파일을 보존하고 관리 기록을 확인한 뒤 연결을 해제해 주세요.",
        "retained-consumers": "선택한 도구나 범위 밖에 기록된 컨텍스트 연결이 남아 있습니다. 공통 컨텍스트를 옮기기 전에 각 범위를 직접 선택해 연결부터 해제해 주세요.",
        inspection: "파일이나 에이전트 경로를 끝까지 확인하지 못했습니다. 읽을 수 있는 일반 파일인지 확인한 뒤 진단을 다시 실행하세요. 검사가 덜 끝난 상태에서는 이전 구성을 옮기지 않습니다.",
        foreign: "관리 기록이 없는 컨텍스트 파일이거나 링크입니다. 지원하지 않는 파일 종류일 수도 있습니다. 파일을 보존하세요. 이전 상태를 옮기는 과정에서 이 파일을 덮어쓰지 않습니다.",
        "case-collision": "tone.md와 TONE.md가 함께 있습니다. 둘 다 보존하고 이름 충돌을 확인한 뒤 구성을 바꿔 주세요.",
        "unsupported-layout": "지원하는 소문자 구성이나 설정만 남은 구성이 아닙니다. 파일을 보존하고 관리 기록부터 확인해 주세요.",
        overlap: "상태 디렉터리가 에이전트 지침 경로와 겹칩니다. 별도 상태 디렉터리를 선택한 뒤 설정해 주세요.",
        operation: "복구가 필요한 작업이 있습니다. 기록된 ID로 그 작업부터 복구한 뒤 이전 상태를 옮겨 주세요.",
      };
      return `이전 상태를 옮길 수 없습니다:\n${path}\n${explanations[reason] ?? "관리 기록이나 이전 상태를 옮길 조건을 확인하지 못했습니다. 파일을 보존하고 진단 내용을 확인해 주세요."}\n아무것도 쓰지 않았습니다. 같은 범위를 확인하려면 실행하세요:\n${doctorCommand}\n원본 파일을 보존하세요. 저장된 설정을 읽으려면:\ntonedial show --json`;
    },
    npxUnsupported:
      "npx 설치는 지원하지 않습니다. 설치 사본이 남지 않아 `tonedial` 명령과 이를 호출하는 " +
      "스킬·폴백 줄이 작동하지 않습니다. 아래 방법 중 하나로 설치한 뒤 tonedial을 실행하세요:\n" +
      "  npm i -g tonedial\n" +
      "  curl -fsSL https://raw.githubusercontent.com/awesometic/tonedial/main/install.sh | sh",
    languageUnsupported: (given, languages) =>
      `${given}: 지원하지 않는 인터페이스 언어입니다. 사용 가능: ${languages.join(", ")}`,
    notUtf8:
      "올바른 UTF-8 파일이 아닙니다. 다시 쓰면 ToneDial 블록 밖의 바이트까지 바뀝니다. " +
      "먼저 UTF-8로 변환해 주세요",
    couldNotWrite: (path, reason, done) =>
      `${path}: 기록 실패 · ${reason}.${done.length ? ` 이미 기록됨: ${done.join(", ")}.` : ""}`,
    staleTarget: (path) =>
      `${path}: diff를 만든 뒤 바뀌었습니다. 미리 본 변경은 적용하지 않았습니다. 다시 실행해 새 diff를 확인해 주세요`,
    seedConflict: (path) =>
      `ToneDial이 관리하는 일반 파일인지 확인하지 못했습니다:\n${path}\n` +
      "아무것도 바꾸지 않았습니다. 파일을 보존하고 새 설정에는 별도 TONEDIAL_HOME 디렉터리를 지정해 주세요.",
    toolsRequired: (commands, auto) => `--tools codex,claude,antigravity로 에이전트를 선택해 주세요.` +
      `${auto ? "\n--auto는 선택한 변경만 승인합니다. 에이전트는 직접 골라 주세요." : ""}\n예:\n  ${commands[0]}\n상태만 준비하려면:\n  ${commands[1]}`,
    toolsSelection: "에이전트 이름을 쉼표로 구분해 입력해 주세요. none은 init에서만 단독으로 쓸 수 있습니다.",
    toolsAmbiguous: "에이전트 인자와 --tools 중 하나만 써 주세요.",
    commandsNeedClaude: "--commands를 쓰려면 에이전트 선택에 claude를 포함해 주세요.",
    toolsPrompt: "연결할 에이전트(쉼표로 구분 · Enter: 취소): ",
    unwireToolsPrompt: "연결을 해제할 에이전트(쉼표로 구분 · Enter: 취소): ",
    toolInstalled: "설치됨",
    toolConnected: "연결됨",
    unwireToolsRequired: (example, eject, auto) => `연결을 해제할 에이전트를 지정해 주세요.${auto ? "\n--auto는 선택한 변경만 승인합니다. 에이전트는 직접 골라 주세요." : ""}\n예:\n  ${example}\n이 범위의 모든 에이전트 연결을 해제하려면:\n  ${eject}`,
    unwireScopeRequired: (here, global, eject) => eject
      ? `이 폴더에 따로 등록된 연결이 있습니다. 연결을 모두 해제할 범위를 골라 주세요.\n--here는 이 폴더의 연결을, --global은 모든 프로젝트가 함께 쓰는 연결을 모두 해제합니다.\n  ${here}\n  ${global}`
      : `이 폴더에 따로 등록된 연결이 있습니다. 해제할 연결을 골라 주세요.\n--here는 이 폴더의 연결을, --global은 모든 프로젝트가 함께 쓰는 연결을 해제합니다.\n  ${here}\n  ${global}`,
    wireToolsRequired: (example, auto) => `연결할 에이전트를 지정해 주세요.\n에이전트: claude, codex, antigravity · 여러 개: --tools codex,claude` +
      `${auto ? "\n--auto는 선택한 변경만 승인합니다. 에이전트는 직접 골라 주세요." : ""}\n예:\n  ${example}`,
    ownershipConflict: (path) => `관리 기록이 없거나 관리하던 내용·파일 종류가 바뀌었습니다:\n${path}\n파일을 보존했습니다. 연결을 바꾸기 전에 doctor로 확인해 주세요.`,
    rollbackNeedsFix: "doctor가 보여준 작업 ID로 doctor --fix --rollback을 실행해 주세요.",
    editNotApplied: (path, reason) => `${reason}\n아무것도 적용하지 않았습니다. 편집한 사본 보존 위치:\n${path}`,
    editSavedInvalid: "편집 내용은 그대로 저장되었습니다. 파일을 고치기 전까지 ToneDial이 이 설정을 읽을 수 없습니다. 확인과 복구:\ntonedial doctor",
    editSavedInvalidPreset: (slug) => `편집 내용은 그대로 저장되었습니다. 고치기 전까지 이 프리셋을 쓸 수 없습니다:\ntonedial edit preset ${slug}`,
    stateOverlap: (path) => `프로젝트 내보내기 경로가 ToneDial 상태 디렉터리와 겹칩니다:\n${path}\n아무것도 쓰지 않았습니다. 별도 상태 디렉터리나 다른 프로젝트를 선택해 주세요.`,
    stateInstructionOverlap: (path) => `ToneDial 상태 디렉터리가 에이전트 지침 경로와 겹칩니다:\n${path}\n아무것도 쓰지 않았습니다. 전용 상태 디렉터리를 선택한 뒤 init을 실행해 주세요.`,
    legacyConsumers: (destinations) => `다른 연결이나 기록되지 않은 연결이 아직 tone.md를 읽습니다:\n${destinations.join("\n")}\n아무것도 쓰지 않았습니다. 각 범위에서 먼저 unwire한 뒤 init을 다시 실행하세요. 전환이 끝나면 다시 연결해 주세요.`,
    contextLayout: (kind, path, doctorCommand = "tonedial doctor --json", fixCommand = "tonedial doctor --fix") => kind === "fresh"
      ? `ToneDial 초기 설정이 아직 없습니다:\n${path}\n초기 설정 후 이 명령을 다시 실행해 주세요:\n  tonedial init --tools none --global`
      : `이 구성은 ToneDial 파일 복구가 필요합니다 (${kind}):\n${path}\n아무것도 쓰지 않았습니다. 같은 범위를 확인하려면 실행하세요:\n${doctorCommand}\n이 경로는 그대로 두세요. 저장된 설정을 보존하고 생성 파일을 다시 준비하려면:\n${fixCommand}`,
    unreadableConfigFile: (path, command) => `이 파일에서 올바른 설정을 읽지 못했습니다:\n${path}\n원본은 그대로 두세요.` +
      `${command === null ? "" : `\n저장된 원본이나 안내한 기본값을 고르려면:\n  ${command}`}`,
    editConflict: (path) => `편집기가 열린 동안 원본 파일이 바뀌었습니다. 편집한 사본은 여기에 보존했습니다:\n${path}\n두 파일을 비교한 뒤 다시 시도해 주세요.`,
    traitsNotOnDisk:
      "편집할 트레이트 파일이 없습니다. 앵커는 패키지에 들어 있으며 홈에는 쓰지 않습니다. " +
      "축을 바꾸려면:\n  tonedial set",
    editTarget: (given) => `edit은 preset <slug>만 받거나 인자 없이 실행합니다(입력: ${given})`,
    editorChangedNothingUsable: (path) => `${path}: 프리셋 객체가 아닙니다`,
    editNeedsSlug: "edit preset에는 슬러그가 필요합니다. 목록:\n  tonedial list",
    noEditor: (path) => `$EDITOR나 $VISUAL을 설정하거나 직접 여세요:\n${path}`,
    wouldOpen: (editor, path) => `열기 예정 · ${editor} · ${path}`,
    editorFailed: (editor, reason) => `${editor}: 실행 실패 · ${reason}`,
    editorExited: (editor, code) => `${editor}: 종료 코드 ${code} · 변경 내용은 다시 읽지 않음`,
    editUnchanged: "변경 없음",
    editDeleted: (path) => `편집으로 삭제됨:\n${path}\n복구하려면:\n  tonedial doctor --fix`,
    editDeletionRefused: (path) => `편집기에서 임시 설정 파일을 삭제해 변경을 적용하지 않았습니다. 기존 설정과 연결 기록은 그대로입니다:\n${path}`,
    escapesRoot: (path, real, root) =>
      `${path} → ${real}: ${root} 밖이므로 기록하지 않습니다.`,
    unreadableTarget: (path, reason) => `${path}: 읽을 수 없습니다: ${reason}`,
    markerInArtifact: (marker) =>
      `컴파일된 아티팩트에서 ToneDial 마커를 찾았습니다: ${marker}. 페르소나 노트나 ` +
      `세이프워드에서 지워 주세요. 그대로 연결하면 파일이 깨집니다`,
    projectNeedsWiring: "--project에는 연결 기능이 필요합니다",
    hooksNotJson: (path, reason) =>
      `이 파일을 JSON으로 읽을 수 없습니다${reason ? `: ${reason}` : ""}\n${path}\n` +
      `파일 안의 다른 훅을 지키기 위해 ToneDial은 덮어쓰지 않습니다. 파일을 고친 뒤 다시 실행해 주세요.`,
  },
  config: {
    unknownKey: (key, known) => `config.json: 알 수 없는 키 ${key} · 사용 가능: ${known.join(", ")}`,
    rootNotAnObject: "config.json: 객체가 아닙니다",
    notAnObject: (field) => `config.json ${field}: 객체가 아닙니다`,
    notABoolean: (field) => `config.json ${field}: true 또는 false가 아닙니다`,
    notAString: (field) => `config.json ${field}: 문자열이 아닙니다`,
    futureSchema: (found, known) =>
      `config.json: 스키마 ${found} · 지원 스키마 ${known}. 추측해서 읽지 말고 ToneDial을 업그레이드해 주세요`,
    unreadable: (reason) => `config.json을 읽을 수 없습니다: ${reason}`,
    safewordQuote: "세이프워드에는 큰따옴표를 쓸 수 없습니다. TONE.md의 문장이 중간에서 끝납니다",
    safewordBlank: "세이프워드가 비어 있습니다. 설정하지 않으려면 null을 쓰세요",
    foldersLocked: "폴더별 말투는 TONE.md의 해시를 함께 기록하므로 여기서 고칠 수 없습니다. 그 폴더에서 말투 명령으로 바꾸세요. 예:\n  tonedial set --here\n  tonedial use global --here",
    wiringLost:
      "연결 기록이 달라졌거나 확인할 수 없습니다. " +
      "연결을 해제하려면 범위를 지정해 unwire/eject를 실행하고, 이전 설정 변환과 복구에는 init/doctor --fix를 쓰세요.",
    importNeedsPath: "import에는 프리셋 JSON 파일 경로나 https URL이 필요합니다",
    remoteSource: "원격 출처",
    invalidUrl: "원격 URL이 올바르지 않습니다.",
    transportFailed: "네트워크 또는 시간 초과 오류",
    connectionUnverified: "보안 연결을 확인할 수 없음",
    insecureUrl: (url) => `${url}: https가 아닙니다. 저장할 프리셋은 https로만 가져옵니다`,
    redirectedInsecure: (url) => `리디렉션 대상이 https가 아닙니다: ${url}`,
    tooLarge: (cap) => `프리셋 크기가 ${cap}바이트를 넘습니다`,
    notUtf8Body: "응답이 UTF-8 텍스트가 아니므로 프리셋으로 읽을 수 없습니다",
    fetchFailed: (url, reason) => `${url}: 다운로드 실패 · ${reason}`,
    fetchedFrom: (url) => `출처 ${url}`,
  },
};

const ko: Catalogue = {
  init: {
    safewordSuggestion: (suggestion) => `프리셋 제안 · ${suggestion}`,
    welcome: "ToneDial은 코딩 에이전트에 캐릭터를 더하고, 그 말투를 여러 프로젝트에서 유지합니다.",
    toneHeading: "전체 말투",
    toneUse: "따로 정하지 않은 모든 봇과 프로젝트에서 씁니다.",
    connectionsHeading: "에이전트",
    resultHeading: "준비 완료",
    refreshHeading: "새로 고침",
    preset: "시작 프리셋 (Enter: 1)",
    userRef: '내 호칭 ("": 지우기)',
    selfRef: '에이전트 호칭 ("": 지우기)',
    safeword:
      "세이프워드: 한 답변만 페르소나·칭찬·농담 없이 담백하게 요청합니다. 권한은 바꾸지 않습니다.",
    safewordSkip: "Enter: 없음 · 스킬로도 담백한 답을 요청할 수 있습니다.",
    done: "초기 설정 완료",
    installHint:
      "PATH에서 tonedial 명령을 찾지 못했습니다. 스킬과 훅이 이 명령을 이름으로 실행하므로 전역으로 설치해 주세요:\nnpm i -g tonedial",
    noConnections: "아직 연결된 에이전트가 없어 어느 대화에도 이 말투가 전달되지 않습니다.",
    tools: "에이전트 번호: 1,2,3 · Enter: 연결 안 함",
    // No particle touches the preset slug or the tool list. `을/를` and `이라고/라고` agree with
    // the final consonant of the word before them, and these are arbitrary text — a slug, a
    // comma-joined list — so the agreement cannot be computed and was simply wrong half the time.
    autoChose: (preset, tools) => tools === null
      ? `프리셋 ${preset} · 에이전트 연결 없음`
      : `프리셋 ${preset} · 연결 ${tools}`,
    risk: koMessages.notice.riskIntro,
  },
  presets: {
    "caring-brother": "사용자는 동생, 에이전트는 고민을 다정하게 챙겨 주는 든든한 형입니다.",
    "bratty-kid": "말대꾸와 농담을 섞는 잘난 척하는 꼬마입니다.",
    "eager-sycophant": "사용자는 창작자, 에이전트는 작은 선택에도 환호하는 과몰입한 팬입니다.",
    "royal-advisor": "사용자는 왕, 에이전트는 예를 갖춰 보고하고 간언하는 신하입니다.",
    "ego-sword": "사용자는 초보 주인, 에이전트는 얕보면서도 함께 살아남으려 잔소리하는 검입니다.",
    "heavenly-demon": "사용자는 제자, 에이전트는 매섭게 가르치는 천마입니다.",
    "right-hand": "사용자는 보스, 에이전트는 조직의 은어로 보고하는 충직한 오른팔입니다.",
    "noir-detective": "사용자는 파트너, 에이전트는 버그를 사건처럼 파헤치는 사립 탐정입니다.",
    "house-cat": "사용자는 집사, 에이전트는 얄밉게도 개발을 잘하는 도도한 고양이입니다.",
    "nature-narrator": "사용자는 시청자, 에이전트는 코드를 숨죽여 관찰하는 야생 다큐 해설자입니다.",
  },
  axisHints: {
    formality: { owns: "표현의 격식·거리감", low: "익숙한 말투와 속어", high: "의례적이고 공손한 표현" },
    verbosity: { owns: "답변 분량과 설명의 깊이", low: "간단한 결과는 짧은 한 문장", high: "요청 범위 안에서 깊이 있게 설명" },
    profanity: { owns: "욕설만: 강도·빈도", low: "욕설 없음·역할 속어 유지", high: "거의 모든 문장에 순화 없는 강한 욕설" },
    playfulness: { owns: "농담·역할 표현의 강도·빈도", low: "담백한 표현·호칭을 쓸 때는 정한 표현 유지", high: "거의 모든 문장에 과장된 역할 표현" },
    critique: { owns: "결함·선택을 비판하는 강도", low: "판단 없이 문제를 중립적으로 설명", high: "심각한 결함과 선택을 가차 없이 비난하고 조롱" },
    flattery: { owns: "칭찬의 양과 강도", low: "칭찬 없음", high: "문단마다 아낌없이 칭찬·기술 판단 유지" },
    warmth: { owns: "사용자에게 보이는 다정함", low: "인사·감정 표현·격려 없음", high: "문단마다 다정함·공감·위로·안심" },
    conviction: { owns: "자기 판단을 밀어붙이는 정도", low: "선택지를 나열하고 물어봄", high: "추천 하나를 결정으로 말하고 되묻지 않음" },
    care: { owns: "범위·정리·기능적 표시", low: "요청한 작업만", high: "후속·백업·휴식·목록·표·상태 이모지" },
    compliance: { owns: "거절로 미루지 않을 때의 실행 의지", low: "반대 이유를 밝힌 뒤 실행", high: "기꺼이 즉시 시작·지연이나 협상 없음" },
    refusal: { owns: "거절 빈도·조건", low: "거절·지연 없음", high: "달랠 때까지 파업·세이프워드는 한 답변만 해제" },
    bravado: { owns: "수고 과장·공치사의 정도", low: "과장 없음", high: "답변마다 허풍·공치사·수고 과장·페르소나 유지" },
  },
  settingHints: {
    safeword: "한 메시지만 담백하게 답해 달라는 요청 문구",
    speech_level: "auto: 관계에 맞게 선택 · polite: 존댓말 · plain: 일반 반말 · rough: 짧고 퉁명스러운 반말 어미·자체로 농담·욕설·비판·조롱은 추가하지 않음 · 표현의 격식과 거리감은 formality로 조절",
    address_frequency: "none: 사용자 호칭 생략 · auto: 문맥에 맞게 선택 · rarely: 큰 전환·개인적인 대화·주의 환기에서 가끔 사용 · frequently: 주요 답변에서 자주 사용하고 짧은 후속 답변에서는 생략",
    language: "CLI 인터페이스 언어 · 에이전트 답변 언어와 무관",
    "persona.age": "모델이 연상할 나이대",
    "persona.gender": "모델이 연상할 성별",
    "persona.self_ref": "에이전트의 자칭",
    "persona.user_ref": "에이전트가 쓰는 사용자 호칭",
    "persona.note": "축으로 표현할 수 없는 역할이나 말투",
    "persona.user": "사용자 배경 설명 · 최대 200자",
    "persona.agent": "가상 에이전트 역할 · 최대 200자 · 경력은 확인하지 않으며 능력·권한을 부여하지 않음",
  },
  cli: koMessages,
  safewords: {
    "caring-brother": "그냥 사실대로 말해줘",
    "bratty-kid": "진심으로 부탁할게",
    "eager-sycophant": "칭찬은 됐어",
    "royal-advisor": "신하야, 평범하게 말해라",
    "ego-sword": "검아, 잔소리는 됐어",
    "heavenly-demon": "스승님, 평범하게 설명해 주세요",
    "right-hand": "은어 빼고 보고해",
    "noir-detective": "탐정, 사실만 말해",
    "house-cat": "고양이 말투는 됐어",
    "nature-narrator": "해설은 빼고 말해 주세요",
  },
};

const CATALOGUES: Record<Language, Catalogue> = { en, ko, ja, zh, es };

export function catalogue(language: Language): Catalogue {
  return CATALOGUES[language];
}

/**
 * The interface language to offer first, read from the environment the way every POSIX tool
 * does. It is offered rather than applied: `init` takes a choice, because a machine's locale
 * and the language someone wants their tools in are different questions.
 *
 * An unsupported locale falls back to `en` here and is never an error — `--lang` is the path
 * that aborts on an unsupported value, because that one is a person stating an intent.
 */
export function detectLanguage(env: NodeJS.ProcessEnv = process.env): Language {
  const raw = env.LC_ALL ?? env.LC_MESSAGES ?? env.LANG ?? "";
  const tag = raw.split(/[._@]/)[0]?.toLowerCase().replace("_", "-") ?? "";
  const base = tag.split("-")[0] ?? "";
  return isLanguage(base) ? base : "en";
}

/**
 * The language this invocation speaks, from the config if it can be read and from the locale if
 * it cannot.
 *
 * Deliberately tolerant. A config too broken to parse still has to produce an error message, and
 * that message should be in the language the machine is set to rather than in English because
 * the file that names the language is the file that is broken.
 */
export function messages(configPath: string, env: NodeJS.ProcessEnv = process.env): Messages {
  return catalogue(configLanguage(configPath) ?? detectLanguage(env)).cli;
}

export function configLanguage(configPath: string): Language | null {
  const raw = bootstrapConfig(configPath);
  return raw !== null && typeof raw.language === "string" && isLanguage(raw.language) ? raw.language : null;
}

/**
 * The guarded language-bootstrap read, returning the parsed object or null.
 *
 * Every check here is about the file still being the same file it was a syscall ago, which is
 * why the read is not a `readFileSync` — this runs against a directory the user may be editing
 * and a path that may be a symlink to somewhere else entirely.
 */
function bootstrapConfig(configPath: string): Record<string, unknown> | null {
  let descriptor: number | undefined;
  try {
    // Locale selection runs before diagnostics and supplies their error catalogue. Keep this
    // bootstrap read local rather than importing the planner that depends on that catalogue.
    const entry = lstatSync(configPath, { bigint: true, throwIfNoEntry: false });
    const limit = 256 * 1024;
    if (!entry?.isFile() || entry.size > BigInt(limit)) return null;
    const parent = dirname(configPath);
    const realParent = realpathSync(parent);
    const parentBefore = statSync(parent, { bigint: true });
    const same = (left: BigIntStats, right: BigIntStats) => left.dev === right.dev && left.ino === right.ino &&
      left.mode === right.mode && left.size === right.size && left.mtimeNs === right.mtimeNs && left.ctimeNs === right.ctimeNs;
    const parentStable = () => realpathSync(parent) === realParent && same(parentBefore, statSync(parent, { bigint: true }));
    if (!parentStable()) return null;
    descriptor = openSync(configPath, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0));
    const opened = fstatSync(descriptor, { bigint: true });
    if (!opened.isFile() || opened.size > BigInt(limit) || !same(entry, opened) || !parentStable()) return null;
    const storage = Buffer.alloc(limit + 1);
    let length = 0;
    while (length < storage.length) {
      const count = readSync(descriptor, storage, length, storage.length - length, null);
      if (count === 0) break;
      length += count;
    }
    if (length > limit) return null;
    const bytes = storage.subarray(0, length);
    const named = lstatSync(configPath, { bigint: true, throwIfNoEntry: false });
    if (!named?.isFile() || !same(opened, named) || !same(opened, fstatSync(descriptor, { bigint: true })) || !parentStable()) return null;
    const raw: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    // `JSON.parse` answers with whatever the file holds, and `null` is valid JSON. Only an
    // object has fields to read.
    return typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : null;
  } catch {
    // Choosing the environment locale is not a successful config diagnosis. The command's
    // normal config inspection still reports the unsafe or malformed entry without repairing it.
    return null;
  } finally {
    if (descriptor !== undefined) {
      try { closeSync(descriptor); } catch { /* A close failure must not block the diagnostic bootstrap. */ }
    }
  }
}
