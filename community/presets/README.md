# Community presets

Share a preset you made through an ordinary pull request.
A community preset is data only: it is not a bundled preset and changes no CLI behavior.
Bundled preset proposals still follow [CONTRIBUTING](../../CONTRIBUTING.md#presets-and-copy).
See the [recorded replies](./EXAMPLES.md) for what presets have produced and which combinations are not recorded.

## What a submission adds

One preset per pull request, as two sibling files:

```text
community/presets/<slug>/
  v1.json          raw output of `tonedial export <slug>`
  v1.entry.json    purpose, license and optional examples
```

- `<slug>` is the `slug` inside the preset: up to 32 lowercase ASCII letters and digits, with single hyphens between them.
  Bundled and retired preset slugs are taken, and maintainers may ask for another slug.
- `N` in `vN.json` and `vN.entry.json` is a positive integer, and the entry's `version` repeats it.
  Merged pairs never change; a new version is a new pair.

## 1. Build the preset in a private state

Build the shared preset from scratch in a new temporary ToneDial state.
`TONEDIAL_HOME` and `TONEDIAL_AGENT_HOME` point every command at that directory,
so your own settings, presets and connections are neither read nor changed.
Replace the name, slug, axes and role with your own, and keep the assignments that leave the other fields empty:

```bash
work="$(mktemp -d)"
(
  set -eu
  test -d "$work"
  export TONEDIAL_HOME="$work/state" TONEDIAL_AGENT_HOME="$work/agents"
  cd "$work"
  tonedial init --tools none --global --lang en --auto >/dev/null
  tonedial reset >/dev/null
  tonedial create "Calm Reviewer" --slug calm-reviewer verbosity=2 critique=4 \
    persona.agent="A patient code reviewer who explains one issue at a time" \
    persona.user= persona.self_ref= persona.user_ref= persona.note= persona.age= persona.gender= \
    safeword= speech_level=auto address_frequency=auto --auto >/dev/null
  tonedial export calm-reviewer > export.tmp
  mv export.tmp preset.json
  cat preset.json
)
```

`reset` starts from the default axes, and `create` records only the values you pass.
A failed command stops the block before `preset.json` exists; correct the input and run the whole block again.
The block uses the default `export` output; `export --json` wraps the preset in a command envelope, which is not accepted here.

The raw file uses preset schema 2: `slug`, `displayName`, the axes the preset sets in `values`,
and `settings` with `persona`, `safeword`, `speech_level` and `address_frequency`.
It records no language and no ToneDial version; `schema` is the preset format.
`displayName` is the preset's public name: up to 120 code points, without leading or trailing spaces or control or format characters.

## 2. Add it as a new edition

Read the printed file and [check every field](#4-check-every-field) first.
Then, from the root of your clone and in the same shell:

```bash
(
  set -euC
  dest=community/presets/calm-reviewer
  test -s "$work/preset.json"
  mkdir -p "$dest"
  cat "$work/preset.json" > "$dest/v1.json"
)
```

`set -C` refuses to overwrite an existing file, so the block fails instead of replacing an edition.
For a later version, run step 1 again with the same slug and the new settings, write `v2.json` here and add a matching `v2.entry.json`.

## 3. Write the entry

A minimal `v1.entry.json`:

```json
{
  "slug": "calm-reviewer",
  "version": 1,
  "purpose": "Reviews code calmly and explains one issue at a time.",
  "license": "MIT"
}
```

| Field | Rule |
|---|---|
| `slug` | Same as the folder and the preset |
| `version` | `N` from both filenames |
| `purpose` | One English line on when to use the preset, up to 400 code points |
| `license` | `"MIT"`, the repository license; you confirm you may share every included field under it |
| `examples` | Optional; see below |

`examples` holds at most one question and reply for each response language: `en`, `ko`, `ja`, `zh` or `es`.
Each item needs `requestLanguage` and `responseLanguage` with the same code, `question` (up to 4,000 code points) and `reply` (up to 8,000).
Write the question yourself, then copy the reply exactly as the agent gave it with this preset; do not translate or edit it.
Optional `model`, `client`, `toneDial` and `recordedOn` strings, up to 80 code points each, say what you used; use `null` or omit them when unknown.
They are your report, not a measurement or score.

Use UTF-8 JSON with only these keys, each once, and no hidden control characters.
Line breaks and tabs are kept in `question` and `reply`; other fields are single lines.
The entry is at most 256 KiB (262,144 bytes).

## 4. Check every field

A pull request is public as soon as you open it, and a later gallery decision cannot undo that.
Read both files in full before you open it.
To change a preset field, run step 1 again with corrected input, so the file stays raw CLI output.

- `persona.user` is `null`: it would describe you, not the preset.
- `persona.note`, `persona.address`, `persona.age` and `persona.gender` are `null`,
  or were written on purpose for anyone who uses this preset.
- `persona.agent` and `displayName` describe the role for a general audience,
  without names, contact details, workplaces or other private facts.
- `safeword` is `null` or a phrase you intend to publish.
- Neither file contains credentials, local paths, saved configuration, provider history or private code, logs or messages.
- Text copied from a web page, a published work or another person appears only with permission to republish it under MIT.
  Describe a real person's style rather than impersonating them.
- Leave out an example if its question or reply contains private or third-party information, needs redaction,
  or cannot be republished under MIT with your GitHub login as attribution.

A preset records requested settings only.
Intense tone still needs explicit approval in each session, and no preset grants it.
[SECURITY.md](../../SECURITY.md) still governs security reports and private material.

For a gallery listing, keep `persona.note` within 4,096 code points, each address term within 200 and `safeword` within 1,024.
The CLI already limits `persona.user` and `persona.agent` to 200 each, and the preset file is at most 64 KiB (65,536 bytes).

## 5. Open the pull request

Fill in the [pull request template](../../.github/PULL_REQUEST_TEMPLATE.md).
For these data files the runtime suite does not apply; say which checks you ran.
Your GitHub login on the pull request is the attribution; the files need no other author field.

## After merge

Merging stores the files in this repository.
It does not add the preset to the bundled set, the CLI, a release or official measurements.
A maintainer may separately review a merged pair for a gallery entry, checking its role text, name, permissions and examples.
That review can withhold any part, and nothing is listed automatically.

### Install a merged preset

Each edition is fixed by the commit that merged it.
On GitHub, open that commit, then the `vN.json` file, and copy its **Raw** link.
The link names the full 40-character commit, not `main`:

```text
https://raw.githubusercontent.com/awesometic/tonedial/<full-commit-sha>/community/presets/<slug>/vN.json
```

`import` saves the preset under the `slug` inside the file and replaces any custom preset with that slug.
Before importing, open the Raw link, read its `slug` field and look for it in `tonedial list`.
If that slug is already listed, skip the import.
Otherwise run `tonedial import` with the commit-pinned link in quotes.
A successful import reports the slug it saved and does not apply the preset; inspect it with `tonedial show` and that slug.
Using it is a separate, optional step: `tonedial use` with the same slug.
