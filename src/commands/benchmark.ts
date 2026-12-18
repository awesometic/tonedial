import { resolve } from "node:path";
import { VERSION, type CommandResult, type Ctx } from "../cli.ts";
import { makeOfficialPlan } from "../benchmark/official.ts";
import { benchmarkDay, benchmarkReason, runRound, validateRoundOutput } from "../benchmark/run.ts";
import { summaryLines } from "../benchmark/summary.ts";
import { ConfigError } from "../core/config.ts";
import { configLanguage, detectLanguage, isLanguage } from "../core/i18n.ts";
import { humanText } from "../ui/format.ts";
import { confirm } from "../ui/prompt.ts";
import { wrap } from "../ui/width.ts";

export async function runBenchmark(ctx: Ctx): Promise<CommandResult> {
  const { flags, t, ui } = ctx;
  const copy = t.benchmark;
  const language = flags.requestLanguage ?? configLanguage(ctx.paths.config) ?? detectLanguage(ctx.env);
  const planOnly = ctx.asJson || flags.dryRun;
  const refuse = (reason: string): ConfigError => new ConfigError(copy.errors[reason] ?? `${copy.failed} (${reason})`, { reason });
  if (!isLanguage(language)) throw refuse("benchmark_invalid_request_language");
  let plan: ReturnType<typeof makeOfficialPlan>;
  if (flags.out != null && (!flags.out.trim() || flags.out.includes("\0"))) throw refuse("benchmark_output_unavailable");
  const explicit = flags.out == null ? null : resolve(ctx.cwd, flags.out);
  // A default run is created only when it starts, so the preview names the date folder alone.
  const output = explicit ?? benchmarkDay(ctx.paths.root);
  try {
    plan = makeOfficialPlan(language, flags.presets ?? null, flags.models ?? null, VERSION);
    if (explicit !== null) validateRoundOutput(explicit);
  } catch (error) {
    throw refuse(benchmarkReason(error));
  }
  const payload = { launched: false, suite: plan.suite, requestLanguage: language, presets: plan.presets, models: plan.models,
    prompts: plan.prompts.map(prompt => prompt.id), repeats: plan.repeats, captures: plan.cases.length,
    judgeSessions: 0, output, route: plan.route };
  const lines = [
    ...[copy.plan(plan.suite, plan.cases.length), plan.presets.join(", "), plan.models.join(", ")]
      .flatMap(line => wrap(line, ui.width - 2).map(part => `  ${part}`)),
    `  ${humanText(output)}`,
    ...wrap(copy.usage, ui.width - 2).map(part => `  ${part}`),
  ];
  if (planOnly) return { lines, json: payload, previewed: flags.dryRun && !flags.acceptUsage };
  if (!flags.acceptUsage && !ctx.canPrompt) throw refuse("benchmark_consent_required");
  return {
    lines, json: payload,
    after: async () => {
      if (!flags.acceptUsage && await confirm(t.test.usageConsent) !== "yes") {
        process.stdout.write(`  ${t.test.usageDeclined}\n`);
        return 0;
      }
      let result: Awaited<ReturnType<typeof runRound>>;
      try { result = await runRound(plan, explicit ?? { stateRoot: ctx.paths.root }, ctx.env); } catch (error) { throw refuse(benchmarkReason(error)); }
      for (const line of [...wrap(copy.saved(result.completed, result.planned), ui.width - 2), `${humanText(result.output)}`,
        "", ...summaryLines(plan, result.pairs, copy.summary, ui.width - 2)]) {
        process.stdout.write(line ? `  ${line}\n` : "\n");
      }
      if (result.failure === null) return 0;
      const error = refuse(result.failure.reason);
      for (const line of wrap(error.message, ui.width - 2)) process.stderr.write(`  ${line}\n`);
      return result.failure.reason === "benchmark_interrupted" ? 130 : 1;
    },
  };
}
