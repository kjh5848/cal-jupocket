import { describe, expect, it } from "vitest";
import bank from "../housing-loan-answers.json";
import docs from "../../rates/housing-loan-docs-2026.json";
import rates from "../../rates/housing-loans-2026.json";
import { TERMS } from "../housing-loan-terms";
import termsRaw from "../housing-loan-terms.json";
import { MIN_MARGIN, MIN_SCORE, matchBank, similarity, termsIn, type BankEntry } from "../guide-engine";
import { similarity as hugSimilarity } from "../hug-answers";

const ANSWERS = bank.answers as BankEntry[];
const PRODUCT_IDS = rates.products.map((p) => p.id);
const NHUF = /^https:\/\/nhuf\.molit\.go\.kr\/FP\/FP\d{2}\/FP\d{4}\/FP\d{8}\.jsp$/;
const sentences = (s: string) => s.split(/(?<=[.!?요다])\s+/).filter(Boolean).length;

describe("답변 묶음 모양", () => {
  it("확인일과 안내 주소가 있다", () => {
    expect(bank.verifiedOn).toBe("2026-11-30");
    expect(bank.faqUrl).toMatch(/^https:\/\/nhuf\.molit\.go\.kr\//);
  });
  it("40~100개, id 중복 없음", () => {
    expect(ANSWERS.length).toBeGreaterThanOrEqual(40);
    expect(ANSWERS.length).toBeLessThanOrEqual(100);
    expect(new Set(ANSWERS.map((a) => a.id)).size).toBe(ANSWERS.length);
  });
  it("필수 필드·상품 id·원문 주소", () => {
    for (const a of ANSWERS) {
      expect(a.id, a.id).toMatch(/^[a-z][a-z0-9-]{2,30}$/);
      expect(a.q.trim().length, a.id).toBeGreaterThan(5);
      expect(a.alt.length, a.id).toBeGreaterThanOrEqual(2);
      expect(a.alt.length, a.id).toBeLessThanOrEqual(8);
      expect(a.a.trim().length, a.id).toBeGreaterThan(20);
      expect(a.source, a.id).toMatch(NHUF);
      expect(["common", ...PRODUCT_IDS], a.id).toContain(a.product);
    }
  });
  it("답은 쉬운 말(~요)로 끝나고 7문장 이내다", () => {
    for (const a of ANSWERS) {
      expect(a.a, a.id).toMatch(/요\.$/);
      expect(sentences(a.a), a.id).toBeLessThanOrEqual(7);
      expect(/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(a.a), a.id).toBe(false);
    }
  });
  it("자주 묻는 질문 칩은 실제 답을 가리키고 5~6개다", () => {
    const ids = new Set(ANSWERS.map((a) => a.id));
    expect(bank.chips.length).toBeGreaterThanOrEqual(5);
    expect(bank.chips.length).toBeLessThanOrEqual(6);
    for (const c of bank.chips) expect(ids.has(c), c).toBe(true);
  });
  it("콜센터 번호는 원문 상담문의의 두 개뿐이다", () => {
    expect(bank.contacts.map((c) => c.tel).sort()).toEqual(["1551-3119", "1566-9009"]);
    for (const c of bank.contacts) expect(c.source).toMatch(NHUF);
  });
});

describe("질문 매칭", () => {
  it("similarity 는 전세 도우미(hug-answers)와 같은 값을 낸다", () => {
    for (const [a, b] of [
      ["버팀목 한도는 얼마예요", "버팀목전세자금 한도는 얼마예요?"],
      ["전세대출 신청은 언제까지", "오늘 날씨"],
      ["디딤돌 대출 실거주", "디딤돌 대출 실거주의무 2년"],
    ] as const) {
      expect(similarity(a, b)).toBe(hugSimilarity(a, b));
    }
  });
  it("대표 질문과 다른 말 질문이 모두 자기 답으로 간다", () => {
    const wrong: string[] = [];
    for (const a of ANSWERS) {
      for (const text of [a.q, ...a.alt]) {
        const m = matchBank(text, ANSWERS);
        if (!m || m.entry.id !== a.id) wrong.push(`${a.id} <- "${text}" => ${m ? m.entry.id + " " + m.score.toFixed(2) : "없음"}`);
      }
    }
    expect(wrong).toEqual([]);
  });
  it("엉뚱한 질문은 고르지 않는다", () => {
    for (const q of ["오늘 날씨 어때요", "맛있는 점심 추천해 주세요", "비트코인 시세 알려줘", "아이폰 배터리 교체 비용", "서울 맛집"]) {
      expect(matchBank(q, ANSWERS), q).toBeNull();
    }
  });
  it("너무 짧은 글은 고르지 않는다", () => {
    expect(matchBank("한도", ANSWERS)).toBeNull();
    expect(matchBank("   ", ANSWERS)).toBeNull();
  });
  it("전 도우미와 같은 기준(최소 점수·차이)이다", () => {
    expect(MIN_SCORE).toBe(0.5);
    expect(MIN_MARGIN).toBe(0.1);
  });
});

/** "2.5억원" "4,500만원" "5천만원" "7.5천만원" "1.2억원" "8천만원" 같은 원문 금액 → 원 */
function wonOf(s: string): number | null {
  const m = /^(\d+(?:,\d{3})*(?:\.\d+)?)(억|천만|만)원$/.exec(s);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Math.round(n * (m[2] === "억" ? 1e8 : m[2] === "천만" ? 1e7 : 1e4));
}
const amountsOf = (text: string) => [...text.matchAll(/\d+(?:,\d{3})*(?:\.\d+)?(?:억|천만|만)원/g)].map((m) => wonOf(m[0])!).filter(Boolean);

const P = Object.fromEntries(rates.products.map((p) => [p.id, p]));

describe("답 속 숫자와 housing-loans-2026.json 대조", () => {
  const A = Object.fromEntries(ANSWERS.map((a) => [a.id, a]));
  it("한도 답에 JSON 의 한도 상한이 모두 들어 있다", () => {
    const need: [string, number[]][] = [
      ["limit-beotimmok", [P.beotimmok.limit!.capital, P.beotimmok.limit!.other]],
      ["limit-beotimmok-family", [P["newlywed-jeonse"].limit!.capital, P["newlywed-jeonse"].limit!.other]],
      ["limit-newlywed-jeonse", [P["newlywed-jeonse"].limit!.capital, P["newlywed-jeonse"].limit!.other]],
      ["limit-youth-jeonse", [P["youth-jeonse"].limit!.capital]],
      ["limit-newborn-jeonse", [P["newborn-jeonse"].limit!.capital]],
      ["limit-youth-wolse", [P["youth-wolse"].limit!.capital, P["youth-wolse"].rentLoan!.max]],
      ["limit-stable-wolse", [P["stable-wolse"].rentLoan!.max]],
      ["limit-didimdol", [P.didimdol.limit!.capital, P.didimdol.limitFirstHome!, P.didimdol.limitBoost!.capital]],
      ["limit-newlywed-buy", [P["newlywed-buy"].limit!.capital]],
      ["limit-newborn-buy", [P["newborn-buy"].limit!.capital]],
    ];
    for (const [id, wons] of need) {
      const found = amountsOf(A[id].a);
      for (const w of wons) expect(found, `${id} 에 ${w}원`).toContain(w);
    }
  });
  it("소득·순자산 기준 답이 JSON 과 같다", () => {
    expect(amountsOf(A["elig-beotimmok"].a)).toEqual(expect.arrayContaining([P.beotimmok.income.max, P.beotimmok.income.twoChildMax!, P.beotimmok.income.newlywedMax!]));
    expect(amountsOf(A["elig-youth-jeonse"].a)).toEqual(expect.arrayContaining([P["youth-jeonse"].income.max, P["youth-jeonse"].income.twoChildMax!, P["youth-jeonse"].income.newlywedMax!]));
    expect(amountsOf(A["elig-newlywed-jeonse"].a)).toEqual(expect.arrayContaining([P["newlywed-jeonse"].income.max, P["newlywed-jeonse"].income.applicantOnlyMax!]));
    expect(amountsOf(A["elig-newborn-jeonse"].a)).toEqual(expect.arrayContaining([P["newborn-jeonse"].income.max, P["newborn-jeonse"].income.dualMax!]));
    expect(amountsOf(A["elig-didimdol"].a)).toEqual(expect.arrayContaining([P.didimdol.income.max, P.didimdol.income.twoChildMax!, P.didimdol.income.newlywedMax!]));
    expect(amountsOf(A["elig-newlywed-buy"].a)).toEqual(expect.arrayContaining([P["newlywed-buy"].income.max, P["newlywed-buy"].income.applicantOnlyMax!, P["newlywed-buy"].priceMax!]));
    expect(amountsOf(A["elig-newborn-buy"].a)).toEqual(expect.arrayContaining([P["newborn-buy"].income.max, P["newborn-buy"].income.dualMax!, P["newborn-buy"].priceMax!]));
    expect(amountsOf(A["didimdol-house"].a)).toEqual(expect.arrayContaining([P.didimdol.priceMax!, P.didimdol.priceMaxBoost!]));
  });
  it("순자산 답의 3.45억·5.11억이 assetCap 과 같다", () => {
    const text = A["def-asset"].a;
    expect(text).toContain("3.45억원");
    expect(text).toContain("5.11억원");
    expect(rates.assetCap.rent).toBe(345_000_000);
    expect(rates.assetCap.buy).toBe(511_000_000);
    for (const id of ["elig-beotimmok", "elig-youth-jeonse", "elig-newlywed-jeonse", "elig-newborn-jeonse", "elig-youth-wolse", "elig-stable-wolse"]) expect(A[id].a, id).toContain("3.45억원");
    for (const id of ["elig-didimdol", "elig-newlywed-buy", "elig-newborn-buy"]) expect(A[id].a, id).toContain("5.11억원");
  });
  it("신청시기 답의 개월 수가 applyWindow 와 같다", () => {
    expect(A["apply-timing-rent"].a).toContain(`${rates.applyWindow.rentMonths}개월 이내`);
    expect(A["apply-timing-buy"].a).toContain(`${rates.applyWindow.buyAfterRegistryMonths}개월 이내`);
  });
  it("면적 기준이 JSON 과 같다", () => {
    expect(A["didimdol-house"].a).toContain(`${P.didimdol.areaMax}㎡`);
    expect(A["elig-youth-wolse"].a).toContain(`${P["youth-wolse"].areaMax}㎡`);
  });
});

describe("서류 목록 모양", () => {
  const D = docs.products as Record<string, { url: string; apply: string[]; steps: string[]; docs: { group: string; items: string[] }[] }>;
  it("상품 9개 모두 있다", () => {
    expect(Object.keys(D).sort()).toEqual([...PRODUCT_IDS].sort());
  });
  it("상품마다 주소·신청 방법·절차·서류 묶음이 있다", () => {
    for (const [id, d] of Object.entries(D)) {
      expect(d.url, id).toMatch(NHUF);
      expect(d.apply.length, id).toBeGreaterThanOrEqual(2);
      expect(d.steps.length, id).toBeGreaterThanOrEqual(5);
      expect(d.docs.length, id).toBeGreaterThanOrEqual(5);
      for (const g of d.docs) {
        expect(g.group.length, id).toBeGreaterThan(1);
        expect(g.items.length, `${id}/${g.group}`).toBeGreaterThan(0);
        for (const it of g.items) expect(it.trim().length).toBeGreaterThan(3);
      }
    }
  });
  it("모든 상품이 본인확인·소득·재직 서류를 갖고, 같은 줄이 두 번 나오지 않는다", () => {
    for (const [id, d] of Object.entries(D)) {
      const groups = d.docs.map((g) => g.group);
      expect(groups, id).toEqual(expect.arrayContaining(["본인 확인", "대상자 확인", "재직·사업 확인"]));
      const lines = d.docs.flatMap((g) => g.items);
      expect(new Set(lines).size, id).toBe(lines.length);
    }
  });
  it("구입은 등기·매매계약서, 임차는 임대차계약서를 요구한다", () => {
    for (const id of ["didimdol", "newlywed-buy", "newborn-buy"]) expect(JSON.stringify(D[id].docs)).toContain("매매계약서");
    for (const id of PRODUCT_IDS.filter((x) => !["didimdol", "newlywed-buy", "newborn-buy"].includes(x))) expect(JSON.stringify(D[id].docs), id).toContain("임대차(전세)계약서");
    expect(JSON.stringify(D["newborn-jeonse"].docs)).toContain("출생증명서");
    expect(JSON.stringify(D["stable-wolse"].docs)).toContain("우대형 확인");
  });
});

describe("용어 풀이", () => {
  const ids = TERMS.map((t) => t.id);
  it("id 중복 없음, 필수 필드", () => {
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TERMS) {
      expect(t.term.length, t.id).toBeGreaterThan(1);
      expect(t.d.length, t.id).toBeGreaterThan(10);
      expect(t.aliases.length, t.id).toBeGreaterThan(0);
      expect(t.d, t.id).not.toContain("{{");
    }
  });
  it("source 는 비었거나 기금포털 주소", () => {
    for (const t of TERMS) if (t.source) expect(t.source, t.id).toMatch(NHUF);
  });
  it("요구한 용어가 모두 있다", () => {
    const names = TERMS.map((t) => t.term).join("|");
    for (const w of ["세대주", "무주택", "순자산", "부부합산 소득", "전용면적", "호당", "LTV", "DTI", "생애최초", "신혼가구", "기금e든든", "수탁은행", "HUG", "HF", "채권양도", "우대금리", "가산금리", "자산심사"]) expect(names, w).toContain(w);
  });
  it("순자산 풀이의 숫자는 assetCap 에서 온다", () => {
    const d = TERMS.find((t) => t.id === "net-asset")!.d;
    expect(d).toContain("3억 4,500만원");
    expect(d).toContain("5억 1,100만원");
    expect(termsRaw.terms.find((t) => t.id === "net-asset")!.d).toContain("{{assetRent}}");
  });
  it("글 속 용어를 처음 나온 순서로 찾는다", () => {
    const found = termsIn(TERMS, "세대주가 무주택이고 순자산이 기준 이하인가요? 세대주 확인");
    expect(found.map((t) => t.id)).toEqual(["householder", "homeless", "net-asset"]);
    expect(termsIn(TERMS, "오늘 날씨")).toEqual([]);
    expect(termsIn(TERMS, "세대주 무주택 순자산 LTV DTI 대환", 2)).toHaveLength(2);
  });
});

// 2026-11-30 화면 확인에서 "청년 버팀목 한도 얼마야"에 일반 버팀목 답이 나갔다 — 가르는 낱말로 막는다
import { matchBank as _mb, suggestBank as _sb, narrowBank as _nb } from "../guide-engine";
import _bank from "../housing-loan-answers.json";
describe("대상을 가르는 낱말", () => {
  const B = _bank as unknown as { tags: string[]; answers: { id: string; q: string; alt: string[]; product: string }[] };
  it("청년을 물으면 청년 답에서만 찾는다", () => {
    const m = _mb("청년 버팀목 한도 얼마야", B.answers, B.tags);
    if (m) expect(m.entry.product).toBe("youth-jeonse");
    for (const s of _sb("청년 버팀목 한도 얼마야", B.answers, 3, 0.25, B.tags)) expect(s.entry.q + s.entry.alt.join(" ")).toContain("청년");
    expect(_nb("청년 버팀목 한도", B.answers, B.tags).every((e) => (e.q + e.alt.join(" ")).includes("청년"))).toBe(true);
  });
  it("가르는 낱말이 없으면 전부에서 찾는다", () => {
    expect(_nb("신청은 언제까지 해요", B.answers, B.tags).length).toBe(B.answers.length);
    expect(_mb("오늘 점심 뭐 먹지", B.answers, B.tags)).toBeNull();
  });
});
