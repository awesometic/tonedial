import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { catalogue, LANGUAGES } from "../src/core/i18n.ts";
import { BUNDLED, localizedPreset } from "../src/core/presets.ts";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const marketplace = JSON.parse(read(".claude-plugin/marketplace.json"));
const plugin = `${marketplace.plugins[0].name}@${marketplace.name}`;
const readmes = LANGUAGES.map(language => (language === "en" ? "README.md" : `README.${language}.md`));
const routes = [
  "npm install --global tonedial",
  "npx skills add awesometic/tonedial",
  "/tonedial init",
  "$tonedial init",
  "/plugin marketplace add awesometic/tonedial",
  `/plugin install ${plugin}`,
  "/tonedial:tonedial init",
];

test("every setup guide names the shipped install and init routes", () => {
  for (const path of [...readmes, "docs/USAGE.md"]) {
    const text = read(path);
    for (const command of [...routes, "/hooks"]) assert.ok(text.includes(command), `${path}: missing ${command}`);
  }
  for (const path of readmes) {
    const text = read(path);
    assert.match(text, /^npm install --global tonedial\ntonedial init$/m, `${path}: terminal route must lead with plain init`);
    assert.ok(text.indexOf("tonedial init\n") < text.indexOf("tonedial wire --tools=claude,codex --global"), `${path}: wire is optional, after setup`);
  }
});

test("Codex setup distinguishes skill discovery from all three hook reviews", () => {
  for (const path of [...readmes, "docs/USAGE.md", "docs/releases/0.2.0.md"]) {
    const text = read(path);
    for (const entry of ["/skills", "$tonedial init", "/hooks", "SessionStart", "UserPromptSubmit", "Stop"]) {
      assert.ok(text.includes("`" + entry + "`"), `${path}: missing Codex guidance for ${entry}`);
    }
  }
});

test("the preset tables and counts cover every bundled preset", () => {
  // A header row is the one followed by a separator row.
  const table = (text: string) => [...text.matchAll(/^\| ([^|]+) \| [^|]*→(?!.*\n\|[ -]*-)/gm)].map(match => match[1]!);
  for (const language of LANGUAGES) {
    const path = language === "en" ? "README.md" : `README.${language}.md`;
    const text = read(path);
    // A translated name also shows the slug that `use` takes.
    assert.deepEqual(table(text), BUNDLED.map(preset => {
      const { displayName } = localizedPreset(preset, catalogue(language).cli);
      return displayName === preset.displayName ? displayName : `${displayName} (\`${preset.slug}\`)`;
    }), path);
    assert.match(text, new RegExp(`^\\*\\*[^·]*\\b${BUNDLED.length}[^\\d·]*·`, "m"), `${path}: headline count`);
  }
  assert.deepEqual(table(read("docs/USAGE.md")).filter(name => name.startsWith("`")), BUNDLED.map(preset => `\`${preset.slug}\``), "docs/USAGE.md");
  assert.ok(JSON.parse(read("package.json")).description.includes(`one of ${BUNDLED.length} characters`));
});
