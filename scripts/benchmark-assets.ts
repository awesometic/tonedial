import { copyFileSync } from "node:fs";
import { LANGUAGES } from "../src/core/i18n.ts";

// TypeScript emits reformatted JSON. Keep the reviewed request manifest bytes in the package.
for (const language of LANGUAGES) {
  const name = `benchmark/suites/official-v2-${language}.json`;
  copyFileSync(new URL(`../src/${name}`, import.meta.url), new URL(`../dist/${name}`, import.meta.url));
}
