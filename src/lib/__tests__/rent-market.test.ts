import { describe, it, expect } from "vitest";
import { parseStats, compareSide, compareLine, comparable, pickBand, periodText, dateText, endpoint, failKind, FAIL_TEXT, NOTES, openLabel, hasValues, isEmpty, totalText, byMonthText, type RentStatsResponse } from "../rent-market";

const band = (band: string, label: string, n: number, v?: { median: number }) => ({ band, label, n, ...(v ? { median: v.median, q1: v.median - 500, q3: v.median + 500, min: v.median - 900, max: v.median + 900 } : {}) });
const ok = (): RentStatsResponse => ({
  ok: true,
  sgg: "11680",
  name: "강남구",
  kind: "jeonse",
  months: ["2026-09", "2026-10", "2026-11", "2026-12"],
  asOf: "2026-12-05",
  source: "국토교통부 실거래가 공개 자료(전월세, 신고 기준)",
  types: {
    apt: { total: 120, byMonth: { "2026-09": 30, "2026-10": 40, "2026-11": 40, "2026-12": 10 }, bands: [band("u40", "40㎡ 이하", 4), band("u60", "40㎡ 초과 60㎡ 이하", 30, { median: 70000 }), band("u85", "60㎡ 초과 85㎡ 이하", 60, { median: 100000 }), band("o85", "85㎡ 초과", 26, { median: 150000 })] },
    villa: { total: 5, byMonth: { "2026-09": 5 }, bands: [band("u40", "40㎡ 이하", 5), band("u60", "40㎡ 초과 60㎡ 이하", 0), band("u85", "60㎡ 초과 85㎡ 이하", 0), band("o85", "85㎡ 초과", 0)] },
  },
});

describe("응답 검사", () => {
  it("약속한 모양이면 받는다", () => {
    expect(parseStats(ok())).not.toBeNull();
  });
  it("모양이 틀리면 null — 서버가 오류 응답을 줬거나 엉뚱한 글을 줬을 때", () => {
    expect(parseStats(null)).toBeNull();
    expect(parseStats("x")).toBeNull();
    expect(parseStats({ ok: false, reason: "upstream" })).toBeNull();
    expect(parseStats({ ...ok(), kind: "buy" })).toBeNull();
    expect(parseStats({ ...ok(), months: [] })).toBeNull();
    expect(parseStats({ ...ok(), months: ["9월"] })).toBeNull();
    expect(parseStats({ ...ok(), asOf: "어제" })).toBeNull();
    const bad = ok();
    (bad.types.apt.bands[1] as { median: unknown }).median = "7억";
    expect(parseStats(bad)).toBeNull();
    const noVilla = ok() as unknown as { types: Record<string, unknown> };
    delete noVilla.types.villa;
    expect(parseStats(noVilla)).toBeNull();
  });
  it("값이 하나라도 있는지, 거래가 아예 없는지", () => {
    expect(hasValues(ok())).toBe(true);
    const few = ok();
    few.types.apt.bands = few.types.apt.bands.map((b) => ({ band: b.band, label: b.label, n: b.n }));
    expect(hasValues(few)).toBe(false);
    expect(isEmpty(ok())).toBe(false);
    const none = ok();
    none.types.apt.total = 0;
    none.types.villa.total = 0;
    expect(isEmpty(none)).toBe(true);
  });
});

describe("보증금 비교 한 줄", () => {
  it("중간값의 ±5% 안이면 비슷, 넘으면 높아요·낮아요", () => {
    expect(compareSide(100, 100)).toBe("similar");
    expect(compareSide(105, 100)).toBe("similar");
    expect(compareSide(95, 100)).toBe("similar");
    expect(compareSide(106, 100)).toBe("higher");
    expect(compareSide(94, 100)).toBe("lower");
  });
  it("사실만 말한다 — 판단·권유·시세 단정이 없다", () => {
    const lines = [compareLine(80000, 100000), compareLine(120000, 100000), compareLine(101000, 100000)];
    expect(lines[0]).toBe("넣으신 보증금 8억원은 이 구간 중간값 10억원보다 낮아요.");
    expect(lines[1]).toBe("넣으신 보증금 12억원은 이 구간 중간값 10억원보다 높아요.");
    expect(lines[2]).toBe("넣으신 보증금 10억 1,000만원은 이 구간 중간값 10억원과 비슷해요.");
    for (const t of lines) expect(t).not.toMatch(/시세|비싸|싸요|추천|좋|나쁘|적정|해야|하세요|사세요|피하/);
  });
  it("고를 수 있는 구간은 값을 내는 구간뿐이다", () => {
    const c = comparable(ok());
    expect(c.map((x) => x.value)).toEqual(["apt|u60", "apt|u85", "apt|o85"]);
    expect(c[0].label).toBe("아파트 · 40㎡ 초과 60㎡ 이하");
    expect(pickBand(ok(), "apt|u85")?.stat.median).toBe(100000);
    expect(pickBand(ok(), "villa|u40")).toBeNull(); // 10건 미만 — 값이 없다
    expect(pickBand(ok(), "x|u85")).toBeNull();
    expect(pickBand(ok(), "")).toBeNull();
  });
});

describe("표기", () => {
  it("기간·기준일·건수", () => {
    expect(periodText(["2026-09", "2026-12"])).toBe("2026년 9월 ~ 12월");
    expect(periodText(["2026-11", "2027-02"])).toBe("2026년 11월 ~ 2027년 2월");
    expect(dateText("2026-12-05")).toBe("2026년 12월 5일");
    expect(totalText(ok(), "apt")).toBe("아파트 전세 120건");
    expect(byMonthText(ok(), "apt")).toBe("9월 30건 · 10월 40건 · 11월 40건 · 12월 10건");
    expect(openLabel("강남구", "jeonse")).toBe("강남구 최근 전세 실거래 보기");
    expect(openLabel("해운대구", "wolse")).toBe("해운대구 최근 월세 실거래 보기");
  });
  it("문구는 시세를 단정하지 않고 이모지가 없다", () => {
    const all = [...Object.values(FAIL_TEXT), ...Object.values(NOTES)].join(" ");
    expect(all).not.toMatch(/[\u{1F300}-\u{1FAFF}☀-➿]/u);
    expect(NOTES.fact).toContain("시세");
    expect(NOTES.fact).toContain("아니에요");
    expect(NOTES.late).toContain("신고가 늦게 올라와");
    expect(NOTES.privacy).toContain("시군구 코드와 전세·월세 구분뿐");
  });
});

describe("워커 주소·실패 분류", () => {
  it("보내는 값은 시군구와 kind 뿐이다", () => {
    const u = endpoint("https://api.jupocket.com", "11680", "jeonse");
    expect(u).toBe("https://api.jupocket.com/api/rent-stats?sgg=11680&kind=jeonse");
    expect(new URL(u).searchParams.size).toBe(2);
  });
  it("주소 덮어쓰기는 개발용 주소에서, 로컬 주소로만 된다", () => {
    expect(endpoint("https://api.jupocket.com", "11680", "wolse", "http://localhost:8787", "localhost")).toContain("http://localhost:8787/api/rent-stats");
    expect(endpoint("https://api.jupocket.com", "11680", "wolse", "http://localhost:8787", "jupocket.com")).toContain("https://api.jupocket.com/");
    expect(endpoint("https://api.jupocket.com", "11680", "wolse", "https://evil.example", "localhost")).toContain("https://api.jupocket.com/");
    expect(endpoint("https://api.jupocket.com", "11680", "wolse", "http://localhost.evil.com:80", "localhost")).toContain("https://api.jupocket.com/");
  });
  it("상태 코드 → 안내", () => {
    expect(failKind(503)).toBe("unset");
    expect(failKind(429)).toBe("rate");
    expect(failKind(202)).toBe("warming");
    for (const s of [400, 404, 500, 502]) expect(failKind(s)).toBe("error");
  });
});
