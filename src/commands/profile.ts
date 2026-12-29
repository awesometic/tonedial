// The whole profile that setup or creation would save, and where each value came from.

import type { Ctx } from "../cli.ts";
import { AXIS_DEFAULT, AXIS_ORDER, riskyAxes } from "../core/anchors.ts";
import { PERSONA_DESCRIPTION_MAX } from "../core/combos.ts";
import { isAxis, settingValues, type Config } from "../core/config.ts";
import { humanText, riskAxesShort, riskNotice, section, valueRows } from "../ui/format.ts";
import { wrap } from "../ui/width.ts";

type Values = Omit<ReturnType<typeof settingValues>, "language">;
type Source = "set" | "base" | "default";

export type ProfileBase = {
  /** `bundled`: setup installs it. `current`: the saved tone. `initial`: what a state-only setup would save. */
  kind: "bundled" | "current" | "initial";
  scope: "global" | "folder";
  preset: string | null;
  unsaved: boolean;
};
export type ProfileSources = Record<keyof Values, Source>;

/** Every setting a profile saves. The interface language belongs to the install. */
export function profileValues(config: Config): Values {
  const { language: _, ...values } = settingValues(config);
  return values;
}

/** `set` and `defaulted` name keys; everything else is inherited from the base. */
export function profileSources(config: Config, set: (key: keyof Values) => boolean, defaulted: (key: keyof Values) => boolean): ProfileSources {
  return Object.fromEntries((Object.keys(profileValues(config)) as (keyof Values)[])
    .map((key) => [key, set(key) ? "set" : defaulted(key) ? "default" : "base"])) as ProfileSources;
}

export function profileJson(config: Config, displayName: string | null, base: ProfileBase, sources: ProfileSources) {
  return { preset: config.preset, displayName, unsaved: config.unsaved, values: profileValues(config), sources, base };
}

/** The review shown before approval: full values, grouped by where they came from. */
export function profileLines(ctx: Ctx, config: Config, base: ProfileBase & { name: string | null }, sources: ProfileSources): string[] {
  const { t, ui } = ctx;
  const inner = { ...ui, width: ui.width - 2 };
  const from = t.profile.from[base.kind === "current" && base.scope === "global" && ctx.tone?.created ? "shared" : base.kind];
  const name = base.preset === null ? null : `${humanText(base.name ?? base.preset)} (${base.preset})`;
  const headings: Record<Source, string> = {
    set: t.profile.set,
    base: [from, name, base.unsaved ? t.preset.unsaved : null].filter(Boolean).join(" · "),
    default: t.profile.defaults,
  };
  const entries = Object.entries(profileValues(config)) as [keyof Values, string | number | null][];
  const groups = (["set", "base", "default"] as const).flatMap((source) => {
    const own = entries.filter(([key]) => sources[key] === source);
    if (!own.length) return [];
    const axes = own.filter(([key]) => isAxis(key)).map(([key, value]) => `${key}=${value}`);
    const settings = own.filter(([key]) => !isAxis(key)).map(([key, value]): [string, string | number | null] => [key,
      value !== null && (key === "persona.user" || key === "persona.agent")
        ? `${value} (${t.create.descriptionCount([...String(value)].length, PERSONA_DESCRIPTION_MAX)})` : value]);
    return [...section(headings[source], ui),
      ...(axes.length ? wrap(axes.join(" · "), ui.width - 4).map((line) => `    ${line}`) : []),
      ...valueRows(settings, inner).map((line) => `  ${line}`)];
  });
  // Risky levels are visible before approval, not only in the notice after the write.
  const risks = riskyAxes(config.axes);
  const moved = t.preset.nonDefault(AXIS_ORDER.filter((axis) => config.axes[axis] !== AXIS_DEFAULT[axis]).length);
  return [...groups, "", ...wrap(moved, ui.width - 2).map((line) => `  ${line}`),
    ...(risks.length ? wrap(riskAxesShort(risks), ui.width - 2).map((line) => `  ${riskNotice(line, ui)}`) : [])];
}
