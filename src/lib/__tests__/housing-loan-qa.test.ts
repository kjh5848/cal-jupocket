/**
 * 전월세 대출 찾기 — 2026-11-30 QA 보고서의 지적(T·M·U 항목)을 사례마다 고정한다.
 * 숫자는 rates/housing-loans-2026.json 에서 읽고, 원문 문장은 주석에 적었다(기금포털 대출안내, 2026-11-30 내려받음).
 */
import { describe, expect, it } from "vitest";
import raw from "../../rates/housing-loans-2026.json";
import { AGE, DATA, PRODUCTS, evaluate, housingLoans, steps } from "../housing-loans";
import { clearDependents, formatManwon, formatWonAsManwon, inputError, isComplete, nextStep, normalizeAnswer, stepHint, stepText, visibleSteps, type Answers, type Result } from "../guide-engine";

const P = (id: string) => PRODUCTS.find((p) => p.id === id)!;
const M = (won: number) => won / 10_000;
const m = formatWonAsManwon;

function ans(over: Answers = {}): Answers {
  return { kind: "jeonse", homeless: "yes", birthWithin2y: "no", age: 30, marital: "married", children: "0", income: 3000, dualIncome: "no", asset: "rent", sido: "서울", sgg: "11680", deposit: 10000, ...over };
}
const BUY = { kind: "buy", price: 30000, firstHome: "no" } as const;
const WOLSE = { kind: "wolse", deposit: 5000, monthlyRent: 50 } as const;
const NW = { marital: "newlywed" } as const;
const find = (a: Answers, id: string): Result => evaluate(a).find((r) => r.id === id)!;
const fig = (r: Result, label: string) => r.figures.find((f) => f.label === label)?.value;
const step = (id: string) => steps.find((s) => s.id === id)!;

describe("T1 — 신청인 한 사람 소득 가산이 금리 칸에 바로 보인다", () => {
  const nwj = P("newlywed-jeonse");
  const base = ans({ ...NW, income: M(nwj.income.max) + 1000 });
  it("신혼부부전용 전세: 신청인 소득 적용이면 금리 옆에 가산(원문 '최초 신규시에만 보증금 별 최고금리에 0.3% 가산')", () => {
    const r = find({ ...base, applicantIncome: M(nwj.income.applicantOnlyMax!) - 200 }, "newlywed-jeonse");
    expect(r.status).toBe("fit");
    const rate = fig(r, "금리")!;
    expect(rate).toContain(`연 ${nwj.rate.min}~${nwj.rate.max}%`);
    expect(rate).toContain("신청인 한 사람 소득 적용");
    expect(rate).toContain(`최초 신규시에만 보증금별 최고금리에 ${nwj.income.applicantOnlySurchargePct}%p 가산`);
  });
  it("신청인 소득을 모르면 '신청하면 가산'으로, 일반 합산 소득이면 가산 문구가 없다", () => {
    const r = find(base, "newlywed-jeonse");
    expect(r.status).toBe("check");
    expect(fig(r, "금리")).toContain("신청인 한 사람 소득으로 신청하면");
    const plain = find(ans({ ...NW, income: M(nwj.income.max) }), "newlywed-jeonse");
    expect(fig(plain, "금리")).toBe(`연 ${nwj.rate.min}~${nwj.rate.max}%`);
  });
  it("신혼부부전용 구입·내집마련디딤돌: 원문 '만기별 최고금리에 0.3%p가산'", () => {
    const nwb = P("newlywed-buy");
    const b = ans({ ...BUY, ...NW, firstHome: "yes", income: M(nwb.income.max) + 500, applicantIncome: M(nwb.income.applicantOnlyMax!) });
    expect(fig(find(b, "newlywed-buy"), "금리")).toContain(`만기별 최고금리에 ${nwb.income.applicantOnlySurchargePct}%p 가산`);
    const dd = P("didimdol");
    const d = ans({ ...BUY, ...NW, income: M(dd.income.newlywedMax!) + 500, applicantIncome: M(dd.income.applicantOnlyMax!) });
    expect(fig(find(d, "didimdol"), "금리")).toContain(`만기별 최고금리에 ${dd.income.applicantOnlySurchargePct}%p 가산`);
  });
  it("U11: 지방 소재 주택 금리 인하(0.2%p)도 금리 칸에 보인다 — 수도권은 안 보인다", () => {
    const busan = fig(find(ans({ sido: "부산" }), "beotimmok"), "금리")!;
    expect(busan).toContain(`지방 소재 주택은 ${P("beotimmok").localRateCutPct}%p 인하`);
    expect(fig(find(ans({ sido: "서울" }), "beotimmok"), "금리")).not.toContain("지방");
    // 월세 상품은 원문에 지방 인하가 없다
    expect(fig(find(ans({ ...WOLSE, sido: "부산" }), "stable-wolse"), "금리")).not.toContain("지방");
  });
});

describe("T2 — 내집마련디딤돌에도 신청인 한 사람 소득 예외", () => {
  const p = P("didimdol");
  const b = (o: Answers) => ans({ ...BUY, ...NW, ...o });
  it("JSON: 원문 '부부합산 총 소득이 연간 8.5천만원을 초과하는 신혼가구는 부부 중 1인(대출신청인)의 소득이 연간 6천만원 이하인 경우 대출 가능'", () => {
    expect(p.income.newlywedMax).toBe(85_000_000);
    expect(p.income.applicantOnlyMax).toBe(60_000_000);
    expect(p.income.applicantOnlySurchargePct).toBe(0.3);
  });
  it("합산이 기준 이하면 신청인 소득을 묻지 않고, 넘으면 묻는다 — 판정: 이하 fit / 넘음 out", () => {
    const has = (a: Answers) => visibleSteps(housingLoans, a).some((s) => s.id === "applicantIncome");
    expect(has(b({ income: M(p.income.newlywedMax!) }))).toBe(false);
    expect(has(b({ income: M(p.income.newlywedMax!) + 1 }))).toBe(true);
    expect(find(b({ income: M(p.income.newlywedMax!) - 1000 }), "didimdol").status).toBe("fit");
    expect(find(b({ income: M(p.income.newlywedMax!) + 1000, applicantIncome: M(p.income.applicantOnlyMax!) }), "didimdol").status).toBe("fit");
    expect(find(b({ income: M(p.income.newlywedMax!) + 1000, applicantIncome: M(p.income.applicantOnlyMax!) + 1 }), "didimdol").status).toBe("out");
    const unknown = find(b({ income: M(p.income.newlywedMax!) + 1000 }), "didimdol");
    expect(unknown.status).toBe("check");
    expect(unknown.reasons.join()).toContain(`신청인 한 사람 소득이 ${m(p.income.applicantOnlyMax!)} 이하인지`);
  });
  it("QA 사례: P24(합산 1억 2,000만·신청인 7,000만)는 벗어나고 P18(합산 1억·신청인 6,000만)은 맞아 보인다", () => {
    expect(find(b({ income: 12000, applicantIncome: 7000, price: 50000, firstHome: "no" }), "didimdol").status).toBe("out");
    expect(find(b({ income: 10000, applicantIncome: 6000, price: 55000, firstHome: "no" }), "didimdol").status).toBe("fit");
  });
  it("신혼이 아니면 8.5천만원을 넘어도 예외 없이 out", () => {
    expect(find(ans({ ...BUY, marital: "married", income: M(p.income.newlywedMax!) + 1000 }), "didimdol").status).toBe("out");
  });
});

describe("T3 — 디딤돌: 만 30세 미만 미혼이 가족과 사는 경우", () => {
  const p = P("didimdol");
  const b = (o: Answers) => ans({ ...BUY, marital: "single", solo: "no", ...o });
  it("30세 미만 미혼 + 가족과 동거 → 확인이 필요해요(직계존·비속과 같은 세대, 부양기간 6개월 이상, 직계비속은 제외)", () => {
    const r = find(b({ age: AGE.soloOver30 - 1 }), "didimdol");
    expect(r.status).toBe("check");
    const t = r.reasons.join();
    expect(t).toContain("직계존·비속 중 1인 이상과 같은 세대");
    expect(t).toContain(`부양기간(합가일 기준)이 계속해서 ${p.supportMonths}개월 이상`);
    expect(t).toContain("직계비속은 부양기간 요건 제외");
    expect(p.supportMonths).toBe(6);
  });
  it("30세 이상 미혼이 가족과 살면 부양기간이 모자랄 때 단독세대주 기준이 적용된다는 확인 조건이 붙는다", () => {
    const r = find(b({ age: AGE.soloOver30 }), "didimdol");
    expect(r.status).toBe("fit");
    const t = r.checks.join();
    expect(t).toContain(`${p.supportMonths}개월 미만이면 미혼 단독세대주 기준`);
    expect(t).toContain(`전용 ${p.soloOver30!.areaMax}㎡ 이하`);
    expect(t).toContain(`집값 ${m(p.soloOver30!.priceMax)} 이하`);
  });
  it("혼자 사는 30세 미만 미혼은 여전히 out, 기혼은 이 문구가 없다", () => {
    expect(find(ans({ ...BUY, marital: "single", solo: "yes", age: AGE.soloOver30 - 1 }), "didimdol").status).toBe("out");
    const married = find(ans({ ...BUY, marital: "married", age: 28 }), "didimdol");
    expect(married.status).toBe("fit");
    expect(married.checks.join()).not.toContain("부양기간");
  });
});

describe("T4·U5 — 대출 기간(term)은 원문 '이용기간/대출기간' 절 그대로", () => {
  it("9종 문구", () => {
    const want: Record<string, string> = {
      "newlywed-jeonse": "2년 이내, 임차종료일을 넘길 수 없음(최장 10년 가능)", // 원문: 2년 이내. 단, 임차종료일을 초과할 수 없음(최장 10년 가능)
      "youth-jeonse": "2년 이내, 임차종료일을 넘길 수 없음(최장 10년 가능)",
      beotimmok: "2년 이내, 임차종료일을 넘길 수 없음(최장 10년 가능)",
      "newborn-jeonse": "2년 이내, 임차종료일을 넘길 수 없음(최장 12년 가능)", // 원문: (최장 12년 가능)
      "youth-wolse": "25개월 만기 일시상환(최장 10년 5개월 가능)", // 원문: 25개월 만기 일시상환(최장 10년 5개월 가능)
      "stable-wolse": "2년 이내, 임차종료일을 넘길 수 없음(최장 10년 가능)", // 원문: 2년 이내. 단, 임차종료일을 초과할 수 없음(최장 10년 가능)
      "newborn-buy": "10년·15년·20년·30년(거치 1년 또는 비거치)", // 원문: 10년, 15년, 20년, 30년(거치 1년 또는 비거치)
      "newlywed-buy": "10년·15년·20년·30년(거치 1년 또는 비거치)",
      didimdol: "10년·15년·20년·30년(거치 1년 또는 비거치)",
    };
    for (const [id, t] of Object.entries(want)) expect(P(id).term, id).toBe(t);
  });
  it("카드에도 그대로 나온다(청년 보증부월세는 '2년 이내'가 아니다)", () => {
    const r = find(ans({ ...WOLSE, marital: "single", solo: "yes", age: 26 }), "youth-wolse");
    expect(fig(r, "대출 기간")).toBe("25개월 만기 일시상환(최장 10년 5개월 가능)");
  });
});

describe("T5 — 민법상 성년(만 19세 미만은 전 상품 벗어남)", () => {
  it("나이 18세는 9종 모두 out, 19세는 나이로는 막히지 않는다", () => {
    for (const a of [ans({ age: 18 }), ans({ ...WOLSE, age: 18, marital: "single", solo: "yes" }), ans({ ...BUY, age: 18 })]) {
      for (const r of evaluate(a)) {
        expect(r.status, r.id).toBe("out");
        expect(r.reasons.join(), r.id).toContain(`민법상 성년(만 ${DATA.adultAge}세 이상)`);
      }
    }
    expect(DATA.adultAge).toBe(19);
    expect(find(ans({ age: 19 }), "beotimmok").status).toBe("fit");
    expect(find(ans({ ...BUY, age: 19 }), "didimdol").reasons.join()).not.toContain("성년");
  });
  it("QA P26: 18세 전세 버팀목이 '조건에 맞아 보여요, 한도 3,500만원'이 아니다", () => {
    const r = find(ans({ age: 18, income: 0, deposit: 5000, marital: "single", solo: "yes" }), "beotimmok");
    expect(r.status).toBe("out");
    expect(r.figures).toEqual([]);
  });
  it("나이 입력은 사람 나이 범위만 받는다", () => {
    const age = step("age");
    expect(normalizeAnswer(age, 0)).toBeNull();
    expect(normalizeAnswer(age, 121)).toBeNull();
    expect(normalizeAnswer(age, 19)).toBe(19);
    expect(age.min).toBe(1);
    expect(age.max).toBe(120);
  });
});

describe("T6 — 청년 보증부월세 보증금 대출과 월세 대출 합계 규칙", () => {
  it("원문 문장대로 확인할 조건에 넣고, 합계 금액은 새로 계산하지 않는다", () => {
    const p = P("youth-wolse");
    const r = find(ans({ ...WOLSE, marital: "single", solo: "yes", age: 26, deposit: 6500, monthlyRent: 70 }), "youth-wolse");
    const t = r.checks.join();
    // 원문: 보증금 대출금과 월세금 대출금(24개월 환산금액)의 합계액이 전세금액의 80% 이내(단 보증금 대출금은 전세금액의 70% 이내)
    expect(t).toContain(`보증금 대출금과 월세금 대출금(24개월 환산금액)의 합계액이 전세금액의 ${p.rentLoan!.totalRatioPct}% 이내`);
    expect(t).toContain(`보증금 대출금은 전세금액의 ${p.ratioPct}% 이내`);
    expect(p.rentLoan!.totalRatioPct).toBe(80);
    expect(p.ratioPct).toBe(70);
    expect(t).toContain("'전세금액'이 무엇을 뜻하는지는 은행에서 확인");
  });
});

describe("M1 — 혼자 사는 세대주 질문은 이사 갈 집 기준", () => {
  it("전월세는 '이사 갈 집에서 혼자 사는 세대주가 되나요?'와 예비 세대주 힌트", () => {
    const a = ans({ ...WOLSE });
    expect(stepText(step("solo"), a)).toBe("이사 갈 집에서 혼자 사는 세대주가 되나요?");
    const h = stepHint(step("solo"), a);
    expect(h).toContain("지금 부모님과 살아도");
    expect(h).toContain("대출실행일로부터 1개월 이내에 세대분가 또는 세대합가로 세대주가 될 예정인 사람(예비 세대주)도 세대주로 봐요");
  });
  it("집 구입은 원문에 예비 세대주 규정이 없어 그렇게 말하지 않는다", () => {
    const a = ans({ ...BUY });
    expect(stepText(step("solo"), a)).toBe("혼자 사는 세대주인가요?");
    expect(stepHint(step("solo"), a)).not.toContain("예비 세대주도 세대주로 봐요");
    expect(stepHint(step("solo"), a)).toContain("예비 세대주 규정은 따로 적혀 있지 않아요");
  });
  it("무주택 질문 힌트: 분가 예정자는 앞으로 같은 세대를 이룰 사람 기준, 65세 이상 직계존속 1채, 오피스텔(원문 자주하는 질문)", () => {
    const h = stepHint(step("homeless"), {});
    expect(h).toContain("분가해서 세대주가 될 예정이면");
    expect(h).toContain("앞으로 같은 세대를 이룰 사람");
    expect(h).toContain("65세 이상 직계존속이 주택을 1채만");
    expect(h).toContain("오피스텔");
    expect(h).toContain("은행에서 확인");
  });
  it("QA P12: 부모와 살다 독립하는 34세는 '네'를 골라 청년 보증부월세가 벗어나지 않는다", () => {
    const a = ans({ ...WOLSE, age: 34, marital: "single", solo: "yes", income: 2400, deposit: 3000, monthlyRent: 40, sido: "부산" });
    expect(find(a, "youth-wolse").status).toBe("fit");
  });
});

describe("M3 — 하나도 안 맞을 때 가장 가까운 대출과 바꿀 수 있는 조건", () => {
  const near = (a: Answers) => housingLoans.nearest!(a, evaluate(a));
  it("보증금이 넘어서 벗어난 경우: 바꿀 수 있는 조건이 보증금 한도로 나온다", () => {
    const a = ans({ marital: "single", solo: "yes", age: 30, income: 3000, deposit: M(P("youth-jeonse").depositMax!.capital) + 5000 });
    const n = near(a)!;
    expect(n.reasons.join()).toContain("보증금이");
    expect(n.tip).toContain("바꿀 수 있는 조건");
    expect(n.tip).toContain("이하인 집을 알아보세요");
  });
  it("혼인·출산 같은 대상 구분에서만 벗어난 상품은 '가장 가까운 대출'로 고르지 않는다", () => {
    // 29세 미혼 단독 구입(QA P15): 신혼·출산 상품이 아니라 내집마련디딤돌(나이)이 가장 가깝다
    const a = ans({ ...BUY, age: 29, marital: "single", solo: "yes", income: 4500, asset: "rent", price: 30000, firstHome: "yes" });
    expect(evaluate(a).every((r) => r.status === "out")).toBe(true);
    const n = near(a)!;
    expect(n.name).toBe("내집마련디딤돌대출");
    expect(n.reasons.join()).toContain(`만 ${AGE.soloOver30}세 미만 단독세대주`);
    expect(n.tip).toContain("바꾸기 어려운");
  });
  it("맞는 것이 있으면 결과 카드 쪽이 우선이라 nearest 를 쓰지 않아도 된다(근접 점수는 out 에만 붙는다)", () => {
    const rs = evaluate(ans());
    for (const r of rs) expect(r.near === undefined || r.status === "out").toBe(true);
  });
});

describe("M4·U15 — 혼인 상태 선택지와 한부모", () => {
  it("선택지 값은 그대로(single/newlywed/married), 글자만 바뀌었다", () => {
    const o = step("marital").options!;
    expect(o.map((x) => x.value)).toEqual(["single", "newlywed", "married"]);
    expect(o[0].label).toBe("배우자 없음(미혼·이혼·사별)");
    expect(o[1].label).toBe("신혼부부·결혼 예정");
    expect(o[1].hint).toContain("혼인기간 7년 이내이거나 3개월 안에 결혼할 예정인 가구");
    expect(o[2].label).toBe("그 밖의 기혼");
  });
  it("배우자 없음 + 자녀가 있으면 한부모 금리우대가 참고에 붙는다(원문: 버팀목·청년 연소득 5천만원 이하 1.0%p, 디딤돌 6천만원 이하 0.5%p)", () => {
    const withChild = (id: string, a: Answers) => find(a, id).notes.join();
    expect(withChild("beotimmok", ans({ marital: "single", solo: "yes", children: "1" }))).toContain(`연소득 ${m(50_000_000)} 이하일 때 금리우대(연 1%p`);
    expect(withChild("youth-jeonse", ans({ marital: "single", solo: "yes", children: "1", age: 30 }))).toContain("한부모가구");
    expect(withChild("didimdol", ans({ ...BUY, marital: "single", solo: "yes", age: 31, children: "1" }))).toContain(`연소득 ${m(60_000_000)} 이하일 때 금리우대(연 0.5%p`);
    expect(withChild("beotimmok", ans({ marital: "single", solo: "yes", children: "0" }))).not.toContain("한부모");
    expect(withChild("beotimmok", ans({ marital: "married", children: "1" }))).not.toContain("한부모");
    expect(withChild("newlywed-jeonse", ans({ ...NW, children: "1" }))).not.toContain("한부모");
  });
});

describe("M5 — 무주택이 아니라고 답하면 남은 질문을 건너뛴다", () => {
  it("전세·월세: 구분 → 무주택 질문 뒤에 바로 결과", () => {
    const a1: Answers = { kind: "jeonse", homeless: "no" };
    expect(isComplete(housingLoans, a1)).toBe(true);
    expect(visibleSteps(housingLoans, a1).map((s) => s.id)).toEqual(["kind", "homeless"]);
    expect(visibleSteps(housingLoans, { kind: "wolse", homeless: "no" }).map((s) => s.id)).toEqual(["kind", "homeless"]);
    for (const r of evaluate(a1)) expect(r.status).toBe("out");
  });
  it("집 구입: 출산 질문만 더 묻고 끝낸다", () => {
    expect(visibleSteps(housingLoans, { kind: "buy", homeless: "no" }).map((s) => s.id)).toEqual(["kind", "homeless", "birthWithin2y"]);
    expect(isComplete(housingLoans, { kind: "buy", homeless: "no", birthWithin2y: "no" })).toBe(true);
    expect(nextStep(housingLoans, { kind: "buy", homeless: "no" })!.id).toBe("birthWithin2y");
  });
  it("무주택이면 예전처럼 끝까지 묻는다(월세는 출산 질문 없음)", () => {
    const ids = visibleSteps(housingLoans, { kind: "wolse", homeless: "yes" }).map((s) => s.id);
    expect(ids).not.toContain("birthWithin2y");
    expect(ids).toEqual(expect.arrayContaining(["age", "marital", "income", "asset", "sido", "deposit", "monthlyRent"]));
  });
  it("출산 가구의 집 구입은 신생아 특례 디딤돌 1주택 대환을 '확인이 필요해요'로 보여 주고 숫자 한도는 보이지 않는다", () => {
    const rs = evaluate({ kind: "buy", homeless: "no", birthWithin2y: "yes" });
    const nb = rs.find((r) => r.id === "newborn-buy")!;
    expect(nb.status).toBe("check");
    expect(nb.reasons.join()).toContain("1주택 세대주의 대환대출");
    expect(nb.figures).toEqual([]);
    const t = nb.checks.join();
    expect(t).toContain("집을 사려고 받은 구입자금 용도");
    expect(t).toContain("채무자가 같은 사람");
    expect(t).toContain(`부부합산 연소득 ${m(P("newborn-buy").income.max)} 이하`); // 원문: 부부합산 연소득 1.3억원 이하 가능
    expect(nb.notes.join()).toContain("대환대출은 대출 신청 시기에 제한이 없어요");
    expect(nb.notes.join()).toContain("금융거래확인서(부채증명원)");
    expect(rs.filter((r) => r.id !== "newborn-buy").every((r) => r.status === "out")).toBe(true);
    // 출산이 아니면 전부 out
    expect(evaluate({ kind: "buy", homeless: "no", birthWithin2y: "no" }).every((r) => r.status === "out")).toBe(true);
  });
  it("QA P21·P25: 6문항 더 묻지 않고 결과가 나온다", () => {
    expect(isComplete(housingLoans, { kind: "buy", homeless: "no", birthWithin2y: "yes" })).toBe(true);
  });
});

describe("U1 — 벗어난 카드에는 한도·금리 숫자와 확인 목록을 보이지 않는다", () => {
  it("out 이면 figures·checks 가 비어 있고 이유만 있다", () => {
    for (const a of [ans({ income: 99999 }), ans({ ...WOLSE, income: 99999 }), ans({ ...BUY, income: 99999 })]) {
      for (const r of evaluate(a).filter((x) => x.status === "out")) {
        expect(r.figures, r.id).toEqual([]);
        expect(r.checks, r.id).toEqual([]);
        expect(r.reasons.length, r.id).toBeGreaterThan(0);
      }
    }
  });
  it("맞아 보이는 카드에는 그대로 한도가 있다", () => {
    expect(find(ans(), "beotimmok").figures.length).toBeGreaterThan(0);
  });
});

describe("U2 — 재직 1년 미만이면 한도가 줄 수 있음", () => {
  it("전세 4종·청년 보증부월세에는 확인 조건, 그 밖에는 없다(원문 '1년미만 재직자의 경우 대출한도가 2천만원 이하로 제한될 수 있음')", () => {
    for (const id of ["newlywed-jeonse", "youth-jeonse", "newborn-jeonse", "beotimmok"]) {
      const r = find(ans({ ...NW, birthWithin2y: "yes", age: 30 }), id);
      expect(r.checks.join(), id).toContain(`재직 기간이 1년 미만이면 대출한도가 ${m(P(id).limitCapUnder1y!)} 이하로 제한될 수 있어요`);
    }
    expect(find(ans({ ...WOLSE, marital: "single", solo: "yes", age: 26 }), "youth-wolse").checks.join()).toContain("재직 기간이 1년 미만");
    expect(find(ans({ ...WOLSE }), "stable-wolse").checks.join()).not.toContain("재직 기간이 1년 미만");
    expect(find(ans({ ...BUY }), "didimdol").checks.join()).not.toContain("재직 기간이 1년 미만");
    expect(P("beotimmok").limitCapUnder1y).toBe(20_000_000);
  });
});

describe("U3 — 세대주 조건은 9종 모두 확인 조건에(원문 문장)", () => {
  const first = (a: Answers, id: string) => find(a, id).checks[0];
  it("전월세는 예비 세대주를 포함한 문장, 청년 버팀목은 나이 범위, 청년 월세는 단독세대주", () => {
    const adult = "대출접수일 현재 민법상 성년인 세대주여야 해요(대출실행일로부터 1개월 이내에 세대분가 또는 세대합가로 인한 세대주 예정자 포함)";
    expect(first(ans({ ...NW }), "newlywed-jeonse")).toBe(adult);
    expect(first(ans({ birthWithin2y: "yes" }), "newborn-jeonse")).toBe(adult);
    expect(first(ans(), "beotimmok")).toBe(adult);
    expect(first(ans({ ...WOLSE }), "stable-wolse")).toBe(adult);
    const y = P("youth-jeonse").requires;
    expect(first(ans(), "youth-jeonse")).toBe(`대출접수일 현재 만 ${y.ageMin}세 이상 만 ${y.ageMax}세 이하의 세대주여야 해요(예비 세대주 포함)`);
    expect(first(ans({ ...WOLSE, marital: "single", solo: "yes", age: 26 }), "youth-wolse")).toBe("대출접수일 현재 민법상 성년인 단독세대주여야 해요(예비세대주 포함)");
  });
  it("집 구입 3종은 원문에 예비 세대주가 없어 '민법상 성년인 세대주'만", () => {
    const text = "대출접수일 현재 민법상 성년인 세대주여야 해요";
    expect(first(ans({ ...BUY, birthWithin2y: "yes" }), "newborn-buy")).toBe(text);
    expect(first(ans({ ...BUY, ...NW, firstHome: "yes" }), "newlywed-buy")).toBe(text);
    expect(first(ans({ ...BUY }), "didimdol")).toBe(text);
  });
  it("9종 모두 첫 확인 조건이 세대주 문장", () => {
    for (const p of PRODUCTS) expect(p.householdRule, p.id).toContain("세대주");
  });
});

describe("U4 — 청년 버팀목 만 35~39세는 병역 복무기간 연장 확인", () => {
  const p = P("youth-jeonse");
  it("35~39세는 확인이 필요해요(원문 '병역 복무기간을 연장하되 최대 만 39세까지 연장 가능'), 40세는 벗어남", () => {
    for (const age of [p.requires.ageMax! + 1, p.requires.ageExtendMax!]) {
      const r = find(ans({ age }), "youth-jeonse");
      expect(r.status).toBe("check");
      expect(r.reasons.join()).toContain("병역 복무기간을 연장하되 최대 만 39세까지");
      expect(r.reasons.join()).toContain("중소·중견기업");
    }
    expect(find(ans({ age: p.requires.ageExtendMax! + 1 }), "youth-jeonse").status).toBe("out");
    expect(p.requires.ageExtendMax).toBe(39);
  });
  it("청년 보증부월세는 원문에 병역 연장이 없어 35세부터 벗어난다", () => {
    expect(find(ans({ ...WOLSE, marital: "single", solo: "yes", age: 35 }), "youth-wolse").status).toBe("out");
  });
});

describe("U5 — 주거안정월세 우대형 안내는 나이·소득으로 가능성이 없는 갈래를 뺀다", () => {
  const w = (o: Answers) => ans({ ...WOLSE, ...o });
  const pr = (P("stable-wolse") as unknown as { preferred: { jobSeekerAgeMax: number; jobSeekerParentIncomeMax: number; newWorkerAgeMax: number; newWorkerIncomeMax: number } }).preferred;
  it("JSON: 취업준비생 만 35세 이하 무소득, 사회초년생 만 35세 이하·부부합산 4천만원 이하", () => {
    expect(pr).toEqual({ jobSeekerAgeMax: 35, jobSeekerParentIncomeMax: 60_000_000, newWorkerAgeMax: 35, newWorkerIncomeMax: 40_000_000 });
  });
  it("38세·합산 5,500만원이면 취업준비생·사회초년생은 안내하지 않는다(수급자 갈래만)", () => {
    const r = find(w({ age: 38, income: 5500 }), "stable-wolse");
    expect(r.status).toBe("check");
    expect(r.reasons.join()).toContain("우대형 대상(희망저축(키움)통장 가입자·근로장려금 수급자·자녀장려금 수급자·주거급여 수급자)");
    expect(r.reasons.join()).not.toContain("취업준비생");
    expect(r.reasons.join()).not.toContain("사회초년생");
  });
  it("26세·소득 0이면 취업준비생·사회초년생이 확인 조건에 있고, 연 1.3%(우대형)·1.8%(일반형) 안내", () => {
    const r = find(w({ age: 26, income: 0 }), "stable-wolse");
    expect(r.status).toBe("fit");
    const t = r.checks.join();
    expect(t).toContain("취업준비생(만 35세 이하 무소득자로, 부모와 따로 살거나 독립하려는 사람이고 부모 소득이 6,000만원 이하)");
    expect(t).toContain("사회초년생(만 35세 이하, 부부합산 연소득 4,000만원 이하)");
    expect(t).toContain("우대형(연 1.3%)");
    expect(t).toContain("일반형(연 1.8%)");
  });
  it("30세·소득 3,000만원이면 취업준비생은 빠지고(무소득이 아님) 사회초년생은 남는다", () => {
    const t = find(w({ age: 30, income: 3000 }), "stable-wolse").checks.join();
    expect(t).not.toContain("취업준비생");
    expect(t).toContain("사회초년생");
  });
});

describe("U8·U9 — 숫자 입력은 글자가 섞이면 받지 않고 이유와 범위를 말한다", () => {
  it("'3천'·'-5' 같은 글은 받지 않는다", () => {
    const inc = step("income");
    expect(inputError(inc, "3천")).toContain("숫자만 넣을 수 있어요");
    expect(inputError(inc, "3천")).toContain("3천만원이면 3000");
    expect(inputError(inc, "-5")).toContain("숫자만 넣을 수 있어요");
    expect(inputError(step("age"), "삼십")).toContain("숫자만");
    expect(inputError(inc, "")).toBe("숫자를 넣어 주세요.");
    expect(inputError(inc, "3,000")).toBeNull();
    expect(inputError(inc, "3 000")).toBeNull();
  });
  it("범위 오류 문구에 범위가 들어간다", () => {
    expect(inputError(step("age"), "0")).toBe("1세 이상으로 넣어 주세요.");
    expect(inputError(step("age"), "150")).toBe("120세 이하로 넣어 주세요.");
    expect(inputError(step("age"), "30")).toBeNull();
    expect(inputError(step("deposit"), "0")).toBe("1만원 이상으로 넣어 주세요.");
    expect(inputError(step("income"), String(step("income").max! + 1))).toContain("이하로 넣어 주세요");
  });
  it("소득·금액이 상식 밖으로 크면 되묻는 기준(confirmOver)이 있다 — 연소득은 10억원", () => {
    expect(step("income").confirmOver).toBe(100_000);
    expect(formatManwon(step("income").confirmOver!)).toBe("10억원");
    for (const id of ["applicantIncome", "deposit", "price", "monthlyRent"]) expect(step(id).confirmOver, id).toBeGreaterThan(0);
    // 나이·선택 질문에는 없다
    expect(step("age").confirmOver).toBeUndefined();
  });
  it("normalizeAnswer 는 그대로(저장된 답 검증용)", () => {
    expect(normalizeAnswer(step("income"), "3,000")).toBe(3000);
    expect(normalizeAnswer(step("income"), "3천")).toBeNull();
  });
});

describe("U10 — 혼인 상태를 고치면 소득을 다시 묻는다", () => {
  it("dependents: marital → income·applicantIncome", () => {
    expect(housingLoans.dependents).toEqual({ marital: ["income", "applicantIncome"], sido: ["sgg"] });
    const a = ans({ ...NW, income: 9000, applicantIncome: 4800 });
    const after = clearDependents(housingLoans, { ...a, marital: "single" }, "marital");
    expect(after.income).toBeUndefined();
    expect(after.applicantIncome).toBeUndefined();
    expect(after.deposit).toBe(a.deposit);
    expect(nextStep(housingLoans, { ...after, solo: "yes" })!.id).toBe("income");
    // 다른 질문을 고치면 아무것도 지우지 않는다
    expect(clearDependents(housingLoans, a, "age")).toBe(a);
  });
});

describe("U14 — 소득 힌트와 순자산 '잘 모르겠어요'", () => {
  it("소득 힌트에 근로·사업·프리랜서·소득 없음 안내(원문 소득 산정 문장)", () => {
    const h = stepHint(step("income"), {});
    expect(h).toContain("세전 연간 소득");
    expect(h).toContain("월급이면 12를 곱한 값");
    expect(h).toContain("건강보험자격득실확인서");
    expect(h).toContain("사업자등록증(또는 사업자등록증명원)");
    expect(h).toContain("개인사업자인 프리랜서는 사업소득");
    expect(h).toContain("소득이 없으면 0을 넣어 주세요");
  });
  it("순자산 '잘 모르겠어요'는 벗어남이 아니라 확인 조건이다", () => {
    const opts = step("asset").options!;
    expect(opts.map((o) => o.value)).toEqual(["rent", "buy", "over", "unknown"]);
    expect(opts[3].label).toBe("잘 모르겠어요");
    const r = find(ans({ asset: "unknown" }), "beotimmok");
    expect(r.status).toBe("check");
    expect(r.reasons.join()).toContain(`순자산이 ${m(P("beotimmok").assetCap)} 이하인지 확인이 필요해요`);
    expect(find(ans({ ...BUY, asset: "unknown" }), "didimdol").reasons.join()).toContain(m(P("didimdol").assetCap));
    // 다른 이유로 벗어나면 out 이 우선
    expect(find(ans({ asset: "unknown", income: 99999 }), "beotimmok").status).toBe("out");
    // 입력 저장·복원도 받는다
    expect(normalizeAnswer(step("asset"), "unknown")).toBe("unknown");
  });
});

describe("S1·S2 — 첫 화면 안내, 결과 맨 위 요약과 지금 할 일", () => {
  it("S1: 질문 수 범위를 steps 에서 세어 한 줄로", () => {
    expect(housingLoans.intro).toMatch(/^전세·월세·집 구입 가운데 고르면 질문은 \d+~\d+개예요\. 보통 2~3분이면 끝나요\.$/);
    const [lo, hi] = (housingLoans.intro!.match(/\d+/g) ?? []).map(Number);
    expect(lo).toBeLessThan(hi);
    expect(hi).toBeLessThanOrEqual(steps.length);
  });
  it("S2: 내 답 요약", () => {
    const s = housingLoans.summary!(ans({ ...WOLSE, marital: "single", solo: "yes", age: 26, income: 0 }));
    expect(s).toEqual(expect.arrayContaining(["구분 월세(보증금 있는 월세)", "나이 26세", "혼인 배우자 없음(미혼·이혼·사별)", "소득 0원", "지역 서울", "보증금 5,000만원", "월세 50만원"]));
    expect(s.join()).not.toContain("출산");
  });
  it("S2: 지금 할 일 3~4개(원문 대출 대상 '5% 이상 지불'·신청시기), 개월 수는 applyWindow 에서", () => {
    const a = ans();
    const t = housingLoans.todo!(a, evaluate(a));
    expect(t.length).toBeGreaterThanOrEqual(3);
    expect(t.length).toBeLessThanOrEqual(4);
    expect(t[0]).toContain("임차보증금의 5% 이상");
    expect(t[1]).toContain(`${DATA.applyWindow.rentMonths}개월 안에 신청`);
    const b = ans({ ...BUY });
    const tb = housingLoans.todo!(b, evaluate(b));
    expect(tb[1]).toContain("소유권이전등기를 하기 전에 신청");
    expect(tb[1]).toContain(`${DATA.applyWindow.buyAfterRegistryMonths}개월 안에 신청`);
    expect(tb.join()).not.toContain("{");
  });
  it("S2: 전부 벗어났으면 지금 할 일을 주지 않는다", () => {
    const a = ans({ homeless: "no" });
    expect(housingLoans.todo!(a, evaluate(a))).toEqual([]);
  });
});

describe("U16 — 도구 이름·소개", () => {
  it("이름은 그대로, 안내 문구는 전세·월세·집 구입을 분명히", () => {
    expect(housingLoans.title).toBe("전월세 대출 찾기");
    expect(housingLoans.intro).toContain("전세·월세·집 구입");
  });
});

describe("JSON 값(원문 대조) 고정", () => {
  it("2026-11-30 에 추가·수정한 값", () => {
    expect(raw.verifiedOn).toBe("2026-11-30");
    expect(raw.adultAge).toBe(19);
    expect(P("newlywed-jeonse").income.applicantOnlySurchargeBasis).toBe("최초 신규시에만 보증금별 최고금리에");
    expect(P("newlywed-buy").income.applicantOnlySurchargeBasis).toBe("만기별 최고금리에");
    expect(P("didimdol").income.applicantOnlySurchargeBasis).toBe("만기별 최고금리에");
    expect(P("youth-jeonse").requires.ageExtendMax).toBe(39);
    expect(raw.products.filter((p) => (p as { localRateCutPct?: number }).localRateCutPct === 0.2)).toHaveLength(7);
    expect(raw.common[3]).toContain("0.2%p");
    expect(raw.common[3]).not.toContain("(전세 대출)");
  });
});

import { TERMS } from "../housing-loan-terms";
import { termsIn } from "../guide-engine";

describe("S5 — 세대주 용어에 예비 세대주", () => {
  it("원문 문장(대출실행일로부터 1개월 이내 세대분가·세대합가로 세대주 예정자 포함)이 풀이에 들어 있다", () => {
    const t = TERMS.find((x) => x.id === "householder")!;
    expect(t.d).toContain("대출실행일로부터 1개월 이내에 세대분가 또는 세대합가로 세대주가 될 예정인 사람(예비 세대주)");
    expect(t.d).toContain("집 구입 대출 안내에는 예비 세대주 규정이 따로 없어요");
    expect(t.aliases).toEqual(expect.arrayContaining(["세대주", "예비 세대주"]));
    expect(termsIn(TERMS, "예비 세대주도 되나요").map((x) => x.id)).toContain("householder");
  });
});

describe("화면 문장에 채우지 못한 자리표시({…})가 남지 않는다", () => {
  it("여러 답 조합의 모든 결과 카드", () => {
    const sets: Answers[] = [
      ans({ marital: "single", solo: "yes", children: "2plus", age: 26, income: 0 }),
      ans({ ...WOLSE, marital: "single", solo: "yes", children: "1", age: 26, income: 0 }),
      ans({ ...WOLSE, age: 38, income: 5500 }),
      ans({ ...BUY, marital: "single", solo: "yes", children: "1", age: 31 }),
      ans({ ...BUY, ...NW, firstHome: "yes", income: 12000, applicantIncome: 5000 }),
      ans({ asset: "unknown", sido: "부산", age: 36 }),
      { kind: "buy", homeless: "no", birthWithin2y: "yes" },
      { kind: "jeonse", homeless: "no" },
    ];
    for (const a of sets) {
      const text = JSON.stringify(evaluate(a)) + JSON.stringify(housingLoans.todo!(a, evaluate(a))) + JSON.stringify(housingLoans.summary!(a));
      expect(text, JSON.stringify(a)).not.toMatch(/\{\w+\}/);
    }
    for (const s of steps) {
      expect(stepText(s, {})).not.toMatch(/\{\w+\}/);
      expect(stepHint(s, { kind: "wolse" })).not.toMatch(/\{\w+\}/);
    }
  });
});
