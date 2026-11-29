/**
 * 단계형 안내 도구의 틀 — 주제에 상관없는 부분만 둔다.
 *
 * 질문(Step)을 하나씩 묻고, 답(Answers)이 다 모이면 주제(Topic)의 evaluate 가 결과(Result)를 낸다.
 * 주제별 내용(질문 문구·규칙·숫자)은 주제 파일(lib/housing-loans.ts 등)에 두고, 화면(scripts/guide-chat.ts)은
 * 이 틀만 안다. 다음 주제는 Topic 하나를 만들어 lib/guide-topics.ts 에 꽂는다.
 * 순수 함수만 있다(DOM·네트워크 없음).
 */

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
  kind: "choice" | "number";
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
}

export interface Section {
  title: string;
  note?: string;
  items: { text: string; sub?: string; url?: string }[];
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
  /** "조건에 맞아 보이는 결과가 없을 때" 안내 */
  empty: { text: string; linkLabel: string; url: string };
}

/** 지금 물어야 하는 질문들(when 통과) — 순서는 steps 순서 */
export function visibleSteps(topic: Topic, answers: Answers): Step[] {
  return topic.steps.filter((s) => !s.when || s.when(answers));
}

export const isAnswered = (answers: Answers, id: string): boolean => answers[id] !== undefined;

/** 아직 답하지 않은 첫 질문. 없으면 null(=다 답함) */
export function nextStep(topic: Topic, answers: Answers): Step | null {
  return visibleSteps(topic, answers).find((s) => !isAnswered(answers, s.id)) ?? null;
}

export const isComplete = (topic: Topic, answers: Answers): boolean => nextStep(topic, answers) === null;

export function stepText(step: Step, answers: Answers): string {
  return typeof step.text === "function" ? step.text(answers) : step.text;
}

/** 이 값이 질문에 맞는 답인지. 맞으면 정리한 값, 아니면 null */
export function normalizeAnswer(step: Step, raw: unknown): AnswerValue | null {
  if (step.kind === "choice") {
    return typeof raw === "string" && step.options?.some((o) => o.value === raw) ? raw : null;
  }
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw.replace(/,/g, "")) : NaN;
  if (!Number.isFinite(n) || !Number.isInteger(n)) return null;
  if (step.min !== undefined && n < step.min) return null;
  if (step.max !== undefined && n > step.max) return null;
  return n;
}

/** 지금 묻지 않는 질문의 답을 지운다(앞 답이 바뀌어 질문이 사라졌을 때) */
export function pruneAnswers(topic: Topic, answers: Answers): Answers {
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
export function sanitizeAnswers(topic: Topic, saved: unknown): Answers {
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
  if (typeof value !== "number") return String(value);
  return step.format === "manwon" ? formatManwon(value) : `${value.toLocaleString("ko-KR")}${step.unit ?? ""}`;
}
