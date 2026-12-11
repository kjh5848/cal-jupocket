/**
 * 이사 견적 계약금·취소 배상 — 이사화물 표준약관 제6조(계약금 10%)·제9조(계약 해제) (rates: moving-terms-2026.json).
 * 표준약관은 권고사항이고 당사자 간 계약이 우선한다. 이사 비용 시세는 다루지 않는다.
 * 고객 쪽은 '통지 없음' 조항이 없어 null 로 둔다.
 */
import r from "../rates/moving-terms-2026.json";
import { isSonDay } from "./moving";

export type CancelTiming = "twoDaysBefore" | "oneDayBefore" | "sameDay" | "noNotice";

export const TIMINGS: { key: CancelTiming; label: string }[] = [
  { key: "twoDaysBefore", label: "인수일 2일 전까지 통지" },
  { key: "oneDayBefore", label: "인수일 1일 전까지 통지" },
  { key: "sameDay", label: "인수일 당일 통지" },
  { key: "noNotice", label: "당일에도 통지 없음" },
];

export interface MovingQuoteInput {
  /** 견적 금액(운임 등 합계액) */
  quote: number;
  /** 낸(요구받은) 계약금 — 없으면 표준약관 기준 계약금으로 */
  deposit?: number;
}

export interface TimingRow {
  key: CancelTiming;
  label: string;
  /** 고객 쪽 배수. 조항이 없으면 null */
  customerMultiple: number | null;
  /** 내가 취소하면 무는 돈. 조항이 없으면 null */
  customerPays: number | null;
  businessMultiple: number;
  /** 업체가 취소하면 받을 수 있는 배상(계약금 환급은 별도) */
  businessPays: number;
}

export interface MovingQuoteResult {
  quote: number;
  /** 표준약관 기준 계약금(견적의 10%, 원 미만 버림) */
  standardDeposit: number;
  /** 배상 계산에 쓴 계약금 */
  deposit: number;
  /** 입력한 계약금이 있었는지 */
  depositGiven: boolean;
  /** 입력한 계약금 − 기준 계약금 (양수면 기준보다 많음) */
  depositDiff: number;
  rows: TimingRow[];
}

const clean = (n?: number) => Math.max(0, Math.floor(n ?? 0));

export function standardDeposit(quote: number): number {
  return Math.floor(clean(quote) * r.depositRate);
}

export function movingQuote(input: MovingQuoteInput): MovingQuoteResult {
  const quote = clean(input.quote);
  const std = standardDeposit(quote);
  const given = input.deposit !== undefined && Number.isFinite(input.deposit) && input.deposit > 0;
  const deposit = given ? clean(input.deposit) : std;
  const rows: TimingRow[] = TIMINGS.map(({ key, label }) => {
    const cm = r.customerCancel[key];
    const bm = r.businessCancel[key];
    return {
      key,
      label,
      customerMultiple: cm,
      customerPays: cm === null ? null : deposit * cm,
      businessMultiple: bm,
      businessPays: deposit * bm,
    };
  });
  return { quote, standardDeposit: std, deposit, depositGiven: given, depositDiff: deposit - std, rows };
}

/* ───────── 항목 목록 — 조건표와 견적 비교가 같은 목록에서 만든다 ───────── */

export interface ServiceItem {
  id: string;
  label: string;
  /** 조건표의 '추가 작업' 체크칸으로 쓰는지 */
  extraWork: boolean;
}

export const SERVICE_ITEMS: ServiceItem[] = [
  { id: "ladder", label: "사다리차", extraWork: false },
  { id: "packingMaterial", label: "포장 자재", extraWork: false },
  { id: "aircon", label: "에어컨 이전 설치", extraWork: true },
  { id: "waste", label: "폐기물 처리", extraWork: true },
  { id: "cleaning", label: "입주청소", extraWork: true },
  { id: "storage", label: "보관", extraWork: true },
  { id: "special", label: "피아노 등 특수 화물", extraWork: false },
  { id: "vat", label: "부가세", extraWork: false },
];

export const itemLabel = (id: string): string => SERVICE_ITEMS.find((i) => i.id === id)?.label ?? id;

export const MOVE_TYPES = [
  { id: "full", label: "포장이사" },
  { id: "half", label: "반포장이사" },
  { id: "general", label: "일반이사" },
  { id: "storage", label: "보관이사" },
] as const;
export type MoveType = (typeof MOVE_TYPES)[number]["id"];

export const BIG_ITEMS = [
  { id: "fridge", label: "냉장고" },
  { id: "washer", label: "세탁기" },
  { id: "bed", label: "침대" },
  { id: "wardrobe", label: "옷장" },
  { id: "sofa", label: "소파" },
  { id: "piano", label: "피아노" },
  { id: "aircon", label: "에어컨" },
] as const;

export const DISTANCES = [
  { id: "sameCity", label: "같은 시·구" },
  { id: "otherCity", label: "다른 시·도" },
] as const;
export type Distance = (typeof DISTANCES)[number]["id"];

export type ElevatorAnswer = "yes" | "no" | "";

export interface Place {
  /** 층수(숫자). 비우면 null */
  floor: number | null;
  elevator: ElevatorAnswer;
  ladder: boolean;
}

export interface ConditionInput {
  type: MoveType;
  pyeong: number | null;
  bigItems: string[];
  bigOther: string;
  from: Place;
  to: Place;
  distance: Distance;
  distanceNote: string;
  /** YYYY-MM-DD, 없으면 "" */
  date: string;
  extras: string[];
}

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

export interface DateInfo {
  weekday: string;
  weekend: boolean;
  /** 손없는날이면 true, 아니면 false, 음력 표 범위 밖이면 null */
  lucky: boolean | null;
}

/** 이사 날짜의 요일·주말 여부. 손없는날은 src/lib/moving.ts isSonDay 를 쓰고, 표 밖이면 null. */
export function dateInfo(date: string): DateInfo | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const t = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(t)) return null;
  const dow = new Date(t).getUTCDay();
  let lucky: boolean | null = null;
  try {
    lucky = isSonDay(date);
  } catch {
    lucky = null;
  }
  return { weekday: WEEK[dow], weekend: dow === 0 || dow === 6, lucky };
}

function placeLine(p: Place): string {
  const parts: string[] = [];
  parts.push(p.floor && p.floor > 0 ? `${p.floor}층` : "층수 미정");
  parts.push(p.elevator === "yes" ? "엘리베이터 있음" : p.elevator === "no" ? "엘리베이터 없음" : "엘리베이터 여부 미정");
  parts.push(p.ladder ? "사다리차 필요" : "사다리차 필요 없음");
  return parts.join(", ");
}

/** 업체에 그대로 보낼 수 있는 조건 정리 글. 금액·시세는 쓰지 않는다. */
export function buildConditionText(i: ConditionInput): string {
  const type = MOVE_TYPES.find((t) => t.id === i.type)?.label ?? "";
  const big = [
    ...BIG_ITEMS.filter((b) => i.bigItems.includes(b.id)).map((b) => b.label),
    ...(i.bigOther.trim() ? [i.bigOther.trim()] : []),
  ];
  const dist = DISTANCES.find((d) => d.id === i.distance)?.label ?? "";
  const di = dateInfo(i.date);
  const dateLine = !i.date
    ? "미정"
    : di
      ? `${i.date} (${di.weekday}요일, ${di.weekend ? "주말" : "평일"}${di.lucky === null ? "" : di.lucky ? ", 손없는날" : ", 손없는날 아님"})`
      : i.date;
  const extras = SERVICE_ITEMS.filter((s) => s.extraWork && i.extras.includes(s.id)).map((s) => s.label);

  const lines = [
    "[이사 견적 조건]",
    `- 이사 종류: ${type}`,
    `- 집 크기: ${i.pyeong && i.pyeong > 0 ? `${i.pyeong}평` : "미정"}`,
    `- 큰 짐: ${big.length ? big.join(", ") : "없음"}`,
    `- 출발지: ${placeLine(i.from)}`,
    `- 도착지: ${placeLine(i.to)}`,
    `- 이동 거리: ${dist}${i.distanceNote.trim() ? ` (${i.distanceNote.trim()})` : ""}`,
    `- 이사 날짜: ${dateLine}`,
    `- 추가 작업: ${extras.length ? extras.join(", ") : "없음"}`,
    "",
    "위 조건 그대로 견적을 내 주시고, 견적에 포함된 항목과 포함되지 않은 항목을 나눠 적어 주세요.",
    "",
    "[견적서에 적어 달라고 할 것]",
    ...r.quoteItems.map((q) => `- ${q}`),
  ];
  return lines.join("\n");
}

/* ───────── 받은 견적 비교 ───────── */

export interface QuoteEntry {
  name: string;
  amount: number;
  /** 포함된 항목 id */
  included: string[];
}

export interface CompareResult {
  /** 금액을 넣은 견적만 */
  quotes: { name: string; amount: number; diffWon: number; diffPct: number; lowest: boolean }[];
  /** 항목별 포함 여부 — 견적 순서대로 */
  matrix: { id: string; label: string; included: boolean[]; differs: boolean }[];
  /** 견적별로, 다른 견적은 모두 포함했는데 이 견적에만 빠진 항목 */
  onlyMissing: { name: string; labels: string[] }[];
  /** 견적마다 포함 여부가 다른 항목 — 같은 조건으로 맞춰 다시 물어볼 항목 */
  reask: string[];
}

/** 비교할 항목 목록은 인자로 받는다(기본은 이사 항목). 입주청소 쪽도 이 함수를 쓴다. */
export function compareQuotes(entries: QuoteEntry[], items: { id: string; label: string }[] = SERVICE_ITEMS): CompareResult {
  const list = entries
    .map((e, idx) => ({ ...e, name: e.name.trim() || `견적 ${String.fromCharCode(65 + idx)}`, amount: clean(e.amount) }))
    .filter((e) => e.amount > 0);
  const min = list.length ? Math.min(...list.map((e) => e.amount)) : 0;
  const quotes = list.map((e) => ({
    name: e.name,
    amount: e.amount,
    diffWon: e.amount - min,
    diffPct: min > 0 ? Math.round(((e.amount - min) / min) * 1000) / 10 : 0,
    lowest: e.amount === min,
  }));
  const matrix = items.map((s) => {
    const included = list.map((e) => e.included.includes(s.id));
    return { id: s.id, label: s.label, included, differs: included.some((x) => x) && included.some((x) => !x) };
  });
  const onlyMissing = list.map((e, qi) => ({
    name: e.name,
    labels: list.length < 2 ? [] : matrix.filter((m) => !m.included[qi] && m.included.every((x, j) => j === qi || x)).map((m) => m.label),
  }));
  return { quotes, matrix, onlyMissing, reask: matrix.filter((m) => m.differs).map((m) => m.label) };
}
