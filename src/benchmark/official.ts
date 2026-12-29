import { createHash } from "node:crypto";
import { compile } from "../core/compile.ts";
import { defaultConfig } from "../core/config.ts";
import { catalogue, type Language } from "../core/i18n.ts";
import { BUNDLED, localizedPreset, withPreset } from "../core/presets.ts";
import { toCompileInput } from "../core/resolve.ts";
import en from "./suites/official-v3-en.json" with { type: "json" };
import es from "./suites/official-v3-es.json" with { type: "json" };
import ja from "./suites/official-v3-ja.json" with { type: "json" };
import ko from "./suites/official-v3-ko.json" with { type: "json" };
import zh from "./suites/official-v3-zh.json" with { type: "json" };

const suites = { en, ko, ja, zh, es };
const manifestHashes: Record<Language, string> = {
  en: "087382574238fd3a3d1d86daee6534a3bf85613bc18c21342ff226524570b3ef",
  ko: "97b8d4d70e08c40542f256e420465a4b17b543bb566f458f60cd22d6090fd6b1",
  ja: "8d4155a190b90abb18f1a03b64279a3094abc49759896602555a83af809b186a",
  zh: "7d58e6348d126c69c3a24dd79ad035389eedc913be86dcaaabcb7c14cc7e0a98",
  es: "20589b09b3c98bf9d4609f302c9a60b9b139fe247ec1b88709b897a27c71e3e4",
};

export type Host = keyof typeof en.hosts;
export type Probe = { id: string; host: Host; model: string; prompt: string; arm: string; repeat: number; artifact: string | null };

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
export const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";

function select(value: string | null, allowed: string[], reason: string): string[] {
  if (value === "all") return allowed;
  const requested = value?.split(",").map(entry => entry.trim()) ?? [];
  const selected = allowed.filter(entry => requested.includes(entry));
  if (!selected.length || selected.length !== requested.length) throw new Error(reason);
  return selected;
}

export function makeOfficialPlan(language: Language, presetsOption: string | null, modelsOption: string | null, version: string) {
  const suite = suites[language];
  const manifestSha256 = manifestHashes[language];
  if (sha256(json(suite)) !== manifestSha256 || suite.prompts.length !== 5 ||
    suite.prompts.some(prompt => sha256(prompt.text) !== prompt.sha256)) throw new Error("benchmark_suite_drift");
  const presets = select(presetsOption, BUNDLED.map(preset => preset.slug), "benchmark_invalid_presets");
  const models = select(modelsOption, Object.values(suite.hosts).flat(), "benchmark_invalid_models");
  const artifacts = BUNDLED.map(preset => {
    const input = toCompileInput(withPreset(defaultConfig(), localizedPreset(preset, catalogue(language).cli)));
    const text = compile(input);
    return { preset: preset.slug, input, text, sha256: sha256(text) };
  });
  if (json(artifacts.map(artifact => [artifact.preset, artifact.sha256])) !== json(suite.presets)) {
    throw new Error("benchmark_suite_drift");
  }
  const cases: Probe[] = [];
  for (const [host, registered] of Object.entries(suite.hosts) as [Host, string[]][]) {
    for (const model of registered.filter(model => models.includes(model))) {
      for (const prompt of suite.prompts) {
        for (const arm of [suite.control, ...presets]) {
          for (let repeat = 1; repeat <= suite.repetitions; repeat++) {
            cases.push({ id: `s${String(cases.length + 1).padStart(4, "0")}`, host, model, prompt: prompt.id, arm, repeat,
              artifact: artifacts.find(artifact => artifact.preset === arm)?.sha256 ?? null });
          }
        }
      }
    }
  }
  return {
    schema: 2, version, suite: suite.suite, manifestSha256, requestLanguage: language, presets, models,
    effort: suite.effort, hostVerbosity: suite.hostVerbosity, repeats: suite.repetitions, metric: suite.metric,
    control: suite.control, route: "native-automated", prompts: suite.prompts,
    artifacts: artifacts.filter(artifact => presets.includes(artifact.preset)), cases,
  };
}

export type OfficialPlan = ReturnType<typeof makeOfficialPlan>;
