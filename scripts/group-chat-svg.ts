// Preserve the recorded line breaks without depending on local font metrics.
import chat from "../docs/media/readme/group-chat.json" with { type: "json" };

const bots = {
  scout: { name: "Scout", colour: "#f2b872", ko: "누아르 탐정", icon: '<rect width="56" height="56" rx="16" fill="#f2b872" fill-opacity=".16"/><g fill="#f2b872"><path d="M10 33c5 4 31 4 36 0-3-3-7-4-9-4l-3-12c-1-3-4-1-6-1s-5-2-6 1l-3 12c-2 0-6 1-9 4z"/><path d="M19 28h18" stroke="#171b20" stroke-width="3"/><circle cx="22" cy="41" r="2.5"/><circle cx="34" cy="41" r="2.5"/></g>' },
  quill: { name: "Quill", colour: "#8fd6a0", ko: "자연 다큐 해설자", icon: '<rect width="56" height="56" rx="16" fill="#8fd6a0" fill-opacity=".16"/><g fill="#8fd6a0"><path d="M14 42C10 22 24 12 44 12c1 20-9 32-26 28z"/><path d="M12 46C20 34 27 27 36 20" stroke="#171b20" stroke-width="2.5" fill="none"/></g>' },
  ledger: { name: "Ledger", colour: "#c3a6f5", ko: "집고양이", icon: '<rect width="56" height="56" rx="16" fill="#c3a6f5" fill-opacity=".16"/><g fill="#c3a6f5"><path d="M12 12l9 7h14l9-7v20c0 9-7 14-16 14s-16-5-16-14z"/><circle cx="22" cy="30" r="2.6" fill="#171b20"/><circle cx="34" cy="30" r="2.6" fill="#171b20"/><path d="M26 36l2 2 2-2M20 38l-9-1M36 38l9-1" stroke="#171b20" stroke-width="2" fill="none"/></g>' },
};

const [language, edition] = process.argv.slice(2);
if ((language !== "en" && language !== "ko") || (edition && edition !== "full") || process.argv.length > 4) {
  throw new Error("Usage: node scripts/group-chat-svg.ts en|ko [full]");
}
const ko = language === "ko";
const title = ko ? "금요일 오후 5시, 배포할까? Orca 봇 세 명의 대화" : "Ship at 5 PM on Friday? Three Orca bots discuss";
const { questionExcerpt, replies } = chat[language];
const escape = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const description = [questionExcerpt.join(" ")];
const body = ['<rect x="228" y="36" width="856" height="116" rx="22" fill="#2b333c"/>'];
function line(x: number, y: number, text: string) {
  const spans = escape(text).replace(/@(?:Scout|Quill|Ledger)/g, '<tspan fill="#66d9dc" font-weight="600">$&</tspan>');
  body.push(`<text x="${x}" y="${y}">${spans}</text>`);
}
questionExcerpt.forEach((text, i) => line(256, 82 + i * 40, text));
let y = 196;
for (const reply of replies.slice(0, edition ? 6 : 3)) {
  const bot = bots[reply.bot as keyof typeof bots];
  const role = ko ? bot.ko : reply.character;
  description.push(`${bot.name} (${role}): ${reply.lines.join(" ")}`);
  body.push(`<g transform="translate(36 ${y})">${bot.icon}</g>`,
    `<text x="112" y="${y + 25}" font-weight="700">${bot.name}<tspan dx="14" font-size="21" font-weight="600" fill="${bot.colour}">${escape(role)}</tspan></text>`);
  y += 66;
  for (const text of reply.lines) {
    line(112, y, text);
    y += 40;
  }
  y += 22;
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
