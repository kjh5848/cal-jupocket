/**
 * 입주청소·이사청소 견적 — 작업 범위 조건 정리본을 만든다. 금액·시세는 다루지 않는다.
 * 견적 비교는 moving-quote.ts compareQuotes() 를 항목 목록만 바꿔 쓴다.
 * 근거: 한국소비자원 「청소·하수도위생서비스, 현장 추가 비용 요구 주의하세요!」(2026-07-21 게시).
 */
import { dateInfo } from "./moving-quote";

export const CLEAN_KINDS = [
  { id: "movein", label: "입주청소" },
  { id: "moveout", label: "이사청소" },
] as const;
export type CleanKind = (typeof CLEAN_KINDS)[number]["id"];

export const HOUSE_STATES = [
  { id: "newBuild", label: "신축 첫 입주" },
  { id: "lived", label: "살던 집" },
  { id: "afterRemodel", label: "인테리어 공사 직후" },
] as const;
export type HouseState = (typeof HOUSE_STATES)[number]["id"];

/** 범위 체크 목록 — 조건표와 견적 비교가 같은 목록을 쓴다. */
export const CLEAN_SCOPE = [
  { id: "kitchen", label: "주방 후드·싱크대 안" },
  { id: "grout", label: "화장실 줄눈·곰팡이" },
  { id: "window", label: "창틀·방충망" },
  { id: "veranda", label: "베란다·다용도실" },
  { id: "builtin", label: "붙박이장 안" },
  { id: "sticker", label: "스티커·시트지 제거" },
  { id: "odor", label: "새집 냄새 관련 작업" },
  { id: "floor", label: "바닥 왁스·코팅" },
] as const;

/** 견적 비교 항목 = 범위 + 부가세 */
export const CLEAN_COMPARE_ITEMS: { id: string; label: string }[] = [...CLEAN_SCOPE, { id: "vat", label: "부가세" }];

export type YesNo = "yes" | "no" | "";

export interface CleaningInput {
  kind: CleanKind;
  pyeong: number | null;
  state: HouseState;
  rooms: number | null;
  bathrooms: number | null;
  verandas: number | null;
  scope: string[];
  date: string;
  elevator: YesNo;
  parking: YesNo;
  other: string;
}

export const ASK_ON_QUOTE = [
  "포함 범위와 제외 범위",
  "현장에서 추가 요금이 붙는 조건과 금액",
  "계약금과 잔금",
  "작업 인원과 예상 시간",
  "재작업(A/S) 기준",
];

/** 소비자원 게시글에서 쓰는 단 한 문장의 근거 수치 */
export const KCA_EXTRA_FEE_SHARE = "24.3%";

const count = (n: number | null, unit: string) => (n !== null && n >= 0 ? `${n}${unit}` : "미정");
const yn = (v: YesNo, yes: string, no: string) => (v === "yes" ? yes : v === "no" ? no : "미정");

export function buildCleaningText(i: CleaningInput): string {
  const kind = CLEAN_KINDS.find((k) => k.id === i.kind)?.label ?? "";
  const state = HOUSE_STATES.find((s) => s.id === i.state)?.label ?? "";
  const scope = CLEAN_SCOPE.filter((s) => i.scope.includes(s.id)).map((s) => s.label);
  const di = dateInfo(i.date);
  const dateLine = !i.date ? "미정" : di ? `${i.date} (${di.weekday}요일, ${di.weekend ? "주말" : "평일"})` : i.date;
  const lines = [
    "[청소 견적 조건]",
    `- 청소 종류: ${kind}`,
    `- 집 크기: ${i.pyeong && i.pyeong > 0 ? `${i.pyeong}평` : "미정"}`,
    `- 집 상태: ${state}`,
    `- 방 ${count(i.rooms, "개")}, 화장실 ${count(i.bathrooms, "개")}, 베란다 ${count(i.verandas, "개")}`,
    `- 요청 작업 범위: ${scope.length ? scope.join(", ") : "기본 청소만(추가 작업 없음)"}`,
    `- 희망 날짜: ${dateLine}`,
    `- 엘리베이터: ${yn(i.elevator, "있음", "없음")}`,
    `- 주차: ${yn(i.parking, "가능", "불가")}`,
    ...(i.other.trim() ? [`- 기타 요청: ${i.other.trim()}`] : []),
    "",
    "위 조건 그대로 견적을 내 주시고, 포함된 작업과 포함되지 않은 작업을 나눠 적어 주세요.",
    "",
    "[견적에 적어 달라고 할 것]",
    ...ASK_ON_QUOTE.map((q) => `- ${q}`),
  ];
  return lines.join("\n");
}

/** 견적 신청이 접수되는 날짜 범위 — 텐핑 청소 광고 지침(2026-12-11 확인): 이사 일정이 접수 기준 60일 이후이거나 미정이면 무효. */
export const QUOTE_WINDOW_DAYS = 60;

/** 희망 날짜(yyyy-mm-dd)가 오늘부터 60일 안(오늘 포함)인가. 비었거나 지난 날짜면 false. */
export function withinQuoteWindow(date: string, today: Date = new Date()): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return false;
  const d = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const t = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.round((d - t) / 86_400_000);
  return diff >= 0 && diff <= QUOTE_WINDOW_DAYS;
}
