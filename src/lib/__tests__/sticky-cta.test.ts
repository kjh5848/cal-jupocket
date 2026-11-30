/**
 * 하단 유도 버튼 항목 가드 — data/sticky-cta.ts, lib/sticky-cta-date.ts.
 * 목적지가 실제 페이지인지, 금지어가 없는지, 문구 숫자가 rates JSON 과 같은지,
 * 겹칠 때 하나만 고르는지, 날짜 조건이 맞는지 본다.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { STICKY_CTA, candidatesFor, pickFor, manwon } from "../../data/sticky-cta";
import { isActiveOn, seoulToday } from "../sticky-cta-date";
import { schedule } from "../child-incentive";
import { iso } from "../tax-deadline";

const BANNED = /받기|신청하기|누구나|무조건|100%|공식|정부|지원금/;

function pageFile(href: string): string {
  const p = href.replace(/^\/|\/$/g, "");
  return `src/pages/${p}/index.astro`;
}

/** "file.json#a.b.c" → 값 */
function resolve(source: string): unknown {
  const [file, path] = source.split("#");
  const json = JSON.parse(readFileSync(`src/rates/${file}`, "utf8"));
  return path.split(".").reduce((o: any, k) => o?.[k], json);
}

describe("항목 기본", () => {
  it("id 가 겹치지 않는다", () => {
    const ids = STICKY_CTA.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(STICKY_CTA.map((i) => [i.id, i] as const))("%s — 목적지·붙는 글이 실제 페이지다", (_id, item) => {
    expect(item.href.startsWith("/")).toBe(true);
    expect(existsSync(pageFile(item.href)), `목적지 없음: ${item.href}`).toBe(true);
    for (const p of item.pages) expect(existsSync(pageFile(p)), `붙는 글 없음: ${p}`).toBe(true);
    expect(item.pages).not.toContain(item.href);
  });

  it.each(STICKY_CTA.map((i) => [i.id, i] as const))("%s — 문구에 금지어가 없고 이모지가 없다", (_id, item) => {
    for (const s of [item.label, item.topic, item.action]) {
      expect(s).not.toMatch(BANNED);
      expect(s).not.toMatch(/\p{Extended_Pictographic}/u);
    }
    expect(item.label.length).toBeLessThanOrEqual(30);
  });

  it("버튼 말은 확인·계산 둘 중 하나", () => {
    for (const i of STICKY_CTA) expect(["확인", "계산"]).toContain(i.action);
  });

  it("외부 주소로 보내지 않는다", () => {
    for (const i of STICKY_CTA) expect(i.href).not.toMatch(/^https?:|^\/\//);
  });
});

describe("문구 속 숫자", () => {
  it.each(STICKY_CTA.map((i) => [i.id, i] as const))("%s — 문구의 숫자가 전부 numbers 로 설명된다", (_id, item) => {
    // 문구에서 숫자 덩어리(쉼표 포함)를 모두 뽑아 numbers.text 안에 있는지 본다
    const used = item.numbers.map((n) => n.text).join(" ");
    // "자녀 1명당" 의 1 은 단위일 뿐 자료 값이 아니다
    for (const m of item.label.replace(/1명당/g, "명당").matchAll(/\d[\d,.]*/g)) {
      expect(used, `출처 없는 숫자: ${m[0]}`).toContain(m[0]);
    }
    for (const n of item.numbers) expect(item.label).toContain(n.text);
  });

  it("numbers 의 값이 rates JSON 과 같다", () => {
    for (const i of STICKY_CTA) {
      for (const n of i.numbers) {
        if (n.source.includes("prepayDiscount(")) continue; // 계산 값 — 아래에서 따로
        expect(resolve(n.source), `${i.id} ${n.source}`).toBe(n.value);
      }
    }
  });

  it("금액 문구는 JSON 값에서 나온 만원 단위다", () => {
    const find = (id: string) => STICKY_CTA.find((i) => i.id === id)!;
    expect(find("earned-amount").label).toContain(`최대 ${(resolve("earned-incentive-2026.json#formula.dual.max") as number) / 10_000}만원`);
    expect(find("earned-amount").label).toContain(manwon(resolve("earned-incentive-2026.json#eligibility.totalIncomeUnder.dual") as number));
    expect(find("child-amount").label).toContain(`최대 ${(resolve("child-incentive-2026.json#formula.perChildMax") as number) / 10_000}만원`);
    expect(find("rent-credit").label).toContain(`${Math.round((resolve("year-end-2026.json#rent.rates.base") as number) * 100)}~`);
    expect(find("housing-loan").label).toContain(`${(resolve("housing-loans-2026.json#products") as unknown[]).length}종`);
  });

  it("manwon 형식", () => {
    expect(manwon(70_000_000)).toBe("7천만원");
    expect(manwon(44_000_000)).toBe("4,400만원");
    expect(manwon(3_300_000)).toBe("330만원");
    expect(manwon(1_000_000)).toBe("100만원");
  });

  it("자동차세 연납 공제율은 이자율 × 남은 일수 비율(1월 31일 기한)이다", () => {
    const lt = JSON.parse(readFileSync("src/rates/local-tax-2026.json", "utf8")).vehicleTax.prepayDiscount;
    const jan = lt.windows.find((w: { key: string }) => w.key === "jan");
    expect(jan.deadlineMonth).toBe(1);
    expect(jan.deadlineDay).toBe(31);
    // 2월 1일 ~ 12월 31일 = 334일(평년) — 다음 해가 윤년이어도 소수 첫째 자리는 같다
    const expected = Math.round(lt.interestRate * (334 / 365) * 1000) / 10;
    const item = STICKY_CTA.find((i) => i.id === "car-prepay")!;
    expect(item.numbers.find((n) => n.source.includes("prepayDiscount(") )!.value).toBe(expected);
    expect(item.label).toContain(`약 ${expected}%`);
  });
});

describe("날짜 조건", () => {
  it("isActiveOn — 기간(포함)", () => {
    const w = { showFrom: "2026-12-01", showUntil: "2026-12-31" };
    expect(isActiveOn(w, "2026-11-30")).toBe(false);
    expect(isActiveOn(w, "2026-12-01")).toBe(true);
    expect(isActiveOn(w, "2026-12-31")).toBe(true);
    expect(isActiveOn(w, "2027-01-01")).toBe(false);
    expect(isActiveOn({}, "2030-05-05")).toBe(true);
  });

  it("isActiveOn — 해마다 반복(해를 넘기는 기간)", () => {
    const w = { yearlyFrom: "12-01", yearlyUntil: "01-31" };
    for (const d of ["2026-12-01", "2026-12-31", "2027-01-01", "2027-01-31"]) expect(isActiveOn(w, d), d).toBe(true);
    for (const d of ["2026-11-30", "2027-02-01", "2027-07-15"]) expect(isActiveOn(w, d), d).toBe(false);
    expect(isActiveOn({ yearlyFrom: "03-01", yearlyUntil: "05-31" }, "2027-04-10")).toBe(true);
    expect(isActiveOn({ yearlyFrom: "03-01", yearlyUntil: "05-31" }, "2027-06-01")).toBe(false);
  });

  it("seoulToday — UTC 로는 전날이어도 한국 날짜로 센다", () => {
    expect(seoulToday(new Date("2026-11-30T16:00:00Z"))).toBe("2026-12-01");
    expect(seoulToday(new Date("2026-11-30T14:59:00Z"))).toBe("2026-11-30");
  });

  it("장려금 금액 문구는 기한후 신청이 끝나는 날까지만 — 그 뒤는 날짜·금액 없는 문구", () => {
    const earned = JSON.parse(readFileSync("src/rates/earned-incentive-2026.json", "utf8"));
    const lateTo = iso(schedule(earned.year - 1).lateTo);
    expect(lateTo).toBe("2026-12-01");
    const page = "/guide/earned-incentive/";
    expect(pickFor(page, "2026-11-30")!.id).toBe("earned-amount");
    expect(pickFor(page, lateTo)!.id).toBe("earned-amount");
    const after = pickFor(page, "2026-12-02")!;
    expect(after.id).toBe("earned-next");
    expect(after.label).not.toMatch(/\d/);
    expect(pickFor("/guide/child-incentive/", "2026-12-02")!.id).toBe("child-next");
  });

  it("자동차세 연납은 12~1월에만", () => {
    const page = "/guide/vehicle-tax/";
    expect(pickFor(page, "2026-12-15")!.id).toBe("car-prepay");
    expect(pickFor(page, "2027-01-20")!.id).toBe("car-prepay");
    expect(pickFor(page, "2027-02-10")).toBeNull();
    expect(pickFor(page, "2027-07-01")).toBeNull();
  });
});

describe("붙는 글 고르기", () => {
  it("겹치면 우선순위가 높은 하나만", () => {
    // 월세 중개수수료 글: 월세 세액공제(60) 와 전월세 대출(50) 둘 다 맞지만 앞의 것
    const page = "/guide/monthly-rent-brokerage-fee/";
    const c = candidatesFor(page);
    expect(c.length).toBeGreaterThan(1);
    expect(pickFor(page, "2026-11-30")!.id).toBe("rent-credit");
    // 연말정산 공제 글: 월세(60) > 연말정산(50)
    expect(pickFor("/guide/year-end-income-deduction/", "2026-11-30")!.id).toBe("rent-credit");
    for (let i = 1; i < c.length; i++) expect(c[i - 1].priority).toBeGreaterThanOrEqual(c[i].priority);
  });

  it("목적지가 이 글 자신이면 뺀다", () => {
    expect(candidatesFor("/guide/year-end-calculator/")).toEqual([]);
    expect(candidatesFor("/guide/earned-incentive-amount/")).toEqual([]);
    expect(candidatesFor("/guide/tax-refund-lookup/")).toEqual([]);
  });

  it("목록에 없는 글·도구·채팅·나라판에는 뜨지 않는다", () => {
    for (const p of ["/guide/loan-calculator/", "/tools/housing-loan-finder/", "/jeonse-chat/", "/admin/", "/en-us/earned-income-credit/", "/"]) {
      expect(candidatesFor(p), p).toEqual([]);
    }
  });

  it("한 글에서 같은 주제 항목끼리만 겹친다 — 주제가 다른 항목이 한 글에 붙지 않는다", () => {
    const byPage = new Map<string, string[]>();
    for (const i of STICKY_CTA) for (const p of i.pages) byPage.set(p, [...(byPage.get(p) ?? []), i.id]);
    const allowed = new Set([
      "/guide/monthly-rent-brokerage-fee/",
      "/guide/year-end-income-deduction/",
      "/guide/earned-incentive/",
      "/guide/child-incentive/",
    ]);
    for (const [p, ids] of byPage) if (ids.length > 1) expect(allowed.has(p), `${p}: ${ids}`).toBe(true);
  });
});
