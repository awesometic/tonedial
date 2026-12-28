import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { LANGUAGES } from "../src/core/i18n.ts";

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
