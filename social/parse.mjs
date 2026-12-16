/**
 * 큐 파일(.md) 파서 + 게시 전 값 정리.
 *
 * 게시 직전에 조용히 틀리면 곤란한 부분(본문이 잘리거나, 링크와 이미지가
 * 동시에 붙거나, 상대경로가 절대 URL로 안 바뀌거나)이라 게시 코드에서
 * 떼어내 테스트로 묶어둔다.
 */

export const SITE = "https://jupocket.com";
/** Threads 문서상 500자. 한글·이모지 계산이 모호해 여유를 두고 경고한다. */
export const TEXT_WARN = 450;
export const TEXT_HARD = 500;

/**
 * 본문 목표 길이. 상한이 아니라 목표라서 막지 않고 알리기만 한다.
 *
 * 48시간 이상 지난 38편을 길이 절반으로 가르면 조회 중앙값이 176 대 58 이다.
 * 주제 안에서만 비교해도 여섯 주제 전부 짧은 쪽이 이겼다(2026-09-22,
 * docs/threads-findings.md 7절). 지금 중앙값이 268자라 목표를 내린다.
 *
 * 덜어낼 것은 사실이 아니라 설명이다 — 조문 번호 반복, 예외의 예외,
 * "~이기 때문입니다" 식 배경. 사실을 빼면 이 사이트의 자산을 버리는 것이다.
 */
export const TEXT_TARGET = 190;
/** 캐러셀은 2장 이상 20장 이하. */
export const CAROUSEL_MIN = 2;
export const CAROUSEL_MAX = 20;

/**
 * frontmatter 는 `key: value` 와 목록 두 가지를 받는다.
 *
 *   images:
 *     - /cards/a.jpg
 *     - /cards/b.jpg
 *
 * 값이 비어 있는 key 뒤에 "- 항목" 줄이 이어지면 목록으로 모은다.
 */
export function parsePost(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, text: raw.trim() };

  const meta = {};
  let listKey = null;
  for (const line of m[1].split(/\r?\n/)) {
    const item = line.match(/^\s*-\s+(.*)$/);
    if (item && listKey) {
      meta[listKey].push(unquote(item[1]));
      continue;
    }
    const kv = line.match(/^\s*([a-z_]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const value = unquote(kv[2]);
    if (value === "") {
      listKey = kv[1];
      meta[listKey] = [];
    } else {
      listKey = null;
      meta[kv[1]] = value;
    }
  }
  return { meta, text: m[2].trim() };
}

function unquote(s) {
  return s.trim().replace(/^["']|["']$/g, "");
}

/** 상대경로 이미지는 공개 URL로 바꾼다. 이미 절대 URL이면 그대로. */
export function resolveImage(image) {
  if (!image) return null;
  if (image.startsWith("http")) return image;
  return SITE + (image.startsWith("/") ? "" : "/") + image;
}

/** 카드 여러 장을 공개 URL 목록으로. 캐러셀 판정에 쓴다. */
export function resolveImages(meta) {
  const list = Array.isArray(meta.images) ? meta.images : [];
  return list.map(resolveImage).filter(Boolean);
}

/** 영상 한 편(frontmatter `video:`). 상대경로면 공개 URL 로. 스레드 VIDEO 컨테이너로 나간다(2026-11-19). */
export function resolveVideo(meta) {
  return meta?.video ? resolveImage(meta.video) : null;
}

/**
 * 링크 카드는 텍스트 전용 글에만 붙는다(문서). 이미지가 있으면 link는 버린다 —
 * 둘 다 보내면 API가 거절하므로 여기서 미리 정리한다.
 *
 * 참고: 본문에 링크를 달면 도달이 줄어든다. 링크는 답글(reply)로 빼는 것이
 * 기본이고, link 는 그렇게 하지 않을 때만 쓴다.
 */
export function resolveLink(meta) {
  const hasImage = Boolean(meta.image) || Boolean(meta.video) || (Array.isArray(meta.images) && meta.images.length > 0);
  return !hasImage && meta.link ? meta.link : null;
}

/**
 * ── 유입 계측 ──────────────────────────────────────────────────
 *
 * 왜 필요한가: 스레드 조회 9,237 에 사이트 세션 25 였다(2026-09-16 측정).
 * 어느 글이 그 25 를 만들었는지는 알 수 없었다. 답글 링크에 표식이 없어서다.
 * 조회수는 어느 글이 읽혔는지만 말하고, 읽은 사람이 왔는지는 말하지 않는다.
 *
 * GA4 는 utm_* 를 기본 채널 분류로 읽는다. medium=social 이면 Organic Social
 * 로 묶이고, campaign 으로 글 단위까지 갈린다.
 */
export function withUtm(url, { source, campaign }) {
  const u = new URL(url);
  u.searchParams.set("utm_source", source);
  u.searchParams.set("utm_medium", "social");
  if (campaign) u.searchParams.set("utm_campaign", campaign);
  return u.toString();
}

/** 큐 파일 이름 앞의 일련번호가 캠페인 이름이 된다. 022-vat-….md -> "022" */
export function campaignOf(file) {
  const m = String(file ?? "").match(/^(\d+)-/);
  return m ? m[1] : null;
}

/**
 * 스레드 본문 끝에 붙일 마무리 한 줄.
 *
 * **왜 코드에서 붙이나.** 큐 글의 본문은 인스타 캡션으로도 나간다.
 * 인스타는 `resolveReply` 가 캡션 끝에 "프로필 링크에서 N번 글입니다" 를
 * 이미 붙이므로, 큐 파일에 "댓글에 있어요" 를 적어 두면 인스타에서는
 * 거짓말이 되고 안내가 두 번 나간다. 그래서 **게시할 때 스레드에만** 붙인다.
 *
 * **왜 지금 붙이나.** 54편 12,402 조회에 좋아요 4 · 리포스트 0 · 공유 0 이다
 * (2026-09-28). 참여 신호가 사실상 0 이면 알고리즘이 밀어 줄 근거가 없다.
 * 그리고 본문을 본 사람 중 답글까지 가는 비율이 1.7% 다 — "댓글" 을 말로
 * 가리키는 것이 그 병목을 건드리는 가장 싼 수단이다.
 *
 * **왜 돌려 쓰나.** 같은 문장이 매 편 끝에 붙으면 그 자체가 기계가 찍은
 * 티다(SKILL.md 의 금지 ④). 글 번호로 고르므로 재현되고, stats 에서
 * 종류별로 갈라 볼 수 있다.
 *
 * **URL 을 넣지 않는다.** 넣으면 `findBodyLink` 가 잡아 게시가 멈춘다.
 * 그게 맞는 동작이다 — 본문 링크는 `allow_body_link` 실험으로만 연다.
 *
 * 저장(saved)은 스레드 insights 에 없다. 2026-09-28 에 확인했고 허용 지표는
 * clicks · likes · quotes · replies · reposts · shares · views 다. 저장 유도는
 * 계측 없이 나가는 유일한 종류라서, 효과를 재려면 나머지 셋을 본다.
 */
export const CLOSINGS = [
  { key: "save", text: "계산기는 댓글에 있어요. 나중에 다시 볼 내용이면 저장해 두세요." },
  { key: "share", text: "자세한 건 댓글에 정리해 뒀어요. 비슷한 상황인 분께 보내주세요." },
  { key: "follow", text: "조문과 표는 댓글 글에 있어요. 세금 이야기 매일 올립니다." },
  { key: "like", text: "숫자 근거는 댓글에서 볼 수 있어요. 도움이 됐다면 좋아요 부탁드려요." },
];

/**
 * 세금 글이 아닌 홍보 글(2026-11-19 전세 도우미)은 frontmatter `closing:` 으로 마무리를 고른다.
 * 번호로 돌리면 "세금 이야기 매일 올립니다"가 전세 글에 붙는다.
 */
export const EXTRA_CLOSINGS = [
  { key: "tool", text: "내 계약 날짜로 할 일은 댓글 링크에서 바로 정리해 볼 수 있어요." },
  // 반말 글에 존댓말 마무리가 붙으면 말투가 한 글 안에서 갈린다(099·102 가 그렇게 나갔다, 2026-11-21).
  { key: "tool_b", text: "네 계약 날짜로는 댓글 링크에서 바로 뽑아 볼 수 있어." },
  { key: "share_b", text: "자세한 건 댓글에 있어. 계약 앞둔 친구 있으면 보내 줘." },
  { key: "save_b", text: "자세한 건 댓글에 있어. 계약할 때 다시 보게 저장해 둬." },
];

/** 지어낸 사례라는 표시. 마무리 줄 앞에 붙여 한 줄로 합친다. */
export const FICTION_MARK = "※ 가상 사례입니다.";

/**
 * 이 글에 붙일 마무리를 고른다. 답글로 보낼 글(`ref`)이 없으면 붙이지 않는다 —
 * 가리킬 댓글이 없는데 "댓글에 있어요" 라고 쓰면 거짓말이다.
 */
export function closingFor(file, meta) {
  if (!meta?.ref) return null;
  // Number(null) 은 0 이고 0 은 유한하다. 앞자리 번호가 없는 파일이
  // 조용히 첫 번째 마무리를 받게 두면 안 된다.
  const no = campaignOf(file);
  if (no === null) return null;
  const n = Number(no);
  if (!Number.isFinite(n)) return null;
  // `closing: none` — 본문이 질문으로 끝나는 글(2026-12-12 새 형식)은 고정 마무리를 붙이지 않는다.
  if (String(meta.closing ?? "").trim().toLowerCase() === "none") return null;
  const chosen = meta.closing ? [...CLOSINGS, ...EXTRA_CLOSINGS].find((c) => c.key === meta.closing) : null;
  const pick = chosen ?? CLOSINGS[n % CLOSINGS.length];
  const fiction = String(meta.fiction ?? "").toLowerCase() === "true";
  return {
    key: pick.key,
    fiction,
    text: fiction ? `${FICTION_MARK} ${pick.text}` : pick.text,
  };
}

/*
 * 인스타그램 일시 정지 — 2026-10-12 에 저절로 풀린다.
 *
 * 게시 5건에 조회가 1 · 1 · 0 · 0 · 0 이었다. 스레드는 같은 기간에 54편
 * 12,402 조회다. 두 플랫폼에 같은 품을 들일 이유가 없어서 2주 동안
 * 스레드에만 쓴다(사용자 지시, 2026-09-28).
 *
 * **왜 scripts/post-due.cmd 에서 줄을 지우지 않았나.** 이 정지는
 * docs/monetization.md 6절에 이미 적혀 있었는데 한 번도 실행되지
 * 않았다 — 적어 두기만 하면 잊힌다. 지우는 방식도 똑같다. 돌아올
 * 날짜를 코드에 박아야 잊히지 않고, 왜 멈췄는지도 같이 남는다.
 *
 * 막는 것은 `--due`(스케줄러) 뿐이다. `--file` 로 직접 올리는 길은
 * 열어 둔다 — 사람이 일부러 하는 일까지 막을 이유는 없다.
 */
export const IG_PAUSE_UNTIL = "2026-10-12";
export const IG_PAUSE_REASON = "게시 5건 조회 1·1·0·0·0 — 2주간 스레드에만 쓴다";

/** 지금이 정지 기간인가. 재개일 0시부터 다시 올린다. */
export function igPaused(now = new Date()) {
  return now < new Date(`${IG_PAUSE_UNTIL}T00:00:00`);
}

/** 본문 끝에 마무리를 붙인다. 빈 줄 하나를 띄운다. */
export function withClosing(text, closing) {
  const body = String(text ?? "").trimEnd();
  return closing ? `${body}\n\n${closing.text}` : body;
}

/**
 * 손으로 쓴 답글에서 링크 안내 꼬리를 떼고 문장만 남긴다.
 *
 * 기존 큐 글은 "… 프로필 링크에서 24번 글입니다 → jupocket.com/link/" 를
 * 문자열로 달고 있다. 그 문구는 인스타 때문에 생겼다 — 캡션 URL 이 눌리지
 * 않으니 프로필로 보내야 했다. 스레드는 링크가 눌리는데도 같은 문구를 그대로
 * 썼고, 그래서 독자가 답글 -> 프로필 -> 허브 -> 글로 세 번 건너뛰어야 했다.
 * 꼬리를 떼고 플랫폼마다 다시 붙인다.
 */
export function replySentence(reply) {
  return String(reply ?? "")
    .replace(/\s*프로필 링크에서\s*\d+번 글입니다\s*(?:→[^\r\n]*)?$/u, "")
    .trim();
}

/**
 * 답글을 플랫폼에 맞게 만든다.
 *
 * ref(글 경로)가 없으면 손으로 쓴 답글을 그대로 쓴다 — 계측을 넣는다고
 * 이미 예약된 글이 조용히 달라지면 안 된다.
 */
export function resolveReply(meta, { platform, file }) {
  const sentence = replySentence(meta?.reply);
  if (!sentence) return meta?.reply ?? null;
  if (!meta.ref) return meta.reply;

  const campaign = campaignOf(file);
  if (platform === "threads") {
    // 스레드는 답글 링크가 눌린다. 글로 바로 보낸다.
    return `${sentence} → ${withUtm(SITE + meta.ref, { source: "threads", campaign })}`;
  }
  // 인스타는 캡션 URL 이 눌리지 않는다. 프로필 링크 안내가 여전히 최선이고,
  // 그래서 인스타 쪽은 글 단위 유입을 귀속할 방법이 없다(알려진 한계).
  const no = meta.ref_no ? `${meta.ref_no}번 글입니다` : "찾으실 수 있어요";
  return `${sentence} 프로필 링크에서 ${no} → jupocket.com/link/`;
}

/** 코드포인트 기준 길이. 이모지를 서러게이트 쌍으로 두 번 세지 않기 위해. */
export function textLength(text) {
  return [...text].length;
}

/**
 * 커맨드라인 인자 해석.
 *
 * `--file` 뒤에 값이 없거나(`--file` 이 마지막) `--file=x` 형태로 쓰면
 * 조용히 "큐의 첫 글"로 넘어가 버린다. --publish 와 같이 쓰면 의도하지 않은
 * 글이 실제 계정에 올라간다. 그래서 여기서 명시적으로 걸러낸다.
 */
export function parseArgs(args) {
  const publish = args.includes("--publish");
  const due = args.includes("--due");
  const replyMissing = args.includes("--reply-missing");
  const i = args.findIndex((a) => a === "--file" || a.startsWith("--file="));
  if (i === -1)
    return { publish, due, replyMissing, file: null, error: null };

  const a = args[i];
  const file = a.startsWith("--file=") ? a.slice("--file=".length) : args[i + 1];
  if (!file || file.startsWith("--")) {
    return {
      publish,
      due,
      replyMissing,
      file: null,
      error: "--file 뒤에 큐 파일 이름이 필요합니다. 예: --file 002-vat-january-deadline.md",
    };
  }
  return { publish, due, replyMissing, file, error: null };
}

/**
 * 예약 시각(at: "09:00")을 분으로 바꾼다. 형식이 아니면 null.
 *
 * 하루 안의 시각만 쓴다 — 날짜까지 적게 하면 큐 글마다 날짜를 고쳐야 해서
 * 하루 열 편씩 올리는 흐름에서 금방 어긋난다.
 */
export function parseAt(value) {
  if (typeof value !== "string") return null;
  const m = value.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * 본문에 링크가 있는지 본다.
 *
 * Threads 는 본문에 링크가 있으면 도달이 죽는다. 링크는 두 번째 스레드
 * (reply)로만 내보낸다. 사람이 실수로 본문에 붙이는 걸 여기서 막는다 —
 * 한 번 나가면 회수할 수 없고, 왜 조회수가 안 나오는지도 알기 어렵다.
 */
export function findBodyLink(text) {
  if (typeof text !== "string") return null;
  const url = /https?:[/][/]\S+/i;
  const bare = /(?:^|[^a-zA-Z0-9@._-])((?:[a-z0-9-]+\.)+(?:com|co\.kr|kr|net|org|io|me)(?:[/][^\s]*)?)/i;
  const m = text.match(url) ?? text.match(bare);
  return m ? (m[1] ?? m[0]).trim() : null;
}

/** 예약 시각을 놓친 것으로 보는 기준(분). */
export const DUE_GRACE_MIN = 90;

/**
 * `on: 2026-11-21` — 그 날짜(로컬) 전에는 올리지 않는다(2026-11-19). 슬롯이 하루치뿐이라
 * 같은 시각 글이 쌓이면 다음 실행에 연달아 나가서, 날짜로 하루씩 미룬다. 없으면 제한 없음.
 */
export function onReached(on, now = new Date()) {
  if (!on) return true;
  const m = String(on).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  return now >= new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/**
 * 지금이 예약 시각 직후인가.
 *
 * "지났으면 무조건 올린다" 로 만들면 안 된다. 저녁에 처음 돌리는 순간
 * 아침·점심 예약분이 한꺼번에 밀려나와, 시간대를 나눈 이유가 사라진다.
 * PC 가 꺼져 있었을 때도 같은 일이 생긴다.
 *
 * 그래서 유예 창을 둔다. 창을 넘긴 것은 오늘은 건너뛰고, at 이 하루 중
 * 시각이므로 내일 그 시간대에 다시 후보가 된다.
 */
export function isDue(value, now = new Date(), graceMin = DUE_GRACE_MIN) {
  const at = parseAt(value);
  if (at === null) return false;
  const mins = now.getHours() * 60 + now.getMinutes();
  return mins >= at && mins - at <= graceMin;
}

/**
 * ── 게시 날짜·사전 검사 (2026-12-16) ───────────────────────────
 *
 * 12-14 145 의 답글이 503자로 늘어난 채 큐에 남아, --due 가 그 글만 네 번
 * 거듭 시도하다 실패했다. 도구가 큐 맨 앞 글 하나만 보므로 뒤의 147~150 도
 * 함께 묶였고, 12-16 에 밀린 다섯 편이 30분 간격으로 한꺼번에 나갔다.
 * `on:` 이 "이 날부터" 라는 뜻이라 놓친 글이 다음 날 같은 시각에 다시
 * 후보가 된 것이 몰아서 나간 원인이다.
 *
 * 그래서 두 가지를 바꾼다.
 *  - `date:`(또는 기존 `on:`)는 **그 날 하루만** 올리는 날짜다. 지난 날짜의
 *    미게시 글은 올리지 않고 `queue/_지연/` 으로 뺀다(threads-post --due --publish).
 *  - 게시 전에 실패할 글은 `checkPost` 로 미리 잡는다. 걸리면 `queue/_실패/` 로
 *    빼고 다음 글로 넘어간다. 한 글이 큐 전체를 막지 않게 한다.
 */

/** 게시 날짜. `date:` 를 먼저, 없으면 예전 `on:`. */
export function postDate(meta) {
  const v = meta?.date ?? meta?.on ?? null;
  return v === null || v === undefined || v === "" ? null : String(v).trim();
}

/** 로컬 날짜 기준으로 게시 날짜가 오늘인지. none·invalid·past·today·future. */
export function dateState(value, now = new Date()) {
  if (value === null || value === undefined || value === "") return "none";
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "invalid";
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (d < today) return "past";
  if (d > today) return "future";
  return "today";
}

/**
 * 게시하면 실패할 글인지 미리 본다(네트워크 없이). 문제 문장 목록을 돌려준다.
 * threads-post 의 게시 직전 검사와 같은 기준이다 — 거기서 실패하는 것은
 * 여기서 먼저 걸려야 한다. 이미지 주소 404 는 네트워크가 필요해 게시 때 본다.
 */
export function checkPost(file, meta, body) {
  const problems = [];
  const text = withClosing(body, closingFor(file, meta));
  if (!String(body ?? "").trim()) problems.push("본문이 비었습니다");
  const images = resolveImages(meta);
  if (resolveVideo(meta) && images.length) problems.push("video 와 images 를 같이 쓸 수 없습니다");
  if (images.length > 20) problems.push(`캐러셀은 20장까지입니다(${images.length}장)`);
  const stray = findBodyLink(text);
  if (stray && String(meta?.allow_body_link ?? "").toLowerCase() !== "true")
    problems.push(`본문에 링크가 있습니다: ${stray}`);
  if (resolveLink(meta)) problems.push("link: 가 있습니다(본문 링크 카드)");
  const len = textLength(text);
  if (len > TEXT_HARD) problems.push(`본문 ${len}자 — 상한 ${TEXT_HARD}자 초과`);
  const reply = resolveReply(meta, { platform: "threads", file });
  if (reply && textLength(reply) > TEXT_HARD)
    problems.push(`답글 ${textLength(reply)}자 — 상한 ${TEXT_HARD}자 초과`);
  if (dateState(postDate(meta)) === "invalid") problems.push(`날짜 형식이 틀렸습니다: ${postDate(meta)}`);
  return problems;
}
