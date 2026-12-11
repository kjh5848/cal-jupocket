import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildCleaningText, withinQuoteWindow, QUOTE_WINDOW_DAYS, CLEAN_COMPARE_ITEMS, CLEAN_SCOPE, KCA_EXTRA_FEE_SHARE, type CleaningInput } from "../cleaning-quote";
import { compareQuotes } from "../moving-quote";

const base: CleaningInput = {
  kind: "movein",
  pyeong: 32,
  state: "newBuild",
  rooms: 3,
  bathrooms: 2,
  verandas: 2,
  scope: ["kitchen", "odor"],
  date: "2026-12-19",
  elevator: "yes",
  parking: "no",
  other: "반려동물 있음",
};

describe("buildCleaningText", () => {
  const t = buildCleaningText(base);
  it("입력을 줄글로 옮긴다", () => {
    expect(t).toContain("청소 종류: 입주청소");
    expect(t).toContain("집 크기: 32평");
    expect(t).toContain("집 상태: 신축 첫 입주");
    expect(t).toContain("방 3개, 화장실 2개, 베란다 2개");
    expect(t).toContain("요청 작업 범위: 주방 후드·싱크대 안, 새집 냄새 관련 작업");
    expect(t).toContain("2026-12-19 (토요일, 주말)");
    expect(t).toContain("엘리베이터: 있음");
    expect(t).toContain("주차: 불가");
    expect(t).toContain("기타 요청: 반려동물 있음");
  });
  it("견적에 적어 달라고 할 것 다섯 줄", () => {
    for (const q of ["포함 범위와 제외 범위", "현장에서 추가 요금이 붙는 조건과 금액", "계약금과 잔금", "작업 인원과 예상 시간", "재작업(A/S) 기준"]) expect(t).toContain(`- ${q}`);
  });
  it("금액·시세·금지 낱말이 없다", () => {
    expect(t).not.toMatch(/평균|보통|시세|\d원|원룸|용달|오피스텔|최저가/);
  });
  it("빈 입력은 미정", () => {
    const e = buildCleaningText({ ...base, pyeong: null, rooms: null, bathrooms: null, verandas: null, scope: [], date: "", elevator: "", parking: "", other: "" });
    expect(e).toContain("집 크기: 미정");
    expect(e).toContain("방 미정, 화장실 미정, 베란다 미정");
    expect(e).toContain("기본 청소만");
    expect(e).toContain("희망 날짜: 미정");
    expect(e).not.toContain("기타 요청");
  });
});

describe("견적 비교는 moving-quote compareQuotes 를 항목만 바꿔 쓴다", () => {
  it("항목 = 범위 + 부가세", () => {
    expect(CLEAN_COMPARE_ITEMS.map((i) => i.id)).toEqual([...CLEAN_SCOPE.map((s) => s.id), "vat"]);
  });
  it("비교", () => {
    const c = compareQuotes(
      [
        { name: "", amount: 300_000, included: ["kitchen", "vat"] },
        { name: "", amount: 360_000, included: ["kitchen"] },
      ],
      CLEAN_COMPARE_ITEMS,
    );
    expect(c.matrix).toHaveLength(CLEAN_COMPARE_ITEMS.length);
    expect(c.quotes[1]).toMatchObject({ diffWon: 60_000, diffPct: 20 });
    expect(c.onlyMissing[1].labels).toEqual(["부가세"]);
    expect(c.reask).toEqual(["부가세"]);
  });
});

describe("쪽 소스", () => {
  const src = readFileSync("src/pages/guide/move-in-cleaning-quote-calculator/index.astro", "utf-8");
  const title = src.match(/^const title = "([^"]+)";/m)?.[1] ?? "";
  const desc = src.match(/const description =\s*"([^"]+)";/)?.[1] ?? "";
  it("제목은 입주청소 비용 견적으로 시작, 숫자·금액 없음", () => {
    expect(title.startsWith("입주청소 비용 견적")).toBe(true);
    expect(title + desc).not.toMatch(/\d/);
  });
  it("소비자원 수치를 상수와 맞춰 한 번 쓴다", () => {
    expect(src).toContain("KCA_EXTRA_FEE_SHARE");
    expect(KCA_EXTRA_FEE_SHARE).toBe("24.3%");
  });
  it("금지 낱말이 없다", () => {
    expect(src).not.toMatch(/원룸|용달|오피스텔|최저가|평균|보통 얼마/);
  });
  it("제휴 상자는 조건표 뒤 한 곳", () => {
    expect(src.match(/<AffiliateBox/g)?.length).toBe(1);
    expect(src.indexOf("<AffiliateBox")).toBeGreaterThan(src.indexOf('id="cc-out"'));
    expect(src.indexOf("<AffiliateBox")).toBeLessThan(src.indexOf('id="cr-result"'));
  });
});

describe("견적 신청 날짜 범위(60일)", () => {
  const today = new Date(2026, 11, 11);
  it("오늘·60일째는 안, 61일째·지난 날·빈 값은 밖", () => {
    expect(QUOTE_WINDOW_DAYS).toBe(60);
    expect(withinQuoteWindow("2026-12-11", today)).toBe(true);
    expect(withinQuoteWindow("2027-02-09", today)).toBe(true);
    expect(withinQuoteWindow("2027-02-10", today)).toBe(false);
    expect(withinQuoteWindow("2026-12-10", today)).toBe(false);
    expect(withinQuoteWindow("", today)).toBe(false);
  });
});
