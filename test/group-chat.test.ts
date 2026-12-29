import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import chat from "../docs/media/readme/group-chat.json" with { type: "json" };
import styles from "../docs/media/readme/group-chat-styles.json" with { type: "json" };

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

  test(`Orca styles chat renders all four ${language} replies and their formatting`, () => {
    const { recordedOn, client, excerptOfQuestion, replies } = styles[language];
    assert.equal(recordedOn, "2026-12-29");
    assert.equal(client, "Orca group chat");
    assert.deepEqual(replies.map(({ bot }) => bot), ["scout", "quill", "ledger", "scout"]);
    const svg = read(`docs/media/readme/${language}/group-chat-styles.svg`);
    assert.equal(execFileSync(process.execPath, [script, language, "styles"], { encoding: "utf8" }), svg);
    assert.doesNotMatch(svg, /<(?:script|foreignObject|image|style)\b|\b(?:href|on\w+)=|url\(|<!/i);
    const visible = (xml: string) => [...xml.matchAll(/<text [^>]*>(.*?)<\/text>/g)]
      .map(row => row[1]!.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&")).filter(text => text !== "•").join(" ");
    assert.equal(visible(svg.split('<g transform="translate(36 ')[0]!), excerptOfQuestion);
    const bodies = [...svg.matchAll(/<g data-reply="([^"]+)">([\s\S]*?)<\/g>/g)];
    assert.equal(bodies.length, replies.length);
    for (const [index, reply] of replies.entries()) {
      assert.equal(reply.model, reply.bot === "quill" ? "claude-fable-5-2" : "claude-opus-5-6");
      assert.equal(bodies[index]![1], reply.bot);
      const original = reply.text.split("\n").filter(line => line !== "|---|---|")
        .map(line => line.replace(/^(?:## |- |> )/, "").replace(/\*\*/g, "").replace(/\|/g, " "))
        .join(" ").replace(/\s+/g, " ").trim();
      assert.equal(visible(bodies[index]![2]!), original);
    }
    assert.match(bodies[1]![2]!, /font-size="32" font-weight="700"/);
    assert.match(bodies[1]![2]!, /stroke="#42515d"/);
    assert.match(bodies[1]![2]!, /width="5"[^>]+fill="#8fd6a0"/);
    assert.match(bodies[2]![2]!, /Apple Color Emoji[^>]+>🥳🤗/u);
  });
}

test("each README shows custom styles with the bots and moves both character rounds into the examples", () => {
  for (const lang of ["en", "ko", "ja", "zh", "es"]) {
    const [, bots, examples] = read(lang === "en" ? "README.md" : `README.${lang}.md`).split(/^## /m);
    const base = `./docs/media/readme/${lang === "ko" ? "ko" : "en"}/group-chat`;
    assert.match(bots!, /\[!\[[^\]]+\]/);
    assert.ok(bots!.includes("`tonedial create`"));
    assert.ok(bots!.includes(`](${base}-styles.svg)](${base}-styles.svg)`));
    assert.ok(bots!.includes("](./docs/media/readme/group-chat-styles.json)"));
    assert.ok(!bots!.includes(`](${base}.svg)`));
    assert.match(examples!, /\[!\[[^\]]+\]/);
    assert.ok(examples!.includes(`](${base}.svg)](${base}-full.svg)`));
    assert.ok(examples!.includes("](./docs/media/readme/group-chat.json)"));
  }
});
