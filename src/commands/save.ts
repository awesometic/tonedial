// Save the current axis values, including unsaved changes, as a preset.

import type { CommandResult, Ctx } from "../cli.ts";
import { AXIS_DEFAULT, AXIS_ORDER, riskyAxes, type Axes, type Level } from "../core/anchors.ts";
import { ConfigError, type Config } from "../core/config.ts";
import { BUNDLED, PRESET_SCHEMA, SLUG_PATTERN, preparePresetWrite, presetSettings, resolvePreset, slugify, type Preset, type PresetEntry } from "../core/presets.ts";
import { artifactSize, humanText, nextStep, riskAxesShort, riskNotice } from "../ui/format.ts";
import { cells, truncate, wrap } from "../ui/width.ts";
import { PERSONA_DESCRIPTION_MAX } from "../core/combos.ts";
import { applyPlanned, contextCapWarnings, planArtifact, planTone, scopeLines, scopeNotes, serializeTone } from "./compile.ts";
import { activationStep } from "./test.ts";
import { planChange, rawReadChange, rawReadCheck } from "../wiring/apply.ts";

/** Only the axes that moved. Every axis is still emitted; sparsity is storage, not compilation. */
function movedValues(axes: Axes): Preset["values"] {
  const values: Preset["values"] = {};
  for (const axis of AXIS_ORDER) {
    if (axes[axis] !== AXIS_DEFAULT[axis]) values[axis] = axes[axis] as Level;
  }
  return values;
}

export async function runSave(ctx: Ctx, args: string[]): Promise<CommandResult> {
  const displayName = args.join(" ").trim();
  const state = planTone(ctx);
  const selected = ctx.flags.slug ?? state.config.preset;
  const existing = !displayName && selected ? resolvePreset(ctx.paths.presets, selected, ctx.t) : null;
  // `--slug` alone updates what is saved there; naming nothing saved needs a name to create it.
  if (!displayName && ctx.flags.slug && existing === null && SLUG_PATTERN.test(ctx.flags.slug) &&
      !BUNDLED.some((p) => p.slug === ctx.flags.slug)) {
    throw new ConfigError(ctx.t.preset.saveSlugUnknown(ctx.flags.slug));
  }
  return savePreset(ctx, displayName || existing?.preset.displayName || "", state,
    existing ? { slug: existing.preset.slug, existing } : {});
}

/** The library file for the current tone, planned onto `config`. Refuses before anything is written. */
export function planPresetSave(
  ctx: Ctx,
  displayName: string,
  config: Config,
  options: { slug?: string; create?: boolean; existing?: PresetEntry } = {},
) {
  if (!displayName) throw new ConfigError(ctx.t.preset.needsDisplayName);

  const slug = options.slug ?? ctx.flags.slug ?? slugify(displayName, ctx.t);
  if (!SLUG_PATTERN.test(slug)) throw new ConfigError(ctx.t.preset.noSlug(slug));
  if (BUNDLED.some((p) => p.slug === slug)) {
    throw new ConfigError(`${ctx.t.preset.bundledSlug(slug)}\n${ctx.t.preset.saveAsNew}`);
  }

  const values = movedValues(config.axes);
  const preset = { schema: PRESET_SCHEMA, slug, displayName, values, settings: presetSettings(config) } satisfies Preset;
  const prepared = preparePresetWrite(ctx.paths.presets, preset, ctx.t, options.existing ? { existing: options.existing } : {});
  const presetBaseline = prepared.capture === null
    ? planChange(prepared.path, (before) => before, ctx.t, undefined, ctx.paths.root)
    : rawReadChange(prepared.capture, ctx.t);
  const presetChange = { ...presetBaseline, after: prepared.contents };
  const selectionReads = prepared.selectionReads.filter((capture) => capture.path !== prepared.path)
    .map((capture) => rawReadCheck(capture, ctx.t));
  const replaced = presetChange.before !== null;
  if (options.create && replaced) throw new ConfigError(ctx.t.create.exists(slug));
  // `use global` releases a folder tone, so no new preset may take that name.
  if (!replaced && slug === "global") throw new ConfigError(ctx.t.folder.reservedSlug);

  config.preset = slug;
  config.unsaved = false;
  return { slug, values, preset, replaced, changes: [...selectionReads, presetChange] };
}

/** Save and create share one preset/config/artifact transaction. */
export async function savePreset(
  ctx: Ctx,
  displayName: string,
  state: ReturnType<typeof planTone>,
  options: { slug?: string; create?: boolean; existing?: PresetEntry } = {},
): Promise<CommandResult> {
  const { change: configChange, config } = state;
  const { slug, values, preset, replaced, changes } = planPresetSave(ctx, displayName, config, options);
  // The slug rides in the generation comment, so saving changes the artifact. Without this
  // the config named a preset that `tone.md` still called `unsaved`.
  const { change: toneChange, size } = planArtifact(ctx, config);
  const finalConfig = { ...configChange, after: serializeTone(ctx, config) };
  const review: string[] = [];
  if (options.create && !ctx.asJson) {
    const address = config.persona.address;
    const details = [
      `${ctx.t.create.reviewHeading} · ${humanText(displayName)} (${slug})`,
      [address?.self_ref ? ctx.t.persona.callsItself(humanText(address.self_ref)) : "",
        address?.user_ref ? ctx.t.persona.callsYou(humanText(address.user_ref)) : ""].filter(Boolean).join(" · "),
      ...(["user", "agent"] as const).map((field) =>
        `${ctx.t.persona.descriptionFull(field, humanText(config.persona[field] ?? ""))} (${ctx.t.create.descriptionCount([...(config.persona[field] ?? "")].length, PERSONA_DESCRIPTION_MAX)})`),
      `${config.safeword ? ctx.t.settings.safewordSet(humanText(config.safeword)) : ctx.t.settings.noSafeword} · ${ctx.t.settings.register(config.speech_level)} · ${ctx.t.settings.addressUse(config.address_frequency)}`,
    ];
    for (const detail of details.filter(Boolean)) review.push(...wrap(detail, ctx.ui.width - 2).map((line) => `  ${line}`));
    // Risky levels are visible before approval, not only in the notice after the write.
    const risks = riskyAxes(config.axes);
    review.push(`  ${ctx.t.preset.nonDefault(Object.keys(values).length)}${risks.length ? ` · ${riskNotice(riskAxesShort(risks), ctx.ui)}` : ""}`);
    // What is being saved leads; the file changes that carry it follow, then the approval.
    process.stdout.write(`${review.join("\n")}\n`);
  }
  const result = await applyPlanned(ctx, [...changes, toneChange], [finalConfig], options.create === true);

  if (options.create && !result.applied) return {
    previewed: result.reason === "dry-run",
    lines: [...result.lines, ...(result.lines.length ? [""] : []), `  ${ctx.t.create.notCreated}`],
    json: { slug, displayName, created: false, reason: result.reason, diff: result.diff },
  };

  const count = Object.keys(values).length;
  const countLabel = ctx.t.preset.nonDefault(count);
  return {
    // Truncated, not folded. A display name has no length cap, and folding one across two lines
    // makes the slug beside it harder to read than losing the tail does.
    lines: [
      ...(options.create ? result.lines : []),
      ...(options.create && result.lines.length ? [""] : []),
      ...scopeLines(ctx),
      ...wrap(replaced ? ctx.t.preset.replaced(slug) : ctx.t.preset.savedTarget(slug), ctx.ui.width - 2)
        .map((line) => `  ${ctx.ui.success(ctx.ui.bold(line))}`),
      `  ${truncate(
        humanText(displayName),
        Math.max(1, ctx.ui.width - cells(`    ${countLabel}`)),
      )}  ${ctx.ui.dim(countLabel)}`,
      `  ${ctx.t.artifact.generated}`,
      ...(ctx.flags.verbose ? [`  ${ctx.ui.dim(artifactSize(size, ctx.t))}`] : []),
      ...scopeNotes(ctx, options.create === true),
      // Create applies the new tone; save only records the current one.
      ...nextStep((options.create ? activationStep(ctx, config) : null) ?? "tonedial list", ctx.ui),
    ],
    json: { slug, displayName, values, settings: preset.settings, nonDefaultAxes: count, replaced, chars: size.chars,
      ...(options.create ? { created: true, diff: result.diff, operationId: result.operationId } : {}) },
    warnings: contextCapWarnings(config, size.chars, ctx.t),
  };
}
