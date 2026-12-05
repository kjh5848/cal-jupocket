import { describe, it, expect } from "vitest";
import { SIDO, SIGUNGU, sigunguByCode, sigunguOf, sidoOfSigungu } from "../../data/sigungu";
import { DATA, PRODUCTS, LTV, AGE, ltvPct, evaluate, steps, after, regionalFor, housingLoans, limitSummary } from "../housing-loans";
import {
  formatManwon,
  formatWonAsManwon,
  visibleSteps,
  nextStep,
  isComplete,
  pruneAnswers,
  sanitizeAnswers,
  sortResults,
  normalizeAnswer,
  answerLabel,
  stepOptions,
  type Answers,
  type Result,
} from "../guide-engine";

/**
 * 경계값은 JSON(rates/housing-loans-2026.json)에서 읽어 만든다. 그래서 코드가 숫자를 따로 들고 있으면 JSON 이 바뀔 때 깨진다.
 * 거기에 더해 맨 아래 'JSON 고정값' 이 공식 원문 값을 글자 그대로 박아 둔다 — JSON 을 고치면 이 파일도 같이 고쳐야 한다.
 */
const P = (id: string) => PRODUCTS.find((p) => p.id === id)!;
const M = (won: number) => won / 10_000;

/** 질문에 답이 다 채워진 기본 답. 상품마다 필요한 값만 덮어쓴다 */
function ans(over: Answers = {}): Answers {
  return { kind: "jeonse", age: 30, marital: "married", children: "0", birthWithin2y: "no", homeless: "yes", income: 3000, dualIncome: "no", asset: "rent", sido: "서울", sgg: "11680", deposit: 10000, ...over };
}
const find = (a: Answers, id: string): Result => evaluate(a).find((r) => r.id === id)!;
const status = (a: Answers, id: string) => find(a, id).status;
const limitFig = (r: Result) => r.figures.find((f) => f.label.startsWith("한도 상한") || f.label.startsWith("보증금 대출"))?.value;
/** 경계: 기준 금액(원)을 만원으로 바꿔 ±1 */
const at = (won: number) => M(won);
const over = (won: number) => M(won) + 1;

const NW = { marital: "newlywed" } as const;
const BUY = { kind: "buy", price: 30000, firstHome: "no" } as const;
const WOLSE = { kind: "wolse", deposit: 5000, monthlyRent: 50 } as const;

describe("틀: 만원 표기", () => {
  it("읽기 쉽게", () => {
    expect(formatManwon(32000)).toBe("3억 2,000만원");
    expect(formatManwon(5000)).toBe("5,000만원");
    expect(formatManwon(10000)).toBe("1억원");
    expect(formatManwon(10001)).toBe("1억 1만원");
    expect(formatManwon(0)).toBe("0원");
    expect(formatWonAsManwon(250_000_000)).toBe("2억 5,000만원");
  });
});

describe("틀: 질문 흐름", () => {
  it("solo 는 미혼일 때만, 부부 소득 질문은 미혼이 아닐 때만", () => {
    const ids = (a: Answers) => visibleSteps(housingLoans, a).map((s) => s.id);
    expect(ids({ marital: "single" })).toContain("solo");
    expect(ids({ marital: "single" })).not.toContain("dualIncome");
    expect(ids({ marital: "married" })).not.toContain("solo");
    expect(ids({ marital: "married" })).toContain("dualIncome");
  });

  it("보증금·월세·집값 질문은 종류에 따라", () => {
    const ids = (kind: string) => visibleSteps(housingLoans, { kind }).map((s) => s.id);
    expect(ids("jeonse")).toContain("deposit");
    expect(ids("jeonse")).not.toContain("monthlyRent");
    expect(ids("wolse")).toEqual(expect.arrayContaining(["deposit", "monthlyRent"]));
    expect(ids("buy")).toEqual(expect.arrayContaining(["price", "firstHome"]));
    expect(ids("buy")).not.toContain("deposit");
  });

  it("신청인 한 사람 소득은 신혼이고 합산이 신혼 상한을 넘을 때만(전세 기준 = 가장 낮은 신혼 상한)", () => {
    const has = (a: Answers) => visibleSteps(housingLoans, a).some((s) => s.id === "applicantIncome");
    const cap = P("newlywed-jeonse").income.max;
    expect(has({ kind: "jeonse", marital: "newlywed", income: at(cap) })).toBe(false);
    expect(has({ kind: "jeonse", marital: "newlywed", income: over(cap) })).toBe(true);
    expect(has({ kind: "jeonse", marital: "married", income: over(cap) })).toBe(false);
    const buyCap = P("newlywed-buy").income.max;
    expect(has({ kind: "buy", marital: "newlywed", income: at(buyCap) })).toBe(false);
    expect(has({ kind: "buy", marital: "newlywed", income: over(buyCap) })).toBe(true);
    expect(has({ kind: "wolse", marital: "newlywed", income: 99999 })).toBe(false);
  });

  it("다음 질문·완료·앞 답이 바뀌면 사라진 질문의 답을 지운다", () => {
    expect(nextStep(housingLoans, {})?.id).toBe("kind");
    const a = ans({ kind: "jeonse", marital: "single", solo: "yes" });
    expect(isComplete(housingLoans, a)).toBe(true);
    const pruned = pruneAnswers(housingLoans, { ...a, marital: "married" });
    expect(pruned.solo).toBeUndefined();
    expect(pruned.dualIncome).toBe("no");
    expect(pruneAnswers(housingLoans, { ...ans(), kind: "buy" }).deposit).toBeUndefined();
  });

  it("저장된 답은 맞는 것만 살린다", () => {
    const s = sanitizeAnswers(housingLoans, { kind: "jeonse", age: "abc", marital: "alien", homeless: "yes", income: "3,000", deposit: 5000, bogus: 1 });
    expect(s).toEqual({ kind: "jeonse", homeless: "yes", income: 3000, deposit: 5000 }); // 나이·혼인은 틀려서 빠지고, 지금도 묻는 질문의 맞는 답만 남는다
    expect(sanitizeAnswers(housingLoans, null)).toEqual({});
    expect(normalizeAnswer(steps.find((x) => x.id === "age")!, -1)).toBeNull();
    expect(normalizeAnswer(steps.find((x) => x.id === "income")!, 12.5)).toBeNull();
  });

  it("답 표기", () => {
    expect(answerLabel(steps.find((x) => x.id === "income")!, 32000)).toBe("3억 2,000만원");
    expect(answerLabel(steps.find((x) => x.id === "age")!, 30)).toBe("30세");
    expect(answerLabel(steps.find((x) => x.id === "kind")!, "wolse")).toContain("월세");
  });
});

describe("종류별 상품 수", () => {
  it("전세 4 · 월세 2 · 구입 3, 종류가 없으면 빈 목록", () => {
    expect(evaluate(ans()).map((r) => r.id)).toEqual(["newlywed-jeonse", "youth-jeonse", "newborn-jeonse", "beotimmok"]);
    expect(evaluate(ans(WOLSE)).map((r) => r.id)).toEqual(["youth-wolse", "stable-wolse"]);
    expect(evaluate(ans(BUY)).map((r) => r.id)).toEqual(["newborn-buy", "newlywed-buy", "didimdol"]);
    expect(evaluate({})).toEqual([]);
  });

  it("모든 결과에 공식 링크와 확인일이 붙는다", () => {
    for (const a of [ans(), ans(WOLSE), ans(BUY)]) {
      for (const r of evaluate(a)) {
        expect(r.url).toMatch(/^https:\/\/nhuf\.molit\.go\.kr\//);
        expect(r.verifiedOn).toBe(DATA.verifiedOn);
        expect(["fit", "check", "out"]).toContain(r.status);
      }
    }
  });
});

describe("공통: 무주택·순자산", () => {
  it("무주택이 아니면 전부 out", () => {
    for (const a of [ans({ homeless: "no" }), ans({ ...WOLSE, homeless: "no" }), ans({ ...BUY, homeless: "no" })]) {
      for (const r of evaluate(a)) {
        expect(r.status).toBe("out");
        expect(r.reasons).toContain("세대원 모두 무주택이어야 해요");
      }
    }
  });

  it("순자산 구간 — 전월세 상품은 rent 상한까지, 구입 상품은 buy 상한까지", () => {
    // 신혼 + 자녀로 조건을 다 맞춘 답에서 자산만 바꾼다
    const j = (asset: string) => ans({ ...NW, asset });
    expect(status(j("rent"), "newlywed-jeonse")).toBe("fit");
    expect(status(j("buy"), "newlywed-jeonse")).toBe("out");
    expect(find(j("buy"), "newlywed-jeonse").reasons.join()).toContain(formatWonAsManwon(P("newlywed-jeonse").assetCap));
    expect(status(j("over"), "newlywed-jeonse")).toBe("out");
    const b = (asset: string) => ans({ ...BUY, ...NW, firstHome: "yes", asset });
    expect(status(b("rent"), "newlywed-buy")).toBe("fit");
    expect(status(b("buy"), "newlywed-buy")).toBe("fit");
    expect(status(b("over"), "newlywed-buy")).toBe("out");
    expect(find(b("over"), "newlywed-buy").reasons.join()).toContain(formatWonAsManwon(P("newlywed-buy").assetCap));
  });

  it("모든 상품의 자산 기준은 JSON assetCap 의 두 값 중 하나", () => {
    for (const p of PRODUCTS) expect([DATA.assetCap.rent, DATA.assetCap.buy]).toContain(p.assetCap);
    expect(PRODUCTS.filter((p) => p.kind !== "buy").every((p) => p.assetCap === DATA.assetCap.rent)).toBe(true);
    expect(PRODUCTS.filter((p) => p.kind === "buy").every((p) => p.assetCap === DATA.assetCap.buy)).toBe(true);
  });
});

describe("신혼부부전용 전세", () => {
  const p = P("newlywed-jeonse");
  it("신혼이 아니면 out", () => {
    expect(status(ans(), p.id)).toBe("out");
    expect(status(ans({ ...NW }), p.id)).toBe("fit");
  });
  it("소득 경계 — 합산 상한 이하 fit, 넘으면 신청인 소득으로", () => {
    expect(status(ans({ ...NW, income: at(p.income.max) }), p.id)).toBe("fit");
    expect(status(ans({ ...NW, income: over(p.income.max) }), p.id)).toBe("check"); // 신청인 소득을 아직 모름
    const only = p.income.applicantOnlyMax!;
    const ok = find(ans({ ...NW, income: over(p.income.max), applicantIncome: at(only) }), p.id);
    expect(ok.status).toBe("fit");
    expect(ok.notes.join()).toContain(`${p.income.applicantOnlySurchargePct}%p`);
    expect(status(ans({ ...NW, income: over(p.income.max), applicantIncome: over(only) }), p.id)).toBe("out");
  });
  it("보증금 경계 — 수도권·그 밖", () => {
    expect(status(ans({ ...NW, sido: "서울", deposit: at(p.depositMax!.capital) }), p.id)).toBe("fit");
    expect(status(ans({ ...NW, sido: "서울", deposit: over(p.depositMax!.capital) }), p.id)).toBe("out");
    expect(status(ans({ ...NW, sido: "부산", deposit: at(p.depositMax!.other) }), p.id)).toBe("fit");
    expect(status(ans({ ...NW, sido: "부산", deposit: over(p.depositMax!.other) }), p.id)).toBe("out");
    expect(status(ans({ ...NW, sido: "other", deposit: over(p.depositMax!.other) }), p.id)).toBe("out");
  });
  it("예상 한도 = min(지역 한도, 보증금 × 비율)", () => {
    const low = find(ans({ ...NW, deposit: 10000 }), p.id);
    expect(limitFig(low)).toBe(formatManwon(Math.floor((10000 * p.ratioPct!) / 100)));
    expect(low.figures[0].label).toBe("한도 상한(계산)");
    expect(low.notes[0]).toBe("보증기관·소득 심사에 따라 줄 수 있어요");
    expect(limitFig(find(ans({ ...NW, deposit: M(p.depositMax!.capital) }), p.id))).toBe(formatWonAsManwon(p.limit!.capital));
    expect(limitFig(find(ans({ ...NW, sido: "부산", deposit: M(p.depositMax!.other) }), p.id))).toBe(formatWonAsManwon(p.limit!.other));
  });
  it("전용면적과 금리 범위", () => {
    const r = find(ans({ ...NW }), p.id);
    expect(r.checks).toContain(`전용 ${p.areaMax}㎡ 이하 집이어야 해요`);
    expect(r.figures.find((f) => f.label === "금리")!.value).toBe(`연 ${p.rate.min}~${p.rate.max}%`);
  });
});

describe("청년전용 버팀목전세", () => {
  const p = P("youth-jeonse");
  it("나이 경계", () => {
    expect(status(ans({ age: p.requires.ageMin! - 1 }), p.id)).toBe("out");
    expect(status(ans({ age: p.requires.ageMin! }), p.id)).toBe("fit");
    expect(status(ans({ age: p.requires.ageMax! }), p.id)).toBe("fit");
    // 만 35~39세는 원문의 병역 복무기간 연장(최대 만 39세)을 확인해야 해서 check, 그 위는 out
    expect(status(ans({ age: p.requires.ageMax! + 1 }), p.id)).toBe("check");
    expect(status(ans({ age: p.requires.ageExtendMax! }), p.id)).toBe("check");
    expect(status(ans({ age: p.requires.ageExtendMax! + 1 }), p.id)).toBe("out");
  });
  it("소득 상한 — 기본·자녀 2명 이상·신혼", () => {
    expect(status(ans({ income: at(p.income.max) }), p.id)).toBe("fit");
    expect(status(ans({ income: over(p.income.max) }), p.id)).toBe("out");
    expect(status(ans({ children: "2plus", income: at(p.income.twoChildMax!) }), p.id)).toBe("fit");
    expect(status(ans({ children: "2plus", income: over(p.income.twoChildMax!) }), p.id)).toBe("out");
    expect(status(ans({ ...NW, income: at(p.income.newlywedMax!) }), p.id)).toBe("fit");
    expect(status(ans({ ...NW, income: over(p.income.newlywedMax!) }), p.id)).toBe("out");
  });
  it("보증금 경계", () => {
    expect(status(ans({ deposit: at(p.depositMax!.capital) }), p.id)).toBe("fit");
    expect(status(ans({ deposit: over(p.depositMax!.capital) }), p.id)).toBe("out");
  });
  it("만 25세 미만 혼자 사는 세대주는 한도·면적이 더 좁다(보증금 상한은 같다)", () => {
    const u = p.under25Solo!;
    const solo = { marital: "single", solo: "yes" } as const;
    const dep = M(p.depositMax!.capital);
    // 원문: 임차보증금 3억원 이하(나이와 무관), 호당대출한도 1.5억원(만 25세 미만 단독세대주 1.2억원)
    expect(p.depositMax!.capital).toBe(300_000_000);
    expect(p.limit!.capital).toBe(150_000_000);
    expect(u.limit).toBe(120_000_000);
    expect(status(ans({ ...solo, age: AGE.under25Solo - 1, deposit: dep }), p.id)).toBe("fit");
    expect(limitFig(find(ans({ ...solo, age: AGE.under25Solo - 1, deposit: dep }), p.id))).toBe(formatManwon(M(u.limit)));
    expect(find(ans({ ...solo, age: AGE.under25Solo - 1 }), p.id).checks).toContain(`전용 ${u.areaMax}㎡ 이하 집이어야 해요`);
    // 25세가 되거나 혼자 살지 않으면 일반 한도
    expect(limitFig(find(ans({ ...solo, age: AGE.under25Solo, deposit: dep }), p.id))).toBe(formatManwon(M(p.limit!.capital)));
    expect(limitFig(find(ans({ marital: "single", solo: "no", age: AGE.under25Solo - 1, deposit: dep }), p.id))).toBe(formatManwon(M(p.limit!.capital)));
  });
  it("예상 한도", () => {
    expect(limitFig(find(ans({ deposit: 10000 }), p.id))).toBe(formatManwon(Math.floor((10000 * p.ratioPct!) / 100)));
    expect(limitFig(find(ans({ deposit: M(p.depositMax!.capital) }), p.id))).toBe(formatManwon(Math.min(M(p.limit!.capital), Math.floor((M(p.depositMax!.capital) * p.ratioPct!) / 100))));
  });
});

describe("신생아 특례 버팀목", () => {
  const p = P("newborn-jeonse");
  const b = { birthWithin2y: "yes" } as const;
  it("출산·입양 2년 이내여야 한다", () => {
    expect(status(ans(), p.id)).toBe("out");
    expect(status(ans({ ...b }), p.id)).toBe("fit");
  });
  it("소득 — 외벌이 max, 맞벌이 dualMax(각자 기준은 확인할 조건)", () => {
    expect(status(ans({ ...b, income: at(p.income.max) }), p.id)).toBe("fit");
    expect(status(ans({ ...b, income: over(p.income.max) }), p.id)).toBe("out");
    const dual = (income: number) => ans({ ...b, income, dualIncome: "yes" });
    expect(status(dual(at(p.income.dualMax!)), p.id)).toBe("fit");
    expect(status(dual(over(p.income.dualMax!)), p.id)).toBe("out");
    expect(find(dual(at(p.income.dualMax!)), p.id).checks.join()).toContain(formatWonAsManwon(p.income.dualEachMax!));
  });
  it("보증금 경계와 한도(비율은 JSON)", () => {
    expect(status(ans({ ...b, deposit: at(p.depositMax!.capital) }), p.id)).toBe("fit");
    expect(status(ans({ ...b, deposit: over(p.depositMax!.capital) }), p.id)).toBe("out");
    expect(status(ans({ ...b, sido: "부산", deposit: at(p.depositMax!.other) }), p.id)).toBe("fit");
    expect(status(ans({ ...b, sido: "부산", deposit: over(p.depositMax!.other) }), p.id)).toBe("out");
    expect(limitFig(find(ans({ ...b, deposit: 10000 }), p.id))).toBe(formatManwon(Math.floor((10000 * p.ratioPct!) / 100)));
    expect(limitFig(find(ans({ ...b, deposit: M(p.depositMax!.other), sido: "부산" }), p.id))).toBe(formatWonAsManwon(p.limit!.other));
  });
});

describe("버팀목전세", () => {
  const p = P("beotimmok");
  it("기본: 소득·보증금·한도·비율", () => {
    expect(status(ans({ income: at(p.income.max) }), p.id)).toBe("fit");
    expect(status(ans({ income: over(p.income.max) }), p.id)).toBe("out");
    expect(status(ans({ deposit: at(p.depositMax!.capital) }), p.id)).toBe("fit");
    expect(status(ans({ deposit: over(p.depositMax!.capital) }), p.id)).toBe("out");
    expect(status(ans({ sido: "부산", deposit: at(p.depositMax!.other) }), p.id)).toBe("fit");
    expect(status(ans({ sido: "부산", deposit: over(p.depositMax!.other) }), p.id)).toBe("out");
    expect(limitFig(find(ans({ deposit: 10000 }), p.id))).toBe(formatManwon(Math.floor((10000 * p.ratioPct!) / 100)));
    expect(limitFig(find(ans({ deposit: M(p.depositMax!.capital) }), p.id))).toBe(formatWonAsManwon(p.limit!.capital));
  });
  it("신혼·자녀 2명 이상이면 상한·한도·비율이 높다", () => {
    for (const boost of [{ ...NW }, { children: "2plus" }]) {
      expect(status(ans({ ...boost, deposit: at(p.depositMaxBoost!.capital) }), p.id)).toBe("fit");
      expect(status(ans({ ...boost, deposit: over(p.depositMaxBoost!.capital) }), p.id)).toBe("out");
      expect(status(ans({ ...boost, sido: "부산", deposit: at(p.depositMaxBoost!.other) }), p.id)).toBe("fit");
      expect(status(ans({ ...boost, sido: "부산", deposit: over(p.depositMaxBoost!.other) }), p.id)).toBe("out");
      expect(limitFig(find(ans({ ...boost, deposit: 10000 }), p.id))).toBe(formatManwon(Math.floor((10000 * p.ratioPctBoost!) / 100)));
      expect(limitFig(find(ans({ ...boost, deposit: M(p.depositMaxBoost!.capital) }), p.id))).toBe(formatWonAsManwon(p.limitBoost!.capital));
    }
  });
  it("소득 상한 — 자녀 2명 이상·신혼", () => {
    expect(status(ans({ children: "2plus", income: at(p.income.twoChildMax!) }), p.id)).toBe("fit");
    expect(status(ans({ children: "2plus", income: over(p.income.twoChildMax!) }), p.id)).toBe("out");
    expect(status(ans({ ...NW, income: at(p.income.newlywedMax!) }), p.id)).toBe("fit");
    expect(status(ans({ ...NW, income: over(p.income.newlywedMax!) }), p.id)).toBe("out");
  });
});

describe("청년전용 보증부월세", () => {
  const p = P("youth-wolse");
  const w = (o: Answers = {}) => ans({ ...WOLSE, marital: "single", solo: "yes", ...o });
  it("미혼·혼자 사는 세대주·나이 범위", () => {
    expect(status(w(), p.id)).toBe("fit");
    expect(status(w({ solo: "no" }), p.id)).toBe("out");
    expect(status(w({ marital: "married", solo: undefined }), p.id)).toBe("out");
    expect(status(w({ age: p.requires.ageMin! - 1 }), p.id)).toBe("out");
    expect(status(w({ age: p.requires.ageMax! }), p.id)).toBe("fit");
    expect(status(w({ age: p.requires.ageMax! + 1 }), p.id)).toBe("out");
  });
  it("소득·보증금·월세 경계", () => {
    expect(status(w({ income: at(p.income.max) }), p.id)).toBe("fit");
    expect(status(w({ income: over(p.income.max) }), p.id)).toBe("out");
    expect(status(w({ deposit: at(p.depositMax!.capital) }), p.id)).toBe("fit");
    expect(status(w({ deposit: over(p.depositMax!.capital) }), p.id)).toBe("out");
    expect(status(w({ monthlyRent: at(p.monthlyRentMax!) }), p.id)).toBe("fit");
    expect(status(w({ monthlyRent: over(p.monthlyRentMax!) }), p.id)).toBe("out");
  });
  it("보증금 대출 = min(한도, 보증금 × 비율), 월세 대출은 최대·월 한도", () => {
    const r = find(w({ deposit: 5000 }), p.id);
    expect(r.figures.find((f) => f.label.startsWith("보증금 대출"))!.value).toBe(formatManwon(Math.min(M(p.limit!.capital), Math.floor((5000 * p.ratioPct!) / 100))));
    expect(find(w({ deposit: M(p.depositMax!.capital) }), p.id).figures.find((f) => f.label.startsWith("보증금 대출"))!.value).toBe(formatWonAsManwon(p.limit!.capital));
    const rent = r.figures.find((f) => f.label === "월세 대출")!.value;
    expect(rent).toContain(formatWonAsManwon(p.rentLoan!.max));
    expect(rent).toContain(formatWonAsManwon(p.rentLoan!.monthlyMax));
  });
});

describe("주거안정월세대출", () => {
  const p = P("stable-wolse");
  const w = (o: Answers = {}) => ans({ ...WOLSE, ...o });
  it("보증금·월세 경계", () => {
    expect(status(w({ deposit: at(p.depositMax!.capital) }), p.id)).toBe("fit");
    expect(status(w({ deposit: over(p.depositMax!.capital) }), p.id)).toBe("out");
    expect(status(w({ monthlyRent: at(p.monthlyRentMax!) }), p.id)).toBe("fit");
    expect(status(w({ monthlyRent: over(p.monthlyRentMax!) }), p.id)).toBe("out");
  });
  it("소득이 상한 이하면 fit, 넘으면 우대형 확인(check)", () => {
    expect(status(w({ income: at(p.income.max) }), p.id)).toBe("fit");
    const r = find(w({ income: over(p.income.max) }), p.id);
    expect(r.status).toBe("check");
    expect(r.reasons.join()).toContain("우대형");
  });
});

describe("담보인정비율(LTV) 상수", () => {
  it("값 고정 — 기본 70%, 생애최초 80%, 수도권은 70%", () => {
    expect(LTV).toEqual({ base: 70, firstHome: 80 });
    expect(ltvPct(false, false)).toBe(70);
    expect(ltvPct(false, true)).toBe(70);
    expect(ltvPct(true, false)).toBe(80);
    expect(ltvPct(true, true)).toBe(70);
  });
});

describe("신생아 특례 디딤돌", () => {
  const p = P("newborn-buy");
  const b = (o: Answers = {}) => ans({ ...BUY, birthWithin2y: "yes", ...o });
  it("출산·입양 필요, 소득, 집값 경계", () => {
    expect(status(ans({ ...BUY }), p.id)).toBe("out");
    expect(status(b({ income: at(p.income.max) }), p.id)).toBe("fit");
    expect(status(b({ income: over(p.income.max) }), p.id)).toBe("out");
    expect(status(b({ dualIncome: "yes", income: at(p.income.dualMax!) }), p.id)).toBe("fit");
    expect(status(b({ dualIncome: "yes", income: over(p.income.dualMax!) }), p.id)).toBe("out");
    expect(status(b({ price: at(p.priceMax!) }), p.id)).toBe("fit");
    expect(status(b({ price: over(p.priceMax!) }), p.id)).toBe("out");
  });
  it("한도 = min(한도, 집값 × LTV) — 생애최초·수도권에 따라", () => {
    const lim = (o: Answers) => limitFig(find(b(o), p.id));
    const cap = M(p.limit!.other);
    const price = 40000;
    expect(lim({ price, firstHome: "no", sido: "부산" })).toBe(formatManwon(Math.min(cap, (price * LTV.base) / 100)));
    expect(lim({ price, firstHome: "yes", sido: "부산" })).toBe(formatManwon(Math.min(cap, (price * LTV.firstHome) / 100)));
    expect(lim({ price, firstHome: "yes", sido: "서울" })).toBe(formatManwon(Math.min(cap, (price * LTV.base) / 100)));
    expect(lim({ price: M(p.priceMax!), firstHome: "yes", sido: "부산" })).toBe(formatWonAsManwon(p.limit!.other));
  });
});

describe("신혼부부전용 구입자금", () => {
  const p = P("newlywed-buy");
  const b = (o: Answers = {}) => ans({ ...BUY, ...NW, firstHome: "yes", ...o });
  it("신혼 + 생애최초가 필요", () => {
    expect(status(b(), p.id)).toBe("fit");
    expect(status(b({ firstHome: "no" }), p.id)).toBe("out");
    expect(status(ans({ ...BUY, firstHome: "yes" }), p.id)).toBe("out");
  });
  it("소득 — 합산 → 신청인 한 사람", () => {
    expect(status(b({ income: at(p.income.max) }), p.id)).toBe("fit");
    expect(status(b({ income: over(p.income.max) }), p.id)).toBe("check");
    expect(status(b({ income: over(p.income.max), applicantIncome: at(p.income.applicantOnlyMax!) }), p.id)).toBe("fit");
    expect(status(b({ income: over(p.income.max), applicantIncome: over(p.income.applicantOnlyMax!) }), p.id)).toBe("out");
  });
  it("집값 경계와 한도(LTV 80%, 수도권 70%)", () => {
    expect(status(b({ price: at(p.priceMax!) }), p.id)).toBe("fit");
    expect(status(b({ price: over(p.priceMax!) }), p.id)).toBe("out");
    const price = 40000;
    const cap = M(p.limit!.other);
    expect(limitFig(find(b({ price, sido: "부산" }), p.id))).toBe(formatManwon(Math.min(cap, (price * LTV.firstHome) / 100)));
    expect(limitFig(find(b({ price, sido: "경기" }), p.id))).toBe(formatManwon(Math.min(cap, (price * LTV.base) / 100)));
    expect(limitFig(find(b({ price: M(p.priceMax!), sido: "부산" }), p.id))).toBe(formatWonAsManwon(p.limit!.other));
  });
});

describe("내집마련디딤돌", () => {
  const p = P("didimdol");
  const b = (o: Answers = {}) => ans({ ...BUY, marital: "married", ...o });
  const lim = (o: Answers) => limitFig(find(b(o), p.id));
  it("만 30세 미만 단독세대주는 out, 30세부터는 좁은 기준", () => {
    const solo = { marital: "single", solo: "yes" } as const;
    expect(status(b({ ...solo, age: AGE.soloOver30 - 1 }), p.id)).toBe("out");
    expect(status(b({ ...solo, age: AGE.soloOver30 }), p.id)).toBe("fit");
    const s = p.soloOver30!;
    expect(status(b({ ...solo, age: AGE.soloOver30, price: at(s.priceMax) }), p.id)).toBe("fit");
    expect(status(b({ ...solo, age: AGE.soloOver30, price: over(s.priceMax) }), p.id)).toBe("out");
    expect(find(b({ ...solo, age: AGE.soloOver30 }), p.id).checks).toContain(`전용 ${s.areaMax}㎡ 이하 집이어야 해요`);
    // 한도: 일반 / 생애최초
    expect(lim({ ...solo, age: AGE.soloOver30, price: at(s.priceMax), firstHome: "no", sido: "부산" })).toBe(formatManwon(Math.min(M(s.limit), (M(s.priceMax) * LTV.base) / 100)));
    expect(lim({ ...solo, age: AGE.soloOver30, price: at(s.priceMax), firstHome: "yes", sido: "부산" })).toBe(formatManwon(Math.min(M(s.limitFirstHome), (M(s.priceMax) * LTV.firstHome) / 100)));
  });
  it("미혼이어도 혼자 살지 않으면 일반 기준(30세 미만이어도 가능)", () => {
    // 만 30세 미만 미혼이 가족과 살면 부양기간 조건을 확인해야 해서 check, 30세부터는 fit(단독세대주 기준 확인 문구만 붙는다)
    expect(status(b({ marital: "single", solo: "no", age: AGE.soloOver30 - 1 }), p.id)).toBe("check");
    expect(status(b({ marital: "single", solo: "no", age: AGE.soloOver30 }), p.id)).toBe("fit");
  });
  it("소득 상한 — 기본·생애최초·자녀 2명 이상", () => {
    expect(status(b({ income: at(p.income.max) }), p.id)).toBe("fit");
    expect(status(b({ income: over(p.income.max) }), p.id)).toBe("out");
    expect(status(b({ firstHome: "yes", income: at(p.income.firstHomeMax!) }), p.id)).toBe("fit");
    expect(status(b({ firstHome: "yes", income: over(p.income.firstHomeMax!) }), p.id)).toBe("out");
    expect(status(b({ children: "2plus", income: at(p.income.twoChildMax!) }), p.id)).toBe("fit");
    expect(status(b({ children: "2plus", income: over(p.income.twoChildMax!) }), p.id)).toBe("out");
  });
  it("신혼은 소득 상한이 높고, 넘으면 out 이 아니라 check", () => {
    expect(status(b({ ...NW, income: at(p.income.newlywedMax!) }), p.id)).toBe("fit");
    const r = find(b({ ...NW, income: over(p.income.newlywedMax!) }), p.id);
    expect(r.status).toBe("check");
    expect(r.reasons.join()).toContain("신청인 한 사람 소득이");
  });
  it("집값 — 기본 / 신혼·자녀 2명 이상", () => {
    expect(status(b({ price: at(p.priceMax!) }), p.id)).toBe("fit");
    expect(status(b({ price: over(p.priceMax!) }), p.id)).toBe("out");
    for (const boost of [{ ...NW }, { children: "2plus" }]) {
      expect(status(b({ ...boost, price: at(p.priceMaxBoost!) }), p.id)).toBe("fit");
      expect(status(b({ ...boost, price: over(p.priceMaxBoost!) }), p.id)).toBe("out");
    }
  });
  it("한도 — 기본 / 생애최초 / 신혼·자녀 2명 이상, 집값 × LTV 와 비교", () => {
    const ltv = (o: { first: boolean; capital: boolean }) => ltvPct(o.first, o.capital);
    const price = 20000;
    expect(lim({ price, firstHome: "no", sido: "부산" })).toBe(formatManwon(Math.min(M(p.limit!.other), (price * ltv({ first: false, capital: false })) / 100)));
    expect(lim({ price: M(p.priceMax!), firstHome: "no", sido: "부산" })).toBe(formatWonAsManwon(p.limit!.other));
    expect(lim({ price: M(p.priceMax!), firstHome: "yes", sido: "부산" })).toBe(formatWonAsManwon(p.limitFirstHome!));
    expect(lim({ price: M(p.priceMaxBoost!), firstHome: "no", children: "2plus", sido: "부산" })).toBe(formatWonAsManwon(p.limitBoost!.other));
    // 수도권은 70%
    expect(lim({ price: M(p.priceMax!), firstHome: "yes", sido: "서울" })).toBe(formatManwon(Math.min(M(p.limitFirstHome!), (M(p.priceMax!) * LTV.base) / 100)));
  });
});

describe("정렬·지역·공통", () => {
  it("결과는 fit → check → out 순", () => {
    const r = sortResults(evaluate(ans({ ...NW, income: over(P("newlywed-jeonse").income.max) })));
    const order = r.map((x) => x.status);
    const rank = { fit: 0, check: 1, out: 2 } as const;
    expect([...order].sort((a, b) => rank[a] - rank[b])).toEqual(order);
    expect(order).toContain("check");
  });
  it("지역 지원은 고른 지역 것만, 공통 조건은 항상", () => {
    expect(regionalFor("서울").length).toBeGreaterThan(0);
    expect(regionalFor("서울").every((r) => r.region === "서울")).toBe(true);
    expect(regionalFor("other")).toEqual([]);
    const seoul = after(ans({ sido: "서울" }));
    expect(seoul[0].items.map((i) => i.text)).toEqual(DATA.regional.filter((r) => r.region === "서울").map((r) => r.name));
    expect(seoul[0].note).toBe(DATA.regionalNote);
    const other = after(ans({ sido: "other" }));
    expect(other).toHaveLength(1);
    expect(other[0].items.map((i) => i.text)).toEqual(DATA.common);
  });
  it("지역 선택지는 시도 목록(data/sigungu)이고, JSON 에 있는 지역 이름(서울·경기·인천·부산)과 수도권 이름이 모두 들어 있다", () => {
    const sido = steps.find((s) => s.id === "sido")!;
    const values = stepOptions(sido).map((o) => o.value);
    expect(values).toEqual(SIDO.map((s) => s.name));
    for (const r of DATA.regional) expect(values).toContain(r.region);
    for (const r of DATA.capitalRegions) expect(values).toContain(r);
  });
  it("주제 고지문과 빈 결과 안내", () => {
    expect(housingLoans.disclaimer).toBe("JU포켓이 만든 비공식 안내예요. 주택도시기금·은행이 아니에요. 최종 판단은 은행 심사예요.");
    expect(housingLoans.empty.text).toBe("조건에 맞아 보이는 대출이 없어요. 주택도시기금 콜센터나 은행에 확인해 보세요.");
    expect(housingLoans.empty.url).toBe("https://nhuf.molit.go.kr/");
  });
  it("표 요약 문구가 비어 있지 않다", () => {
    for (const p of PRODUCTS) expect(limitSummary(p).length).toBeGreaterThan(0);
  });
});

describe("JSON 고정값 — 공식 원문 대조 값(바뀌면 이 표도 같이 고친다)", () => {
  const pin = (id: string, v: { income: number; deposit?: number; limit?: number; price?: number }) => {
    const p = P(id);
    expect(p.income.max).toBe(v.income);
    if (v.deposit !== undefined) expect(p.depositMax!.capital).toBe(v.deposit);
    if (v.limit !== undefined) expect(p.limit!.capital).toBe(v.limit);
    if (v.price !== undefined) expect(p.priceMax).toBe(v.price);
  };
  it("기준 자산·수도권", () => {
    expect(DATA.assetCap).toEqual({ rent: 345_000_000, buy: 511_000_000, year: 2026 });
    expect(DATA.capitalRegions).toEqual(["서울", "인천", "경기"]);
    expect(DATA.verifiedOn).toBe("2026-11-30");
    expect(AGE).toEqual({ under25Solo: 25, soloOver30: 30 });
  });
  it("상품별 소득·보증금·한도·집값", () => {
    pin("newlywed-jeonse", { income: 75_000_000, deposit: 400_000_000, limit: 250_000_000 });
    pin("youth-jeonse", { income: 50_000_000, deposit: 300_000_000, limit: 150_000_000 });
    pin("newborn-jeonse", { income: 130_000_000, deposit: 500_000_000, limit: 240_000_000 });
    pin("beotimmok", { income: 50_000_000, deposit: 300_000_000, limit: 120_000_000 });
    pin("youth-wolse", { income: 50_000_000, deposit: 65_000_000, limit: 45_000_000 });
    pin("stable-wolse", { income: 50_000_000, deposit: 100_000_000 });
    pin("newborn-buy", { income: 130_000_000, limit: 400_000_000, price: 900_000_000 });
    pin("newlywed-buy", { income: 85_000_000, limit: 320_000_000, price: 600_000_000 });
    pin("didimdol", { income: 60_000_000, limit: 200_000_000, price: 500_000_000 });
    expect(P("newlywed-jeonse").income.applicantOnlyMax).toBe(50_000_000);
    expect(P("newlywed-buy").income.applicantOnlyMax).toBe(60_000_000);
    expect(P("newborn-jeonse").income.dualMax).toBe(200_000_000);
    expect(P("youth-wolse").monthlyRentMax).toBe(700_000);
    expect(P("didimdol").income.applicantOnlyMax).toBe(60_000_000);
    expect(P("stable-wolse").monthlyRentMax).toBe(600_000);
    expect(P("didimdol").soloOver30).toEqual({ areaMax: 60, priceMax: 300_000_000, limit: 150_000_000, limitFirstHome: 200_000_000 });
    expect(PRODUCTS).toHaveLength(9);
  });
});

describe("시도 → 시군구 두 단계 질문", () => {
  const sgg = () => steps.find((s) => s.id === "sgg")!;
  it("시도 다음에 시군구를 묻고, 전월세일 때만 묻는다(집 구입·무주택 아님은 묻지 않는다)", () => {
    const ids = (a: Answers) => visibleSteps(housingLoans, a).map((s) => s.id);
    expect(ids({ kind: "jeonse", homeless: "yes" })).toContain("sgg");
    expect(ids({ kind: "wolse", homeless: "yes" })).toContain("sgg");
    expect(ids({ kind: "buy", homeless: "yes" })).not.toContain("sgg");
    expect(ids({ kind: "jeonse", homeless: "no" })).not.toContain("sgg");
    const order = ids({ kind: "jeonse", homeless: "yes" });
    expect(order.indexOf("sgg")).toBe(order.indexOf("sido") + 1);
  });
  it("시군구 선택지는 고른 시도의 목록이고 값은 5자리 코드다", () => {
    const opts = stepOptions(sgg(), { sido: "서울" });
    expect(opts).toHaveLength(25);
    expect(opts.find((o) => o.value === "11680")?.label).toBe("강남구");
    expect(stepOptions(sgg(), { sido: "부산" }).map((o) => o.value)).toContain("26350");
    expect(stepOptions(sgg(), {})).toEqual([]);
  });
  it("다 답했을 때만 끝난다 — 시군구가 비면 다음 질문이 시군구다", () => {
    const a = ans();
    delete a.sgg;
    expect(nextStep(housingLoans, a)?.id).toBe("sgg");
    expect(isComplete(housingLoans, { ...a, sgg: "11680" })).toBe(true);
  });
  it("저장된 옛 답(시도만 있음)을 복원하면 시도는 남고 시군구만 다시 묻는다", () => {
    const old = { kind: "jeonse", homeless: "yes", birthWithin2y: "no", age: 30, marital: "married", children: "0", income: 3000, dualIncome: "no", asset: "rent", sido: "서울", deposit: 10000 };
    const got = sanitizeAnswers(housingLoans, old);
    expect(got.sido).toBe("서울");
    expect(got.sgg).toBeUndefined();
    expect(got.deposit).toBe(10000);
    expect(nextStep(housingLoans, got)?.id).toBe("sgg");
  });
  it("옛 답의 sido 'other'는 목록에 없어 버려지고 시도부터 다시 묻는다", () => {
    const got = sanitizeAnswers(housingLoans, { kind: "jeonse", homeless: "yes", birthWithin2y: "no", age: 30, marital: "married", children: "0", income: 3000, dualIncome: "no", asset: "rent", sido: "other", deposit: 10000 });
    expect(got.sido).toBeUndefined();
    expect(nextStep(housingLoans, got)?.id).toBe("sido");
  });
  it("다른 시도의 시군구 코드는 저장 답에서 버려진다", () => {
    const got = sanitizeAnswers(housingLoans, { ...ans(), sido: "부산", sgg: "11680" });
    expect(got.sgg).toBeUndefined();
    expect(sanitizeAnswers(housingLoans, { ...ans(), sido: "부산", sgg: "26350" }).sgg).toBe("26350");
  });
  it("시도를 고치면 시군구를 다시 묻는다(dependents)", () => {
    expect(housingLoans.dependents?.sido).toEqual(["sgg"]);
  });
  it("답 이름: 시군구 코드는 이름으로 보인다", () => {
    expect(answerLabel(sgg(), "26350", { sido: "부산" })).toBe("해운대구");
  });
  it("판정은 시군구 답에 영향을 받지 않는다 — 시도가 같으면 시군구가 달라도 결과가 같다", () => {
    const a = evaluate(ans({ sgg: "11680" }));
    const b = evaluate(ans({ sgg: "11110" }));
    expect(b).toEqual(a);
    expect(after(ans({ sgg: "11110" }))).toEqual(after(ans({ sgg: "11680" })));
  });
  it("시도 답이 없고 시군구만 있어도 수도권 여부가 가려진다(시군구에서 시도를 파생)", () => {
    const withSido = evaluate(ans({ sido: "부산", sgg: "26350" }));
    const onlySgg = evaluate({ ...ans({ sgg: "26350" }), sido: undefined });
    expect(onlySgg).toEqual(withSido);
    const cap = evaluate({ ...ans({ sgg: "41135" }), sido: undefined });
    expect(cap).toEqual(evaluate(ans({ sido: "경기", sgg: "41135" })));
  });
  it("요약: 지역은 짧은 이름, 시군구는 이름", () => {
    const s = housingLoans.summary!(ans({ sido: "부산", sgg: "26350" }));
    expect(s).toContain("지역 부산");
    expect(s).toContain("시군구 해운대구");
  });
});

describe("지역 실거래 구역에 넘기는 값(market)", () => {
  it("전세·월세이고 시군구를 골랐을 때만 낸다. 집 구입이면 null", () => {
    expect(housingLoans.market!(ans({ sgg: "11680" }))).toEqual({ sgg: "11680", kind: "jeonse", name: "강남구", deposit: 10000 });
    expect(housingLoans.market!(ans({ kind: "wolse", sgg: "26350", sido: "부산", monthlyRent: 40 }))).toEqual({ sgg: "26350", kind: "wolse", name: "해운대구", deposit: 10000 });
    expect(housingLoans.market!(ans({ kind: "buy", sgg: "11680" }))).toBeNull();
    expect(housingLoans.market!({ ...ans(), sgg: undefined })).toBeNull();
    expect(housingLoans.market!(ans({ sgg: "99999" }))).toBeNull();
  });
  it("보증금이 없으면 deposit 키가 없다", () => {
    const r = housingLoans.market!({ ...ans(), deposit: undefined });
    expect(r).toEqual({ sgg: "11680", kind: "jeonse", name: "강남구" });
  });
});

describe("시군구 자료(data/sigungu)", () => {
  it("코드는 5자리 숫자이고 중복이 없다", () => {
    const codes = SIGUNGU.map((g) => g.code);
    expect(codes.every((c) => /^\d{5}$/.test(c))).toBe(true);
    expect(new Set(codes).size).toBe(codes.length);
  });
  it("모든 시군구는 목록에 있는 시도에 속하고 코드 앞 두 자리가 시도 코드와 같다", () => {
    for (const g of SIGUNGU) {
      const s = SIDO.find((x) => x.name === g.sido);
      expect(s, g.name).toBeDefined();
      expect(g.code.slice(0, 2)).toBe(s!.code);
    }
    for (const s of SIDO) expect(sigunguOf(s.name).length, s.name).toBeGreaterThan(0);
  });
  it("같은 시도 안에서 이름이 겹치지 않는다", () => {
    for (const s of SIDO) {
      const names = sigunguOf(s.name).map((g) => g.name);
      expect(new Set(names).size, s.name).toBe(names.length);
    }
  });
  it("2026-07 개편으로 없어진 옛 코드는 없다(인천 중·동·서구, 부천·화성 시 단일 코드, 광주 29·전남 46 코드)", () => {
    for (const c of ["28110", "28140", "28260", "41190", "41590", "29110", "29200", "46110", "46130"]) expect(sigunguByCode(c), c).toBeUndefined();
    for (const g of SIGUNGU) expect(["29", "46"]).not.toContain(g.code.slice(0, 2));
  });
  it("구가 있는 시는 구 단위 코드를 쓴다", () => {
    expect(sigunguByCode("41117")?.name).toBe("수원시 영통구");
    expect(sigunguByCode("41135")?.name).toBe("성남시 분당구");
    expect(sigunguByCode("41597")?.name).toBe("화성시 동탄구");
    expect(sigunguByCode("12210")?.name).toBe("광주 동구");
    expect(sidoOfSigungu("12110")).toBe("전남광주");
    expect(sidoOfSigungu("27720")).toBe("대구"); // 군위군
    expect(sidoOfSigungu("52111")).toBe("전북");
    expect(sidoOfSigungu("51110")).toBe("강원");
    expect(sidoOfSigungu("nope")).toBeUndefined();
  });
});

describe("우리 지역 추가 지원 요청(support)", () => {
  it("전세·월세는 시군구까지, 집 구입은 시도까지만 넘긴다", () => {
    const j = housingLoans.support!(ans({ kind: "jeonse", sido: "서울", sgg: "11680" }));
    expect(j).toMatchObject({ sido: "서울", sidoCode: "11", sgg: "11680", sggName: "강남구", kind: "jeonse" });
    expect(j!.fallback?.id).toBe("regional");
    const b = housingLoans.support!(ans({ kind: "buy", sido: "서울", sgg: "11680" }));
    expect(b).toMatchObject({ sido: "서울", sidoCode: "11", kind: "buy" });
    expect(b!.sgg).toBeUndefined();
  });
  it("시도가 없거나 목록 밖이면 null, 시도와 다른 시군구는 무시한다", () => {
    expect(housingLoans.support!(ans({ sido: undefined, sgg: undefined }))).toBeNull();
    expect(housingLoans.support!(ans({ kind: "wolse", sido: "other" }))).toBeNull();
    expect(housingLoans.support!(ans({ kind: "wolse", sido: "부산", sgg: "11680" }))!.sgg).toBeUndefined();
  });
});
