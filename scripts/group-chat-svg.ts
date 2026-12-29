// Preserve the recorded line breaks without depending on local font metrics.
import chat from "../docs/media/readme/group-chat.json" with { type: "json" };
import stylesChat from "../docs/media/readme/group-chat-styles.json" with { type: "json" };
import { wrap } from "../src/ui/width.ts";

const bots = {
  scout: { name: "Scout", colour: "#f2b872", ko: "누아르 탐정", icon: '<rect width="56" height="56" rx="16" fill="#f2b872" fill-opacity=".16"/><g fill="#f2b872"><path d="M10 33c5 4 31 4 36 0-3-3-7-4-9-4l-3-12c-1-3-4-1-6-1s-5-2-6 1l-3 12c-2 0-6 1-9 4z"/><path d="M19 28h18" stroke="#171b20" stroke-width="3"/><circle cx="22" cy="41" r="2.5"/><circle cx="34" cy="41" r="2.5"/></g>' },
  quill: { name: "Quill", colour: "#8fd6a0", ko: "자연 다큐 해설자", icon: '<rect width="56" height="56" rx="16" fill="#8fd6a0" fill-opacity=".16"/><g fill="#8fd6a0"><path d="M14 42C10 22 24 12 44 12c1 20-9 32-26 28z"/><path d="M12 46C20 34 27 27 36 20" stroke="#171b20" stroke-width="2.5" fill="none"/></g>' },
  ledger: { name: "Ledger", colour: "#c3a6f5", ko: "집고양이", icon: '<rect width="56" height="56" rx="16" fill="#c3a6f5" fill-opacity=".16"/><g fill="#c3a6f5"><path d="M12 12l9 7h14l9-7v20c0 9-7 14-16 14s-16-5-16-14z"/><circle cx="22" cy="30" r="2.6" fill="#171b20"/><circle cx="34" cy="30" r="2.6" fill="#171b20"/><path d="M26 36l2 2 2-2M20 38l-9-1M36 38l9-1" stroke="#171b20" stroke-width="2" fill="none"/></g>' },
};

const [language, edition] = process.argv.slice(2);
if ((language !== "en" && language !== "ko") || (edition && edition !== "full" && edition !== "styles") || process.argv.length > 4) {
  throw new Error("Usage: node scripts/group-chat-svg.ts en|ko [full|styles]");
}
const ko = language === "ko";
const styles = edition === "styles";
const title = styles
  ? (ko ? "직접 만든 세 말투로 대화하는 Orca 봇" : "Three Orca bots use custom ToneDial presets")
  : (ko ? "금요일 오후 5시, 배포할까? Orca 봇 세 명의 대화" : "Ship at 5 PM on Friday? Three Orca bots discuss");
const { questionExcerpt, replies } = chat[language];
const escape = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const question = styles ? wrap(stylesChat[language].excerptOfQuestion, 56) : questionExcerpt;
const description = [styles ? stylesChat[language].excerptOfQuestion : questionExcerpt.join(" ")];
const body = [`<rect x="228" y="36" width="856" height="${question.length * 40 + 36}" rx="22" fill="#2b333c"/>`];
function line(x: number, y: number, text: string, attributes = "") {
  const spans = escape(text)
    .replace(/@(?:Scout|Quill|Ledger)/g, '<tspan fill="#66d9dc" font-weight="600">$&</tspan>')
    .replace(/\*\*([^*]+)\*\*/g, '<tspan font-weight="700">$1</tspan>')
    .replace(/\p{Emoji_Presentation}+/gu, '<tspan font-family="Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, emoji">$&</tspan>');
  body.push(`<text x="${x}" y="${y}"${attributes}>${spans}</text>`);
}
question.forEach((text, i) => line(256, 82 + i * 40, text));
let y = 116 + question.length * 40;
function speaker(name: string, role: string, colour: string, icon: string) {
  body.push(`<g transform="translate(36 ${y})">${icon}</g>`,
    `<text x="112" y="${y + 25}" font-weight="700">${name}<tspan dx="14" font-size="21" font-weight="600" fill="${colour}">${escape(role)}</tspan></text>`);
  y += 66;
}

const styleRoles = {
  scout: { ko: "유능한 비서", colour: "#8ab4f8", icon: '<path d="M31 8L14 31h12l-3 17 19-24H29z"/>' },
  quill: { ko: "마크다운 애호가", colour: "#8fd6a0", icon: '<rect x="11" y="14" width="34" height="28" rx="4"/><path d="M11 23h34M23 23v19M34 23v19" stroke="#171b20" stroke-width="2.5"/>' },
  ledger: { ko: "다정한 친구", colour: "#f7a8b8", icon: '<circle cx="28" cy="28" r="10"/><path d="M28 9v5M28 42v5M9 28h5M42 28h5M14.5 14.5l3.6 3.6M37.9 37.9l3.6 3.6M41.5 14.5l-3.6 3.6M18.1 37.9l-3.6 3.6" stroke="#f7a8b8" stroke-width="3.5" stroke-linecap="round"/>' },
};

// Render the fixed two-column table and Markdown blocks used in this recording.
function styleBlocks(text: string) {
  for (const block of text.split("\n\n")) {
    if (block.startsWith("## ")) {
      line(112, y, block.slice(3), ' font-size="32" font-weight="700"');
      y += 62;
    } else if (block.startsWith("|")) {
      const rows = block.split("\n").filter((_, i) => i !== 1)
        .map(row => row.slice(1, -1).split("|").map(cell => cell.trim()));
      const firstWidth = ko ? 146 : 172;
      const tableWidth = ko ? 244 : 600;
      const top = y - 18;
      const height = rows.length * 46;
      body.push(`<rect x="112" y="${top}" width="${tableWidth}" height="46" rx="8" fill="#262e36"/>`,
        `<rect x="112" y="${top}" width="${tableWidth}" height="${height}" rx="8" fill="none" stroke="#42515d"/>`,
        `<path d="M${112 + firstWidth} ${top}v${height}" stroke="#42515d"/>`);
      for (const [i, row] of rows.entries()) {
        if (i) body.push(`<path d="M112 ${top + i * 46}h${tableWidth}" stroke="#42515d"/>`);
        const font = i ? ' font-size="24"' : ' font-size="24" font-weight="700"';
        line(132, top + i * 46 + 31, row[0]!, font);
        line(132 + firstWidth, top + i * 46 + 31, row[1]!, font);
      }
      y = top + height + 44;
    } else {
      const quote = block.startsWith("> ");
      const bullet = block.startsWith("- ");
      const x = quote || bullet ? 136 : 112;
      const lines = wrap(quote || bullet ? block.slice(2) : block, 64);
      if (quote) body.push(`<rect x="112" y="${y - 26}" width="5" height="${lines.length * 40 - 4}" rx="2" fill="#8fd6a0"/>`);
      if (bullet) line(112, y, "•");
      for (const text of lines) {
        line(x, y, text, quote ? ' fill="#b8cbd4"' : "");
        y += 40;
      }
      y += 10;
    }
  }
}

if (styles) {
  for (const reply of stylesChat[language].replies) {
    const id = reply.bot as keyof typeof bots;
    const { name } = bots[id];
    const { ko: koreanRole, colour, icon } = styleRoles[id];
    const role = ko ? koreanRole : reply.tone;
    description.push(`${name} (${role}): ${reply.text}`);
    speaker(name, role, colour, `<rect width="56" height="56" rx="16" fill="${colour}" fill-opacity=".16"/><g fill="${colour}">${icon}</g>`);
    body.push(`<g data-reply="${id}">`);
    styleBlocks(reply.text);
    body.push("</g>");
    y += 12;
  }
} else {
  for (const reply of replies.slice(0, edition === "full" ? 6 : 3)) {
    const bot = bots[reply.bot as keyof typeof bots];
    const role = ko ? bot.ko : reply.character;
    description.push(`${bot.name} (${role}): ${reply.lines.join(" ")}`);
    speaker(bot.name, role, bot.colour, bot.icon);
    for (const text of reply.lines) {
      line(112, y, text);
      y += 40;
    }
    y += 22;
  }
}
const footer = ko ? "Orca 그룹 채팅의 실제 답변을 보기 좋게 다시 그렸어요" : "Real replies from an Orca group chat, redrawn for readability";
const round = ko ? " · 두 바퀴 중 첫 바퀴" : " · round 1 of 2";
const height = y + 62;
console.log(`<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="${height}" viewBox="0 0 1120 ${height}" role="img" aria-labelledby="title description">
<title id="title">${title}</title>
<desc id="description">${escape(description.join("\n\n"))}</desc>
<rect width="1120" height="${height}" rx="16" fill="#171b20"/>
<g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', Helvetica, Arial, sans-serif" font-size="26" fill="#edf3f6">
${body.join("\n")}
<path d="M36 ${y - 6}H1084" stroke="#34424d"/>
<text x="36" y="${y + 34}" fill="#b8cbd4" font-size="20">${footer}${edition ? "" : round}</text>
</g>
</svg>`);
