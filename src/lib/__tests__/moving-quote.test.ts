/**
 * 이사 견적 계산기 — 이사화물 표준약관 제6조·제9조(rates: moving-terms-2026.json).
 * 제목·설명의 숫자가 rates 와 맞는지도 대조한다(제목은 guide-meta 가 문자열로 읽어 리터럴로 둔다).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import r from "../../rates/moving-terms-2026.json";
import { movingQuote, standardDeposit } from "../moving-quote";

const row = (x: ReturnType<typeof movingQuote>, k: string) => x.rows.find((o) => o.key === k)!;

describe("movingQuote", () => {
  it("견적 1,000,000원 → 기준 계약금 100,000원", () => {
    const x = movingQuote({ quote: 1_000_000 });
    expect(x.standardDeposit).toBe(100_000);
    expect(x.deposit).toBe(100_000);
    expect(x.depositGiven).toBe(false);
    expect(x.depositDiff).toBe(0);
  });

  it("고객 해제: 2일·1일 전 계약금, 당일 배액, 통지 없음은 조항 없음", () => {
    const x = movingQuote({ quote: 1_000_000 });
    expect(row(x, "twoDaysBefore").customerPays).toBe(100_000);
    expect(row(x, "oneDayBefore").customerPays).toBe(100_000);
    expect(row(x, "sameDay").customerPays).toBe(200_000);
    expect(row(x, "noNotice").customerPays).toBeNull();
  });

  it("사업자 해제: 2·4·6·10배액", () => {
    const x = movingQuote({ quote: 1_000_000 });
    expect(row(x, "twoDaysBefore").businessPays).toBe(200_000);
    expect(row(x, "oneDayBefore").businessPays).toBe(400_000);
    expect(row(x, "sameDay").businessPays).toBe(600_000);
    expect(row(x, "noNotice").businessPays).toBe(1_000_000);
  });

  it("배상은 입력한 계약금 기준, 차이는 기준 대비", () => {
    const x = movingQuote({ quote: 1_000_000, deposit: 300_000 });
    expect(x.depositGiven).toBe(true);
    expect(x.depositDiff).toBe(200_000);
    expect(row(x, "sameDay").customerPays).toBe(600_000);
    expect(row(x, "sameDay").businessPays).toBe(1_800_000);
    expect(movingQuote({ quote: 1_000_000, deposit: 50_000 }).depositDiff).toBe(-50_000);
  });

  it("원 미만 버림·음수·NaN 방어", () => {
    expect(standardDeposit(1_234_567)).toBe(123_456);
    expect(movingQuote({ quote: -5 }).quote).toBe(0);
    expect(movingQuote({ quote: 1_000_000, deposit: NaN }).depositGiven).toBe(false);
  });
});

describe("rates 수치", () => {
  it("표준약관 조문 값", () => {
    expect(r.depositRate).toBe(0.1);
    expect(r.customerCancel).toMatchObject({ twoDaysBefore: 1, oneDayBefore: 1, sameDay: 2, noNotice: null });
    expect(r.businessCancel).toMatchObject({ twoDaysBefore: 2, oneDayBefore: 4, sameDay: 6, noNotice: 10 });
    expect(r.verifiedOn).toBe("2026-12-11");
  });
});

describe("제목·설명 숫자", () => {
  const src = readFileSync("src/pages/guide/moving-quote-calculator/index.astro", "utf-8");
  const title = src.match(/^const title = "([^"]+)";/m)?.[1] ?? "";
  const head = title + " " + (src.match(/const description =\s*"([^"]+)";/)?.[1] ?? "");
  const allowed = new Set([`${r.depositRate * 100}%`, `${r.businessCancel.noNotice}배`, `${r.businessCancel.sameDay}배`, `${r.businessCancel.oneDayBefore}배`, `${r.businessCancel.twoDaysBefore}배`]);
  it("포장이사 비용 견적으로 시작", () => expect(title.startsWith("포장이사 비용 견적")).toBe(true));
  it("숫자는 rates 와 같다", () => {
    for (const m of head.matchAll(/\d[\d,.]*(?:%|배)?/g)) expect(allowed.has(m[0]), m[0]).toBe(true);
  });
  it("시세 금액을 쓰지 않는다", () => expect(head).not.toMatch(/\d원|최저가|저렴/));
});

import { buildConditionText, compareQuotes, dateInfo, SERVICE_ITEMS, type ConditionInput } from "../moving-quote";

const base: ConditionInput = {
  type: "full",
  pyeong: 24,
  bigItems: ["fridge", "piano"],
  bigOther: "안마의자",
  from: { floor: 5, elevator: "yes", ladder: false },
  to: { floor: 12, elevator: "no", ladder: true },
  distance: "otherCity",
  distanceNote: "서울에서 부산",
  date: "2026-12-18",
  extras: ["aircon", "storage", "vat"],
};

describe("dateInfo", () => {
  it("요일·주말·손없는날", () => {
    expect(dateInfo("2026-12-18")).toEqual({ weekday: "금", weekend: false, lucky: true });
    expect(dateInfo("2026-12-19")).toEqual({ weekday: "토", weekend: true, lucky: false });
  });
  it("음력 표 밖이면 lucky null, 형식이 틀리면 null", () => {
    expect(dateInfo("2030-01-02")?.lucky).toBeNull();
    expect(dateInfo("")).toBeNull();
  });
});

describe("buildConditionText", () => {
  const t = buildConditionText(base);
  it("입력을 줄글로 옮긴다", () => {
    expect(t).toContain("이사 종류: 포장이사");
    expect(t).toContain("집 크기: 24평");
    expect(t).toContain("큰 짐: 냉장고, 피아노, 안마의자");
    expect(t).toContain("출발지: 5층, 엘리베이터 있음, 사다리차 필요 없음");
    expect(t).toContain("도착지: 12층, 엘리베이터 없음, 사다리차 필요");
    expect(t).toContain("다른 시·도 (서울에서 부산)");
    expect(t).toContain("2026-12-18 (금요일, 평일, 손없는날)");
    expect(t).toContain("추가 작업: 에어컨 이전 설치, 보관");
  });
  it("견적서 기재 항목이 끝에 붙는다", () => {
    expect(t).toContain("[견적서에 적어 달라고 할 것]");
    expect(t).toContain("- 운임 등의 합계액과 그 내역");
  });
  it("금액·시세 낱말과 제외 낱말이 없다", () => {
    expect(t).not.toMatch(/평균|보통|시세|\d원|원룸|용달|오피스텔/);
  });
  it("빈 입력도 미정으로 나온다", () => {
    const e = buildConditionText({ ...base, pyeong: null, date: "", bigItems: [], bigOther: "", extras: [], from: { floor: null, elevator: "", ladder: false } });
    expect(e).toContain("집 크기: 미정");
    expect(e).toContain("이사 날짜: 미정");
    expect(e).toContain("층수 미정, 엘리베이터 여부 미정");
  });
});

describe("compareQuotes", () => {
  const c = compareQuotes([
    { name: "", amount: 1_000_000, included: ["ladder", "vat"] },
    { name: "B사", amount: 1_200_000, included: ["ladder"] },
    { name: "", amount: 0, included: ["ladder"] },
  ]);
  it("금액 0 은 뺀다, 기본 이름", () => {
    expect(c.quotes.map((q) => q.name)).toEqual(["견적 A", "B사"]);
  });
  it("가장 낮은 금액 대비 차이", () => {
    expect(c.quotes[0]).toMatchObject({ diffWon: 0, diffPct: 0, lowest: true });
    expect(c.quotes[1]).toMatchObject({ diffWon: 200_000, diffPct: 20, lowest: false });
  });
  it("항목별 대조·에만 빠진 항목·다시 물어볼 항목", () => {
    expect(c.matrix.find((m) => m.id === "vat")!.included).toEqual([true, false]);
    expect(c.onlyMissing[1]).toEqual({ name: "B사", labels: ["부가세"] });
    expect(c.onlyMissing[0].labels).toEqual([]);
    expect(c.reask).toEqual(["부가세"]);
  });
  it("항목 목록은 조건표와 같은 SERVICE_ITEMS", () => {
    expect(c.matrix.map((m) => m.id)).toEqual(SERVICE_ITEMS.map((s) => s.id));
  });
  it("견적이 하나면 빠진 항목 없음", () => {
    expect(compareQuotes([{ name: "", amount: 5, included: [] }]).onlyMissing[0].labels).toEqual([]);
  });
});
