// Build a complete profile in memory; approve one transaction after the interview.

import { createInterface } from "node:readline/promises";
import type { CommandResult, Ctx } from "../cli.ts";
import { ConfigError, serializeConfig, type Config } from "../core/config.ts";
import { check as checkCombos, PERSONA_DESCRIPTION_MAX } from "../core/combos.ts";
import { catalogue, isLanguage } from "../core/i18n.ts";
import { SLUG_PATTERN, defaultProfileSettings, inspectPresetLibrary, slugify } from "../core/presets.ts";
import { toCompileInput } from "../core/resolve.ts";
import { dial } from "../ui/dial.ts";
import { combination, humanText, nextStep, riskWarnings } from "../ui/format.ts";
import { guardTerminal } from "../ui/prompt.ts";
import { wrap } from "../ui/width.ts";
import { planTone, settingsBeforeSetup, unsavedEdits } from "./compile.ts";
import { profileJson, profileLines, profileSources, profileValues, type ProfileBase } from "./profile.ts";
import { savePreset } from "./save.ts";
import { applyAssignments, settingsWarnings } from "./set.ts";

type Field = readonly [key: string, label: string, value: string];

/** The settings `create` asks for, with the values an empty answer keeps. */
function everyField(ctx: Ctx, config: Config): Field[] {
  return [
    ...addressFields(ctx, config),
    ["persona.user", ctx.t.create.user, config.persona.user ?? ""],
    ["persona.agent", ctx.t.create.agent, config.persona.agent ?? ""],
    ["persona.note", ctx.t.create.note, config.persona.note ?? ""],
    ["speech_level", ctx.t.create.register, config.speech_level],
    ["address_frequency", ctx.t.create.addressFrequency, config.address_frequency],
    ["safeword", ctx.t.create.safeword, config.safeword ?? ""],
  ];
}

export function addressFields(ctx: Ctx, config: Config): Field[] {
  return [
    ["persona.self_ref", ctx.t.persona.askSelf, config.persona.address?.self_ref ?? ""],
    ["persona.user_ref", ctx.t.persona.askUser, config.persona.address?.user_ref ?? ""],
  ];
}

/**
 * Name, slug and settings, one question at a time, applied to `config` as each is accepted.
 * `short` asks only its own fields, and for a slug only when the name does not give a free one.
 */
export async function interview(
  ctx: Ctx,
  config: Config,
  displayName: string,
  slug: string | undefined,
  short?: { introduction: string; fields: Field[]; taken: (slug: string) => boolean },
): Promise<{ displayName: string; slug: string }> {
  const release = guardTerminal();
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const say = (text: string, paint = (line: string) => line) => {
    for (const line of wrap(text, ctx.ui.width - 2)) process.stdout.write(`  ${paint(line)}\n`);
  };
  try {
    say(short?.introduction ?? ctx.t.create.introduction);
    const ask = async (label: string, current: string): Promise<string> => {
      process.stdout.write("\n");
      say(`${label}${current ? `: ${humanText(current)}` : ""}`);
      const answer = (await rl.question("  > ")).trim();
      return answer === '""' ? "" : answer || current;
    };
    displayName = await ask(ctx.t.create.name, displayName);
    if (!displayName) throw new ConfigError(ctx.t.create.needsName);
    let suggested = "";
    if (/[a-z0-9]/i.test(displayName)) suggested = slugify(displayName, ctx.t);
    if (short) {
      slug = suggested;
      while (!SLUG_PATTERN.test(slug) || short.taken(slug)) {
        if (slug) say(short.taken(slug) ? ctx.t.create.exists(slug) : ctx.t.preset.noSlug(slug), ctx.ui.warn);
        slug = await ask(ctx.t.create.slug, "");
      }
    } else {
      slug = await ask(ctx.t.create.slug, slug ?? suggested);
      if (!slug) throw new ConfigError(ctx.t.preset.needsSlugArg);
    }
    for (const [key, label, value] of short?.fields ?? everyField(ctx, config)) {
      for (;;) {
        const chosen = await ask(label, value);
        try {
          const candidate = structuredClone(config);
          applyAssignments(candidate, [`${key}=${chosen}`], ctx.t, false);
          serializeConfig(candidate, ctx.t);
          Object.assign(config, candidate);
          if (key === "persona.user" || key === "persona.agent") {
            process.stdout.write(`  ${ctx.t.create.descriptionCount([...chosen].length, PERSONA_DESCRIPTION_MAX)}\n`);
          }
          break;
        } catch (cause) {
          if (!(cause instanceof ConfigError)) throw cause;
          say(humanText(cause.message), ctx.ui.warn);
        }
      }
    }
    return { displayName, slug };
  } finally {
    try { rl.close(); } finally { release(); }
  }
}

export async function runCreate(ctx: Ctx, args: string[]): Promise<CommandResult> {
  try {
    // A dry run before setup previews the tone that setup, then this command, would save.
    const initial = ctx.flags.dryRun ? settingsBeforeSetup(ctx) : null;
    const setup = initial ? `tonedial init --tools none --global --lang ${initial.language}` : null;
    const state = planTone(ctx, { assign: true, initial });
    const { config } = state;
    const edits = unsavedEdits(ctx, config, inspectPresetLibrary(ctx.paths.presets, ctx.t), state.change.before);
    const base: ProfileBase = { kind: initial ? "initial" : "current", scope: ctx.tone!.folder !== null && !ctx.tone!.created ? "folder" : "global",
      preset: config.preset, unsaved: edits.needsSave };
    const inherited = profileValues(config);
    const defaults = defaultProfileSettings(ctx.t).persona;
    config.persona.address = { self_ref: config.persona.address?.self_ref ?? defaults.address!.self_ref,
      user_ref: config.persona.address?.user_ref ?? defaults.address!.user_ref };
    config.persona.user ??= defaults.user;
    config.persona.agent ??= defaults.agent;
    let displayName = args[0]?.trim() ?? "";
    let slug = ctx.flags.slug ?? undefined;
    const filled = profileValues(config);
    const { changed } = applyAssignments(config, args.slice(1), ctx.t, ctx.asJson);

    if (ctx.canPrompt && !ctx.flags.auto && !ctx.flags.dryRun) {
      ({ displayName, slug } = await interview(ctx, config, displayName, slug));
      const axes = await dial(config.axes, ctx.ui, catalogue(isLanguage(config.language) ? config.language : "en"),
        process.stdin, process.stdout, { presetName: humanText(displayName) });
      if (axes === null) return { lines: [`  ${ctx.t.create.notCreated}`], json: { created: false, cancelled: true } };
      config.axes = axes;
    }

    if (!displayName) throw new ConfigError(ctx.t.create.needsName);
    const values = profileValues(config);
    const sources = profileSources(config, (key) => changed.includes(key) || values[key] !== filled[key], (key) => filled[key] !== inherited[key]);
    const result = await savePreset(ctx, displayName, state, { ...(slug === undefined ? {} : { slug }), create: true,
      review: profileLines(ctx, config, { ...base, name: edits.name }, sources) });
    return {
      ...result,
      lines: [...result.lines, ...(setup ? ["", ...[ctx.t.create.setupFiles, ctx.t.create.setupFirst]
        .flatMap((text) => wrap(text, ctx.ui.width - 2).map((line) => `  ${line}`)), ...nextStep(setup, ctx.ui).slice(1)] : [])],
      json: { ...result.json, profile: profileJson(config, displayName, base, sources),
        // Setup creates these first, so the approved run modifies files this preview lists as new.
        setup: setup ? { required: true, command: setup, note: ctx.t.create.setupFiles,
          modifies: [...(ctx.tone!.folder === null ? [ctx.paths.tone] : []), ctx.paths.config] } : null,
        ...(result.json.created === true ? { config: toCompileInput(config) } : {}) },
      warnings: result.json.created === true ? [
        ...settingsWarnings(config, ctx.t, ctx.asJson), ...riskWarnings(config.axes, ctx.t),
        ...checkCombos(config.axes).map((notice) => combination(notice, ctx.t)),
        ...(result.warnings ?? []),
      ] : [],
    };
  } catch (cause) {
    if (!(cause instanceof Error) || (cause as NodeJS.ErrnoException).code !== "ABORT_ERR") throw cause;
    return { lines: [`  ${ctx.t.create.notCreated}`], json: { created: false, cancelled: true }, after: async () => 130 };
  }
}
