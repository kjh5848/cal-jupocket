/**
 * 전월세 대출 찾기 글 질문 — 2026-11-30 QA 반영(새 답·핵심어·말뜻·대상 낱말).
 * 질문 묶음(fixture)은 사람이 정답을 적었다: 85개는 QA 가 넣은 질문, 나머지 둘은 따로 적은 질문이다.
 */
import { describe, expect, it } from "vitest";
import bank from "../housing-loan-answers.json";
import rates from "../../rates/housing-loans-2026.json";
import { intentsIn, keyStrength, matchBank, suggestBank, type BankEntry } from "../guide-engine";
import { HOLDOUT, HOLDOUT2, TUNING, type Q } from "./housing-loan-questions.fixture";

const QA = bank as unknown as { tags: string[]; intents: Record<string, string[]>; answers: BankEntry[] };
const ANSWERS = QA.answers;
const A = Object.fromEntries(ANSWERS.map((a) => [a.id, a]));
const ask = (text: string) => matchBank(text, ANSWERS, QA.tags, QA.intents)?.entry.id ?? null;
const P = (id: string) => rates.products.find((p) => p.id === id)!;

describe("글 질문 매칭 — 사람이 정답을 적은 질문 묶음", () => {
  const stats = (qs: Q[]) => {
    let right = 0;
    let miss = 0;
    const wrong: string[] = [];
    for (const x of qs) {
      const got = ask(x.q);
      const ok = new Set([x.expect, ...(x.also ?? [])].filter(Boolean) as string[]);
      if (got === null) miss++;
      else if (ok.has(got)) right++;
      else wrong.push(`${x.q} -> ${got} (기대 ${x.expect})`);
    }
    return { right, miss, wrong, n: qs.length };
  };
  it("QA 가 넣은 85개: 틀린 답 0, 못 찾음 50% 이하(QA 때는 86%)", () => {
    const r = stats(TUNING);
    expect(r.n).toBe(85);
    expect(r.wrong).toEqual([]);
    expect(r.miss / r.n).toBeLessThanOrEqual(0.5);
    // 답이 있는 질문은 놓치지 않는다
    expect(TUNING.filter((x) => x.expect && ask(x.q) === null).map((x) => x.q)).toEqual([]);
  });
  it("고치기 전에 따로 적은 질문과 고친 뒤 새로 적은 질문: 틀린 답 0", () => {
    expect(stats(HOLDOUT).wrong).toEqual([]);
    expect(stats(HOLDOUT2).wrong).toEqual([]);
  });
  it("자료에 없거나 애매한 질문은 못 찾음이다(엉뚱한 답을 고르지 않는다)", () => {
    for (const x of [...TUNING, ...HOLDOUT, ...HOLDOUT2].filter((q) => q.expect === null && !q.also)) expect(ask(x.q), x.q).toBeNull();
  });
  it("정답 id 가 모두 실제 답이다", () => {
    for (const x of [...TUNING, ...HOLDOUT, ...HOLDOUT2]) for (const id of [x.expect, ...(x.also ?? [])]) if (id) expect(A[id], id).toBeTruthy();
  });
});

describe("QA 지적 — T7·T8 글 질문", () => {
  it("T7: 은행 전세대출을 버팀목으로 갈아타는 질문에는 대환 답이 나가고, 기금 상품끼리 대환 답은 나가지 않는다", () => {
    expect(ask("이미 은행 전세대출 있는데 갈아탈 수 있나요")).toBe("refi-bank");
    expect(ask("카카오뱅크 전세대출 있는데 버팀목으로 바꿀 수 있어요?")).toBe("refi-bank");
    expect(ask("시중은행 전세대출을 버팀목으로 대환할 수 있나요")).not.toBe("swap-products");
    expect(ask("중기청 대출 쓰고 있는데 버팀목으로 갈아탈 수 있나요")).not.toBe("refi-bank");
  });
  it("T7 원문: 보증서 담보 은행재원 전세자금 대출이 대환 대상, 소득 5천만원 이하는 6개월 이내", () => {
    const a = A["refi-bank"];
    expect(a.a).toContain("주택도시보증공사, 한국주택금융공사 또는 서울보증보험 보증(보험)서를 담보로 취급된 은행재원");
    expect(a.a).toContain("3개월 이내");
    expect(a.a).toContain("6개월 이내");
    expect(a.a).toContain(`${P("beotimmok").income.max / 10_000_000}천만원 이하`);
    expect(a.source).toBe("https://nhuf.molit.go.kr/FP/FP05/FP0502/FP05020105.jsp");
  });
  it("T8: 대상을 묻는 질문에는 한도 답이 아니라 대상 답이 나간다", () => {
    expect(ask("월세 80만원인데 청년 월세대출 되나요")).toBe("elig-youth-wolse");
    expect(ask("월세 대출 한도 얼마예요")).toBeNull(); // 청년 보증부월세·주거안정월세 두 한도 답이 비슷해 고르지 않는다
    expect(ask("청년 버팀목 한도 얼마야")).toBe("limit-youth-jeonse");
    expect(ask("디딤돌 한도 얼마예요")).toBe("limit-didimdol");
  });
  it("종류(kind): limit-* 는 한도, elig-* 는 대상, rate-* 는 금리", () => {
    for (const a of ANSWERS) {
      if (a.id.startsWith("limit-")) expect(a.kind, a.id).toBe("limit");
      if (a.id.startsWith("elig-")) expect(a.kind, a.id).toBe("elig");
      if (a.id.startsWith("rate-")) expect(a.kind, a.id).toBe("rate");
    }
    expect([...intentsIn("디딤돌 한도 얼마예요", QA.intents)]).toEqual(["limit"]);
    expect([...intentsIn("월세 80만원인데 청년 월세대출 되나요", QA.intents)]).toEqual(["elig"]);
    expect([...intentsIn("청년 버팀목 금리 몇 프로예요", QA.intents)]).toEqual(["rate"]);
    expect(intentsIn("오늘 점심 뭐 먹지", QA.intents).size).toBe(0);
  });
  it("비슷해 보이지만 다른 제도(청년월세지원·결혼 8년차·부모님 소유 집 월세)는 잘못 잇지 않는다", () => {
    expect(ask("청년월세지원이랑 같이 받을 수 있나요")).toBeNull();
    expect(ask("결혼한 지 8년 됐는데 신혼부부 대출 돼요?")).toBe("def-newlywed");
    expect(ask("부모님 소유 집에 월세로 살면 대출 되나요")).not.toBe("household-parents");
  });
  it("상품 전용 답은 대상 낱말을 지킨다 — 핵심어만으로 다른 상품 답이 나가지 않는다", () => {
    expect(ask("신혼 버팀목 한도 얼마예요")).toBe("limit-beotimmok-family");
    expect(ask("2자녀 버팀목 한도 얼마예요")).not.toBe("limit-beotimmok"); // 일반 가구 한도 답은 신혼·자녀 2명 이상 질문에 나가지 않는다
    for (const q of ["청년 디딤돌 한도", "신혼부부 디딤돌 금리 몇 프로", "청년 버팀목 대상", "신혼 월세 대출 한도"]) expect(ask(q), q).toBeNull();
    expect(ask("신생아 버팀목 금리")).toBe("rate-newborn-jeonse");
  });
  it("글자만 스치는 말에 핵심어 답이 나가지 않는다(세전 이 전월세 전환 안에 든다)", () => {
    expect(ask("전월세 전환율 계산해줘")).toBeNull();
    expect(keyStrength("전월세 전환율 계산해줘", A["income-calc"].keys)).toBe(0);
    expect(keyStrength("소득은 세전인가요 세후인가요", A["income-calc"].keys)).toBeGreaterThan(0);
  });
  it("핵심어 문법: a+b 는 둘 다, a|b 는 하나", () => {
    expect(keyStrength("청년 버팀목 금리", ["청년+버팀목+금리"])).toBe(3);
    expect(keyStrength("청년 금리", ["청년+버팀목+금리"])).toBe(0);
    expect(keyStrength("무직이에요", ["백수|무직"])).toBe(1);
    expect(suggestBank("무직이에요 대출", ANSWERS, 3, 0.25, QA.tags, QA.intents).map((x) => x.entry.id)).toContain("no-income-rent");
  });
});

describe("화면 문장은 JSON(texts·todo)에 있고 숫자가 원문과 같다", () => {
  const T = (rates as unknown as { texts: Record<string, string>; todo: { rent: string[] } }).texts;
  it("무주택·세대주 힌트와 한부모·합계·재직 문장", () => {
    expect(T.homelessHint).toContain("65세 이상 직계존속이 주택을 1채만");
    expect(T.soloHintRent).toContain("1개월 이내에 세대분가 또는 세대합가로 세대주가 될 예정인 사람(예비 세대주)");
    expect(T.singleParentNote).toContain("만 6세 이하 미취학 자녀와 6개월 이상 같은 세대");
    expect(T.wolseTotalCheck).toContain("24개월 환산금액");
    expect(T.wolseTotalCheck).toContain("{total}%");
    expect(T.under1yCheck).toContain("재직 기간이 1년 미만");
  });
  it("지금 할 일(전월세 첫 번째 안내): 비대면 신청 뒤에도 수탁은행 영업점을 방문한다(원문 '신청 방법')", () => {
    const t = (rates as unknown as { todo: { rent: string[] } }).todo.rent[1];
    expect(t).toContain("기금e든든으로 비대면 신청한 경우에도 신청한 수탁은행 영업점을 방문해서 신청해요");
    expect(t).not.toContain("비대면 신청하거나");
  });
});

describe("새 답의 숫자가 JSON 과 같다", () => {
  it("상품별 금리 답에 JSON 의 금리 범위가 들어 있다", () => {
    const pairs: [string, string][] = [
      ["rate-newlywed-jeonse", "newlywed-jeonse"],
      ["rate-youth-jeonse", "youth-jeonse"],
      ["rate-newborn-jeonse", "newborn-jeonse"],
      ["rate-beotimmok", "beotimmok"],
      ["rate-stable-wolse", "stable-wolse"],
      ["rate-newborn-buy", "newborn-buy"],
      ["rate-newlywed-buy", "newlywed-buy"],
      ["rate-didimdol", "didimdol"],
    ];
    for (const [id, pid] of pairs) for (const v of [P(pid).rate.min, P(pid).rate.max]) expect(A[id].a, `${id} ${v}%`).toContain(`${v}%`);
    expect(A["rate-youth-wolse"].a).toContain(`${P("youth-wolse").rate.min}%`);
    // 원문: 청년 버팀목 금리표 2천만원 이하 2.2%, 2천~4천 2.5%, 4천~6천 2.9%, 6천~7.5천 3.3%
    for (const v of ["연 2.2%", "연 2.5%", "연 2.9%", "연 3.3%"]) expect(A["rate-youth-jeonse"].a).toContain(v);
  });
  it("지방 인하 0.2%p 는 JSON localRateCutPct 와 같다", () => {
    const cut = rates.products.filter((x) => (x as { localRateCutPct?: number }).localRateCutPct);
    expect(cut.map((p) => p.id).sort()).toEqual(["beotimmok", "didimdol", "newborn-buy", "newborn-jeonse", "newlywed-buy", "newlywed-jeonse", "youth-jeonse"]);
    for (const p of cut) expect((p as unknown as { localRateCutPct: number }).localRateCutPct).toBe(0.2);
    for (const id of ["rate-newlywed-jeonse", "rate-youth-jeonse", "rate-newborn-jeonse", "rate-beotimmok", "rate-newborn-buy", "rate-newlywed-buy", "rate-didimdol"]) expect(A[id].a, id).toContain("0.2%p");
  });
  it("한부모 우대(버팀목·청년 5천만원 1.0%p, 디딤돌 6천만원 0.5%p)가 JSON 과 같다", () => {
    const sp = (id: string) => (P(id) as unknown as { singleParent: { incomeMax: number; ratePct: number } }).singleParent;
    expect(sp("beotimmok")).toEqual({ incomeMax: 50_000_000, ratePct: 1.0 });
    expect(sp("youth-jeonse")).toEqual({ incomeMax: 50_000_000, ratePct: 1.0 });
    expect(sp("didimdol")).toEqual({ incomeMax: 60_000_000, ratePct: 0.5 });
    expect(A["pref-single-parent"].a).toContain("연소득 5천만원 이하일 때 연 1.0%p");
    expect(A["pref-single-parent"].a).toContain("연소득 6천만원 이하일 때 연 0.5%p");
  });
  it("버팀목·청년 버팀목 차이 답의 숫자", () => {
    const b = P("beotimmok");
    const y = P("youth-jeonse");
    const t = A["diff-beotimmok-youth"].a;
    for (const v of ["5천만원", "6천만원", "7.5천만원", "3억원", "2억원", "4억원", "1.5억원", "1.2억원", "8천만원", "2.5억원", "1.6억원", "연 2.2%에서 3.3%", "연 2.5%에서 3.5%"]) expect(t, v).toContain(v);
    expect(b.income.max).toBe(y.income.max);
    expect(b.depositMax!.capital).toBe(300_000_000);
    expect(b.depositMax!.other).toBe(200_000_000);
    expect((b as unknown as { depositMaxBoost: { capital: number; other: number } }).depositMaxBoost).toEqual({ capital: 400_000_000, other: 300_000_000 });
    expect(y.depositMax!.capital).toBe(300_000_000);
  });
  it("재직 1년 미만 한도 2천만원과 오피스텔 면적", () => {
    const capped = rates.products.filter((p) => (p as { limitCapUnder1y?: number }).limitCapUnder1y);
    expect(capped.map((p) => p.id).sort()).toEqual(["beotimmok", "newborn-jeonse", "newlywed-jeonse", "youth-jeonse", "youth-wolse"]);
    for (const p of capped) expect((p as unknown as { limitCapUnder1y: number }).limitCapUnder1y).toBe(20_000_000);
    expect(A["limit-under-1y"].a).toContain("2천만원 이하");
    expect(A["officetel"].a).toContain(`${P("beotimmok").areaMax}㎡`);
    expect(A["officetel"].a).toContain(`${P("youth-wolse").areaMax}㎡`);
  });
  it("청년 버팀목 나이 연장(병역) 답이 JSON 의 39세와 같다", () => {
    expect((P("youth-jeonse").requires as { ageExtendMax: number }).ageExtendMax).toBe(39);
    expect(A["youth-age-extend"].a).toContain("만 39세까지");
    expect(A["youth-age-extend"].a).toContain("병역 복무기간");
  });
  it("무주택 확인(65세 이상 직계존속 1호 소유)과 세대주 문장", () => {
    expect(A["household-parents"].a).toContain("65세 이상 직계존속");
    expect(A["household-parents"].a).toContain("앞으로 같은 세대를 이룰");
    expect(A["household-split"].a).toContain("1개월 이내에 세대분가 또는 세대합가");
  });
  it("모든 핵심어는 문법에 맞고, not 은 문자열 배열이다", () => {
    for (const a of ANSWERS) {
      for (const k of a.keys ?? []) expect(k.split("+").every((p) => p.split("|").every((w) => w.trim().length > 0)), `${a.id} ${k}`).toBe(true);
      for (const n of a.not ?? []) expect(typeof n).toBe("string");
    }
  });
  it("대상 낱말이 필요한 새 답은 q 나 alt 에 그 낱말이 있다(청년·신혼·버팀목·디딤돌로 좁힐 때 사라지지 않게)", () => {
    const has = (id: string, w: string) => expect(A[id].q + A[id].alt.join(" "), `${id} ${w}`).toContain(w);
    has("rate-youth-jeonse", "청년");
    has("rate-youth-jeonse", "버팀목");
    has("rate-newlywed-jeonse", "신혼");
    has("rate-newlywed-buy", "신혼");
    has("rate-didimdol", "디딤돌");
    has("rate-stable-wolse", "월세");
    has("youth-age-extend", "청년");
    has("youth-age-extend", "버팀목");
    has("diff-beotimmok-youth", "청년");
    has("diff-beotimmok-youth", "버팀목");
    has("refi-bank", "버팀목");
    has("household-parents", "청년 버팀목");
  });
});
