/**
 * 스레드 글에 붙일 카드 1장 — 1080×1350 PNG. (2026-12-12, 사용자 허용)
 *
 *   node social/render-card.mjs <spec.json> [<spec.json> …]
 *
 * spec: { "no": "133", "label": "경북 · 다자녀 가구", "title": "다자녀 이사비 지원",
 *         "big": "최대 40만원", "rows": [["마감", "12월 14일"], ["대상", "…"], ["신청", "정부24 온라인"]],
 *         "source": "출처 정부24 보조금24 (2026.12.08 수정)",
 *         "kicker": "마감 임박", "date": "2026년 12월 13일 일요일", "time": "오후 12:00", "button": "경북 지원 더 보기" }
 * 모양은 메신저 채널에 알림이 온 것 같은 채팅창이다. 보낸 이는 JU포켓으로 고정한다.
 * 목록형은 rows 대신 "list": ["안성 청년 중개수수료·이사비 — 최대 50만원", …] (7줄까지).
 *
 * 결과는 public/social/<no>.png. 배포돼야 메타 서버가 가져갈 수 있다 — 큐 파일에는
 * `images:` 아래 `  - /social/<no>.png` 로 적는다.
 *
 * 카드의 글자는 글 본문과 같은 사실만 담는다(원문 대조를 거친 것). 남의 사진·캡처·로고를 넣지 않는다.
 * 브라우저 없이 SVG 를 sharp 로 굽는다(render-og.mjs 와 같은 방식). 글꼴은 이 PC 의 맑은 고딕.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "public", "social");
const W = 1080, H = 1350, PAD = 84;
const FONT = "Malgun Gothic, Apple SD Gothic Neo, Noto Sans KR, sans-serif";
const C = { bg: "#f5f7fb", ink: "#111827", sub: "#4b5563", mark: "#2563eb", line: "#dbe2ee", card: "#ffffff" };

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export function widthOf(text, size) {
  let w = 0;
  for (const ch of String(text)) {
    if (ch === " ") w += size * 0.3;
    else if (/[ㄱ-힝가-힣]/.test(ch)) w += size;
    else w += size * 0.58;
  }
  return w;
}
export function wrap(text, size, maxWidth) {
  const lines = [];
  let cur = "";
  for (const word of String(text).split(" ")) {
    const next = cur ? `${cur} ${word}` : word;
    if (widthOf(next, size) > maxWidth && cur) { lines.push(cur); cur = word; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}
const fit = (text, size, maxWidth, min) => { let s = size; while (s > min && widthOf(text, s) > maxWidth) s -= 2; return s; };
const T = (x, y, size, weight, fill, text, extra = "") =>
  `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}" ${extra}>${esc(text)}</text>`;

/**
 * 메신저 채널에 혜택 알림이 온 것 같은 채팅창 모양(2026-12-12 사용자 요청).
 * 특정 메신저의 로고·화면을 베끼지 않는다. 보낸 이는 항상 JU포켓이고, 기관이 보낸 알림처럼 꾸미지 않는다.
 * 아래쪽에 "JU포켓이 만든 안내 이미지"라고 밝힌다.
 */
export function chatSvg(spec) {
  const BX = 168, BW = W - BX - 64, IP = 44, inner = BW - IP * 2;
  const el = [];
  let y = 0; // 말풍선 안쪽 기준
  const kicker = spec.kicker ?? "지원 알림";
  // 말풍선 머리띠
  const headH = 92;
  y = headH + 74;
  el.push(T(IP, y - 8, 30, 600, C.sub, spec.label));
  y += 62;
  const tSize = spec.title.length > 13 ? 52 : 60;
  for (const l of wrap(spec.title, tSize, inner)) { el.push(T(IP, y, tSize, 800, C.ink, l, 'letter-spacing="-1.2"')); y += tSize * 1.3; }
  if (spec.big) {
    const bSize = fit(spec.big, 112, inner, 72);
    y += bSize * 0.72;
    el.push(T(IP, y, bSize, 800, C.mark, spec.big, 'letter-spacing="-3"'));
    y += 58;
  }
  if (Array.isArray(spec.list)) {
    const size = spec.list.length > 5 ? 32 : 35;
    y += 6;
    spec.list.forEach((item, i) => {
      const [name, val] = String(item).split(/\s+—\s+/);
      el.push(`<line x1="${IP}" y1="${y - 6}" x2="${BW - IP}" y2="${y - 6}" stroke="${C.line}" stroke-width="2"/>`);
      el.push(`<circle cx="${IP + 22}" cy="${y + 44}" r="22" fill="${C.mark}"/>`);
      el.push(T(IP + 22, y + 55, 26, 800, "#ffffff", String(i + 1), 'text-anchor="middle"'));
      const vSize = size - 2, vW = val ? widthOf(val, vSize) + 18 : 0;
      const lines = wrap(name, size, inner - 64 - vW);
      lines.forEach((l, k) => el.push(T(IP + 64, y + 55 + k * size * 1.3, size, 700, C.ink, l)));
      if (val) el.push(T(BW - IP, y + 55, vSize, 800, C.mark, val, 'text-anchor="end"'));
      const h = 55 + (lines.length - 1) * size * 1.3;
      y += h + 34;
    });
  } else {
    for (const [k, v] of spec.rows ?? []) {
      const lines = wrap(v, 36, inner - 132);
      el.push(`<line x1="${IP}" y1="${y - 6}" x2="${BW - IP}" y2="${y - 6}" stroke="${C.line}" stroke-width="2"/>`);
      el.push(T(IP, y + 50, 30, 700, C.sub, k));
      lines.forEach((l, i) => el.push(T(IP + 132, y + 50 + i * 48, 36, 700, C.ink, l)));
      y += lines.length * 48 + 40;
    }
  }
  // 단추 모양(누를 수 있는 것은 아니다 — 알림 카드의 생김새)
  y += 22;
  el.push(`<rect x="${IP}" y="${y}" width="${inner}" height="84" rx="14" fill="#eef3fd" stroke="#c9d8f7"/>`);
  el.push(T(BW / 2, y + 54, 32, 700, C.mark, spec.button ?? "내 지역 지원 더 보기", 'text-anchor="middle"'));
  y += 84 + IP;
  const BH = y, BY = 276;
  if (BY + BH > H - 160) throw new Error(`카드가 넘칩니다(${Math.round(BY + BH)} > ${H - 160}). 줄을 줄이세요: ${spec.no}`);
  const time = spec.time ?? "오후 12:00";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><filter id="sh" x="-5%" y="-5%" width="110%" height="112%"><feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#1f2a44" flood-opacity="0.12"/></filter></defs>
  <rect width="${W}" height="${H}" fill="#e3e9f2"/>
  <rect width="${W}" height="132" fill="#ffffff"/>
  <path d="M70 46 L48 68 L70 90" fill="none" stroke="${C.ink}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  ${T(110, 80, 38, 800, C.ink, spec.channel ?? "JU포켓 지원 알림")}
  <circle cx="${W - 150}" cy="66" r="5" fill="${C.sub}"/><circle cx="${W - 128}" cy="66" r="5" fill="${C.sub}"/><circle cx="${W - 106}" cy="66" r="5" fill="${C.sub}"/>
  <rect x="${W / 2 - 190}" y="160" width="380" height="50" rx="25" fill="#cfd8e6"/>
  ${T(W / 2, 195, 26, 600, "#3f4b5f", spec.date ?? "", 'text-anchor="middle"')}
  <circle cx="92" cy="${BY + 12}" r="48" fill="${C.mark}"/>
  ${T(92, BY + 30, 50, 800, "#ffffff", "₩", 'text-anchor="middle"')}
  ${T(BX, BY - 24, 28, 700, "#3f4b5f", "JU포켓")}
  <g transform="translate(${BX}, ${BY})" filter="url(#sh)">
    <rect width="${BW}" height="${BH}" rx="28" fill="#ffffff"/>
    <path d="M0 ${headH} V28 a28 28 0 0 1 28 -28 H${BW - 28} a28 28 0 0 1 28 28 V${headH} Z" fill="${C.mark}"/>
    ${T(IP, 60, 34, 800, "#ffffff", kicker)}
    ${el.join("\n    ")}
  </g>
  ${T(BX + BW, BY + BH + 44, 24, 500, "#5b6679", time, 'text-anchor="end"')}
  ${spec.source ? T(W / 2, H - 92, 24, 500, "#5b6679", spec.source, 'text-anchor="middle"') : ""}
  ${T(W / 2, H - 52, 24, 600, "#3f4b5f", spec.foot ?? "JU포켓이 만든 안내 이미지입니다 · 신청 전 공고 원문을 확인하세요", 'text-anchor="middle"')}
</svg>`;
}

const FOOT = "JU포켓이 만든 안내 이미지입니다 · 신청 전 공고 원문을 확인하세요";
const appIcon = (x, y, r) =>
  `<rect x="${x}" y="${y}" width="${r * 2}" height="${r * 2}" rx="${r * 0.46}" fill="${C.mark}"/>` +
  T(x + r, y + r * 1.36, r * 1.05, 800, "#ffffff", "₩", 'text-anchor="middle"');

/**
 * 잠금화면에 알림이 쌓여 있는 모양. spec.notifs: [{ title, body, when }] 2~4개. 맨 위가 주인공이다.
 * 시계는 spec.clock("12:00"), 날짜는 spec.date. 알림을 보낸 앱은 항상 JU포켓이다.
 */
export function lockSvg(spec) {
  const X = 60, BW = W - X * 2, IP = 36, inner = BW - IP * 2 - 96;
  const el = [];
  let y = 450;
  (spec.notifs ?? []).forEach((n, i) => {
    const main = i === 0;
    const tS = main ? 40 : 34, bS = main ? 36 : 30;
    const tl = wrap(n.title, tS, inner), bl = wrap(n.body ?? "", bS, inner);
    const h = 64 + tl.length * tS * 1.3 + bl.length * bS * 1.36 + 34;
    el.push(`<rect x="${X}" y="${y}" width="${BW}" height="${h}" rx="34" fill="#ffffff" fill-opacity="${main ? 0.96 : 0.82}"/>`);
    el.push(appIcon(X + IP, y + 34, 34));
    el.push(T(X + IP + 92, y + 58, 26, 700, "#475569", spec.channel ?? "JU포켓 지원 알림"));
    el.push(T(X + BW - IP, y + 58, 26, 500, "#64748b", n.when ?? "지금", 'text-anchor="end"'));
    let ty = y + 64 + tS * 1.12;
    tl.forEach((l) => { el.push(T(X + IP + 92, ty, tS, 800, C.ink, l, 'letter-spacing="-0.8"')); ty += tS * 1.3; });
    bl.forEach((l) => { el.push(T(X + IP + 92, ty + 2, bS, main ? 700 : 500, main ? C.mark : "#334155", l)); ty += bS * 1.36; });
    y += h + 20;
  });
  if (y > H - 150) throw new Error(`카드가 넘칩니다(${Math.round(y)} > ${H - 150}). 알림을 줄이세요: ${spec.no}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1e2a5a"/><stop offset="0.55" stop-color="#27468f"/><stop offset="1" stop-color="#4f7fd6"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <circle cx="900" cy="190" r="260" fill="#ffffff" fill-opacity="0.05"/><circle cx="140" cy="1180" r="320" fill="#ffffff" fill-opacity="0.05"/>
  ${T(W / 2, 140, 40, 600, "#e2e8f0", spec.date ?? "", 'text-anchor="middle"')}
  ${T(W / 2, 345, 200, 700, "#ffffff", spec.clock ?? "12:00", 'text-anchor="middle" letter-spacing="-6"')}
  ${el.join("\n  ")}
  ${spec.source ? T(W / 2, H - 92, 24, 500, "#cbd5e1", spec.source, 'text-anchor="middle"') : ""}
  ${T(W / 2, H - 52, 24, 600, "#e2e8f0", spec.foot ?? FOOT, 'text-anchor="middle"')}
</svg>`;
}

/**
 * 달력 앱의 일정 알림 모양. spec.today·spec.deadline 은 "2026-12-13" 꼴. 그 주 일곱 칸을 그리고
 * 마감일에 동그라미를 친다. 아래에 일정 카드(제목·금액·rows)와 "하루 전 알림" 줄.
 */
export function calendarSvg(spec) {
  const day = (s) => { const [a, b, c] = s.split("-").map(Number); return new Date(Date.UTC(a, b - 1, c)); };
  const today = day(spec.today), dead = day(spec.deadline);
  const gap = Math.round((dead - today) / 86400000);
  const start = new Date(today); start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  if (dead - start > 6 * 86400000) start.setTime(dead.getTime() - 6 * 86400000);
  const names = ["일", "월", "화", "수", "목", "금", "토"];
  const el = [];
  const cw = (W - 96) / 7;
  for (let i = 0; i < 7; i++) {
    const d = new Date(start); d.setUTCDate(d.getUTCDate() + i);
    const cx = 48 + cw * i + cw / 2, isT = +d === +today, isD = +d === +dead;
    el.push(T(cx, 250, 28, 600, d.getUTCDay() === 0 ? "#dc2626" : "#64748b", names[d.getUTCDay()], 'text-anchor="middle"'));
    if (isD) el.push(`<circle cx="${cx}" cy="322" r="46" fill="#dc2626"/>`);
    else if (isT) el.push(`<circle cx="${cx}" cy="322" r="46" fill="none" stroke="${C.mark}" stroke-width="4"/>`);
    el.push(T(cx, 338, 44, isD || isT ? 800 : 600, isD ? "#ffffff" : isT ? C.mark : C.ink, String(d.getUTCDate()), 'text-anchor="middle"'));
    if (isT) el.push(T(cx, 404, 24, 700, C.mark, "오늘", 'text-anchor="middle"'));
    if (isD) el.push(T(cx, 404, 24, 800, "#dc2626", "마감", 'text-anchor="middle"'));
  }
  const X = 60, BW = W - X * 2, IP = 48, inner = BW - IP * 2 - 26;
  const c = [];
  let y = 104;
  const dLabel = `${dead.getUTCMonth() + 1}월 ${dead.getUTCDate()}일 ${names[dead.getUTCDay()]}요일`;
  c.push(T(IP + 26, 60, 30, 700, "#dc2626", `${gap === 0 ? "오늘" : gap === 1 ? "내일" : gap + "일 뒤"} · ${dLabel} · 종일`));
  const tS = spec.title.length > 13 ? 50 : 58;
  y += tS * 0.6;
  for (const l of wrap(spec.title, tS, inner)) { c.push(T(IP + 26, y, tS, 800, C.ink, l, 'letter-spacing="-1.2"')); y += tS * 1.3; }
  if (spec.big) { const bS = fit(spec.big, 96, inner, 64); y += bS * 0.7; c.push(T(IP + 26, y, bS, 800, C.mark, spec.big, 'letter-spacing="-2.5"')); y += 50; }
  for (const [k, v] of spec.rows ?? []) {
    const lines = wrap(v, 34, inner - 124);
    c.push(`<line x1="${IP + 26}" y1="${y - 4}" x2="${BW - IP}" y2="${y - 4}" stroke="${C.line}" stroke-width="2"/>`);
    c.push(T(IP + 26, y + 48, 28, 700, C.sub, k));
    lines.forEach((l, i) => c.push(T(IP + 150, y + 48 + i * 46, 34, 700, C.ink, l)));
    y += lines.length * 46 + 36;
  }
  y += 18;
  c.push(`<rect x="${IP + 26}" y="${y}" width="${inner}" height="72" rx="36" fill="#fef2f2"/>`);
  c.push(`<path d="M${IP + 62} ${y + 24} a12 12 0 0 1 24 0 v10 l6 10 h-36 l6 -10 z" fill="#dc2626"/><circle cx="${IP + 74}" cy="${y + 50}" r="4" fill="#dc2626"/>`);
  c.push(T(IP + 108, y + 47, 28, 700, "#b91c1c", spec.remind ?? "알림 · 하루 전 오후 12:00"));
  y += 72 + IP;
  const BY = 470, BH = y;
  if (BY + BH > H - 150) throw new Error(`카드가 넘칩니다(${Math.round(BY + BH)} > ${H - 150}). 줄을 줄이세요: ${spec.no}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><filter id="sh" x="-5%" y="-5%" width="110%" height="112%"><feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#1f2a44" flood-opacity="0.12"/></filter></defs>
  <rect width="${W}" height="${H}" fill="#f1f4f9"/>
  <rect width="${W}" height="440" fill="#ffffff"/>
  ${T(60, 130, 64, 800, C.ink, `${dead.getUTCFullYear()}년 ${dead.getUTCMonth() + 1}월`, 'letter-spacing="-1.5"')}
  ${T(W - 60, 126, 30, 700, C.mark, "JU포켓 지원 달력", 'text-anchor="end"')}
  ${el.join("\n  ")}
  <g transform="translate(${X}, ${BY})" filter="url(#sh)">
    <rect width="${BW}" height="${BH}" rx="28" fill="#ffffff"/>
    <rect x="${IP - 6}" y="34" width="10" height="${BH - 68}" rx="5" fill="#dc2626"/>
    ${c.join("\n    ")}
  </g>
  ${spec.source ? T(W / 2, H - 92, 24, 500, "#5b6679", spec.source, 'text-anchor="middle"') : ""}
  ${T(W / 2, H - 52, 24, 600, "#3f4b5f", FOOT, 'text-anchor="middle"')}
</svg>`;
}

/** spec.style: "chat"(기본) · "lock" · "calendar" */
export function cardSvg(spec) {
  return spec.style === "lock" ? lockSvg(spec) : spec.style === "calendar" ? calendarSvg(spec) : chatSvg(spec);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const files = process.argv.slice(2);
  if (files.length === 0) { console.error("사용법: node social/render-card.mjs <spec.json> …"); process.exit(1); }
  mkdirSync(OUT, { recursive: true });
  for (const f of files) {
    const spec = JSON.parse(readFileSync(f, "utf8"));
    if (!/^\d{3}[a-z]?$/.test(String(spec.no)) || (spec.style !== "lock" && !spec.title)) { console.error(`✖ ${f}: no(세 자리, 시안은 뒤에 소문자 하나)·title 이 필요합니다`); process.exit(1); }
    const file = join(OUT, `${spec.no}.png`);
    await sharp(Buffer.from(cardSvg(spec))).png({ compressionLevel: 9 }).toFile(file);
    console.log(`✓ public/social/${spec.no}.png`);
  }
}
