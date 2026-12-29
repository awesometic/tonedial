// Render recorded replies only; no provider, saved settings or font files are read.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cells, wrap } from "../src/ui/width.ts";
import { isLanguage, LANGUAGES, type Language } from "../src/core/i18n.ts";
import { wrapTranscript } from "./voice-wrap.ts";

const language = process.argv[2];
const selectedPreset = process.argv[3];
if (language === undefined || !isLanguage(language) || process.argv.length < 3 || process.argv.length > 4) throw new Error(`Usage: node scripts/voice-svg.ts [${LANGUAGES.join("|")}] [PRESET]`);
const labels: Record<Language, { title: string; footer: string }> = {
  en: { title: "Recorded Codex voice examples", footer: "Real replies · formatted transcript · one sample per preset" },
  ko: { title: "Codex의 실제 말투 응답", footer: "실제 응답 · 형식만 정리 · 프리셋당 1회" },
  ja: { title: "Codexの実際の口調例", footer: "実際の応答 · 原文の表示整形 · 各プリセット1件" },
  zh: { title: "Codex 实际语气示例", footer: "实际回复 · 仅整理显示格式 · 每个预设一例" },
  es: { title: "Ejemplos reales de tono de Codex", footer: "Respuestas reales · transcripción con formato · una muestra por preajuste" },
};
const copy = labels[language];
const data = JSON.parse(readFileSync(fileURLToPath(new URL(`../docs/media/readme/${language}/voice-examples.json`, import.meta.url)), "utf8"));
const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const text: string[] = [];
const line = (value: string, y: number, size = 24, colour = "#edf3f6", weight = 400, x = 36) =>
  text.push(`<text x="${x}" y="${y}" fill="${colour}" font-size="${size}" font-weight="${weight}" xml:space="preserve">${value}</text>`);
// Table cells sit at fixed columns, so a fallback glyph's width cannot shift the next cell.
const CELL = 14.5;
const COLUMNS = 68;
type Style = { bold: boolean; italic: boolean; code: boolean };
/** One row's inline Markdown as spans; `style` carries emphasis across wrapped rows. */
function spans(row: string, style: Style): string {
  return row.split(/(\*\*|\*|`)/u).map((part, index, parts) => {
    if (part === "**" && !style.code) { style.bold = !style.bold; return ""; }
    if (part === "*" && !style.code && (style.italic || /^\S/u.test(parts[index + 1] ?? ""))) { style.italic = !style.italic; return ""; }
    if (part === "`") { style.code = !style.code; return ""; }
    return `<tspan font-weight="${style.bold ? 700 : 400}"${style.italic ? ` font-style="italic"` : ""} fill="${style.code ? "#b8e5df" : "#edf3f6"}">${escape(part)}</tspan>`;
  }).join("");
}
const tableCells = (row: string) => row.trim().replace(/^\||\|$/gu, "").split("|").map(cell => cell.trim());
/** Shrink the widest columns until the table fits, never below a column's longest inline code. */
function columnWidths(table: string[][]): number[] {
  const shown = (value: string) => cells(value.replaceAll("**", "").replaceAll("`", ""));
  const columns = table[0]!.map((_, column) => table.map(row => row[column] ?? ""));
  const widths = columns.map(column => Math.max(1, ...column.map(shown)));
  const least = columns.map(column => Math.max(8, ...column.flatMap(cell => (cell.match(/`[^`]+`\S*/gu) ?? []).map(shown))));
  while (widths.reduce((sum, width) => sum + width + 2, -2) > COLUMNS) {
    const widest = widths.reduce((best, width, column) => width > least[column]! && (best < 0 || width > widths[best]!) ? column : best, -1);
    if (widest < 0) throw new Error("Table exceeds the transcript width.");
    widths[widest]!--;
  }
  return widths;
}
let y = 80;
const replies = (data.replies as { preset: string; displayName: string; text: string;
  capture?: { delivery: string; clientVersion: string; model: string; reasoningEffort?: string; recordedOn: string } }[])
  .filter(reply => selectedPreset === undefined ? data.featured.includes(reply.preset) : reply.preset === selectedPreset);
if (replies.length !== (selectedPreset === undefined ? 2 : 1)) throw new Error("Select one recorded preset, or omit PRESET for the two README roles");
const metadata = selectedPreset === undefined ? data : (replies[0]!.capture ?? data);
// Each delivery route names its own client and command; a print reply never claims the preview handoff.
const printed = metadata.delivery === "claude-print-append-system-prompt";
line(escape(printed ? `Claude Code ${metadata.clientVersion} · ${metadata.model}` : `Codex CLI · ${metadata.model} · ${metadata.reasoningEffort}`), 50, 24, "#66d9dc", 700);
for (const reply of replies) {
  text.push(`<path d="M36 ${y}H1084" stroke="#34424d"/>`);
  y += 46;
  line(escape(reply.displayName), y, 28, "#66d9dc", 700);
  y += 34;
  line(escape(printed ? `$ claude -p --append-system-prompt "$(cat TONE.md)"   # ${reply.preset}` : `$ tonedial test codex --preset ${reply.preset}`), y, 20, "#b8cbd4");
  y += 42;
  for (const row of wrap(`> ${data.question}`, 68)) {
    line(escape(row), y, 23, "#b8e5df");
    y += 32;
  }
  y += 8;
  line(printed ? "claude" : "codex", y, 20, "#b8cbd4");
  y += 34;
  const style: Style = { bold: false, italic: false, code: false };
  // Keep the native text in the accessible transcript; only inline presentation changes.
  // shortcut: emphasis, code, headings, simple lists and tables only; extend for richer recorded Markdown.
  let fenced = false;
  const source = reply.text.split("\n");
  for (let index = 0; index < source.length; index++) {
    const current = source[index]!;
    if (/^```\w*\s*$/u.test(current)) { fenced = !fenced; continue; }
    if (!fenced && current.startsWith("|") && /^\|[\s:|-]+\|\s*$/u.test(source[index + 1] ?? "")) {
      const table = [tableCells(current).map(cell => cell && `**${cell.replaceAll("**", "")}**`)];
      for (index += 2; source[index]?.startsWith("|"); index++) table.push(tableCells(source[index]!));
      index--;
      const widths = columnWidths(table);
      for (const row of table) {
        let height = 1, x = 36;
        for (const [column, width] of widths.entries()) {
          const cellStyle: Style = { bold: false, italic: false, code: false };
          const wrapped = wrapTranscript(row[column] ?? "", width, language, printed);
          for (const [offset, part] of wrapped.entries()) if (part) line(spans(part, cellStyle), y + offset * 32, undefined, undefined, undefined, x);
          height = Math.max(height, wrapped.length);
          x += (width + 2) * CELL;
        }
        y += height * 32;
        text.push(`<path d="M36 ${y - 22}H1084" stroke="#34424d"/>`);
        y += 8;
      }
      continue;
    }
    const heading = fenced ? null : /^#{1,6} (.+)$/u.exec(current);
    const body = heading ? `**${heading[1]!.replaceAll("**", "")}**` : current;
    const marker = fenced ? "" : /^ *(?:[-*] |\d+\. |> )/u.exec(body)?.[0] ?? "";
    const rows = (fenced ? wrap : (value: string, budget: number) => wrapTranscript(value, budget, language, printed))(body.slice(marker.length), COLUMNS - cells(marker));
    for (const [offset, row] of rows.entries()) {
      const shown = (offset === 0 ? marker : " ".repeat(cells(marker))) + row;
      line(fenced ? `<tspan fill="#b8e5df">${escape(shown)}</tspan>` : spans(shown, style), y);
      y += 32;
    }
  }
  y += 24;
}
line(escape(`${copy.footer} · ${metadata.recordedOn}`), y + 12, 20, "#b8cbd4");
const raw = replies.map((reply: { displayName: string; text: string }) => `${reply.displayName}\n${reply.text}`).join("\n\n");
process.stdout.write(`<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="${y + 48}" viewBox="0 0 1120 ${y + 48}" role="img" aria-labelledby="title description">
<title id="title">${escape(printed ? copy.title.replace("Codex", "Claude") : copy.title)}</title>
<desc id="description">${escape(data.question + "\n\n" + raw)}</desc>
<rect width="1120" height="${y + 48}" rx="16" fill="#171b20"/>
<g font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace, system-ui">${text.join("\n")}</g>
</svg>\n`);
