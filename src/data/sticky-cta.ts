/**
 * 글 아래 고정 유도 버튼(components/StickyCta.astro) 항목.
 *
 * 규칙(2026-11-30 결정)
 * - 문구는 "대상·조건 + 금액" 다음에 확인·계산. "받기·신청하기·누구나·무조건·100%·공식" 은 쓰지 않는다.
 * - 목적지는 사이트 안에 이미 있는 도구·글 하나. 외부 사이트·광고·제휴로는 보내지 않는다.
 * - 문구 속 숫자는 rates JSON 에서 읽어 만든다. 어느 값인지는 numbers 에 적고, 테스트가 JSON 과 대조한다.
 * - 기간이 있는 문구는 날짜 조건을 둔다. 판단은 방문한 사람의 오늘(한국 시간) — lib/sticky-cta-date.ts.
 * - 한 페이지에 맞는 항목이 여럿이면 우선순위가 높은 하나만 뜬다(날짜 조건을 통과한 것 중에서).
 * - 이 목록에 없는 글에는 아무것도 띄우지 않는다.
 */
import earned from "../rates/earned-incentive-2026.json";
import child from "../rates/child-incentive-2026.json";
import yearEnd from "../rates/year-end-2026.json";
import lt from "../rates/local-tax-2026.json";
import housing from "../rates/housing-loans-2026.json";
import { schedule } from "../lib/child-incentive";
import { iso } from "../lib/tax-deadline";
import { effectivePrepayRate, TAX_YEAR } from "../lib/vehicle-tax";
import { isActiveOn, type DateWindow } from "../lib/sticky-cta-date";

/** 문구에 들어간 숫자 하나의 출처 */
export interface CtaNumber {
  /** 문구에 적힌 글자(예: "330만원") */
  text: string;
  /** 원문 값 */
  value: number;
  /** 어느 JSON 의 어느 필드인지 (테스트가 이 경로로 다시 읽어 대조한다) */
  source: string;
}

export interface StickyCtaItem extends DateWindow {
  id: string;
  /** 붙는 글(정확한 경로). 목록에 없는 글에는 뜨지 않는다 */
  pages: string[];
  /** 출처 표시 옆에 작게 붙는 주제(예: "근로장려금") */
  topic: string;
  /** 한 줄 문구. 모바일 360px 폭에서 한 줄에 들어가는 길이(22자 안팎) */
  label: string;
  /** 버튼 말 — 모바일은 그대로, PC 는 뒤에 "하기"를 붙인다 */
  action: "확인" | "계산";
  /** 사이트 안 경로 */
  href: string;
  /** 문구 속 숫자의 출처. 숫자 없는 문구는 빈 배열 */
  numbers: CtaNumber[];
  /** 클수록 먼저 */
  priority: number;
}

/** 70000000 → "7천만원", 44000000 → "4,400만원", 3300000 → "330만원" */
export function manwon(n: number): string {
  const man = Math.round(n / 10_000);
  if (man >= 1000 && man < 10_000 && man % 1000 === 0) return `${man / 1000}천만원`;
  return `${man.toLocaleString("en-US")}만원`;
}

const g = (p: string) => `/guide/${p}/`;

// ── 숫자(전부 JSON 에서) ───────────────────────────────────────
const EARNED_MAX = earned.formula.dual.max;
const EARNED_UNDER = earned.eligibility.totalIncomeUnder.dual;
const CHILD_MAX = child.formula.perChildMax;
const CHILD_UNDER = child.eligibility.totalIncomeUnder;
const RENT_LOW = yearEnd.rent.rates.low;
const RENT_BASE = yearEnd.rent.rates.base;
const LOAN_COUNT = housing.products.length;

/** 근로장려금 기한후 신청이 끝나는 날(일정은 법 조문에서 계산한 값) — 이 날까지만 금액 문구를 띄운다 */
const EARNED_LATE_TO = iso(schedule(earned.year - 1).lateTo);

/** 1월 연납 실제 공제율(%) — 연세액 × 남은 일수 비율 × 이자율. 다음 1월 기준 */
const PREPAY_JAN_PCT = Math.round(effectivePrepayRate("jan", TAX_YEAR + 1) * 1000) / 10;

/** 연납 1월 창의 기한 달 — 문구의 "1월" */
const JAN_MONTH = lt.vehicleTax.prepayDiscount.windows[0].deadlineMonth;

const pct = (r: number) => String(Math.round(r * 100));

export const STICKY_CTA: StickyCtaItem[] = [
  {
    id: "earned-amount",
    pages: [g("earned-incentive")],
    topic: "근로장려금",
    label: `맞벌이 소득 ${manwon(EARNED_UNDER)} 미만 최대 ${manwon(EARNED_MAX)}`,
    action: "계산",
    href: g("earned-incentive-amount"),
    numbers: [
      { text: manwon(EARNED_UNDER), value: EARNED_UNDER, source: "earned-incentive-2026.json#eligibility.totalIncomeUnder.dual" },
      { text: manwon(EARNED_MAX), value: EARNED_MAX, source: "earned-incentive-2026.json#formula.dual.max" },
    ],
    priority: 80,
    // 기한후 신청이 끝나면 이 문구는 내려간다(아래 earned-next 가 이어받는다)
    showUntil: EARNED_LATE_TO,
  },
  {
    id: "earned-next",
    pages: [g("earned-incentive")],
    topic: "근로장려금",
    label: "소득 적은 가구, 신청 전에 내 금액 미리",
    action: "계산",
    href: g("earned-incentive-amount"),
    numbers: [],
    priority: 70,
  },
  {
    id: "child-amount",
    pages: [g("child-incentive")],
    topic: "자녀장려금",
    label: `소득 ${manwon(CHILD_UNDER)} 미만, 자녀 1명당 최대 ${manwon(CHILD_MAX)}`,
    action: "계산",
    href: g("child-incentive-amount"),
    numbers: [
      { text: manwon(CHILD_UNDER), value: CHILD_UNDER, source: "child-incentive-2026.json#eligibility.totalIncomeUnder" },
      { text: manwon(CHILD_MAX), value: CHILD_MAX, source: "child-incentive-2026.json#formula.perChildMax" },
    ],
    priority: 70,
    showUntil: EARNED_LATE_TO,
  },
  {
    id: "child-next",
    pages: [g("child-incentive")],
    topic: "자녀장려금",
    label: "자녀 둔 소득 적은 가구, 신청 전에 미리",
    action: "계산",
    href: g("child-incentive-amount"),
    numbers: [],
    priority: 60,
  },
  {
    id: "year-end",
    pages: [
      g("year-end-settlement"),
      g("year-end-income-deduction"),
      g("year-end-refund-date"),
      g("medical-credit"),
      g("medical-credit-limit"),
      g("education-credit"),
      g("donation-credit"),
      g("hometown-donation-credit"),
      g("religious-donation-credit"),
      g("family-deduction"),
      g("cash-receipt"),
      g("earned-income-tax"),
      g("pension-savings-tax-credit"),
      g("irp-tax-credit"),
    ],
    topic: "연말정산",
    label: "직장인, 내 연말정산 환급액 미리",
    action: "계산",
    href: g("year-end-calculator"),
    numbers: [],
    priority: 50,
  },
  {
    id: "rent-credit",
    pages: [g("monthly-rent-brokerage-fee"), g("year-end-income-deduction")],
    topic: "월세 세액공제",
    label: `무주택 월세 직장인, 세액공제 ${pct(RENT_BASE)}~${pct(RENT_LOW)}%`,
    action: "확인",
    href: g("year-end-calculator"),
    numbers: [
      { text: pct(RENT_BASE), value: RENT_BASE, source: "year-end-2026.json#rent.rates.base" },
      { text: pct(RENT_LOW), value: RENT_LOW, source: "year-end-2026.json#rent.rates.low" },
    ],
    priority: 60,
  },
  {
    id: "car-prepay",
    pages: [g("vehicle-tax"), g("electric-car-tax"), g("electric-car-tax-calculator")],
    topic: "자동차세 연납",
    label: `${JAN_MONTH}월 연납 공제 약 ${PREPAY_JAN_PCT}%, 내 차 세금`,
    action: "계산",
    href: g("vehicle-tax-prepay"),
    numbers: [
      { text: "1", value: JAN_MONTH, source: "local-tax-2026.json#vehicleTax.prepayDiscount.windows.0.deadlineMonth" },
      { text: String(PREPAY_JAN_PCT), value: PREPAY_JAN_PCT, source: "local-tax-2026.json#vehicleTax.prepayDiscount(interestRate, windows[jan])" },
    ],
    priority: 60,
    // 연납은 1월(16~31일)에 낸다. 안내가 필요한 12~1월에만
    yearlyFrom: "12-01",
    yearlyUntil: "01-31",
  },
  {
    id: "refund-lookup",
    pages: [g("national-tax-refund"), g("income-tax-refund-guide"), g("33-settlement")],
    topic: "세금 환급",
    label: "내 환급금 조회 방법",
    action: "확인",
    href: g("tax-refund-lookup"),
    numbers: [],
    priority: 40,
  },
  {
    id: "parental-leave",
    pages: [g("parental-leave-pay")],
    topic: "육아휴직 급여",
    label: "육아휴직 급여, 내 급여 기준으로",
    action: "계산",
    href: g("parental-leave-pay-calculator"),
    numbers: [],
    priority: 50,
  },
  {
    id: "housing-loan",
    pages: [
      g("hug-jeonse-checklist"),
      g("newborn-special-loan"),
      g("didimdol-loan-conditions"),
      g("youth-beotimmok-jeonse"),
      g("newlywed-jeonse-loan"),
      g("beotimmok-apply-deadline"),
      g("youth-wolse-loan"),
      g("hug-jeonse-guarantee-calculator"),
      g("jeonse-special-clauses"),
      g("move-in-report"),
      g("monthly-rent-brokerage-fee"),
      g("moving-checklist"),
      g("moving-lucky-day"),
      g("packing-vs-half-packing"),
    ],
    topic: "전월세 대출",
    label: `버팀목·디딤돌 ${LOAN_COUNT}종, 내 조건으로`,
    action: "확인",
    href: "/tools/housing-loan-finder/",
    numbers: [{ text: String(LOAN_COUNT), value: LOAN_COUNT, source: "housing-loans-2026.json#products.length" }],
    priority: 50,
  },
];

const norm = (p: string) => (p.endsWith("/") ? p : `${p}/`);

/** 이 글에 붙을 수 있는 항목 — 우선순위 순. 목적지가 이 글 자신인 항목은 뺀다 */
export function candidatesFor(path: string, items: StickyCtaItem[] = STICKY_CTA): StickyCtaItem[] {
  const p = norm(path);
  return items
    .filter((i) => i.pages.includes(p) && norm(i.href) !== p)
    .sort((a, b) => b.priority - a.priority);
}

/** 오늘(YYYY-MM-DD) 실제로 뜰 하나. 없으면 null */
export function pickFor(path: string, ymd: string, items: StickyCtaItem[] = STICKY_CTA): StickyCtaItem | null {
  return candidatesFor(path, items).find((i) => isActiveOn(i, ymd)) ?? null;
}
