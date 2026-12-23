// Pause or resume native tone delivery while preserving the saved settings and full artifact.

import type { CommandResult, Ctx } from "../cli.ts";
import { wrap } from "../ui/width.ts";
import { nextStep } from "../ui/format.ts";
import { applyPlanned, contextCapWarnings, deliveryEnabled, planArtifact, planTone, scopeLines, serializeTone, tonePath } from "./compile.ts";

async function setDelivery(ctx: Ctx, enabled: boolean): Promise<CommandResult> {
  const { change: configChange, config } = planTone(ctx);
  const changed = config.enabled !== enabled;
  config.enabled = enabled;
  const { change: toneChange, size } = planArtifact(ctx, config);
  const finalConfig = { ...configChange, after: serializeTone(ctx, config) };
  await applyPlanned(ctx, [configChange, toneChange], [finalConfig]);

  const folder = ctx.tone?.folder ?? null;
  // A folder switch never stands in for the shared one: delivery needs both on.
  const sharedOff = folder !== null && enabled && !ctx.tone!.stored.enabled;
  const message = enabled
    ? sharedOff ? ctx.t.folder.onButSharedOff : changed ? ctx.t.delivery.on : ctx.t.delivery.alreadyOn
    : changed ? folder !== null ? ctx.t.folder.off : ctx.t.delivery.off : ctx.t.delivery.alreadyOff;
  return {
    lines: [
      ...scopeLines(ctx),
      ...[message, ...(enabled ? [] : [ctx.t.delivery.openConversation])]
        .flatMap((line) => wrap(line, ctx.ui.width - 2))
        .map((line) => `  ${ctx.ui.bold(changed && !sharedOff ? ctx.ui.success(line) : line)}`),
      ...(sharedOff ? nextStep("tonedial on --global", ctx.ui).slice(1) : []),
    ],
    json: { enabled: deliveryEnabled(ctx, config), changed, path: tonePath(ctx), chars: size.chars },
    warnings: contextCapWarnings(config, size.chars, ctx.t),
  };
}

export const runOn = (ctx: Ctx): Promise<CommandResult> => setDelivery(ctx, true);
export const runOff = (ctx: Ctx): Promise<CommandResult> => setDelivery(ctx, false);
