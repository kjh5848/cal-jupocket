/**
 * 단계형 안내 도구의 틀 — 주제에 상관없는 부분만 둔다.
 *
 * 질문(Step)을 하나씩 묻고, 답(Answers)이 다 모이면 주제(Topic)의 evaluate 가 결과(Result)를 낸다.
 * 주제별 내용(질문 문구·규칙·숫자)은 주제 파일(lib/housing-loans.ts 등)에 두고, 화면(scripts/guide-chat.ts)은
 * 이 틀만 안다. 다음 주제는 Topic 하나를 만들어 lib/guide-topics.ts 에 꽂는다.
 * 순수 함수만 있다(DOM·네트워크 없음).
 */

import { WEEKDAYS, dday, fromDay, toDay, weekday } from "./date-calc";

export type AnswerValue = string | number;
export type Answers = Record<string, AnswerValue | undefined>;

export interface Option {
  value: string;
  label: string;
  /** 선택지 밑에 작게 붙는 설명 */
  hint?: string;
}

export interface Step {
  id: string;
  /** 질문 문구. 앞 답에 따라 달라지면 함수 */
  text: string | ((a: Answers) => string);
  kind: "choice" | "number" | "date";
  hint?: string;
  options?: Option[];
  /** number: 입력 칸 옆에 붙는 단위 글자("만원", "세") */
  unit?: string;
  /** number: "manwon" 이면 입력 옆에 "3억 2,000만원" 처럼 읽기 쉽게 보여 준다 */
  format?: "manwon" | "plain";
  min?: number;
  max?: number;
  /** 이 질문을 물을지. 없으면 항상 묻는다 */
  when?: (a: Answers) => boolean;
}

export type Status = "fit" | "check" | "out";

/** 서류·신청 방법·절차 — 결과 카드의 "준비할 서류 보기" 접이식 */
export interface DocGuide {
  url: string;
  apply: string[];
  steps: string[];
  groups: { group: string; items: string[] }[];
  extra: string[];
}

export interface Result {
  id: string;
  name: string;
  status: Status;
  /** out: 벗어난 조건, check: 확인이 필요한 이유 */
  reasons: string[];
  /** 상태와 상관없이 신청 전에 따로 확인할 조건(전용면적 등) */
  checks: string[];
  figures: { label: string; value: string }[];
  notes: string[];
  url: string;
  verifiedOn: string;
  docs?: DocGuide;
}

export interface Section {
  title: string;
  note?: string;
  items: { text: string; sub?: string; url?: string }[];
}

/** 용어 풀이 한 항목. source 가 비어 있으면 원문에 정의가 없는 일반 풀이다 */
export interface Term {
  id: string;
  term: string;
  /** 글 속에서 이 용어로 알아볼 낱말들(term 도 포함해 적는다) */
  aliases: string[];
  /** 쉬운 풀이 */
  d: string;
  source: string;
}

/** 미리 확인해 둔 답 한 건 */
export interface BankEntry {
  id: string;
  q: string;
  alt: string[];
  a: string;
  product: string;
  source: string;
}

export interface QaConfig {
  verifiedOn: string;
  sourceName: string;
  faqUrl: string;
  contacts: { label: string; tel: string; note: string; source: string }[];
  /** 자주 묻는 질문 칩으로 보일 답 id */
  chips: string[];
  /**
   * 대상을 가르는 낱말(예: 청년·신혼·월세). 질문에 이 낱말이 있으면 그 낱말이 들어 있는 답에서만 찾는다.
   * "청년 버팀목 한도"에 일반 버팀목 답이 나가는 일을 막는다(2026-11-30 화면 확인에서 실제로 나갔다).
   */
  tags?: string[];
  answers: BankEntry[];
}

export interface ScheduleItem {
  title: string;
  /** 'YYYY-MM-DD'. 날짜로 계산할 수 없는 항목(예: 등기 전 신청)은 없다 */
  date?: string;
  dateText?: string;
  dday?: string;
  lines: string[];
  url: string;
}

export interface ScheduleResult {
  items: ScheduleItem[];
  notes: string[];
}

/** 결과 뒤에 이어 묻는 날짜 계산 흐름 */
export interface Schedule {
  prompt: string;
  yes: string;
  no: string;
  steps: Step[];
  /** today: 오늘의 일련번호(date-calc). 브라우저가 정해 넘긴다 */
  compute(a: Answers, today: number): ScheduleResult;
}

export interface Topic {
  id: string;
  title: string;
  /** 화면 맨 위에 늘 보이는 비공식 고지 */
  disclaimer: string;
  verifiedOn: string;
  sourceName: string;
  steps: Step[];
  evaluate(answers: Answers): Result[];
  /** 결과 아래에 붙는 묶음(지역 지원·공통 조건 등) */
  after?(answers: Answers): Section[];
  /** 글로 적은 질문에 미리 확인한 답으로 답하는 묶음 */
  qa?: QaConfig;
  /** 눌러서 뜻을 보는 용어 목록 */
  terms?: Term[];
  /** 결과 뒤에 "신청 기한을 날짜로 볼까요?" 로 이어 가는 흐름. 날짜 계산이 없는 답이면 null */
  schedule?(answers: Answers): Schedule | null;
  /** "조건에 맞아 보이는 결과가 없을 때" 안내 */
  empty: { text: string; linkLabel: string; url: string };
}

/** 지금 물어야 하는 질문들(when 통과) — 순서는 steps 순서 */
export function visibleSteps(topic: Pick<Topic, "steps">, answers: Answers): Step[] {
  return topic.steps.filter((s) => !s.when || s.when(answers));
}

export const isAnswered = (answers: Answers, id: string): boolean => answers[id] !== undefined;

/** 아직 답하지 않은 첫 질문. 없으면 null(=다 답함) */
export function nextStep(topic: Pick<Topic, "steps">, answers: Answers): Step | null {
  return visibleSteps(topic, answers).find((s) => !isAnswered(answers, s.id)) ?? null;
}

export const isComplete = (topic: Pick<Topic, "steps">, answers: Answers): boolean => nextStep(topic, answers) === null;

export function stepText(step: Step, answers: Answers): string {
  return typeof step.text === "function" ? step.text(answers) : step.text;
}

/** 이 값이 질문에 맞는 답인지. 맞으면 정리한 값, 아니면 null */
export function normalizeAnswer(step: Step, raw: unknown): AnswerValue | null {
  if (step.kind === "choice") {
    return typeof raw === "string" && step.options?.some((o) => o.value === raw) ? raw : null;
  }
  if (step.kind === "date") {
    const s = typeof raw === "string" ? raw.trim() : "";
    return toDay(s) !== null && s >= "2000-01-01" && s <= "2099-12-31" ? s : null;
  }
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw.replace(/,/g, "")) : NaN;
  if (!Number.isFinite(n) || !Number.isInteger(n)) return null;
  if (step.min !== undefined && n < step.min) return null;
  if (step.max !== undefined && n > step.max) return null;
  return n;
}

/** 지금 묻지 않는 질문의 답을 지운다(앞 답이 바뀌어 질문이 사라졌을 때) */
export function pruneAnswers(topic: Pick<Topic, "steps">, answers: Answers): Answers {
  const out: Answers = {};
  // 앞 질문부터 차례로 보며, 그 시점의 답으로 물을 질문인지 따진다
  for (const s of topic.steps) {
    if (s.when && !s.when(out)) continue;
    const v = answers[s.id];
    if (v !== undefined) out[s.id] = v;
  }
  return out;
}

/** 저장해 둔 답에서 지금도 유효한 것만 남긴다. 저장소가 낡거나 깨졌을 때를 위해 */
export function sanitizeAnswers(topic: Pick<Topic, "steps">, saved: unknown): Answers {
  if (!saved || typeof saved !== "object") return {};
  const src = saved as Record<string, unknown>;
  const out: Answers = {};
  for (const s of topic.steps) {
    if (s.when && !s.when(out)) continue;
    if (!(s.id in src)) continue;
    const v = normalizeAnswer(s, src[s.id]);
    if (v !== null) out[s.id] = v;
  }
  return out;
}

const STATUS_ORDER: Record<Status, number> = { fit: 0, check: 1, out: 2 };

/** 조건에 맞아 보이는 것 → 확인이 필요한 것 → 벗어나는 것 순. 같은 상태끼리는 원래 순서 */
export function sortResults(results: Result[]): Result[] {
  return results.map((r, i) => ({ r, i })).sort((a, b) => STATUS_ORDER[a.r.status] - STATUS_ORDER[b.r.status] || a.i - b.i).map((x) => x.r);
}

export const STATUS_LABEL: Record<Status, string> = {
  fit: "조건에 맞아 보여요",
  check: "확인이 필요해요",
  out: "이 조건은 벗어나요",
};

/** 만원 단위 정수를 읽기 쉽게. 32000 → "3억 2,000만원", 5000 → "5,000만원", 10000 → "1억원", 0 → "0원" */
export function formatManwon(man: number): string {
  if (!Number.isFinite(man) || man <= 0) return "0원";
  const eok = Math.floor(man / 10_000);
  const rest = man % 10_000;
  const parts: string[] = [];
  if (eok) parts.push(`${eok.toLocaleString("ko-KR")}억`);
  if (rest) parts.push(`${rest.toLocaleString("ko-KR")}만`);
  return `${parts.join(" ")}원`;
}

/** 원 단위 → 같은 표기. 예: 250000000 → "2억 5,000만원". 만원 미만은 올리지 않고 버린다 */
export const formatWonAsManwon = (won: number): string => formatManwon(Math.floor(won / 10_000));

/** 답을 말풍선에 보일 글로 */
export function answerLabel(step: Step, value: AnswerValue): string {
  if (step.kind === "choice") return step.options?.find((o) => o.value === value)?.label ?? String(value);
  if (step.kind === "date") return typeof value === "string" ? dateLabel(value) : String(value);
  if (typeof value !== "number") return String(value);
  return step.format === "manwon" ? formatManwon(value) : `${value.toLocaleString("ko-KR")}${step.unit ?? ""}`;
}

/** 'YYYY-MM-DD' → "2026년 12월 31일 (목)". 날짜가 아니면 입력 그대로 */
export function dateLabel(s: string): string {
  const n = toDay(s);
  if (n === null) return s;
  return `${Number(s.slice(0, 4))}년 ${Number(s.slice(5, 7))}월 ${Number(s.slice(8, 10))}일 (${WEEKDAYS[weekday(n)]})`;
}

/** 날짜 하나를 날짜·요일·D-day 로. today 는 date-calc 일련번호 */
export function dayInfo(n: number, today: number): { date: string; dateText: string; dday: string } {
  const date = fromDay(n);
  return { date, dateText: dateLabel(date), dday: dday(n, today) };
}

// ---------- 글로 적은 질문 매칭 ----------

const norm = (s: string) => s.toLowerCase().replace(/[^가-힣a-z0-9]/g, "");
// 어느 질문에나 붙는 말 — 이것만 겹쳐서 맞는 답으로 보이지 않게 뺀다(lib/hug-answers.ts 와 같은 목록)
const STOP = new Set(["어요", "해요", "돼요", "나요", "세요", "까요", "가요", "는데", "어떻", "떻게", "게해", "뭐예", "예요", "이에", "에요", "있어", "어야", "해야", "되나", "하나", "인가", "인지", "할때"]);

function grams(s: string): Set<string> {
  const t = norm(s);
  const out = new Set<string>();
  for (let i = 0; i + 2 <= t.length; i++) {
    const g = t.slice(i, i + 2);
    if (!STOP.has(g)) out.add(g);
  }
  return out;
}

/** 두 문장의 2글자 조각 겹침(Dice). lib/hug-answers.ts 의 similarity 와 같은 계산이다(테스트가 같은 값인지 본다) */
export function similarity(a: string, b: string): number {
  const x = grams(a);
  const y = grams(b);
  if (!x.size || !y.size) return 0;
  let n = 0;
  for (const g of x) if (y.has(g)) n++;
  return (2 * n) / (x.size + y.size);
}

/** 이 정도는 넘어야 같은 질문으로 본다 / 1등이 2등보다 이만큼은 앞서야 고른다 — hug-answers 와 같은 기준 */
export const MIN_SCORE = 0.5;
export const MIN_MARGIN = 0.1;

/** 질문에 든 가르는 낱말(tags)이 모두 들어 있는 답만 남긴다. 질문에 그런 낱말이 없으면 전부 남긴다 */
export function narrowBank<T extends Pick<BankEntry, "q" | "alt">>(text: string, entries: T[], tags: string[] = []): T[] {
  const need = tags.filter((t) => text.includes(t));
  if (!need.length) return entries;
  return entries.filter((e) => need.every((t) => e.q.includes(t) || e.alt.some((v) => v.includes(t))));
}

/** 질문 글에 가장 가까운 답. 애매하면(점수가 낮거나 1·2등이 비슷하면) 고르지 않고 null — 엉뚱한 답보다 '모르겠다'가 낫다 */
export function matchBank<T extends Pick<BankEntry, "id" | "q" | "alt">>(text: string, all: T[], tags: string[] = []): { entry: T; score: number } | null {
  const q = text.trim();
  if (q.length < 4) return null;
  const entries = narrowBank(q, all, tags);
  const ranked = entries.map((e) => ({ e, s: Math.max(similarity(q, e.q), ...e.alt.map((v) => similarity(q, v))) })).sort((a, b) => b.s - a.s);
  const [first, second] = ranked;
  if (!first) return null;
  if (first.s >= MIN_SCORE && (!second || first.s - second.s >= MIN_MARGIN)) return { entry: first.e, score: first.s };
  return null;
}

/** 자신 있게 고르지는 못해도 비슷한 질문이 있으면 "혹시 이런 질문인가요?" 로 보여 줄 후보(점수 순). 고르는 것은 사용자다 */
export function suggestBank<T extends Pick<BankEntry, "id" | "q" | "alt">>(text: string, all: T[], limit = 3, min = 0.25, tags: string[] = []): { entry: T; score: number }[] {
  const q = text.trim();
  if (q.length < 3) return [];
  return narrowBank(q, all, tags)
    .map((e) => ({ entry: e, score: Math.max(similarity(q, e.q), ...e.alt.map((v) => similarity(q, v))) }))
    .filter((x) => x.score >= min)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

// ---------- 용어 ----------

/** 글 속에 나오는 용어를 처음 나온 순서대로. 같은 용어는 한 번만 */
export function termsIn(terms: Term[], text: string, limit = 4): Term[] {
  const found: { t: Term; at: number }[] = [];
  for (const t of terms) {
    let at = -1;
    for (const w of t.aliases) {
      const i = text.indexOf(w);
      if (i >= 0 && (at < 0 || i < at)) at = i;
    }
    if (at >= 0) found.push({ t, at });
  }
  return found.sort((a, b) => a.at - b.at).slice(0, limit).map((x) => x.t);
}

// ---------- 평가("원하는 답이 없었어요" 이유) ----------

export const UNHELPFUL_WHY: { id: string; label: string }[] = [
  { id: "no-case", label: "내 상황이 질문에 없어요" },
  { id: "unclear", label: "결과가 이해가 안 돼요" },
  { id: "amount", label: "금액이 궁금했어요" },
  { id: "other-loan", label: "다른 대출이 궁금했어요" },
];
