import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { LANGUAGES } from "../src/core/i18n.ts";

// TypeScript emits reformatted JSON and keeps files an earlier build emitted.
// Ship only the current suite, with its reviewed request manifest bytes.
const suites = new URL("../dist/benchmark/suites/", import.meta.url);
rmSync(suites, { recursive: true, force: true });
mkdirSync(suites, { recursive: true });
for (const language of LANGUAGES) {
  const name = `official-v3-${language}.json`;
  copyFileSync(new URL(`../src/benchmark/suites/${name}`, import.meta.url), new URL(name, suites));
}
