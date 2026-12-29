# README languages and media

**English first. Same facts in every locale. Real replies stay verbatim.**

[README copy](#readme-copy) · [Paths & links](#paths-and-links) · [Dial images](#dial-images) · [Recorded conversations](#recorded-conversations) · [Default vs profile](#default-vs-profile)

## README copy

| Language | README | Media directory |
|---|---|---|
| English, editing source | `README.md` | `en/` |
| Korean | `README.ko.md` | `ko/` |
| Japanese | `README.ja.md` | `ja/` |
| Simplified Chinese | `README.zh.md` | `zh/` |
| Spanish | `README.es.md` | `es/` |

Each README links to all five beside the title.
Do not add `README.en.md`, auto-select a locale or translate commands, preset slugs or axis keys.
Use the display names from the CLI catalogue for each locale.
Other guides stay English unless they declare a locale contract.
The CLI language and single English anchor set are independent of README language.

1. Edit English, then translate every maintained locale; polish Korean through the project's copy pipeline.
2. Keep commands, links, product facts and limitations aligned.
3. Update matching localized images and accessible text in the same change.
4. Run the consumer checks and inspect images:

```bash
node --test test/dial-example.test.ts test/voice-examples.test.ts test/voice-wrap.test.ts test/verbosity-comparison.test.ts
```

## Paths and links

All locale assets live in `docs/media/readme/<language>/`:

| File | Purpose |
|---|---|
| `dial.png` (en) / `dial.svg` (other locales) | Synthetic dial preview |
| `dial-example.json` | Dial input/frame/image hashes |
| `voice-examples.json` | Ten recorded replies with complete inputs, hashes and capture routes |
| `voice-examples.svg` | README: Royal Advisor + Ego Sword |
| `bot-replies.json` (en only) | Landing page: three example bots, their first replies, conditions and hashes |
| `voice-<preset>.svg` | Gallery: one conversation |
| `use-cases.json` | Three README recipes, complete commands and recorded Codex replies |
| `verbosity-comparison.svg` | README: Codex default vs complete `vibe-coder` profile |

Use lowercase locale tags and kebab-case semantic stems: `ko/dial.svg`, not `dial-ko.svg`.
Locales share stems, not necessarily extensions; preserve the appropriate PNG/JPG/SVG/JSON format.
Add `shared/` only for an actual language-neutral asset.
Locale-specific images stay inside their locale directory; link provenance instead of repeating it in captions.
The shared public-v7 batch manifest is `docs/media/readme/capture-v7-manifest.json`;
it records candidate file hashes and path-redacted before/after capture manifests.
It keeps the whole original batch, including the three voice replies per locale that later Claude Code replies replaced.
The language-neutral comparison record is `docs/media/readme/verbosity-comparison.json`;
each locale renders its labels around the same verbatim English replies.

The group chat uses relative links so a branch preview opens its own matching transcript and images.
For other media, use canonical repository URLs because npm omits `docs/`:

| Target | URL prefix |
|---|---|
| Guides, JSON, image wrapper links | `https://github.com/awesometic/tonedial/blob/main/` |
| Image `src` | `https://raw.githubusercontent.com/awesometic/tonedial/main/` |

Keep locale and filename identical to the repository asset.
The dial test resolves these URLs back to local files to verify provenance and renderer output; retain those checks.

## Dial images

Use the state-free current renderer from the repository root; these commands start no provider and read no saved state:

```bash
node scripts/dial-frame.ts en 80 > frame.ansi
node scripts/dial-frame.ts ko 120 > frame-ko.ansi
node scripts/dial-svg.ts ko 80 > dial-ko.svg
node scripts/demo.ts --list
node scripts/demo.ts sycophant ko
```

Demo scenes are isolated 80-column output; unknown options refuse before rendering/child startup.
Rasterization is optional development tooling: render ANSI with an image tool and inspect glyph/cell alignment.
The English PNG is `node scripts/dial-svg.ts en 80` rasterized with `rsvg-convert dial.svg -o dial.png`,
which keeps the SVG's rounded transparent corners and its width (14 pixels per cell plus a 32-pixel margin each side).
Regenerate affected assets when the renderer changes; retain each locale's input/frame/image hashes in `dial-example.json`.
Use terminal cells at column boundaries, keep prose runs together and never stretch glyph outlines to fill cells.
Run generation/tests with disposable state; layout evidence does not prove native activation or adherence.

### Refresh dial input hashes

Each `dial-example.json` records the SHA-256 of every renderer and catalogue source in `inputs`.
Editing `src/core/i18n.ts` or `src/core/locales/*.ts` therefore fails `test/dial-example.test.ts`
even when the dial frame itself is unchanged.
Refresh the record in this order:

1. Regenerate each locale's frame with `node scripts/dial-frame.ts <language> <columns>`
   in the environment the test uses: repository root, empty disposable `HOME`, `XDG_CONFIG_HOME`,
   `TONEDIAL_HOME` and `TONEDIAL_AGENT_HOME`, empty `PATH` and `LANG=en_US.UTF-8`.
2. Compare the frame's SHA-256 with `frameSha256`.
3. If it still matches, refresh only the `inputs` hashes.
   If it differs, the image is stale: regenerate non-English SVGs with the recorded `svgRecipe`,
   rasterize the English PNG from `node scripts/dial-svg.ts en 80` as its `renderer` field records,
   inspect each image, and record its new `frameSha256` and `imageSha256` before refreshing `inputs`.

This script performs steps 1–3 for every locale and rewrites only records whose frame still matches:

```bash
node --input-type=module - <<'JS'
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const scratch = mkdtempSync(join(tmpdir(), "tonedial-dial-refresh-"));
const [home, state, agents] = ["home", "state", "agents"].map(name => join(scratch, name));
for (const path of [home, state, agents]) mkdirSync(path);
const env = { HOME: home, XDG_CONFIG_HOME: home, TONEDIAL_HOME: state, TONEDIAL_AGENT_HOME: agents, PATH: "", LANG: "en_US.UTF-8" };
for (const language of ["en", "ko", "ja", "zh", "es"]) {
  const file = `docs/media/readme/${language}/dial-example.json`;
  const metadata = JSON.parse(readFileSync(file, "utf8"));
  const frame = spawnSync(process.execPath, ["scripts/dial-frame.ts", language, String(metadata.columns)], { env, encoding: "utf8" });
  if (frame.status !== 0 || sha256(frame.stdout) !== metadata.frameSha256) {
    console.log(`${language}: frame changed; regenerate the image first`);
    continue;
  }
  for (const path of Object.keys(metadata.inputs)) metadata.inputs[path] = sha256(readFileSync(path));
  writeFileSync(file, `${JSON.stringify(metadata, null, 2)}\n`);
  console.log(`${language}: frame unchanged; inputs refreshed`);
}
rmSync(scratch, { recursive: true, force: true });
JS
```

Rerun `node --test test/dial-example.test.ts` and review the JSON diff.
Unless an image was regenerated, only `inputs` values change.

## Orca group chat

[The source record](./group-chat.json) contains two separate Orca group conversations from 2026-12-29.
Each starts with an excerpt of the question. Scout (Noir Detective), Quill (Nature Narrator) and Ledger (House Cat) spoke in that order twice.
Scout and Ledger used `claude-opus-5-6`. Quill used `claude-fable-5-2`.
The experimental presets were written in English, including for the Korean exchange.
These replies illustrate the conversation and do not verify the bundled profiles or isolate the effect of tone.
Join each reply’s lines with one space to recover its original wording, including Ledger’s “인간”.

The short SVG shows the first round. Select it to read both rounds.
The README examples section links to this character conversation.
The Korean README uses the Korean recording. The other four use the English recording.
To reuse the illustrations on the site, copy both SVGs for each language from the same reviewed revision,
serve `<language>/group-chat.svg` as an image and link to `<language>/group-chat-full.svg`.
Keep the localized alt text and the source link with the image.

[The custom-tone source record](./group-chat-styles.json) contains four replies per language from the same date.
Scout used a capable assistant tone, Quill used a Markdown-heavy tone, and Ledger used a warm tone with emoji.
The bots used three custom presets.
Use `tonedial create` to make a custom tone.
Scout and Ledger used `claude-opus-5-6`, while Quill used `claude-fable-5-2`.
The full `group-chat-styles.svg` shows the four replies, including the Markdown table, emphasis and quote.
The record retains the original Markdown and emoji.
Emoji artwork depends on the viewer’s installed fonts.

```bash
for lang in en ko; do
  node scripts/group-chat-svg.ts "$lang" > "docs/media/readme/$lang/group-chat.svg"
  node scripts/group-chat-svg.ts "$lang" full > "docs/media/readme/$lang/group-chat-full.svg"
  node scripts/group-chat-svg.ts "$lang" styles > "docs/media/readme/$lang/group-chat-styles.svg"
done
node --test test/group-chat.test.ts
```

## Recorded conversations

The ten bundled-character samples come from two routes, and neither one stands in for the other.

| Presets | Route | Evidence |
|---|---|---|
| Royal Advisor, Ego Sword, Heavenly Demon, Right Hand | `tonedial test` handoff to the native interactive Codex client | The locale JSON's top-level metadata; opening reply and any approval turn are kept |
| Caring Brother, Bratty Kid, Eager Sycophant, Noir Detective, House Cat, Nature Narrator | One `claude -p` request with the compiled tone as an appended system prompt | Each reply's own `capture` object |

There is no product capture API or provider-UI imitation.
Each locale JSON owns all ten replies, complete compiler inputs and tone/reply hashes.
Each README features Royal Advisor and Ego Sword; `docs/EXAMPLES.md` and its four localized pages show all ten images with expandable verbatim text.

For the Claude Code replies, a locally built CLI wrote `TONE.md` in disposable state, then this command ran in an empty folder:

```bash
claude -p "<question>" --model claude-opus-5-6 --setting-sources "" --strict-mcp-config --tools "" \
  --append-system-prompt "$(cat TONE.md)" --no-session-persistence
```

The shell form and the recorded prompt both drop the final newline of `TONE.md`;
`toneSha256` covers the complete file and `systemPromptSha256` covers the bytes sent.
`stdoutSha256` covers the printed reply with its final newline, `responseSha256` the reply without it.
The command sets no effort, so none is recorded.
This route has no opening turn, interactive session, `tonedial test` launch or hook;
do not describe these replies as native interactive or hook-delivered.

```bash
node scripts/voice-svg.ts en > voice-examples.svg
node scripts/voice-svg.ts ko royal-advisor > voice-royal-advisor.svg
```

Choose any supported locale (`en`, `ko`, `ja`, `zh`, `es`) and recorded preset slug.
These SVGs render terminal-style transcripts, not screenshots of the native provider UI.
Commands/speaker markers are presentation labels, not extra recorded reply text.
The renderer picks the client, command and speaker label from each reply's `capture.delivery`.
Preserve each locale's actual date, product revision, model/client/effort, failed-request notes and unobserved evidence limits.
When only some replies are recorded again, put their new metadata in each reply's `capture` object.
Keep the original batch metadata for unchanged replies; single-reply images use the capture override.
Top-level capture fields, including delivery, model, client, date, controls, limits and manifest,
describe only the replies listed in `topLevelCapturePresets`; every other reply carries its own `capture` object.
Noir Detective, House Cat and Nature Narrator use the locale's own `displayName`; the other seven names stay in English.
Never polish replies, rerun a completed response for preferred wording or inherit another locale's capture evidence.
Keep provider journals/auth material private; samples prove neither hook activation nor scored adherence.
For native replies, the public JSON retains every assistant response before the fixed question and any explicit
intensity-approval turn, so their order can be audited without publishing the native journal.
The consumer test checks locale links, ten raw replies/hashes, each route's own evidence, captured inputs, page text, featured selection and deterministic SVGs.

`en/bot-replies.json` holds one first reply from each of three invented bots, recorded in new Claude Code conversations started in each bot's folder.
ToneDial's own project hook delivered the tone, and the hook output held that bot's tone only.
The landing page quotes the replies word for word, so replace the file only together with that page.

The three custom recipes below each README's opening gallery are recorded separately in `use-cases.json`.
Each locale owns its actual first completed replies to one shared question, full compiler inputs,
copyable CLI commands and native invocation metadata.
Keep each recipe title and description visible, with its complete command and recorded reply together
inside one collapsed details block so the README stays short to scan.
Run each recipe through the native interactive `tonedial test codex` client with `gpt-6.1-sol` and `high`.
Keep the opening prompt unchanged, wait for its response, then enter the question as a separate turn.
Use invocation-only model flags without saving personal defaults;
record the native session's observed model, reasoning effort and turn count.
Keep session journals private and publish only the selected verbatim response and relevant provenance.
Keep the commands and verbatim Markdown replies aligned with that locale's README.
The recorded artifacts and commands predate `address_frequency`.
Keep their inputs, artifact bytes, replies and hashes unchanged.
The consumer test checks the complete historical artifact outside the explicitly added address policy,
then exercises each command with disposable state and the new `auto` default.
Running a captured command now preserves the current frequency; use
`tonedial set address_frequency=auto` first when the contextual default is wanted.
Changed compiler bytes require fresh evidence; the old replies do not establish frequency behavior.
These dialogue-only examples neither edit a project nor establish hook activation or scored adherence;
preserve their recorded deviations as well as their replies.

## Default vs profile

The README comparison uses two fresh native Codex CLI sessions with the same fixed instruction,
`gpt-5.6-sol` and `high`: one control with no ToneDial manner supplied, and one launched through
`tonedial test codex --preset vibe-coder`.
It displays the instruction above the image, preserves the first completed reply from each condition
and counts every English response word with the consumer test's documented tokenizer.

```bash
node scripts/verbosity-svg.ts en > verbosity-comparison.svg
node scripts/verbosity-svg.ts ko > verbosity-comparison-ko.svg
```

The public JSON owns the instruction, raw opening and response text, hashes, model/client metadata,
profile source and the pre-registered direction of the comparison.
It also preserves the excluded control preflight whose underspecified instruction produced a nonexistent command;
no profile arm was run for that input.
Treat the recorded plans as style examples, not validated roadmap or command-reference guidance.
The complete profile changes more than verbosity, so describe the result as a default-vs-profile illustration,
not proof of an isolated `verbosity=1` effect.
One reply per condition does not establish repeatability, scored adherence or hook activation.
The native read-only request and unchanged disposable target do not prove OS-level filesystem isolation.
