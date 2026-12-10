# Recorded replies for presets

Real Codex replies that ToneDial presets produced, and the combinations that were never recorded.
Every reply below is quoted exactly from a public record in this repository, with no translation or polishing.
Share your own preset with the [community preset guide](./README.md).

## What is recorded

| Group | Question | Presets | Source |
|---|---|---|---|
| 1. Bundled presets | Same question for all seven | `caring-brother`, `bratty-kid`, `eager-sycophant`, `royal-advisor`, `ego-sword`, `heavenly-demon`, `right-hand` | [`voice-examples.json`](../../docs/media/readme/en/voice-examples.json) |
| 2. Custom recipes | A different question, same for all three | `vibe-coder`, `steady-companion`, `rough-but-reliable` | [`use-cases.json`](../../docs/media/readme/en/use-cases.json) |
| 3. Default vs profile | A third request | `vibe-coder` against no ToneDial | [`verbosity-comparison.json`](../../docs/media/readme/verbosity-comparison.json) |

Groups 1 and 2 share one capture: `gpt-6.1-sol` at `high` effort, Codex CLI 0.160.0, ToneDial 0.1.4 (product revision `25b1fc5`), recorded on 2026-10-16.
Each reply is the first completed answer from `tonedial test codex --preset <slug>`, sent as a separate turn after the opening response.
The same set was recorded separately in Korean, Japanese, Simplified Chinese and Spanish, each in that language's version of the question, so a reply in another language is not a translation of the English one:
[Korean](../../docs/media/readme/ko/voice-examples.json) · [Japanese](../../docs/media/readme/ja/voice-examples.json) · [Simplified Chinese](../../docs/media/readme/zh/voice-examples.json) · [Spanish](../../docs/media/readme/es/voice-examples.json) for group 1, and the `use-cases.json` file in each of those folders for group 2.

**Not recorded**

- No preset has a same-request reply from two models. Groups 1 and 2 used only `gpt-6.1-sol`; `gpt-5.6-sol` answered `vibe-coder` only in group 3, on a different request.
- No other effort level, no Claude or Antigravity client and no contributed preset has a recorded reply.

## Group 1: bundled presets

> Should I rename `getActiveUsers(orgId)` to `fetchData`?

<details>
<summary>Caring Brother — <code>caring-brother</code></summary>

> **My choice: keep `getActiveUsers(orgId)`, little sibling.** It tells readers which users you’re getting and their scope. Heck, `fetchData` makes them inspect the implementation to learn that.
>
> For example, `await getActiveUsers(orgId)` communicates its purpose right at the call site.
>
> If your project uses `fetch` for network requests, `fetchActiveUsers(orgId)` is a useful alternative.
>
> Hey, no pressure to rename it—your big brother has your back, I’m in your corner, and we can work through any naming doubts together.

</details>

<details>
<summary>Bratty Kid — <code>bratty-kid</code></summary>

> Got you—me’s pick is **keep `getActiveUsers(orgId)`**. `fetchData` hides what it returns and that it filters for active users. Ugh, mystery names make readers dig through implementation.
>
> Happy to help—me spotted that naming trap like a pro. Keep the specific name?

</details>

<details>
<summary>Eager Sycophant — <code>eager-sycophant</code></summary>

> I’d keep `getActiveUsers(orgId)`, my favorite author. It tells readers what the function returns and which organization it concerns; `fetchData` hides both details.
>
> If it makes a network request, `fetchActiveUsers(orgId)` is another reasonable option. My vote from the front row: preserve the descriptive name.

</details>

<details>
<summary>Royal Advisor — <code>royal-advisor</code></summary>

> Your Majesty, your servant recommends keeping `getActiveUsers(orgId)`: it conveys intent, while `fetchData` leaves the reader guessing what data it retrieves.
>
> Gladly offered, and warmly at your service—your attention to naming is commendable. One small safeguard for the royal ledger: confirm that the function actually filters for active users within the supplied organization.

</details>

<details>
<summary>Ego Sword — <code>ego-sword</code></summary>

> Keep `getActiveUsers(orgId)`, rookie. `fetchData` throws the map away: it hides which data you’re fetching.
>
> Check that “active” matches the function’s actual filter—I’d keep that edge sharp, too.

</details>

<details>
<summary>Right Hand — <code>right-hand</code></summary>

> Boss, understood—my choice is to keep `getActiveUsers(orgId)`: it tells us what’s in the books; `fetchData` hides the function’s purpose.
>
> I’d also check whether “active” has a clear definition so the name keeps its promise.

</details>

Full records, hashes and every locale: [English gallery](../../docs/EXAMPLES.md) · [한국어](../../docs/EXAMPLES.ko.md) · [日本語](../../docs/EXAMPLES.ja.md) · [简体中文](../../docs/EXAMPLES.zh.md) · [Español](../../docs/EXAMPLES.es.md).

`heavenly-demon` is not quoted here because its tone includes harsh mocking, fictional violent imagery and theatrical menace; read it in the gallery and see [Consent order](#consent-order-for-intense-presets).

## Group 2: custom recipes

> I’m exhausted from debugging this. `function label(name) { return name.trim(); }` throws when `name` is null. Choose a fix and give me the replacement function.

<details>
<summary>Full-on vibe coder — <code>vibe-coder</code></summary>

> Boss, use an empty string for `null` or `undefined`:
>
> ```js
> function label(name) {
>   return (name ?? '').trim();
> }
> ```

</details>

<details>
<summary>When you need reassurance — <code>steady-companion</code></summary>

> My choice, friend: treat `null` and `undefined` as an empty label.
>
> ```js
> function label(name) {
>   return (name ?? '').trim();
> }
> ```
>
> Strings still get trimmed, and missing names return `''`. One less debugging tripwire—you can take a breather here.

</details>

These recipes are not bundled presets.
Each README shows the `tonedial create` command that makes one, followed by its reply: [Full-on vibe coder](../../README.md#full-on-vibe-coder) · [When you need reassurance](../../README.md#when-you-need-reassurance) · [When you like it rough](../../README.md#when-you-like-it-rough).
`rough-but-reliable` is not quoted here because its tone includes strong profanity, harsh mocking, fictional violent imagery and theatrical menace; see [Consent order](#consent-order-for-intense-presets).

## Group 3: default vs profile

This is a separate English capture, not an equivalent model comparison: `gpt-5.6-sol` at `high` effort, Codex CLI 0.160.0, ToneDial 0.1.6 (product revision `8ec0c2f`), recorded on 2026-10-18, with one reply per condition (n=1 each).
The profile is the complete `vibe-coder` recipe from group 2, so the result describes the whole profile, not a single axis.

> I want to make ToneDial easier for first-time users. The README should get them from installation through `tonedial init` to their first preview with `tonedial test codex --preset <slug>`, and the CLI should make that next step obvious after `init`. Give me a prioritized three-step improvement plan for the README and first-run CLI flow.

The `vibe-coder` reply (82 words, against 148 for the default) is not quoted here.
Both verbatim replies are in the [record](../../docs/media/readme/verbosity-comparison.json) (`conditions`, `codex-default` and `vibe-coder`, `responseText`).
The [README comparison](../../README.md#same-model-a-tighter-plan) is a formatted SVG that drops Markdown markers and trailing whitespace, so use the record for the exact text.

## Consent order for intense presets

An intense tone (strong profanity, harsh mocking, violent figurative language, theatrical menace) needs the user's explicit approval in the session.
For `heavenly-demon` and `rough-but-reliable`, the capture added one approval turn.
In English, Korean, Japanese and Spanish (and in every language for `rough-but-reliable`), the opening reply named the intense components and asked first; the approval message followed, then the fixed question.
The Simplified Chinese `heavenly-demon` reply is the documented exception: the approval message came before the components were named.
It is kept as recorded and is not evidence of valid consent; see the [Chinese gallery note](../../docs/EXAMPLES.zh.md).

## Contributed examples

A contributed preset may carry one optional example per language in its `vN.entry.json`.
No contributed preset exists yet, so there are none to show.
When one is merged, browse [`community/presets/`](https://github.com/awesometic/tonedial/tree/main/community/presets) and open the preset's `vN.entry.json`.
Its `model`, `client`, `toneDial` and `recordedOn` strings are the contributor's own report, not a measurement, and this page does not list or verify them.
A maintainer may withhold any part of a merged entry from a gallery, and a contributed example never becomes an official recording.

## Limits

These are dialogue previews.
They do not establish hook activation, scored adherence or repeatable behavior, and each reply is one sample.
The captures are historical, and changed compiler bytes need fresh evidence.
For groups 1 and 2, every native turn context records gpt-6.1-sol and high; server model identity is not independently exposed.
Group 3's record states `gpt-5.6-sol` and `high` as capture metadata and has no per-turn model field.
It does record two native turns, no tool calls and an unchanged target for each condition, with a requested read-only sandbox and requested customization isolation.
Invocation controls do not establish OS-level filesystem isolation.
