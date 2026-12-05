/**
 * 전월세·구입 대출 찾기 — 주택도시기금 9개 상품의 조건 규칙(주제 묶음).
 *
 * 숫자(금액·금리·나이)는 전부 rates/housing-loans-2026.json 에서 읽는다(기금포털 '대출안내' 원문과 2026-11-30 대조).
 * 여기에 숫자를 적지 않는다. 예외는 아래 LTV·나이 경계 상수와 입력 칸의 상식선(SANE)뿐이다.
 * "받을 수 있다/없다"고 단정하지 않는다 — 상태는 fit(조건에 맞아 보여요) · check(확인이 필요해요) · out(이 조건은 벗어나요).
 * 최종 판단은 은행·보증기관 심사다. 순수 함수만 있고 DOM 은 없다.
 */
import raw from "../rates/housing-loans-2026.json";
import docsRaw from "../rates/housing-loan-docs-2026.json";
import answersRaw from "./housing-loan-answers.json";
import { TERMS } from "./housing-loan-terms";
import { scheduleFor } from "./housing-loan-schedule";
import { SIDO, sigunguByCode, sigunguOf, sidoOfSigungu } from "../data/sigungu";
import { answerLabel, formatManwon, formatWonAsManwon, visibleSteps, type Answers, type DocGuide, type MarketRequest, type Option, type QaConfig, type Result, type Section, type Step, type SupportRequest, type Topic } from "./guide-engine";

type Region<T = number> = { capital: T; other: T };

interface Income {
  max: number;
  twoChildMax?: number;
  newlywedMax?: number;
  firstHomeMax?: number;
  applicantOnlyMax?: number;
  applicantOnlySurchargePct?: number;
  /** 신청인 한 사람 소득 가산이 어디에 붙는지(원문 문장 그대로) */
  applicantOnlySurchargeBasis?: string;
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
  requires: { newlywed?: boolean; firstHome?: boolean; birthWithin2y?: boolean; ageMin?: number; ageMax?: number; ageExtendMax?: number; solo?: boolean; notSoloUnder30?: boolean };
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
  rentLoan?: { max: number; monthlyMax: number; freeUpTo?: number; ratePctOver?: number; totalRatioPct?: number };
  priceMax?: number;
  priceMaxBoost?: number;
  soloOver30?: { areaMax: number; priceMax: number; limit: number; limitFirstHome: number };
  under25Solo?: { areaMax: number; limit: number };
  /** 지방 소재 주택의 금리 인하(%p) */
  localRateCutPct?: number;
  /** 재직 1년 미만이면 한도가 이 금액(원) 이하로 제한될 수 있음 */
  limitCapUnder1y?: number;
  /** 세대주 요건 원문 문장. {ageMin}·{ageMax} 는 requires 에서 채운다 */
  householdRule: string;
  /** 한부모가구 금리우대 */
  singleParent?: { incomeMax: number; ratePct: number };
  /** 디딤돌: 만 30세 미만 미혼이 직계존·비속과 같은 세대일 때 부양기간(개월) */
  supportMonths?: number;
  /** 주거안정월세 우대형 기준 */
  preferred?: { jobSeekerAgeMax: number; jobSeekerParentIncomeMax: number; newWorkerAgeMax: number; newWorkerIncomeMax: number };
  rate: { min: number; max: number };
  term: string;
  notes: string[];
}

interface Data {
  verifiedOn: string;
  sourceName: string;
  adultAge: number;
  assetCap: { rent: number; buy: number; year: number };
  applyWindow: { rentMonths: number; renewMonths: number; buyAfterRegistryMonths: number };
  capitalRegions: string[];
  products: Product[];
  common: string[];
  todo: { rent: string[]; wolse: string[]; buy: string[] };
  texts: { homelessHint: string; soloHintRent: string; soloHintBuy: string; singleParentNote: string; wolseTotalCheck: string; under1yCheck: string };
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

/**
 * 입력 칸의 상식선(오타·단위 착각 방지) — 대출 규칙이 아니다. age: 사람 나이 범위, manwon: 만원 단위 위쪽 한계,
 * big*: 이 값을 넘으면 "만원 단위예요. N억원이 맞나요?" 하고 한 번 되묻는다.
 */
const SANE = { ageMin: 1, age: 120, manwon: 10_000_000, bigIncome: 100_000, bigDeposit: 100_000, bigPrice: 500_000, bigRent: 1_000 } as const;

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

/** 신청인 한 사람 소득 예외가 있는 상품의 합산 소득 기준(원) — 신혼 기준이 따로 있으면 그것, 없으면 기본 상한 */
const applicantThreshold = (inc: Income) => Math.max(inc.max, inc.newlywedMax ?? 0);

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

/** 시도 17곳 가운데 지금은 16곳이다 — 광주와 전남이 2026-07-01 전남광주통합특별시가 됐다(data/sigungu.ts). 값은 짧은 이름(서울·경기·인천·부산 …) 그대로다 */
function sidoOptions(): Option[] {
  return SIDO.map((s) => ({ value: s.name, label: s.full }));
}

/** 고른 시도의 시군구 선택지. 값은 시군구 5자리 코드 */
function sggOptions(a: Answers): Option[] {
  return sigunguOf(a.sido).map((g) => ({ value: g.code, label: g.name }));
}

/** 지역 시도 — 시도를 직접 골랐으면 그것, 시군구만 있으면 시군구에서 가려 낸다(옛 답은 sido 만 있다) */
const sidoOf = (a: Answers): unknown => a.sido ?? sidoOfSigungu(a.sgg);

const single = (a: Answers) => a.marital === "single";
/** 무주택이 아니라고 답했으면 남은 질문 없이 바로 결과로 간다 */
const going = (a: Answers) => a.homeless !== "no";
const isRentKind = (a: Answers) => a.kind === "jeonse" || a.kind === "wolse";

/** 소득 질문 설명 — 원문 '소득 산정' 문장과 자주하는 질문(소득은 세전, 개인사업자인 프리랜서는 사업소득) */
const incomeHint = "세전 연간 소득이에요. 월급이면 12를 곱한 값을 넣어 주세요. 근로소득자는 건강보험자격득실확인서, 사업소득자는 사업자등록증(또는 사업자등록증명원)으로 확인하고, 지금 다니는 직장이나 하고 있는 사업을 기준으로 소득을 계산해요. 개인사업자인 프리랜서는 사업소득으로 봐요. 소득이 없으면 0을 넣어 주세요.";

export const steps: Step[] = [
  { id: "kind", text: "어떤 집을 알아보고 계세요?", kind: "choice", options: KIND_OPTIONS },
  {
    id: "homeless",
    text: "같이 사는 가족을 포함해 세대원 모두 집이 없나요?",
    kind: "choice",
    hint: DATA.texts.homelessHint,
    options: [
      { value: "yes", label: "네, 모두 무주택이에요" },
      { value: "no", label: "아니요, 집을 가진 사람이 있어요" },
    ],
  },
  {
    id: "birthWithin2y",
    text: "최근 2년 안에 아이를 낳았거나 입양했나요?",
    kind: "choice",
    hint: birthHint,
    // 월세에는 출산 기준 상품이 없다. 무주택이 아니어도 집 구입은 신생아 특례 디딤돌의 1주택 대환이 있어 묻는다
    when: (a) => a.kind === "buy" || (a.kind === "jeonse" && going(a)),
    options: [
      { value: "yes", label: "네" },
      { value: "no", label: "아니요" },
    ],
  },
  {
    id: "age",
    text: "만 나이가 어떻게 되세요?",
    kind: "number",
    unit: "세",
    format: "plain",
    min: SANE.ageMin,
    max: SANE.age,
    hint: `신청하는 분 기준이에요. 대출접수일 현재 민법상 성년(만 ${DATA.adultAge}세 이상)이어야 해요.`,
    when: going,
  },
  {
    id: "marital",
    text: "혼인 상태를 골라 주세요.",
    kind: "choice",
    when: going,
    options: [
      { value: "single", label: "배우자 없음(미혼·이혼·사별)", hint: "한부모도 여기예요" },
      { value: "newlywed", label: "신혼부부·결혼 예정", hint: marriedHint },
      { value: "married", label: "그 밖의 기혼" },
    ],
  },
  {
    id: "solo",
    text: (a) => (isRentKind(a) ? "이사 갈 집에서 혼자 사는 세대주가 되나요?" : "혼자 사는 세대주인가요?"),
    kind: "choice",
    hint: (a) => (isRentKind(a) ? DATA.texts.soloHintRent : DATA.texts.soloHintBuy),
    when: (a) => going(a) && single(a),
    options: [
      { value: "yes", label: "네, 혼자 살아요" },
      { value: "no", label: "아니요, 가족과 함께 살아요" },
    ],
  },
  {
    id: "children",
    text: "자녀는 몇 명이에요?",
    kind: "choice",
    when: going,
    options: [
      { value: "0", label: "없어요" },
      { value: "1", label: "1명" },
      { value: "2plus", label: "2명 이상" },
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
    confirmOver: SANE.bigIncome,
    hint: incomeHint,
    when: going,
  },
  {
    id: "dualIncome",
    text: "부부 두 분 모두 소득이 있나요?",
    kind: "choice",
    when: (a) => going(a) && (a.marital === "newlywed" || a.marital === "married"),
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
    confirmOver: SANE.bigIncome,
    hint: "부부 합산 소득이 기준을 넘어서, 신청인 한 사람 소득으로 볼 수 있는지 확인해요.",
    when: (a) => {
      if (!going(a) || a.marital !== "newlywed" || typeof a.income !== "number" || (a.kind !== "jeonse" && a.kind !== "wolse" && a.kind !== "buy")) return false;
      const cap = newlywedCapWon(a.kind);
      return cap !== undefined && a.income * 10_000 > cap;
    },
  },
  {
    id: "asset",
    text: "순자산이 어느 구간인가요?",
    kind: "choice",
    hint: `순자산은 부동산·자동차·금융자산 같은 재산에서 빚을 뺀 값이에요. ${DATA.assetCap.year}년 기준이에요.`,
    when: going,
    options: [
      { value: "rent", label: `${m(DATA.assetCap.rent)} 이하` },
      { value: "buy", label: `${m(DATA.assetCap.rent)} 초과 ~ ${m(DATA.assetCap.buy)} 이하` },
      { value: "over", label: `${m(DATA.assetCap.buy)} 초과` },
      { value: "unknown", label: "잘 모르겠어요", hint: "자산심사 안내에서 확인할 수 있어요. 결과에서 '확인할 조건'으로 알려 드려요" },
    ],
  },
  { id: "sido", text: "어느 지역의 집을 알아보세요?", kind: "select", placeholder: "시·도를 골라 주세요", when: going, options: sidoOptions() },
  {
    id: "sgg",
    text: "어느 시·군·구인가요?",
    kind: "select",
    placeholder: "시·군·구를 골라 주세요",
    hint: "고르면 결과 아래에서 그 지역에 최근 신고된 전월세 실거래도 볼 수 있어요.",
    // 대출 판정에는 쓰지 않는다(지역 구분은 시도로 한다). 전월세일 때만 묻는다 — 집 구입에는 실거래 구역이 없다
    when: (a) => going(a) && isRentKind(a),
    options: sggOptions,
  },
  {
    id: "deposit",
    text: "보증금은 얼마예요?",
    kind: "number",
    unit: "만원",
    format: "manwon",
    min: 1,
    max: SANE.manwon,
    confirmOver: SANE.bigDeposit,
    when: (a) => going(a) && (a.kind === "jeonse" || a.kind === "wolse"),
  },
  {
    id: "monthlyRent",
    text: "월세는 한 달에 얼마예요?",
    kind: "number",
    unit: "만원",
    format: "manwon",
    min: 1,
    max: SANE.manwon,
    confirmOver: SANE.bigRent,
    when: (a) => going(a) && a.kind === "wolse",
  },
  {
    id: "price",
    text: "집값(매매가)은 얼마예요?",
    kind: "number",
    unit: "만원",
    format: "manwon",
    min: 1,
    max: SANE.manwon,
    confirmOver: SANE.bigPrice,
    when: (a) => going(a) && a.kind === "buy",
  },
  {
    id: "firstHome",
    text: "생애 처음 집을 사는 건가요?",
    kind: "choice",
    when: (a) => going(a) && a.kind === "buy",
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
  /** out 중 사용자가 바꿀 수 있는 것을 바꾸는 방법 */
  fixes: string[];
  /** 대상 구분(혼인·출산·생애최초 등)에서 벗어났는가 — 가장 가까운 대출을 고를 때 뺀다 */
  group: boolean;
  check: string[];
  checks: string[];
  figures: { label: string; value: string }[];
  notes: string[];
  /** 신청인 한 사람 소득 예외: applied=적용됨 · maybe=적용될 수도 있음(신청인 소득을 아직 모름) */
  surcharge?: "applied" | "maybe";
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
  const isOut = c.out.length > 0;
  const status = isOut ? "out" : c.check.length ? "check" : "fit";
  const unfixable = c.out.length - c.fixes.length;
  return {
    id: c.p.id,
    name: c.p.name,
    status,
    reasons: isOut ? c.out : c.check,
    // 벗어난 카드에는 한도·금리 숫자와 신청 전 확인 목록을 보이지 않는다 — 받을 수 있는 금액으로 읽힌다
    checks: isOut ? [] : c.checks,
    fixes: isOut ? c.fixes : undefined,
    near: isOut && !c.group ? unfixable * 10 + c.out.length : undefined,
    figures: isOut ? [] : c.figures,
    notes: isOut ? [] : c.notes,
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
  hasChild: boolean;
  birth: boolean;
  homeless: boolean;
  incomeMan: number;
  dual: boolean;
  applicantMan: number | undefined;
  assetRank: number;
  assetUnknown: boolean;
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
    hasChild: a.children === "1" || a.children === "2plus",
    birth: a.birthWithin2y === "yes",
    homeless: a.homeless === "yes",
    incomeMan: num(a.income),
    dual: a.dualIncome === "yes",
    applicantMan: typeof a.applicantIncome === "number" ? a.applicantIncome : undefined,
    assetRank: ASSET_RANK[(a.asset as Level) ?? "over"] ?? ASSET_RANK.over,
    assetUnknown: a.asset === "unknown",
    capital: isCapital(sidoOf(a)),
    rk: regionKey(sidoOf(a)),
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

/** 벗어나는 이유를 쌓는다. fix 가 있으면 "바꿀 수 있는 조건"으로도 남는다 */
function reject(c: Ctx, text: string, fix?: string): void {
  c.out.push(text);
  if (fix) c.fixes.push(fix);
}

/** 대상 구분(신혼·출산·생애최초 등)에서 벗어남 */
function rejectGroup(c: Ctx, text: string): void {
  c.group = true;
  c.out.push(text);
}

function start(p: Product, w: Who): Ctx {
  const c: Ctx = { p, out: [], fixes: [], group: false, check: [], checks: [], figures: [], notes: [] };
  // 민법상 성년 — 9종 원문 모두 '대출접수일 현재 민법상 성년'(청년 상품은 나이 범위가 따로 있다)
  if (w.age < DATA.adultAge) reject(c, `대출접수일 현재 민법상 성년(만 ${DATA.adultAge}세 이상)이어야 해요`);
  if (!w.homeless) reject(c, "세대원 모두 무주택이어야 해요");
  if (w.assetUnknown) c.check.push(`순자산이 ${m(p.assetCap)} 이하인지 확인이 필요해요(기금포털 자산심사 안내에서 확인할 수 있어요)`);
  else if (w.assetRank > productAssetRank(p.assetCap)) reject(c, `순자산이 ${m(p.assetCap)} 이하여야 해요`);
  return c;
}

/** 금리 칸 — 범위 옆에 신청인 한 사람 소득 가산과 지방 인하를 바로 붙인다(접힌 참고에만 두지 않는다) */
function rateValue(c: Ctx, w: Who): string {
  const inc = c.p.income;
  let v = rateText(c.p.rate);
  if (c.surcharge && inc.applicantOnlySurchargePct) {
    const add = `${inc.applicantOnlySurchargeBasis ?? "최고금리에"} ${inc.applicantOnlySurchargePct}%p 가산`;
    v += c.surcharge === "applied" ? ` · 신청인 한 사람 소득 적용: ${add}` : ` · 신청인 한 사람 소득으로 신청하면 ${add}`;
  }
  if (c.p.localRateCutPct && !w.capital) v += ` · 지방 소재 주택은 ${c.p.localRateCutPct}%p 인하`;
  return v;
}

function addCommon(c: Ctx, w: Who, area: number): void {
  c.checks.push(`전용 ${area}㎡ 이하 집이어야 해요`);
  c.figures.push({ label: "금리", value: rateValue(c, w) }, { label: "대출 기간", value: c.p.term });
}

function addLimit(c: Ctx, limitMan: number, label = "한도 상한(계산)"): void {
  c.figures.unshift({ label, value: formatManwon(limitMan) });
  c.notes.unshift(LIMIT_NOTE);
}

/**
 * 합산 소득이 thresholdWon 을 넘는 신혼부부는 신청인 한 사람 소득으로 본다(신혼부부전용 전세·구입, 내집마련디딤돌 공통).
 * 신청인 소득을 모르면 확인(check), 기준 이하면 가능, 넘으면 벗어남.
 */
function applicantRule(c: Ctx, w: Who, thresholdWon: number): void {
  const inc = c.p.income;
  if (w.incomeMan * 10_000 <= thresholdWon) return;
  const only = inc.applicantOnlyMax ?? 0;
  if (w.applicantMan === undefined) {
    c.check.push(`합산 소득이 ${m(thresholdWon)}을 넘어서, 신청인 한 사람 소득이 ${m(only)} 이하인지 확인이 필요해요`);
    c.surcharge = "maybe";
  } else if (w.applicantMan * 10_000 <= only) {
    c.surcharge = "applied";
    c.notes.push(`합산 소득이 ${m(thresholdWon)}을 넘지만 신청인 한 사람 소득(${formatManwon(w.applicantMan)})이 ${m(only)} 이하라서 신청할 수 있어 보여요`);
  } else {
    reject(c, `${incomeLabel(w)}이 ${m(thresholdWon)}을 넘고, 신청인 한 사람 소득도 ${m(only)}을 넘어요`);
  }
}

/** 신생아 특례 소득 — 맞벌이면 합산 dualMax, 각자 dualEachMax */
function newbornIncome(c: Ctx, w: Who): void {
  const inc = c.p.income;
  if (w.dual) {
    if (w.incomeMan * 10_000 > (inc.dualMax ?? inc.max)) reject(c, `부부 합산 연소득이 ${m(inc.dualMax ?? inc.max)} 이하여야 해요`);
    else c.checks.push(`부부 각자 연소득이 ${m(inc.dualEachMax ?? inc.max)} 이하여야 해요`);
  } else if (w.incomeMan * 10_000 > inc.max) {
    reject(c, `연소득이 ${m(inc.max)} 이하여야 해요`);
  }
}

function simpleIncome(c: Ctx, w: Who, capWon: number): void {
  if (w.incomeMan * 10_000 > capWon) reject(c, `${incomeLabel(w)}이 ${m(capWon)} 이하여야 해요`);
}

function depositMax(c: Ctx, w: Who, maxWon: number): void {
  if (w.deposit * 10_000 > maxWon) reject(c, `보증금이 ${m(maxWon)} 이하여야 해요`, `보증금이 ${m(maxWon)} 이하인 집을 알아보세요`);
}

function priceMax(c: Ctx, w: Who, maxWon: number): void {
  if (w.price * 10_000 > maxWon) reject(c, `집값이 ${m(maxWon)} 이하여야 해요`, `집값이 ${m(maxWon)} 이하인 집을 알아보세요`);
}

function rentMax(c: Ctx, w: Who, maxWon: number): void {
  if (w.rent * 10_000 > maxWon) reject(c, `월세가 ${m(maxWon)} 이하여야 해요`, `월세가 ${m(maxWon)} 이하인 집을 알아보세요`);
}

const ageRange = (p: Product) => `만 ${p.requires.ageMin}세 이상 ${p.requires.ageMax}세 이하`;

/** 문장 속 {이름} 자리를 값으로 채운다 */
const fill = (t: string, v: Record<string, string | number>) => t.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? `{${k}}`));

const householdCheck = (p: Product) => p.householdRule.replace("{ageMin}", String(p.requires.ageMin)).replace("{ageMax}", String(p.requires.ageMax));

/** 주거안정월세 우대형 대상 — 나이·소득으로 가능성이 없는 갈래는 뺀다(원문 기준은 JSON preferred) */
function preferredKinds(p: Product, w: Who): string[] {
  const pr = p.preferred!;
  const out: string[] = [];
  if (w.age <= pr.jobSeekerAgeMax && w.incomeMan === 0) out.push(`취업준비생(만 ${pr.jobSeekerAgeMax}세 이하 무소득자로, 부모와 따로 살거나 독립하려는 사람이고 부모 소득이 ${m(pr.jobSeekerParentIncomeMax)} 이하)`);
  if (w.age <= pr.newWorkerAgeMax && w.incomeMan * 10_000 <= pr.newWorkerIncomeMax) out.push(`사회초년생(만 ${pr.newWorkerAgeMax}세 이하, 부부합산 연소득 ${m(pr.newWorkerIncomeMax)} 이하)`);
  out.push("희망저축(키움)통장 가입자", "근로장려금 수급자", "자녀장려금 수급자", "주거급여 수급자");
  return out;
}

function evalProduct(p: Product, w: Who): Result {
  const c = start(p, w);
  const rk = w.rk;

  switch (p.id) {
    case "newlywed-jeonse": {
      if (!w.newlywed) {
        rejectGroup(c, "신혼부부(혼인기간 기준 안의 가구)여야 해요");
        return finish(c);
      }
      applicantRule(c, w, applicantThreshold(p.income));
      depositMax(c, w, p.depositMax![rk]);
      addLimit(c, Math.min(man(p.limit![rk]), Math.floor((w.deposit * p.ratioPct!) / 100)));
      addCommon(c, w, p.areaMax);
      break;
    }
    case "youth-jeonse": {
      if (w.age < p.requires.ageMin! || w.age > p.requires.ageExtendMax!) {
        reject(c, `${ageRange(p)}만 돼요`);
        return finish(c);
      }
      if (w.age > p.requires.ageMax!) {
        // 만 35~39세 — 원문: 중소·중견기업 취업자 등은 병역 복무기간을 연장해 최대 만 39세까지
        c.check.push(`만 ${p.requires.ageMax}세를 넘었어요. 중소·중견기업에 취업했거나 창업 관련 보증·자금 지원을 받는 만 ${p.requires.ageMax}세 이하인 사람은 병역법에 따라 병역의무를 이행한 경우 병역 복무기간을 연장하되 최대 만 ${p.requires.ageExtendMax}세까지 연장할 수 있어서, 해당하는지 확인이 필요해요`);
      }
      simpleIncome(c, w, incomeCap(p.income, { newlywed: w.newlywed, twoChild: w.twoChild, firstHome: false }));
      const under = w.age < AGE.under25Solo && w.soloHead && p.under25Solo;
      depositMax(c, w, p.depositMax![rk]);
      addLimit(c, Math.min(man(under ? p.under25Solo!.limit : p.limit![rk]), Math.floor((w.deposit * p.ratioPct!) / 100)));
      addCommon(c, w, under ? p.under25Solo!.areaMax : p.areaMax);
      break;
    }
    case "newborn-jeonse": {
      if (!w.birth) {
        rejectGroup(c, "최근 2년 안에 출산·입양한 가구여야 해요");
        return finish(c);
      }
      newbornIncome(c, w);
      depositMax(c, w, p.depositMax![rk]);
      addLimit(c, Math.min(man(p.limit![rk]), Math.floor((w.deposit * p.ratioPct!) / 100)));
      addCommon(c, w, p.areaMax);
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
      addCommon(c, w, p.areaMax);
      break;
    }
    case "youth-wolse": {
      if (w.age < p.requires.ageMin! || w.age > p.requires.ageMax!) {
        reject(c, `${ageRange(p)}만 돼요`);
        return finish(c);
      }
      if (!w.soloHead) {
        reject(c, "혼자 사는 세대주(예비 세대주 포함)여야 해요", "이사 가서 독립해 혼자 사는 세대주가 되면");
        return finish(c);
      }
      simpleIncome(c, w, p.income.max);
      depositMax(c, w, p.depositMax![rk]);
      rentMax(c, w, p.monthlyRentMax!);
      const loan = p.rentLoan!;
      addLimit(c, Math.min(man(p.limit![rk]), Math.floor((w.deposit * p.ratioPct!) / 100)), "보증금 대출 한도 상한(계산)");
      c.figures.splice(1, 0, { label: "월세 대출", value: `${upTo(man(loan.max))}(월 ${m(loan.monthlyMax)} 이내)` });
      c.checks.push(fill(DATA.texts.wolseTotalCheck, { total: loan.totalRatioPct!, ratio: p.ratioPct! }));
      addCommon(c, w, p.areaMax);
      break;
    }
    case "stable-wolse": {
      depositMax(c, w, p.depositMax![rk]);
      rentMax(c, w, p.monthlyRentMax!);
      const kinds = preferredKinds(p, w);
      if (w.incomeMan * 10_000 > p.income.max) {
        c.check.push(`합산 소득이 일반형 기준(${m(p.income.max)})을 넘어서, 우대형 대상(${kinds.join("·")})인지 확인이 필요해요`);
      } else {
        c.checks.push(`우대형(연 ${p.rate.min}%)은 ${kinds.join("·")} 가운데 하나에 해당해야 해요. 해당하지 않으면 일반형(연 ${p.rate.max}%)이에요`);
      }
      const loan = p.rentLoan!;
      c.figures.push({ label: "월세 대출", value: `월 ${m(loan.monthlyMax)} 이내, 모두 ${upTo(man(loan.max))}` });
      c.notes.push(LIMIT_NOTE);
      addCommon(c, w, p.areaMax);
      break;
    }
    case "newborn-buy": {
      if (!w.birth) {
        rejectGroup(c, "최근 2년 안에 출산·입양한 가구여야 해요");
        return finish(c);
      }
      newbornIncome(c, w);
      priceMax(c, w, p.priceMax!);
      const ltv = ltvPct(w.firstHome, w.capital);
      addLimit(c, Math.min(man(p.limit![rk]), Math.floor((w.price * ltv) / 100)));
      c.checks.push("규제지역에 있는 집이면 담보인정비율이 더 낮을 수 있어요");
      addCommon(c, w, p.areaMax);
      break;
    }
    case "newlywed-buy": {
      if (!w.newlywed || !w.firstHome) {
        rejectGroup(c, "생애 처음 집을 사는 신혼부부여야 해요");
        return finish(c);
      }
      applicantRule(c, w, applicantThreshold(p.income));
      priceMax(c, w, p.priceMax!);
      const ltv = ltvPct(true, w.capital);
      addLimit(c, Math.min(man(p.limit![rk]), Math.floor((w.price * ltv) / 100)));
      c.checks.push("규제지역에 있는 집이면 담보인정비율이 더 낮을 수 있어요");
      addCommon(c, w, p.areaMax);
      break;
    }
    case "didimdol": {
      const unmarried = w.marital === "single";
      if (unmarried && w.soloHead && w.age < AGE.soloOver30) {
        reject(c, `만 ${AGE.soloOver30}세 미만 단독세대주는 대상이 아니에요`);
        return finish(c);
      }
      const so = unmarried && w.soloHead ? p.soloOver30! : undefined;
      if (unmarried && !w.soloHead) {
        const s30 = p.soloOver30!;
        if (w.age < AGE.soloOver30) {
          // 원문: 만 30세 미만 미혼세대주는 직계존·비속 1인 이상과 동일세대 + 부양기간 6개월 이상(직계비속은 부양기간 제외)
          c.check.push(`만 ${AGE.soloOver30}세 미만 미혼은 직계존·비속 중 1인 이상과 같은 세대를 이루고, 주민등록등본상 부양기간(합가일 기준)이 계속해서 ${p.supportMonths}개월 이상(직계비속은 부양기간 요건 제외)이어야 해요`);
        } else {
          c.checks.push(`직계존속·미성년 형제·자매와 같은 세대라도 부양기간(합가일 기준)이 계속해서 ${p.supportMonths}개월 미만이면 미혼 단독세대주 기준이 적용돼요(전용 ${s30.areaMax}㎡ 이하, 집값 ${m(s30.priceMax)} 이하, 한도 ${m(s30.limit)}·생애최초 ${m(s30.limitFirstHome)})`);
        }
      }
      const boost = !so && (w.newlywed || w.twoChild);
      const cap = incomeCap(p.income, { newlywed: w.newlywed, twoChild: w.twoChild, firstHome: w.firstHome });
      if (w.newlywed && w.incomeMan * 10_000 > cap) applicantRule(c, w, cap);
      else simpleIncome(c, w, cap);
      priceMax(c, w, so ? so.priceMax : boost ? p.priceMaxBoost! : p.priceMax!);
      const base = so ? (w.firstHome ? so.limitFirstHome : so.limit) : boost ? p.limitBoost![rk] : w.firstHome ? p.limitFirstHome! : p.limit![rk];
      const ltv = ltvPct(w.firstHome, w.capital);
      addLimit(c, Math.min(man(base), Math.floor((w.price * ltv) / 100)));
      c.checks.push("규제지역에 있는 집이면 담보인정비율이 더 낮을 수 있어요");
      addCommon(c, w, so ? so.areaMax : p.areaMax);
      break;
    }
    default:
      throw new Error(`housing-loans: 규칙 없는 상품 ${p.id}`);
  }

  // 모든 상품 공통 — 세대주 요건(원문 문장)·재직 1년 미만 한도·한부모 우대
  c.checks.unshift(householdCheck(p));
  if (p.limitCapUnder1y) c.checks.push(fill(DATA.texts.under1yCheck, { cap: m(p.limitCapUnder1y) }));
  if (p.singleParent && w.marital === "single" && w.hasChild) {
    c.notes.push(fill(DATA.texts.singleParentNote, { incomeMax: m(p.singleParent.incomeMax), ratePct: p.singleParent.ratePct }));
  }
  c.notes.push(...p.notes);
  return finish(c);
}

/** 무주택이 아니라고 답한 경우 — 남은 질문 없이 결과를 낸다. 출산 가구의 집 구입은 신생아 특례 디딤돌 1주택 대환을 확인 대상으로 둔다 */
function notHomeless(p: Product, a: Answers): Result {
  const c: Ctx = { p, out: [], fixes: [], group: false, check: [], checks: [], figures: [], notes: [] };
  if (p.id === "newborn-buy" && a.birthWithin2y === "yes") {
    c.check.push("집을 가진 세대원이 있어요. 신생아 특례 디딤돌대출은 1주택 세대주의 대환대출도 대상이라서, 해당하는지 확인이 필요해요");
    c.checks.push(
      "기존 주택담보대출이 집을 사려고 받은 구입자금 용도여야 해요(수탁은행 대출심사에서 확인해요)",
      "기존 주택담보대출 채무자와 신생아 특례 디딤돌대출 채무자가 같은 사람이어야 해요(배우자는 같은 사람으로 봐요)",
      `부부합산 연소득 ${m(p.income.max)} 이하여야 해요`,
      "대출은 기존 주택담보대출 잔액 범위 안에서 신청할 수 있어요",
    );
    c.notes.push(
      "대환대출은 대출 신청 시기에 제한이 없어요.",
      "기존 주택담보대출 관련 금융거래확인서(부채증명원)와 대출 목적물 등기사항전부증명서를 더 내야 해요.",
      `그 밖의 조건은 일반대출과 같아요(순자산 ${m(p.assetCap)} 이하, 담보주택 평가액 ${m(p.priceMax!)} 이하 등).`,
      ...p.notes,
    );
  } else {
    reject(c, "세대원 모두 무주택이어야 해요");
  }
  return finish(c);
}

export function evaluate(a: Answers): Result[] {
  if (a.kind !== "jeonse" && a.kind !== "wolse" && a.kind !== "buy") return [];
  const ps = PRODUCTS.filter((p) => p.kind === a.kind);
  if (a.homeless === "no") return ps.map((p) => notHomeless(p, a));
  const w = who(a);
  return ps.map((p) => evalProduct(p, w));
}

// ---------- 결과 맨 위(내 답 요약 · 지금 할 일 · 가장 가까운 대출) ----------

const SUMMARY_LABEL: Record<string, string> = {
  kind: "구분",
  age: "나이",
  marital: "혼인",
  solo: "세대",
  children: "자녀",
  birthWithin2y: "출산·입양",
  income: "소득",
  dualIncome: "맞벌이",
  applicantIncome: "신청인 소득",
  asset: "순자산",
  sido: "지역",
  sgg: "시군구",
  deposit: "보증금",
  monthlyRent: "월세",
  price: "집값",
  firstHome: "생애최초",
};

function summary(a: Answers): string[] {
  return visibleSteps({ steps }, a)
    .filter((s) => a[s.id] !== undefined && SUMMARY_LABEL[s.id])
    // 시도는 짧은 이름(서울·부산)으로 보인다 — 선택 목록의 정식 이름(서울특별시)은 요약 줄에 길다
    .map((s) => `${SUMMARY_LABEL[s.id]} ${s.id === "sido" ? String(a.sido) : answerLabel(s, a[s.id]!, a)}`);
}

function todo(a: Answers, results: Result[]): string[] {
  if (a.kind !== "jeonse" && a.kind !== "wolse" && a.kind !== "buy") return [];
  if (!results.some((r) => r.status !== "out")) return [];
  const w = DATA.applyWindow;
  return DATA.todo[a.kind === "jeonse" ? "rent" : a.kind].map((t) => t.replace("{rentMonths}", String(w.rentMonths)).replace("{buyMonths}", String(w.buyAfterRegistryMonths)));
}

function nearest(_a: Answers, results: Result[]): { name: string; reasons: string[]; tip: string } | null {
  const cand = results.filter((r) => r.status === "out" && r.near !== undefined).sort((x, y) => x.near! - y.near!);
  const r = cand[0];
  if (!r) return null;
  const tip = r.fixes?.length ? `바꿀 수 있는 조건: ${r.fixes.join(" / ")}.` : "내 상황에서 바꾸기 어려운 조건이에요. 기금포털의 다른 상품이나 은행에 확인해 보세요.";
  return { name: r.name, reasons: r.reasons, tip };
}

/** 결과 아래 "이 지역 최근 실거래" — 전월세이고 시군구를 골랐을 때만 */
function market(a: Answers): MarketRequest | null {
  if (a.kind !== "jeonse" && a.kind !== "wolse") return null;
  const g = sigunguByCode(a.sgg);
  if (!g) return null;
  return { sgg: g.code, kind: a.kind, name: g.name, ...(typeof a.deposit === "number" ? { deposit: a.deposit } : {}) };
}

/** "우리 지역 추가 지원" — 시도를 골랐을 때. 전세·월세는 시군구까지, 집 구입은 시도까지만 */
function support(a: Answers): SupportRequest | null {
  const kind = a.kind;
  if (kind !== "jeonse" && kind !== "wolse" && kind !== "buy") return null;
  const sidoName = sidoOf(a);
  const s = SIDO.find((x) => x.name === sidoName);
  if (!s) return null;
  const g = kind === "buy" ? undefined : sigunguByCode(a.sgg);
  const fallback = after(a).find((x) => x.id === "regional") ?? null;
  return { sido: s.name, sidoCode: s.code, kind, ...(g && g.sido === s.name ? { sgg: g.code, sggName: g.name } : {}), fallback };
}

/** 질문 수 범위 — 무주택이 아니라 바로 끝나는 경우를 뺀, 보통 흐름의 최소·최대 */
function questionRange(): [number, number] {
  let lo = Infinity;
  let hi = 0;
  for (const kind of ["jeonse", "wolse", "buy"]) {
    for (const marital of ["single", "newlywed", "married"]) {
      for (const income of [0, 99_999_999]) {
        const n = visibleSteps({ steps }, { kind, homeless: "yes", marital, income }).length;
        lo = Math.min(lo, n);
        hi = Math.max(hi, n);
      }
    }
  }
  return [lo, hi];
}
const [qLo, qHi] = questionRange();

// ---------- 결과 아래 묶음 ----------

export function regionalFor(sido: unknown) {
  return typeof sido === "string" ? DATA.regional.filter((r) => r.region === sido) : [];
}

export function after(a: Answers): Section[] {
  const out: Section[] = [];
  const sido = sidoOf(a);
  const reg = regionalFor(sido);
  if (reg.length) {
    out.push({ id: "regional", title: `${String(sido)} 추가 지원`, note: DATA.regionalNote, items: reg.map((r) => ({ text: r.name, sub: r.who, url: r.url })) });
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
  // 질문 수는 steps 에서 세고, 시간은 질문당 10초쯤으로 본 어림값이다
  intro: `전세·월세·집 구입 가운데 고르면 질문은 ${qLo}~${qHi}개예요. 보통 2~3분이면 끝나요.`,
  // 혼인 상태를 고치면 소득 질문(혼자 소득 ↔ 부부 합산)을 다시 묻는다
  // 시도를 고치면 시군구를 다시 묻는다
  dependents: { marital: ["income", "applicantIncome"], sido: ["sgg"] },
  evaluate,
  after,
  market,
  support,
  summary,
  todo,
  nearest,
  qa: answersRaw as unknown as QaConfig,
  terms: TERMS,
  // 신청 기한은 조건에 맞아 보이거나 확인이 필요한 대출만 보여 준다(벗어난 대출의 마감일은 쓸모가 없다). 하나도 없으면 전부.
  schedule: (a) => {
    const live = new Set(evaluate(a).filter((r) => r.status !== "out").map((r) => r.id));
    return scheduleFor(a, live.size ? live : undefined);
  },
  empty: { text: "조건에 맞아 보이는 대출이 없어요. 주택도시기금 콜센터나 은행에 확인해 보세요.", linkLabel: `${DATA.sourceName} 열기`, url: fundHome },
};
