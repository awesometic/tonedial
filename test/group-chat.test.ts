import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import chat from "../docs/media/readme/group-chat.json" with { type: "json" };

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const script = fileURLToPath(new URL("../scripts/group-chat-svg.ts", import.meta.url));

for (const language of ["en", "ko"] as const) {
  test(`Orca chat preserves the ${language} handoffs in both images`, () => {
    const { questionExcerpt, replies } = chat[language];
    assert.deepEqual(replies.map(r => r.bot), ["scout", "quill", "ledger", "scout", "quill", "ledger"]);
    for (const r of replies) assert.equal(r.model, r.bot === "quill" ? "claude-fable-5-2" : "claude-opus-5-6");
    if (language === "ko") assert.match(replies[2]!.lines[0]!, /인간/);
    for (const full of [false, true]) {
      const svg = read(`docs/media/readme/${language}/group-chat${full ? "-full" : ""}.svg`);
      assert.equal(execFileSync(process.execPath, [script, language, ...(full ? ["full"] : [])], { encoding: "utf8" }), svg);
      assert.doesNotMatch(svg, /<(?:script|foreignObject|image|style)\b|\b(?:href|on\w+)=|url\(|<!/i);
      const lines = [...svg.matchAll(/<text [^>]*>(.*?)<\/text>/g)].map(m => m[1]!.replace(/<[^>]+>/g, ""));
      const selected = replies.slice(0, full ? 6 : 3);
      assert.deepEqual(lines.splice(0, 2), questionExcerpt);
      for (const r of selected) {
        assert.ok(lines.shift()?.toLowerCase().startsWith(r.bot));
        assert.equal(lines.splice(0, r.lines.length).join(" "), r.lines.join(" "));
      }
      assert.equal(lines.length, 1, "only the footer follows the recorded replies");
    }
  });
}

test("every bot section links the short chat to both rounds and its source", () => {
  for (const lang of ["en", "ko", "ja", "zh", "es"]) {
    const section = read(lang === "en" ? "README.md" : `README.${lang}.md`).split(/^## /m)[1]!;
    const base = `./docs/media/readme/${lang === "ko" ? "ko" : "en"}/group-chat`;
    assert.match(section, /\[!\[[^\]]+\]/);
    assert.ok(section.includes(`](${base}.svg)](${base}-full.svg)`));
    assert.ok(section.includes("](./docs/media/readme/group-chat.json)"));
  }
});
