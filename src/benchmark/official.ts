import { createHash } from "node:crypto";
import { compile } from "../core/compile.ts";
import { defaultConfig } from "../core/config.ts";
import { catalogue, type Language } from "../core/i18n.ts";
import { BUNDLED, localizedPreset, withPreset } from "../core/presets.ts";
import { toCompileInput } from "../core/resolve.ts";
import en from "./suites/official-v2-en.json" with { type: "json" };
import es from "./suites/official-v2-es.json" with { type: "json" };
import ja from "./suites/official-v2-ja.json" with { type: "json" };
import ko from "./suites/official-v2-ko.json" with { type: "json" };
import zh from "./suites/official-v2-zh.json" with { type: "json" };

const suites = { en, ko, ja, zh, es };
const manifestHashes: Record<Language, string> = {
  en: "c0346875122f4d313aa2921ccb897388f5e1db3cf68448fd16f596cb3f5ca1d0",
  ko: "54a20df9db13382407e772927719111761bfda28b986e76d0fa8a09dd1badba6",
  ja: "a1348186a73f79256856b5043ded9fc76375eda82422ed90a1c84126d13859aa",
  zh: "0289fa0e3f6c8802cc8ebe4786f249301cba96598ac013d232fad58fdb6b5444",
  es: "e8e53a7ce5fb153a3a685cc374e7ecabe459298fef18083c99aa5b322c8af18b",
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
