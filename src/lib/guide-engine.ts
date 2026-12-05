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
  /** select: 선택지가 많을 때 쓰는 목록(시도·시군구 등). 뜻은 choice 와 같다 */
  kind: "choice" | "number" | "date" | "select";
  /** 질문 밑에 작게 붙는 설명. 앞 답에 따라 달라지면 함수 */
  hint?: string | ((a: Answers) => string);
  /** choice·select 의 선택지. 앞 답에 따라 달라지면 함수(예: 고른 시도의 시군구) */
  options?: Option[] | ((a: Answers) => Option[]);
  /** select: 아직 고르지 않았을 때 목록 맨 위에 보이는 글 */
  placeholder?: string;
  /** number: 입력 칸 옆에 붙는 단위 글자("만원", "세") */
  unit?: string;
  /** number: "manwon" 이면 입력 옆에 "3억 2,000만원" 처럼 읽기 쉽게 보여 준다 */
  format?: "manwon" | "plain";
  min?: number;
  max?: number;
  /** number: 이 값(단위 그대로)을 넘으면 "단위가 맞나요?" 하고 한 번 되묻는다(오타·단위 착각 방지). 규칙이 아니라 상식선이다 */
  confirmOver?: number;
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
  /** out 일 때, 벗어난 이유 가운데 사용자가 바꿀 수 있는 것(보증금·월세·집값 등)을 바꾸는 방법. 바꿀 수 없는 이유는 reasons 에만 있다 */
  fixes?: string[];
  /** out 일 때 "얼마나 가까운가"(작을수록 가깝다). 바꿀 수 없는 이유가 적을수록 작고, 대상 구분(혼인·출산 등)에서 벗어난 결과는 없다 */
  near?: number;
  figures: { label: string; value: string }[];
  notes: string[];
  url: string;
  verifiedOn: string;
  docs?: DocGuide;
}

export interface Section {
  /** 화면이 다른 구역으로 바꿔 끼울 때 가리키는 이름(예: regional) */
  id?: string;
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
  /**
   * 핵심어. 질문에 이 낱말이 있으면 문장 겹침이 낮아도 후보로 올린다(구어체 짧은 질문용).
   * "a+b" 는 둘 다 있어야 하고, "a|b" 는 어느 하나만 있어도 된다. 예: "신혼+전세", "백수|무직".
   */
  keys?: string[];
  /** 이 답이 무엇을 말하는지(limit 한도 · rate 금리 · elig 대상). 질문의 말뜻과 다른 종류의 답은 고르지 않는다 */
  kind?: string;
  /** 질문에 이 낱말이 있으면 이 답은 고르지 않는다(비슷해 보이지만 다른 제도를 물을 때) */
  not?: string[];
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
  /** 질문의 말뜻을 읽는 낱말(종류 → 낱말들). 질문에 한도 낱말이 있으면 대상(elig) 답이 아니라 한도(limit) 답만 본다 */
  intents?: Record<string, string[]>;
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

/** 지역 실거래 구역에 필요한 값 */
/**
 * 결과 아래 "우리 지역 추가 지원" 구역에 쓸 값. 시도 파일(정적, 같은 출처)을 받아 고른다 — 서버로 답이 가지 않는다.
 * 파일을 못 받으면 fallback(손으로 넣은 목록)을 대신 보여 준다.
 */
export interface SupportRequest {
  /** 시도 짧은 이름(서울·경남 …) */
  sido: string;
  /** 시도 코드 두 자리 */
  sidoCode: string;
  /** 시군구 5자리. 시군구를 묻지 않는 흐름(집 구입)에서는 없다 */
  sgg?: string;
  /** 화면에 보일 시군구 이름 */
  sggName?: string;
  kind: "jeonse" | "wolse" | "buy";
  fallback: Section | null;
}

export interface MarketRequest {
  /** 시군구 5자리 */
  sgg: string;
  kind: "jeonse" | "wolse";
  /** 화면에 보일 지역 이름("강남구") */
  name: string;
  /** 사용자가 넣은 보증금(만원). 없으면 비교는 생략 */
  deposit?: number;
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
  /** 첫 화면에 한 줄로 알리는 말(질문 수·걸리는 시간) */
  intro?: string;
  /** 앞 질문의 답이 바뀌면 다시 물어야 하는 질문들 { 바뀐 질문 id: [지울 질문 id] } */
  dependents?: Record<string, string[]>;
  /**
   * 결과 아래 "이 지역 최근 실거래" 구역에 쓸 값. 전세·월세이고 시군구를 골랐을 때만 낸다(없으면 null = 구역을 띄우지 않는다).
   * 서버로 가는 것은 sgg·kind 둘뿐이다. deposit(내가 넣은 보증금, 만원)은 브라우저 안에서 비교에만 쓴다.
   */
  market?(answers: Answers): MarketRequest | null;
  /** 결과 아래 "우리 지역 추가 지원" 구역에 쓸 값. 지역을 모르면 null */
  support?(answers: Answers): SupportRequest | null;
  /** 결과 맨 위에 보일 "내 답 요약" 줄들 */
  summary?(answers: Answers): string[];
  /** 결과 맨 위에 보일 "지금 할 일". 맞아 보이거나 확인이 필요한 결과가 있을 때만 쓴다 */
  todo?(answers: Answers, results: Result[]): string[];
  /** 맞아 보이거나 확인이 필요한 결과가 하나도 없을 때, 가장 가까운 결과와 바꿀 수 있는 조건 */
  nearest?(answers: Answers, results: Result[]): { name: string; reasons: string[]; tip: string } | null;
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

export function stepHint(step: Step, answers: Answers): string {
  return typeof step.hint === "function" ? step.hint(answers) : (step.hint ?? "");
}

/** 지금 보일 선택지(앞 답에 따라 달라지는 질문이면 그 답으로) */
export function stepOptions(step: Pick<Step, "options">, answers: Answers = {}): Option[] {
  return typeof step.options === "function" ? step.options(answers) : (step.options ?? []);
}

/** 이 값이 질문에 맞는 답인지. 맞으면 정리한 값, 아니면 null. answers: 선택지가 앞 답에 달린 질문(select)에 필요하다 */
export function normalizeAnswer(step: Step, raw: unknown, answers: Answers = {}): AnswerValue | null {
  if (step.kind === "choice" || step.kind === "select") {
    return typeof raw === "string" && stepOptions(step, answers).some((o) => o.value === raw) ? raw : null;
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

/**
 * 숫자 입력 칸의 글이 왜 안 되는지. 되면 null. 숫자가 아닌 글자("3천", "-5")는 읽지 않고 이유를 말한다 —
 * 버리고 숫자만 받으면 "3천"이 3만원이 된다.
 */
export function inputError(step: Step, raw: string): string | null {
  const t = raw.trim();
  if (!t) return "숫자를 넣어 주세요.";
  if (/[^\d,\s]/.test(t)) {
    return step.format === "manwon" ? "숫자만 넣을 수 있어요. 글자나 기호 없이 만원 단위 숫자로 적어 주세요. 예: 3천만원이면 3000" : "숫자만 넣을 수 있어요. 글자나 기호는 빼 주세요.";
  }
  const n = Number(t.replace(/[,\s]/g, ""));
  if (!Number.isInteger(n)) return "알맞은 숫자인지 확인해 주세요.";
  const show = (v: number) => (step.format === "manwon" ? formatManwon(v) : `${v.toLocaleString("ko-KR")}${step.unit ?? ""}`);
  if (step.min !== undefined && n < step.min) return `${show(step.min)} 이상으로 넣어 주세요.`;
  if (step.max !== undefined && n > step.max) return `${show(step.max)} 이하로 넣어 주세요.`;
  return null;
}

/**
 * id 질문의 답이 바뀌었을 때, 다시 물어야 하는 질문(topic.dependents)의 답을 지운다.
 * 예: 혼인 상태를 미혼으로 고치면 "부부 합산" 소득이 본인 소득으로 그대로 남지 않게 소득을 다시 묻는다.
 */
export function clearDependents(topic: Pick<Topic, "dependents">, answers: Answers, id: string): Answers {
  const drop = topic.dependents?.[id] ?? [];
  if (!drop.length) return answers;
  const out: Answers = {};
  for (const [k, v] of Object.entries(answers)) if (!drop.includes(k)) out[k] = v;
  return out;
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
    const v = normalizeAnswer(s, src[s.id], out);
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
export function answerLabel(step: Step, value: AnswerValue, answers: Answers = {}): string {
  if (step.kind === "choice" || step.kind === "select") return stepOptions(step, answers).find((o) => o.value === value)?.label ?? String(value);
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
  // 지난 날짜는 "D+90" 대신 "90일 지남" — 뜻이 바로 읽힌다
  return { date, dateText: dateLabel(date), dday: n < today ? `${today - n}일 지남` : dday(n, today) };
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

/** 질문에서 말뜻(한도·금리·대상 등)을 읽는다. 낱말이 하나도 없으면 빈 집합 */
export function intentsIn(text: string, intents: Record<string, string[]> = {}): Set<string> {
  const t = norm(text);
  const out = new Set<string>();
  for (const [kind, words] of Object.entries(intents)) if (words.some((w) => norm(w) && t.includes(norm(w)))) out.add(kind);
  return out;
}

/** 핵심어가 질문에 몇 겹으로 걸리는지. 0 이면 안 걸림. "a+b" 는 2, "a|b" 는 1 */
export function keyStrength(text: string, keys: string[] = []): number {
  const t = norm(text);
  let best = 0;
  for (const key of keys) {
    const parts = key.split("+");
    if (parts.every((p) => p.split("|").some((w) => t.includes(norm(w))))) best = Math.max(best, parts.length);
  }
  return best;
}

// 구어체 정리 — 끝말(어미)·조사·군말을 떼고 같은 낱말끼리 겹침을 본다. 낱말이 같은데 말끝이 달라 점수가 깎이는 것을 줄인다
const FILLER = new Set(["혹시", "그냥", "좀", "너무", "정말", "진짜", "제가", "저는", "저도", "근데", "그런데", "그리고", "아", "음"]);
const ENDING = /(이라도|이라고|인데요|인데|한데요|한데|는데요|는데|이라면|이면|해도|하면|하는|하나요|해요|돼요|되나요|될까요|됩니까|있나요|인가요|일까요|할까요|있어요|어요|나요|까요|예요|이에요|세요|습니까|니까)$/;
const PARTICLE = /(으로|에서|에게|한테|까지|부터|이랑|이나|이|가|은|는|을|를|도|에|로|와|과|만|의)$/;
export function coreText(s: string): string {
  return s
    .replace(/[?!.,~]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => {
      let x = tok;
      if (x.length > 2) x = x.replace(ENDING, "");
      if (x.length > 2) x = x.replace(PARTICLE, "");
      return x;
    })
    .filter((x) => x && !FILLER.has(x))
    .join("");
}

/** 이 질문과 한 답의 비슷한 정도(0~1) — 원문 그대로 겹침과 구어체 정리 뒤 겹침 가운데 높은 쪽 */
function scoreEntry(q: string, qCore: string, e: Pick<BankEntry, "q" | "alt">): number {
  let best = 0;
  for (const v of [e.q, ...e.alt]) best = Math.max(best, similarity(q, v), similarity(qCore, coreText(v)));
  return best;
}

const isCommon = (e: object) => {
  const p = (e as { product?: string }).product;
  return p === undefined || p === "common";
};

/**
 * 대상(tags)과 말뜻(intents)으로 후보를 좁힌다. loose 는 공통 답(product 가 common)에 한해 대상 낱말(tags)로 좁히지 않은 후보 — 핵심어가 걸린 공통 답은 대상 낱말이 질문에 없어도 볼 수 있게 한다
 * (예: "프리랜서도 월세 대출 가능한가요"의 프리랜서 답에는 "월세"라는 낱말이 없다).
 * not: 이 낱말이 질문에 있으면 그 답은 후보에서 뺀다(예: "청년월세지원"을 청년 보증부월세 답으로 잘못 잇지 않게).
 */
function candidates<T extends Pick<BankEntry, "q" | "alt" | "kind" | "not"> & { product?: string }>(q: string, all: T[], tags: string[], intents?: Record<string, string[]>) {
  const nq = norm(q);
  const tagged = tags.some((t) => q.includes(t));
  const want = intentsIn(q, intents);
  const keep = (e: T) => !e.not?.some((w) => nq.includes(norm(w))) && (!want.size || !e.kind || want.has(e.kind));
  const entries = narrowBank(q, all, tags).filter(keep);
  // 특정 상품 전용 답(product 가 common 이 아닌 것)은 대상 낱말을 지켜야 한다("신혼 버팀목 한도"에 일반 버팀목 한도 답이 핵심어만으로 나가면 안 된다). 공통 답만 대상 낱말과 상관없이 핵심어로 찾는다
  const narrowed = new Set(entries);
  const loose = all.filter((e) => keep(e) && (narrowed.has(e) || isCommon(e)));
  return { entries, loose, want, tagged };
}

/** 대상 낱말과 말뜻이 둘 다 있는 질문은 이 점수부터 고른다(MIN_SCORE 보다 낮다 — 둘이 이미 후보를 좁혔으므로) */
export const ASSIST_SCORE = 0.35;
/**
 * 핵심어가 걸린 답과 문장 겹침 1등이 다를 때, 1등이 핵심어 답보다 이만큼 이상 앞서면 고르지 않는다(1등이 더 가깝다는 뜻이라 핵심어 답을 우기지 않는다).
 * 이보다 차이가 작으면 말투 차이로 보고 핵심어 답을 고른다.
 */
export const KEY_GAP = 0.15;
/** 이 점수 이상이면 거의 같은 문장으로 보고 핵심어가 달라도 1등을 믿는다 */
export const NEAR_EXACT = 0.7;

/**
 * 질문 글에 가장 가까운 답. 애매하면(점수가 낮거나 1·2등이 비슷하면) 고르지 않고 null — 엉뚱한 답보다 '모르겠다'가 낫다.
 * 순서: 1) 문장 겹침이 충분하면 고른다 2) 대상 낱말+말뜻이 있고 겹침이 어느 정도면 고른다 3) 핵심어가 한 답에만 걸리면 고른다.
 */
export function matchBank<T extends Pick<BankEntry, "id" | "q" | "alt" | "keys" | "kind" | "not">>(text: string, all: T[], tags: string[] = [], intents?: Record<string, string[]>): { entry: T; score: number } | null {
  const q = text.trim();
  if (q.length < 4) return null;
  const { entries, loose, want, tagged } = candidates(q, all, tags, intents);
  const qCore = coreText(q);
  const scored = entries.map((e) => ({ e, s: scoreEntry(q, qCore, e), k: keyStrength(q, e.keys) }));
  // 대상 낱말이 없는 질문은 특정 상품 전용 답을 문장 틀만 닮았다고 고르지 않는다 — 핵심어가 걸리거나 거의 같은 문장일 때만 남긴다
  const ranked = scored.filter((x) => tagged || x.k > 0 || x.s >= NEAR_EXACT || isCommon(x.e)).sort((a, b) => b.s - a.s);
  // 핵심어 후보 — 대상 낱말로 좁히기 전 후보에서도 찾는다
  const hits = loose
    .map((e) => ({ e, s: scoreEntry(q, qCore, e), k: keyStrength(q, e.keys) }))
    .filter((x) => x.k > 0)
    .sort((a, b) => b.k - a.k || b.s - a.s);
  const [first, second] = ranked;
  const clear = !second || (first !== undefined && first.s - second.s >= MIN_MARGIN - 1e-9);
  // 1등 문장에는 핵심어가 안 걸렸는데 다른 답에는 걸렸다면, 1등이 거의 같은 문장이 아닌 한 "물음 틀"만 닮은 것으로 보고 핵심어 쪽을 먼저 따진다
  const vetoed = first !== undefined && first.k === 0 && hits.length > 0 && first.s < NEAR_EXACT;
  if (first && !vetoed && first.s >= MIN_SCORE && clear) return { entry: first.e, score: first.s };
  if (first && !vetoed && tagged && want.size && first.e.kind && first.s >= ASSIST_SCORE) {
    // 말뜻이 같은 종류의 이웃 답과는 MIN_MARGIN, 종류가 없는 이웃 답과는 그 절반만큼만 앞서면 된다(종류가 맞는다는 근거가 하나 더 있다)
    const rest = ranked.slice(1);
    const kinded = rest.find((x) => x.e.kind);
    const neutral = rest.find((x) => !x.e.kind);
    if ((!kinded || first.s - kinded.s >= MIN_MARGIN - 1e-9) && (!neutral || first.s - neutral.s >= MIN_MARGIN / 2 - 1e-9)) return { entry: first.e, score: first.s };
  }
  const [best, next] = hits;
  if (best) {
    const alone = !next || best.k > next.k || best.s - next.s >= MIN_MARGIN - 1e-9;
    const conflict = first !== undefined && first.e.id !== best.e.id && first.s - best.s >= KEY_GAP;
    if (alone && !conflict) return { entry: best.e, score: Math.max(best.s, 0.05) };
  }
  return null;
}

/** 자신 있게 고르지는 못해도 비슷한 질문이 있으면 "혹시 이런 질문인가요?" 로 보여 줄 후보(점수 순). 고르는 것은 사용자다 */
export function suggestBank<T extends Pick<BankEntry, "id" | "q" | "alt" | "keys" | "kind" | "not">>(text: string, all: T[], limit = 3, min = 0.25, tags: string[] = [], intents?: Record<string, string[]>): { entry: T; score: number }[] {
  const q = text.trim();
  if (q.length < 3) return [];
  const { entries } = candidates(q, all, tags, intents);
  const qCore = coreText(q);
  return entries
    .map((e) => ({ entry: e, score: scoreEntry(q, qCore, e), k: keyStrength(q, e.keys) }))
    .filter((x) => x.score >= min || (x.k > 0 && x.score >= 0.1))
    .sort((a, b) => b.k - a.k || b.score - a.score)
    .slice(0, limit)
    .map(({ entry, score }) => ({ entry, score }));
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
