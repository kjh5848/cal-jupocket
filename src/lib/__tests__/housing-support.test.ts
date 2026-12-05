import { describe, it, expect } from "vitest";
import { NATION_URL, SHOW_FIRST, SUPPORT_NOTES, countLine, isGovUrl, kindsOf, parseSupportFile, pickNation, pickSupport, supportSourceLine, supportUrl, type SupportItem } from "../housing-support";

const it_ = (o: Partial<SupportItem> & { id: string; name: string }): SupportItem => ({
  org: "서울특별시 강남구", scope: "시군구", sgg: ["11680"], who: "", what: "", deadline: "", how: "", tel: "", url: `https://plus.gov.kr/x?svcId=${o.id}`, updated: "2026-11-01", ...o,
});

describe("종류 가르기", () => {
  it("표지가 없으면 어느 종류에서나 보인다", () => {
    expect(kindsOf({ name: "저소득 가구 이사비 지원", what: "이사비 지원" })).toEqual([]);
    expect(kindsOf({ name: "청년 월세 지원", what: "월 20만원" })).toEqual(["wolse"]);
    expect(kindsOf({ name: "전세자금 대출이자 지원", what: "" })).toEqual(["jeonse"]);
    expect(kindsOf({ name: "신혼부부 주택구입 대출이자", what: "" })).toEqual(["buy"]);
    expect(kindsOf({ name: "전월세 보증금 대출이자", what: "" }).sort()).toEqual(["jeonse", "wolse"]);
  });
});

describe("pickSupport", () => {
  const items: SupportItem[] = [
    it_({ id: "1", name: "강남 청년월세", updated: "2026-10-01" }),
    it_({ id: "2", name: "강남 이사비 지원", updated: "2026-11-20" }),
    it_({ id: "3", name: "강남 주택구입 이자", updated: "2026-11-25" }),
    it_({ id: "4", name: "서초 전세 이자", sgg: ["11650"], updated: "2026-11-30" }),
    it_({ id: "5", name: "서울 전세 이자", scope: "시도", sgg: undefined, org: "서울특별시", updated: "2026-09-01" }),
    it_({ id: "6", name: "서울 월세 지원", scope: "시도", sgg: undefined, org: "서울특별시", updated: "2026-11-10" }),
    it_({ id: "7", name: "전국 청년월세", scope: "전국", sgg: undefined, org: "국토교통부", updated: "2026-11-30" }),
  ];
  it("시군구 → 시도 순, 각각 수정일 최신순. 다른 구와 전국은 빠진다", () => {
    const p = pickSupport(items, { sgg: "11680", kind: "wolse" });
    expect(p.local.map((x) => x.id)).toEqual(["2", "1"]);
    expect(p.sido.map((x) => x.id)).toEqual(["6"]);
  });
  it("종류에 안 맞는 것은 빠진다(구입에서는 전세·월세 제도가 안 보인다)", () => {
    const p = pickSupport(items, { sgg: "11680", kind: "buy" });
    expect(p.local.map((x) => x.id)).toEqual(["3", "2"]);
    expect(p.sido).toEqual([]);
  });
  it("시군구를 묻지 않으면(구입) 시도 단위만", () => {
    const p = pickSupport(items, { kind: "jeonse" });
    expect(p.local).toEqual([]);
    expect(p.sido.map((x) => x.id)).toEqual(["5"]);
  });
  it("구가 있는 시의 시 단위 제도는 그 시의 모든 구에서 보인다", () => {
    const city = it_({ id: "9", name: "수원 이사비", sgg: ["41111", "41113", "41115", "41117"] });
    for (const c of ["41111", "41117"]) expect(pickSupport([city], { sgg: c, kind: "jeonse" }).local).toHaveLength(1);
    expect(pickSupport([city], { sgg: "41150", kind: "jeonse" }).local).toHaveLength(0);
  });
  it("같은 서비스ID·같은 기관의 같은 이름은 하나로, 최대 개수를 지킨다", () => {
    const dup = [it_({ id: "1", name: "A 이사비" }), it_({ id: "1", name: "A 이사비" }), it_({ id: "2", name: "A  이사비" }), it_({ id: "3", name: "B 이사비" })];
    expect(pickSupport(dup, { sgg: "11680", kind: "jeonse" }).local.map((x) => x.id)).toEqual(["1", "3"]);
    const many = Array.from({ length: 50 }, (_, i) => it_({ id: `m${i}`, name: `이사비 ${i}` }));
    expect(pickSupport(many, { sgg: "11680", kind: "jeonse", limit: 7 }).local).toHaveLength(7);
    expect(pickSupport(many, { sgg: "11680", kind: "jeonse" }).local).toHaveLength(30);
  });
  it("입력을 바꾸지 않는다", () => {
    const copy = JSON.stringify(items);
    pickSupport(items, { sgg: "11680", kind: "wolse" });
    expect(JSON.stringify(items)).toBe(copy);
  });
  it("전국 제도", () => {
    expect(pickNation(items, { kind: "wolse" }).map((x) => x.id)).toEqual(["7"]);
    expect(pickNation(items, { kind: "buy" })).toEqual([]);
  });
});

describe("파일 검사", () => {
  const good = { fetchedAt: "2026-12-05", source: "x", items: [it_({ id: "1", name: "A" }), { ...it_({ id: "2", name: "B" }), url: "https://evil.example.com/x" }, { id: "3" }, it_({ id: "4", name: "C", scope: "시군구", sgg: [] })] };
  it("모양이 틀린 항목은 버린다", () => {
    const f = parseSupportFile(good)!;
    expect(f.items.map((x) => x.id)).toEqual(["1"]);
    expect(f.fetchedAt).toBe("2026-12-05");
  });
  it("파일이 이상하면 null", () => {
    expect(parseSupportFile(null)).toBeNull();
    expect(parseSupportFile({ items: [] })).toBeNull();
    expect(parseSupportFile({ fetchedAt: "어제", items: [] })).toBeNull();
    expect(parseSupportFile("x")).toBeNull();
  });
  it("gov.kr 계열만", () => {
    expect(isGovUrl("https://plus.gov.kr/a")).toBe(true);
    expect(isGovUrl("http://plus.gov.kr/a")).toBe(false);
    expect(isGovUrl("https://gov.kr.example.com/")).toBe(false);
    expect(isGovUrl(5)).toBe(false);
  });
});

describe("문구", () => {
  it("건수 줄", () => {
    expect(countLine({ localName: "강남구", nLocal: 3, sidoName: "서울", nSido: 5 })).toBe("강남구 지원 3건 · 서울 지원 5건 · 전국 지원은 접어 둠");
    expect(countLine({ nLocal: 0, sidoName: "서울", nSido: 5 })).toBe("서울 지원 5건 · 전국 지원은 접어 둠");
  });
  it("주소·고정 문구", () => {
    expect(supportUrl("11")).toBe("/data/housing-support/11.json");
    expect(NATION_URL).toBe("/data/housing-support/nation.json");
    expect(SHOW_FIRST).toBe(5);
    expect(supportSourceLine("2026-12-05")).toContain("정부24 보조금24");
    expect(SUPPORT_NOTES.changes).toContain("정부24 원문에서 확인하세요");
    expect(SUPPORT_NOTES.notJudged).toBe("JU포켓이 자격을 판단한 목록이 아니에요.");
    // 자격을 단정하는 말을 쓰지 않는다
    expect(Object.values(SUPPORT_NOTES).join(" ")).not.toMatch(/받을 수 있/);
  });
});
