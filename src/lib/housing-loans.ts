/**
 * 전월세·구입 대출 찾기 — 주택도시기금 9개 상품의 조건 규칙(주제 묶음).
 *
 * 숫자(금액·금리·나이)는 전부 rates/housing-loans-2026.json 에서 읽는다(기금포털 '대출안내' 원문과 2026-11-29 대조).
 * 여기에 숫자를 적지 않는다. 예외는 아래 LTV·나이 경계 상수뿐이다.
 * "받을 수 있다/없다"고 단정하지 않는다 — 상태는 fit(조건에 맞아 보여요) · check(확인이 필요해요) · out(이 조건은 벗어나요).
 * 최종 판단은 은행·보증기관 심사다. 순수 함수만 있고 DOM 은 없다.
 */
import raw from "../rates/housing-loans-2026.json";
import docsRaw from "../rates/housing-loan-docs-2026.json";
import answersRaw from "./housing-loan-answers.json";
import { TERMS } from "./housing-loan-terms";
import { scheduleFor } from "./housing-loan-schedule";
import { formatManwon, formatWonAsManwon, type Answers, type DocGuide, type Option, type QaConfig, type Result, type Section, type Step, type Topic } from "./guide-engine";

type Region<T = number> = { capital: T; other: T };

interface Income {
  max: number;
  twoChildMax?: number;
  newlywedMax?: number;
  firstHomeMax?: number;
  applicantOnlyMax?: number;
  applicantOnlySurchargePct?: number;
  dualMax?: number;
  dualEachMax?: number;
}

export interface Product {
  id: string;
  name: string;
  kind: "jeonse" | "wolse" | "buy";
  /** 신청시기 규칙(lib/housing-loan-schedule.ts): rent=잔금·전입 빠른 날부터 · contract-end=계약 만기일 이내 · buy=소유권이전등기 전 */
  applyRule: "rent" | "contract-end" | "buy";
  url: string;
  requires: { newlywed?: boolean; firstHome?: boolean; birthWithin2y?: boolean; ageMin?: number; ageMax?: number; solo?: boolean; notSoloUnder30?: boolean };
  income: Income;
  assetCap: number;
  areaMax: number;
  depositMax?: Region;
  depositMaxBoost?: Region;
  limit?: Region;
  limitBoost?: Region;
  limitFirstHome?: number;
  ratioPct?: number;
  ratioPctBoost?: number;
  monthlyRentMax?: number;
  rentLoan?: { max: number; monthlyMax: number; freeUpTo?: number; ratePctOver?: number };
  priceMax?: number;
  priceMaxBoost?: number;
  soloOver30?: { areaMax: number; priceMax: number; limit: number; limitFirstHome: number };
  under25Solo?: { areaMax: number; limit: number };
  rate: { min: number; max: number };
  term: string;
  notes: string[];
}

interface Data {
  verifiedOn: string;
  sourceName: string;
  assetCap: { rent: number; buy: number; year: number };
  capitalRegions: string[];
  products: Product[];
  common: string[];
  regional: { region: string; name: string; who: string; url: string }[];
  regionalNote: string;
}

export const DATA = raw as unknown as Data;
export const PRODUCTS = DATA.products;

/**
 * 담보인정비율(%) — JSON 에 없어 여기 둔다. 출처: 기금포털 각 상품 대출안내의 '대출한도' 절
 * (신생아 특례 디딤돌·신혼부부전용 구입자금·내집마련디딤돌: 기본 70%, 생애최초 80%, 수도권·규제지역 70%).
 * 값이 바뀌면 __tests__/housing-loans.test.ts 도 같이 고친다.
 */
export const LTV = { base: 70, firstHome: 80 } as const;

/**
 * 나이 경계 — JSON 의 키 이름(under25Solo · soloOver30)에서 온 값. 값이 바뀌면 키 이름과 함께 바뀐다.
 */
export const AGE = { under25Solo: 25, soloOver30: 30 } as const;

/** 입력 칸의 상식선 위쪽 한계(규칙이 아니라 오타 방지) */
const SANE = { age: 120, manwon: 10_000_000 } as const;

const product = (id: string): Product => {
  const p = PRODUCTS.find((x) => x.id === id);
  if (!p) throw new Error(`housing-loans: 상품 없음 ${id}`);
  return p;
};

/** 만원 단위 정수 */
const man = (won: number) => Math.floor(won / 10_000);
const m = formatWonAsManwon;

type Kind = Product["kind"];
type Level = "rent" | "buy" | "over";
const ASSET_RANK: Record<Level, number> = { rent: 0, buy: 1, over: 2 };

const isCapital = (sido: unknown) => typeof sido === "string" && DATA.capitalRegions.includes(sido);
const regionKey = (sido: unknown): keyof Region => (isCapital(sido) ? "capital" : "other");

/** 상품 자산 기준이 어느 구간까지 허용하는지 */
const productAssetRank = (cap: number) => (cap <= DATA.assetCap.rent ? ASSET_RANK.rent : ASSET_RANK.buy);

/** 신혼 소득 기준이 있는 종류에서 가장 낮은 신혼 상한(원). 없으면 undefined(=신청인 한 사람 소득을 묻지 않는다) */
function newlywedCapWon(kind: Kind): number | undefined {
  const caps = PRODUCTS.filter((p) => p.kind === kind)
    .map((p) => p.income.newlywedMax ?? (p.requires.newlywed ? p.income.max : undefined))
    .filter((c): c is number => typeof c === "number");
  return caps.length ? Math.min(...caps) : undefined;
}

// ---------- 질문 ----------

const KIND_OPTIONS: Option[] = [
  { value: "jeonse", label: "전세", hint: "보증금만 내는 전세 계약" },
  { value: "wolse", label: "월세(보증금 있는 월세)", hint: "보증금과 월세를 함께 내는 계약" },
  { value: "buy", label: "집 구입", hint: "집을 사려고 해요" },
];

const marriedHint = product("newlywed-jeonse").notes.find((n) => n.includes("혼인기간")) ?? "";
const birthHint = product("newborn-jeonse").notes.find((n) => n.includes("2023-01-01")) ?? "";

function sidoOptions(): Option[] {
  const names: string[] = [];
  for (const r of DATA.regional) if (!names.includes(r.region)) names.push(r.region);
  for (const r of DATA.capitalRegions) if (!names.includes(r)) names.push(r);
  return [...names.map((n) => ({ value: n, label: n })), { value: "other", label: "그 밖의 지역" }];
}

const single = (a: Answers) => a.marital === "single";

export const steps: Step[] = [
  { id: "kind", text: "어떤 집을 알아보고 계세요?", kind: "choice", options: KIND_OPTIONS },
  { id: "age", text: "만 나이가 어떻게 되세요?", kind: "number", unit: "세", format: "plain", min: 1, max: SANE.age, hint: "신청하는 분 기준이에요" },
  {
    id: "marital",
    text: "혼인 상태를 골라 주세요.",
    kind: "choice",
    options: [
      { value: "single", label: "미혼" },
      { value: "newlywed", label: "신혼부부", hint: marriedHint },
      { value: "married", label: "그 밖의 기혼" },
    ],
  },
  {
    id: "solo",
    text: "혼자 사는 세대주인가요?",
    kind: "choice",
    when: single,
    options: [
      { value: "yes", label: "네, 혼자 살아요" },
      { value: "no", label: "아니요, 가족과 함께 살아요" },
    ],
  },
  {
    id: "children",
    text: "자녀는 몇 명이에요?",
    kind: "choice",
    options: [
      { value: "0", label: "없어요" },
      { value: "1", label: "1명" },
      { value: "2plus", label: "2명 이상" },
    ],
  },
  {
    id: "birthWithin2y",
    text: "최근 2년 안에 아이를 낳았거나 입양했나요?",
    kind: "choice",
    hint: birthHint,
    options: [
      { value: "yes", label: "네" },
      { value: "no", label: "아니요" },
    ],
  },
  {
    id: "homeless",
    text: "같이 사는 가족을 포함해 세대원 모두 집이 없나요?",
    kind: "choice",
    options: [
      { value: "yes", label: "네, 모두 무주택이에요" },
      { value: "no", label: "아니요, 집을 가진 사람이 있어요" },
    ],
  },
  {
    id: "income",
    text: (a) => (single(a) ? "연소득은 얼마예요?" : "부부 합산 연소득은 얼마예요?"),
    kind: "number",
    unit: "만원",
    format: "manwon",
    min: 0,
    max: SANE.manwon,
    hint: "세전 연간 소득이에요. 월급이면 12를 곱한 값을 넣어 주세요.",
  },
  {
    id: "dualIncome",
    text: "부부 두 분 모두 소득이 있나요?",
    kind: "choice",
    when: (a) => a.marital === "newlywed" || a.marital === "married",
    options: [
      { value: "yes", label: "네, 둘 다 있어요" },
      { value: "no", label: "아니요, 한 분만 있어요" },
    ],
  },
  {
    id: "applicantIncome",
    text: "대출을 신청하는 분 한 사람의 연소득은 얼마예요?",
    kind: "number",
    unit: "만원",
    format: "manwon",
    min: 0,
    max: SANE.manwon,
    hint: "부부 합산 소득이 기준을 넘어서, 신청인 한 사람 소득으로 볼 수 있는지 확인해요.",
    when: (a) => {
      if (a.marital !== "newlywed" || typeof a.income !== "number" || (a.kind !== "jeonse" && a.kind !== "wolse" && a.kind !== "buy")) return false;
      const cap = newlywedCapWon(a.kind);
      return cap !== undefined && a.income * 10_000 > cap;
    },
  },
  {
    id: "asset",
    text: "순자산이 어느 구간인가요?",
    kind: "choice",
    hint: `순자산은 부동산·자동차·금융자산 같은 재산에서 빚을 뺀 값이에요. ${DATA.assetCap.year}년 기준이에요.`,
    options: [
      { value: "rent", label: `${m(DATA.assetCap.rent)} 이하` },
      { value: "buy", label: `${m(DATA.assetCap.rent)} 초과 ~ ${m(DATA.assetCap.buy)} 이하` },
      { value: "over", label: `${m(DATA.assetCap.buy)} 초과` },
    ],
  },
  { id: "sido", text: "어느 지역의 집을 알아보세요?", kind: "choice", options: sidoOptions() },
  {
    id: "deposit",
    text: "보증금은 얼마예요?",
    kind: "number",
    unit: "만원",
    format: "manwon",
    min: 1,
    max: SANE.manwon,
    when: (a) => a.kind === "jeonse" || a.kind === "wolse",
  },
  {
    id: "monthlyRent",
    text: "월세는 한 달에 얼마예요?",
    kind: "number",
    unit: "만원",
    format: "manwon",
    min: 1,
    max: SANE.manwon,
    when: (a) => a.kind === "wolse",
  },
  {
    id: "price",
    text: "집값(매매가)은 얼마예요?",
    kind: "number",
    unit: "만원",
    format: "manwon",
    min: 1,
    max: SANE.manwon,
    when: (a) => a.kind === "buy",
  },
  {
    id: "firstHome",
    text: "생애 처음 집을 사는 건가요?",
    kind: "choice",
    when: (a) => a.kind === "buy",
    options: [
      { value: "yes", label: "네, 처음이에요" },
      { value: "no", label: "아니요, 산 적이 있어요" },
    ],
  },
];

// ---------- 판정 ----------

interface Ctx {
  p: Product;
  out: string[];
  check: string[];
  checks: string[];
  figures: { label: string; value: string }[];
  notes: string[];
}

const rateText = (r: Product["rate"]) => (r.min === r.max ? `연 ${r.min}%` : `연 ${r.min}~${r.max}%`);
export { rateText };

const DOCS = docsRaw.products as unknown as Record<string, { url: string; apply: string[]; steps: string[]; docs: DocGuide["groups"] }>;

/** 상품 id 의 서류·신청 방법·절차(기금포털 '이용절차 및 준비서류' 원문). 없으면 undefined */
export function docsFor(id: string): DocGuide | undefined {
  const d = DOCS[id];
  return d ? { url: d.url, apply: d.apply, steps: d.steps, groups: d.docs, extra: docsRaw.extra } : undefined;
}

function finish(c: Ctx): Result {
  const status = c.out.length ? "out" : c.check.length ? "check" : "fit";
  return {
    id: c.p.id,
    name: c.p.name,
    status,
    reasons: c.out.length ? c.out : c.check,
    checks: c.checks,
    figures: c.figures,
    notes: c.notes,
    url: c.p.url,
    verifiedOn: DATA.verifiedOn,
    docs: docsFor(c.p.id),
  };
}

const LIMIT_NOTE = "보증기관·소득 심사에 따라 줄 수 있어요";
const upTo = (v: number) => `최대 ${formatManwon(v)}`;

interface Who {
  kind: Kind;
  age: number;
  newlywed: boolean;
  marital: string;
  soloHead: boolean;
  twoChild: boolean;
  birth: boolean;
  homeless: boolean;
  incomeMan: number;
  dual: boolean;
  applicantMan: number | undefined;
  assetRank: number;
  capital: boolean;
  rk: keyof Region;
  deposit: number;
  rent: number;
  price: number;
  firstHome: boolean;
}

function who(a: Answers): Who {
  const num = (v: unknown) => (typeof v === "number" ? v : NaN);
  const marital = String(a.marital ?? "");
  return {
    kind: a.kind as Kind,
    age: num(a.age),
    newlywed: marital === "newlywed",
    marital,
    soloHead: marital === "single" && a.solo === "yes",
    twoChild: a.children === "2plus",
    birth: a.birthWithin2y === "yes",
    homeless: a.homeless === "yes",
    incomeMan: num(a.income),
    dual: a.dualIncome === "yes",
    applicantMan: typeof a.applicantIncome === "number" ? a.applicantIncome : undefined,
    assetRank: ASSET_RANK[(a.asset as Level) ?? "over"] ?? ASSET_RANK.over,
    capital: isCapital(a.sido),
    rk: regionKey(a.sido),
    deposit: num(a.deposit),
    rent: num(a.monthlyRent),
    price: num(a.price),
    firstHome: a.firstHome === "yes",
  };
}

/** 소득 상한(원) — 해당하는 기준 중 가장 높은 것 */
function incomeCap(inc: Income, w: { newlywed: boolean; twoChild: boolean; firstHome: boolean }): number {
  const caps = [inc.max];
  if (w.newlywed && inc.newlywedMax) caps.push(inc.newlywedMax);
  if (w.twoChild && inc.twoChildMax) caps.push(inc.twoChildMax);
  if (w.firstHome && inc.firstHomeMax) caps.push(inc.firstHomeMax);
  return Math.max(...caps);
}

const incomeLabel = (w: Who) => (w.marital === "single" ? "연소득" : "부부 합산 연소득");

/** 담보인정비율(%) — 생애최초 80%, 다만 수도권이면 70% */
export function ltvPct(firstHome: boolean, capital: boolean): number {
  return firstHome && !capital ? LTV.firstHome : LTV.base;
}

function start(p: Product, w: Who): Ctx {
  const c: Ctx = { p, out: [], check: [], checks: [], figures: [], notes: [] };
  if (!w.homeless) c.out.push("세대원 모두 무주택이어야 해요");
  if (w.assetRank > productAssetRank(p.assetCap)) c.out.push(`순자산이 ${m(p.assetCap)} 이하여야 해요`);
  return c;
}

function addCommon(c: Ctx, area: number): void {
  c.checks.push(`전용 ${area}㎡ 이하 집이어야 해요`);
  c.figures.push({ label: "금리", value: rateText(c.p.rate) }, { label: "대출 기간", value: c.p.term });
}

function addLimit(c: Ctx, limitMan: number, label = "한도 상한(계산)"): void {
  c.figures.unshift({ label, value: formatManwon(limitMan) });
  c.notes.unshift(LIMIT_NOTE);
}

/** 신혼부부 소득(합산 → 안 되면 신청인 한 사람). 신혼부부전용 전세·구입 공통 */
function newlywedIncome(c: Ctx, w: Who): void {
  const inc = c.p.income;
  if (w.incomeMan * 10_000 <= inc.max) return;
  const only = inc.applicantOnlyMax ?? 0;
  if (w.applicantMan === undefined) {
    c.check.push(`합산 소득이 ${m(inc.max)}을 넘어서, 신청인 한 사람 소득이 ${m(only)} 이하인지 확인이 필요해요`);
  } else if (w.applicantMan * 10_000 <= only) {
    c.notes.push(`합산 소득이 ${m(inc.max)}을 넘지만 신청인 한 사람 소득(${formatManwon(w.applicantMan)})이 ${m(only)} 이하라서 신청할 수 있어 보여요. 처음 받는 대출에는 금리가 ${inc.applicantOnlySurchargePct}%p 더 붙어요`);
  } else {
    c.out.push(`${incomeLabel(w)}이 ${m(inc.max)}을 넘고, 신청인 한 사람 소득도 ${m(only)}을 넘어요`);
  }
}

/** 신생아 특례 소득 — 맞벌이면 합산 dualMax, 각자 dualEachMax */
function newbornIncome(c: Ctx, w: Who): void {
  const inc = c.p.income;
  if (w.dual) {
    if (w.incomeMan * 10_000 > (inc.dualMax ?? inc.max)) c.out.push(`부부 합산 연소득이 ${m(inc.dualMax ?? inc.max)} 이하여야 해요`);
    else c.checks.push(`부부 각자 연소득이 ${m(inc.dualEachMax ?? inc.max)} 이하여야 해요`);
  } else if (w.incomeMan * 10_000 > inc.max) {
    c.out.push(`연소득이 ${m(inc.max)} 이하여야 해요`);
  }
}

function simpleIncome(c: Ctx, w: Who, capWon: number): void {
  if (w.incomeMan * 10_000 > capWon) c.out.push(`${incomeLabel(w)}이 ${m(capWon)} 이하여야 해요`);
}

function depositMax(c: Ctx, w: Who, maxWon: number): void {
  if (w.deposit * 10_000 > maxWon) c.out.push(`보증금이 ${m(maxWon)} 이하여야 해요`);
}

function priceMax(c: Ctx, w: Who, maxWon: number): void {
  if (w.price * 10_000 > maxWon) c.out.push(`집값이 ${m(maxWon)} 이하여야 해요`);
}

const ageRange = (p: Product) => `만 ${p.requires.ageMin}세 이상 ${p.requires.ageMax}세 이하`;

function evalProduct(p: Product, w: Who): Result {
  const c = start(p, w);
  const rk = w.rk;

  switch (p.id) {
    case "newlywed-jeonse": {
      if (!w.newlywed) {
        c.out.push("신혼부부(혼인기간 기준 안의 가구)여야 해요");
        return finish(c);
      }
      newlywedIncome(c, w);
      depositMax(c, w, p.depositMax![rk]);
      addLimit(c, Math.min(man(p.limit![rk]), Math.floor((w.deposit * p.ratioPct!) / 100)));
      addCommon(c, p.areaMax);
      break;
    }
    case "youth-jeonse": {
      if (!(w.age >= p.requires.ageMin! && w.age <= p.requires.ageMax!)) {
        c.out.push(`${ageRange(p)}만 돼요`);
        return finish(c);
      }
      simpleIncome(c, w, incomeCap(p.income, { newlywed: w.newlywed, twoChild: w.twoChild, firstHome: false }));
      const under = w.age < AGE.under25Solo && w.soloHead && p.under25Solo;
      depositMax(c, w, p.depositMax![rk]);
      addLimit(c, Math.min(man(under ? p.under25Solo!.limit : p.limit![rk]), Math.floor((w.deposit * p.ratioPct!) / 100)));
      addCommon(c, under ? p.under25Solo!.areaMax : p.areaMax);
      break;
    }
    case "newborn-jeonse": {
      if (!w.birth) {
        c.out.push("최근 2년 안에 출산·입양한 가구여야 해요");
        return finish(c);
      }
      newbornIncome(c, w);
      depositMax(c, w, p.depositMax![rk]);
      addLimit(c, Math.min(man(p.limit![rk]), Math.floor((w.deposit * p.ratioPct!) / 100)));
      addCommon(c, p.areaMax);
      break;
    }
    case "beotimmok": {
      const boost = w.newlywed || w.twoChild;
      simpleIncome(c, w, incomeCap(p.income, { newlywed: w.newlywed, twoChild: w.twoChild, firstHome: false }));
      const dep = boost ? p.depositMaxBoost! : p.depositMax!;
      const lim = boost ? p.limitBoost! : p.limit!;
      const ratio = boost ? p.ratioPctBoost! : p.ratioPct!;
      depositMax(c, w, dep[rk]);
      addLimit(c, Math.min(man(lim[rk]), Math.floor((w.deposit * ratio) / 100)));
      c.checks.push("성년인 세대주여야 해요");
      addCommon(c, p.areaMax);
      break;
    }
    case "youth-wolse": {
      if (!(w.age >= p.requires.ageMin! && w.age <= p.requires.ageMax!) || !w.soloHead) {
        c.out.push(`${ageRange(p)}이면서 혼자 사는 미혼 세대주여야 해요`);
        return finish(c);
      }
      simpleIncome(c, w, p.income.max);
      depositMax(c, w, p.depositMax![rk]);
      if (w.rent * 10_000 > p.monthlyRentMax!) c.out.push(`월세가 ${m(p.monthlyRentMax!)} 이하여야 해요`);
      const loan = p.rentLoan!;
      addLimit(c, Math.min(man(p.limit![rk]), Math.floor((w.deposit * p.ratioPct!) / 100)), "보증금 대출 한도 상한(계산)");
      c.figures.splice(1, 0, { label: "월세 대출", value: `${upTo(man(loan.max))}(월 ${m(loan.monthlyMax)} 이내)` });
      addCommon(c, p.areaMax);
      break;
    }
    case "stable-wolse": {
      depositMax(c, w, p.depositMax![rk]);
      if (w.rent * 10_000 > p.monthlyRentMax!) c.out.push(`월세가 ${m(p.monthlyRentMax!)} 이하여야 해요`);
      if (w.incomeMan * 10_000 > p.income.max) c.check.push("합산 소득이 일반형 기준을 넘어서, 우대형 대상(취업준비생·사회초년생·수급자 등)인지 확인이 필요해요");
      const loan = p.rentLoan!;
      c.figures.push({ label: "월세 대출", value: `월 ${m(loan.monthlyMax)} 이내, 모두 ${upTo(man(loan.max))}` });
      c.notes.push(LIMIT_NOTE);
      addCommon(c, p.areaMax);
      break;
    }
    case "newborn-buy": {
      if (!w.birth) {
        c.out.push("최근 2년 안에 출산·입양한 가구여야 해요");
        return finish(c);
      }
      newbornIncome(c, w);
      priceMax(c, w, p.priceMax!);
      const ltv = ltvPct(w.firstHome, w.capital);
      addLimit(c, Math.min(man(p.limit![rk]), Math.floor((w.price * ltv) / 100)));
      c.checks.push("규제지역에 있는 집이면 담보인정비율이 더 낮을 수 있어요");
      addCommon(c, p.areaMax);
      break;
    }
    case "newlywed-buy": {
      if (!w.newlywed || !w.firstHome) {
        c.out.push("생애 처음 집을 사는 신혼부부여야 해요");
        return finish(c);
      }
      newlywedIncome(c, w);
      priceMax(c, w, p.priceMax!);
      const ltv = ltvPct(true, w.capital);
      addLimit(c, Math.min(man(p.limit![rk]), Math.floor((w.price * ltv) / 100)));
      c.checks.push("규제지역에 있는 집이면 담보인정비율이 더 낮을 수 있어요");
      addCommon(c, p.areaMax);
      break;
    }
    case "didimdol": {
      const solo = w.soloHead;
      if (solo && w.age < AGE.soloOver30) {
        c.out.push(`만 ${AGE.soloOver30}세 미만 단독세대주는 대상이 아니에요`);
        return finish(c);
      }
      const so = solo ? p.soloOver30! : undefined;
      const boost = !so && (w.newlywed || w.twoChild);
      const cap = incomeCap(p.income, { newlywed: w.newlywed, twoChild: w.twoChild, firstHome: w.firstHome });
      if (w.incomeMan * 10_000 > cap) {
        if (w.newlywed) c.check.push("신청인 한 사람 소득 기준 예외가 있어요. 은행에 확인해 보세요");
        else c.out.push(`${incomeLabel(w)}이 ${m(cap)} 이하여야 해요`);
      }
      priceMax(c, w, so ? so.priceMax : boost ? p.priceMaxBoost! : p.priceMax!);
      const base = so ? (w.firstHome ? so.limitFirstHome : so.limit) : boost ? p.limitBoost![rk] : w.firstHome ? p.limitFirstHome! : p.limit![rk];
      const ltv = ltvPct(w.firstHome, w.capital);
      addLimit(c, Math.min(man(base), Math.floor((w.price * ltv) / 100)));
      c.checks.push("규제지역에 있는 집이면 담보인정비율이 더 낮을 수 있어요");
      addCommon(c, so ? so.areaMax : p.areaMax);
      break;
    }
    default:
      throw new Error(`housing-loans: 규칙 없는 상품 ${p.id}`);
  }
  c.notes.push(...p.notes);
  return finish(c);
}

export function evaluate(a: Answers): Result[] {
  if (a.kind !== "jeonse" && a.kind !== "wolse" && a.kind !== "buy") return [];
  const w = who(a);
  return PRODUCTS.filter((p) => p.kind === w.kind).map((p) => evalProduct(p, w));
}

// ---------- 결과 아래 묶음 ----------

export function regionalFor(sido: unknown) {
  return typeof sido === "string" ? DATA.regional.filter((r) => r.region === sido) : [];
}

export function after(a: Answers): Section[] {
  const out: Section[] = [];
  const reg = regionalFor(a.sido);
  if (reg.length) {
    out.push({ title: `${String(a.sido)} 추가 지원`, note: DATA.regionalNote, items: reg.map((r) => ({ text: r.name, sub: r.who, url: r.url })) });
  }
  out.push({ title: "공통 조건", items: DATA.common.map((t) => ({ text: t })) });
  return out;
}

// ---------- 페이지 표(안내 글)에 쓰는 요약 ----------

const TARGET: Record<string, (p: Product) => string> = {
  "newlywed-jeonse": () => "신혼부부",
  "youth-jeonse": (p) => `만 ${p.requires.ageMin}~${p.requires.ageMax}세 청년 세대주`,
  "newborn-jeonse": () => "최근 2년 안에 출산·입양한 가구",
  beotimmok: () => "무주택 세대주(신혼·자녀 2명 이상은 우대)",
  "youth-wolse": (p) => `만 ${p.requires.ageMin}~${p.requires.ageMax}세, 혼자 사는 청년 세대주`,
  "stable-wolse": () => "월세를 내는 저소득 가구(취업준비생·사회초년생 등은 우대)",
  "newborn-buy": () => "최근 2년 안에 출산·입양한 가구",
  "newlywed-buy": () => "생애 처음 집을 사는 신혼부부",
  didimdol: () => `무주택 세대주(만 ${AGE.soloOver30}세 미만 단독세대주 제외)`,
};
export const targetLine = (p: Product): string => TARGET[p.id]?.(p) ?? "";

const regionText = (r: Region) => (r.capital === r.other ? upTo(man(r.capital)) : `수도권 ${formatWonAsManwon(r.capital)} · 그 밖 ${formatWonAsManwon(r.other)}`);

/** 표에 넣는 한도 한 줄(최대 기준, 심사에 따라 줄어요) */
export function limitSummary(p: Product): string {
  const parts: string[] = [];
  if (p.rentLoan && !p.limit) parts.push(`월세 대출 월 ${m(p.rentLoan.monthlyMax)}, 모두 ${upTo(man(p.rentLoan.max))}`);
  if (p.limit) parts.push(p.rentLoan ? `보증금 대출 ${regionText(p.limit)}` : regionText(p.limit));
  if (p.rentLoan && p.limit) parts.push(`월세 대출 ${upTo(man(p.rentLoan.max))}`);
  if (p.limitFirstHome) parts.push(`생애최초 ${formatWonAsManwon(p.limitFirstHome)}`);
  if (p.limitBoost) parts.push(`신혼·자녀 2명 이상 ${regionText(p.limitBoost)}`);
  return parts.join(" / ");
}

export function regionalByRegion(): { region: string; items: Data["regional"] }[] {
  const order: string[] = [];
  for (const r of DATA.regional) if (!order.includes(r.region)) order.push(r.region);
  return order.map((region) => ({ region, items: DATA.regional.filter((r) => r.region === region) }));
}

const fundHome = `${new URL(PRODUCTS[0].url).origin}/`;

export const housingLoans: Topic = {
  id: "housing-loans",
  title: "전월세 대출 찾기",
  disclaimer: "JU포켓이 만든 비공식 안내예요. 주택도시기금·은행이 아니에요. 최종 판단은 은행 심사예요.",
  verifiedOn: DATA.verifiedOn,
  sourceName: DATA.sourceName,
  steps,
  evaluate,
  after,
  qa: answersRaw as unknown as QaConfig,
  terms: TERMS,
  // 신청 기한은 조건에 맞아 보이거나 확인이 필요한 대출만 보여 준다(벗어난 대출의 마감일은 쓸모가 없다). 하나도 없으면 전부.
  schedule: (a) => {
    const s = scheduleFor(a);
    if (!s) return s;
    const live = new Set(evaluate(a).filter((r) => r.status !== "out").map((r) => r.name));
    if (!live.size) return s;
    return { ...s, compute: (sa, today) => { const r = s.compute(sa, today); return { ...r, items: r.items.filter((i) => live.has(i.title)) }; } };
  },
  empty: { text: "조건에 맞아 보이는 대출이 없어요. 주택도시기금 콜센터나 은행에 확인해 보세요.", linkLabel: `${DATA.sourceName} 열기`, url: fundHome },
};
