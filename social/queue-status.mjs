/**
 * 큐와 스케줄러 상태를 한 화면에 보여준다.
 *
 *   node social/queue-status.mjs
 *
 * 예약 발행은 사람 눈에 안 보이는 곳에서 돈다. 뭐가 언제 나갔고 다음이
 * 무엇인지 매번 posted.json 과 큐 파일을 열어 맞춰보게 되면 결국 안 보게
 * 되고, 그러면 빠진 것도 중복도 모르고 지나간다.
 *
 * 아무것도 게시하지 않는다 — 읽기만 한다.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  parsePost,
  parseAt,
  isDue,
  onReached,
  findBodyLink,
  closingFor,
  withClosing,
  igPaused,
  checkPost,
  postDate,
  dateState,
  IG_PAUSE_UNTIL,
  IG_PAUSE_REASON,
  textLength,
  DUE_GRACE_MIN,
  TEXT_TARGET,
} from "./parse.mjs";

/**
 * 답글 계측이 빠졌는지 본다.
 *
 * 전에는 "답글 링크가 /link/ 를 가리키는가" 를 봤다. 이제 링크는 손으로
 * 쓰지 않는다 — ref 를 보고 플랫폼마다 자동으로 붙는다(parse.mjs). 그래서
 * 검사할 것이 바뀌었다: ref 가 없으면 그 글은 계측 없이 나간다. 한 번
 * 나가면 소급해 붙일 수 없어서 그 기간 데이터가 통째로 사라진다.
 */
function replyProblem(meta) {
  if (typeof meta?.reply !== "string") return null;
  // 2026-12-14 사용자 지시: 스레드 글에 링크를 넣지 않고 "프로필 링크에서 확인"으로 보낸다.
  // `link_place: profile` 글은 일부러 ref 를 비운 것이라 계측 누락으로 보지 않는다(유입은 GA4 리퍼러·프로필 utm 으로 본다).
  // `link:` 는 링크 카드 주소 필드라(parse.mjs resolveLink) 따로 이름을 둔다.
  if (String(meta.link_place ?? "").trim() === "profile") return null;
  if (!meta.ref) return "ref: 없음 — 유입 계측이 빠진다";
  // 링크는 자동으로 붙는다. 손으로 쓴 링크가 남아 있으면 두 번 붙는다.
  const left = meta.reply.match(/jupocket\.com[^\s]*/g);
  return left ? `답글에 손으로 쓴 링크: ${left[0]}` : null;
}

const HERE = dirname(fileURLToPath(import.meta.url));
const QUEUE_DIR = join(HERE, "queue");
const TASK = "jupocket-threads";

const read = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : fb);
const threads = read(join(HERE, "posted.json"), []);
const insta = read(join(HERE, "ig-posted.json"), []);
const stats = read(join(HERE, "stats.json"), []);

const postedT = new Map(threads.map((e) => [e.file, e]));
const postedI = new Set(insta.map((e) => e.file));

const now = new Date();
const mins = now.getHours() * 60 + now.getMinutes();
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** 화면 폭 계산 — 한글은 두 칸을 먹는다. */
const wide = (s) => [...s].reduce((n, c) => n + (/[ᄀ-ᇿ㄰-㆏가-힯一-鿿　-〿＀-￯]/.test(c) ? 2 : 1), 0);
const pad = (s, n) => s + " ".repeat(Math.max(0, n - wide(s)));

// ── 스케줄러 ────────────────────────────────────────────────
// schtasks 는 한국어 Windows 에서 라벨을 cp949 로 낸다 — 라벨로 파싱하면
// 로케일에 따라 통째로 깨진다. PowerShell 로 값만 뽑으면 전부 ASCII 다.
const ps = (c) =>
  execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", c], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();

/** 작업 종료 코드 — 0 이 아니면 왜 그런지 알려준다. */
function codeNote(code) {
  if (code === 0) return "정상";
  if (code === 267011) return "아직 실행 안 됨";
  if (code === 3221225786) return "중단됨 (Ctrl+C)";
  return `코드 ${code} — post-due.log 확인`;
}

let sched;
try {
  const state = ps(`(Get-ScheduledTask -TaskName '${TASK}').State`);
  const when = (f) =>
    ps(
      `$i=(Get-ScheduledTaskInfo -TaskName '${TASK}'); ` +
        `if($i.${f}){$i.${f}.ToString('MM-dd HH:mm')}else{'-'}`,
    );
  const code = Number(ps(`(Get-ScheduledTaskInfo -TaskName '${TASK}').LastTaskResult`));
  const mark =
    state === "Disabled" ? "⏸ 꺼짐" : state === "Running" ? "◆ 실행 중" : "▶ 켜짐";
  sched = `${mark}  ·  다음 ${when("NextRunTime")}  ·  마지막 ${when("LastRunTime")} (${codeNote(code)})`;
} catch {
  sched = "등록되지 않음 — scripts/README.md 참고";
}

console.log(`\n  스케줄러  ${sched}`);
console.log(`  지금      ${hhmm(mins)}  ·  유예 창 ${DUE_GRACE_MIN}분`);
// 정지를 화면에 안 띄우면, 인스타 칸의 "대기" 를 보고 곧 나갈 거라고 읽게 된다.
if (igPaused()) {
  console.log(`  인스타    ‖ 정지 · ${IG_PAUSE_UNTIL} 재개 — ${IG_PAUSE_REASON}`);
}
console.log("");

// ── 큐 ──────────────────────────────────────────────────────
const files = existsSync(QUEUE_DIR)
  ? readdirSync(QUEUE_DIR).filter((f) => f.endsWith(".md")).sort()
  : [];

const rows = files.map((f) => {
  const { meta, text } = parsePost(readFileSync(join(QUEUE_DIR, f), "utf8"));
  const at = parseAt(meta.at);
  const t = postedT.get(f);
  const hasImages = Array.isArray(meta.images) && meta.images.length > 0;

  let state, when;
  if (t) {
    state = "✓ 게시";
    when = String(t.at ?? "").slice(5, 16).replace("T", " ");
  } else if (dateState(postDate(meta), now) === "past") {
    // 지난 날짜 글은 몰아서 올리지 않는다 — 다음 예약 게시가 queue/_지연/ 으로 뺀다(2026-12-16).
    state = "✖ 날짜지남";
    when = String(postDate(meta));
  } else if (dateState(postDate(meta), now) === "future") {
    state = "  날짜대기";
    when = String(postDate(meta));
  } else if (at === null) {
    state = "· 예약없음";
    when = "";
  } else if (!onReached(meta.on, now)) {
    state = "  날짜대기";
    when = String(meta.on);
  } else if (isDue(meta.at, now)) {
    state = "→ 지금";
    when = "";
  } else if (mins < at) {
    state = "  대기";
    when = `${at - mins}분 뒤`;
  } else {
    state = "↷ 내일";
    when = `${mins - at}분 지남`;
  }

  return {
    f, at: meta.at ?? "—", state, when,
    // 스레드는 게시할 때 마무리 한 줄이 더 붙는다(parse.mjs closingFor).
    // 여기서 세지 않으면 목표 190자를 매 편 조용히 넘긴다.
    len: textLength(withClosing(text, closingFor(f, meta))),
    link: findBodyLink(text),
    // 본문 링크를 일부러 켠 글. 실험 중인 글이 조용히 섞여 있으면
    // 나중에 결과를 해석할 수 없다.
    allowLink: String(meta.allow_body_link ?? "").toLowerCase() === "true",
    // 이미 나간 글은 고칠 수 없다. 경고해봤자 매일 보는 소음만 된다.
    reply: postedT.has(f) ? null : replyProblem(meta),
    // 게시 때 실패할 글(답글 500자 초과 등). 걸리면 예약 게시가 queue/_실패/ 로 뺀다.
    check: postedT.has(f) ? [] : checkPost(f, meta, text),
    ig: hasImages ? (postedI.has(f) ? "✓" : igPaused() ? "정지" : "대기") : "—",
  };
});

console.log(`  ${pad("큐", 34)}${pad("예약", 7)}${pad("상태", 11)}${pad("", 12)}${pad("길이", 7)}인스타`);
console.log("  " + "─".repeat(74));
for (const r of rows) {
  const warn = r.check.length
    ? `  ✖ 게시 실패 예정: ${r.check.join(" / ")}`
    : r.link && r.allowLink
    ? `  ⚑ 본문링크 실험중: ${r.link}`
    : r.link
    ? `  ✖ 본문링크: ${r.link}`
    : r.reply
      ? `  ✖ ${r.reply}`
      : r.len > 450
        ? `  ⚠ ${r.len}자 — 상한에 가깝다`
        : !postedT.has(r.f) && r.len > TEXT_TARGET
          ? `  · ${r.len}자 — 목표 ${TEXT_TARGET}자`
          : "";
  console.log(
    `  ${pad(r.f.replace(/\.md$/, ""), 34)}${pad(r.at, 7)}${pad(r.state, 11)}${pad(r.when, 12)}${pad(String(r.len) + "자", 7)}${r.ig}${warn}`,
  );
}

// ── 요약 ────────────────────────────────────────────────────
const pending = rows.filter((r) => r.state.trim() === "대기" || r.state.includes("지금"));
const tomorrow = rows.filter((r) => r.state.includes("내일"));
const problems = rows.filter((r) => r.link && !r.allowLink);
const experiments = rows.filter((r) => r.link && r.allowLink);

/*
 * 남은 활주로 — 09-24 의 구멍을 잡았을 유일한 장치.
 *
 * 09-23 에 큐를 다 쓰고 09-28 에 다시 채웠다. 그 사이 나흘 동안 한 편도
 * 나가지 않았고 계정 일별 조회가 605 → 2 → 1 → 10 으로 떨어졌다.
 * 아무도 "큐가 비어 간다"는 말을 들은 적이 없어서 생긴 구멍이다.
 *
 * 하루 몇 편을 올리는지는 날마다 다르므로, 최근에 실제로 나간 속도로
 * 나눈다. 편수가 아니라 **며칠치**로 말해야 사람이 행동한다.
 */
const unposted = rows.filter((r) => !r.state.includes("게시")).length;
const recent = threads
  .map((e) => e.at?.slice(0, 10))
  .filter(Boolean)
  .slice(-12);
const perDay = recent.length ? recent.length / new Set(recent).size : 1;
const runway = unposted / perDay;

console.log("");
console.log(`  오늘 남은 것 ${pending.length}건${pending.length ? " — 다음 " + pending[0].f.replace(/\.md$/, "") + " (" + pending[0].at + ")" : ""}`);
if (unposted === 0) {
  console.log(`  ✖ 큐가 비었습니다 — 내일 올릴 글이 없습니다`);
} else if (runway < 2) {
  console.log(
    `  ⚠ 남은 활주로 ${runway.toFixed(1)}일 (미발행 ${unposted}건 · 최근 하루 ${perDay.toFixed(1)}편) — 큐를 채우세요`,
  );
} else {
  console.log(`  남은 활주로 ${runway.toFixed(1)}일 (미발행 ${unposted}건)`);
}
if (tomorrow.length) console.log(`  내일로 넘어감 ${tomorrow.length}건 (유예 창을 지남)`);
if (problems.length) console.log(`  ✖ 본문에 링크가 있는 글 ${problems.length}건 — 게시되지 않습니다`);
if (experiments.length)
  console.log(
    `  ⚑ 본문링크를 켠 글 ${experiments.length}건 — 실험 중입니다 (docs/threads-findings.md 6절)`,
  );
const replyProblems = rows.filter((r) => r.reply);
if (replyProblems.length) {
  console.log(
    `  ✖ 답글 계측에 문제가 있는 글 ${replyProblems.length}건 — social/README.md 의 "ref 와 유입 계측" 참고`,
  );
}

const failing = rows.filter((r) => r.check.length);
if (failing.length) {
  console.log(`  ✖ 게시하면 실패할 글 ${failing.length}건 — 고치지 않으면 예약 게시가 queue/_실패/ 로 뺍니다`);
}
const stale = rows.filter((r) => r.state.includes("날짜지남"));
if (stale.length) console.log(`  ✖ 날짜가 지난 미게시 글 ${stale.length}건 — 몰아서 올리지 않고 queue/_지연/ 으로 뺍니다`);

// ── 게시 실패 기록(최근 3일) — threads-post 가 social/post-failures.json 에 남긴다 ──
{
  const fails = read(join(HERE, "post-failures.json"), []);
  const since = Date.now() - 3 * 24 * 60 * 60 * 1000;
  const recentF = fails.filter((e) => Date.parse(e.at) >= since);
  const count = (d) => (existsSync(join(QUEUE_DIR, d)) ? readdirSync(join(QUEUE_DIR, d)).filter((f) => f.endsWith(".md")).length : 0);
  if (recentF.length) {
    console.log(`\n  [실패] 최근 3일 게시 실패·지연 ${recentF.length}건`);
    for (const e of recentF.slice(-8)) {
      console.log(`    ${String(e.at).slice(5, 16).replace("T", " ")}  ${e.kind === "delayed" ? "지연" : "실패"}  ${e.file}  ${e.reason}${e.movedTo ? " → " + e.movedTo : ""}`);
    }
  }
  if (count("_실패") || count("_지연")) console.log(`  queue/_실패/ ${count("_실패")}건 · queue/_지연/ ${count("_지연")}건 — 고쳐서 새 날짜로 큐에 다시 넣거나 그대로 둡니다`);
}

// ── 성과 ────────────────────────────────────────────────────
if (stats.length) {
  const latest = new Map();
  for (const s of stats) latest.set(`${s.platform}/${s.file}`, s);
  const rowsS = [...latest.values()].sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 5);
  console.log(`\n  최근 성과 (npm run stats 로 갱신)`);
  for (const s of rowsS) {
    console.log(`    ${pad(s.platform, 11)}${pad(s.file.replace(/\.md$/, ""), 34)}조회 ${s.views ?? "·"}`);
  }
}
console.log("");
