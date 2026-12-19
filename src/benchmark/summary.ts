import type { Messages } from "../core/i18n.ts";
import { cells, maxCells, padEnd, truncate, wrap } from "../ui/width.ts";
import type { OfficialPlan } from "./official.ts";

type Pair = { sample: string; control: string; sampleCodePoints: number; controlCodePoints: number };

const pad = (text: string, size: number) => " ".repeat(Math.max(0, size - cells(text))) + text;

/**
 * Per model and preset: means over the pairs that have both replies, so a partial run never compares
 * a tone mean against controls it was not paired with. A missing mean or a zero baseline shows `-`.
 */
export function summaryLines(plan: OfficialPlan, pairs: readonly Pair[], labels: Messages["benchmark"]["summary"], budget: number): string[] {
  const cases = new Map(plan.cases.map(probe => [probe.id, probe]));
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const rows = plan.models.flatMap(model => plan.presets.map(preset => {
    const planned = plan.cases.filter(probe => probe.model === model && probe.arm === preset).length;
    const matched = pairs.filter(pair => cases.get(pair.sample)?.model === model && cases.get(pair.sample)?.arm === preset);
    const [control, tone] = matched.length
      ? [mean(matched.map(pair => pair.controlCodePoints)), mean(matched.map(pair => pair.sampleCodePoints))]
      : [null, null];
    const change = control && tone !== null ? ((tone - control) / control) * 100 : null;
    return [model, preset, control?.toFixed(1) ?? "-", tone?.toFixed(1) ?? "-",
      change === null ? "-" : `${change > 0 ? "+" : ""}${change.toFixed(1)}%`, String(planned - matched.length)];
  }));
  const head = [labels.model, labels.preset, labels.control, labels.tone, labels.change, labels.missing];
  const widths = head.map((label, column) => Math.max(cells(label), ...rows.map(row => cells(row[column]!))));
  const line = (row: string[]) => row.map((value, column) => column < 2 ? padEnd(value, widths[column]!) : pad(value, widths[column]!))
    .join("  ").trimEnd();
  const table = [head, ...rows].map(line);
  const body = table.every(row => maxCells(row) <= budget) ? table : rows.flatMap(row => [
    truncate(`${row[0]} · ${row[1]}`, budget),
    // A no-break space keeps each label with its value when the line folds.
    ...wrap([[labels.control, row[2]], [labels.tone, row[3]], [labels.change, row[4]], [labels.missing, row[5]]]
      .map(([label, value]) => `${label}\u00a0${value}`).join(" · "), budget - 2)
      .map(part => `  ${part}`),
  ]);
  return [...wrap(labels.caption, budget), "", ...body];
}
