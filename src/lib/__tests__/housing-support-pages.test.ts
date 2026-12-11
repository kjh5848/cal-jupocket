import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { SIDO, sigunguByCode } from "../../data/sigungu";
import { parseSupportFile, type SupportItem } from "../housing-support";
import {
  SIDO_SLUGS, slugOf, codeOfSlug, sidoPath, isMoveRelated, kindTags, groupSupport, countGroups,
  factsOf, titleWords, sidoTitle, sidoDescription, INDEX_TITLE, indexDescription,
} from "../housing-support-pages";

const DIR = path.resolve(__dirname, "../../../public/data/housing-support");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
const index = read("index.json") as { fetchedAt: string; total: number; nation: number; sido: Record<string, { name: string; count: number }> };
const file = (code: string) => parseSupportFile(read(`${code}.json`))!;

const mk = (o: Partial<SupportItem> & { id: string }): SupportItem => ({
  name: "테스트 지원", org: "경기도 수원시", scope: "시군구", sgg: ["41111"], who: "", what: "", deadline: "", how: "", tel: "",
  url: "https://www.gov.kr/x", updated: "2026-01-01", ...o,
});

describe("시도 주소 조각 표", () => {
  it("자료의 시도 코드와 sigungu.ts 의 시도 모두에 주소 조각이 있다", () => {
    for (const c of Object.keys(index.sido)) expect(SIDO_SLUGS[c], c).toBeTruthy();
    for (const s of SIDO) expect(SIDO_SLUGS[s.code], s.name).toBeTruthy();
    expect(Object.keys(SIDO_SLUGS).sort()).toEqual(Object.keys(index.sido).sort());
  });
  it("영문 소문자·하이픈이고 서로 겹치지 않으며 되짚을 수 있다", () => {
    const slugs = Object.values(SIDO_SLUGS);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z]+(-[a-z]+)*$/);
    for (const c of Object.keys(SIDO_SLUGS)) expect(codeOfSlug(slugOf(c))).toBe(c);
    expect(sidoPath("41")).toBe("/support/housing/gyeonggi/");
    expect(sidoPath("12")).toBe("/support/housing/jeonnam-gwangju/");
  });
  it("모르는 코드는 조용히 넘기지 않고 던진다", () => {
    expect(() => slugOf("99")).toThrow(/99/);
    expect(codeOfSlug("nowhere")).toBeUndefined();
  });
});

describe("거르기 표지", () => {
  it("이사·전입 — 이름에 이사비·중개보수·전입이 든 것만", () => {
    expect(isMoveRelated({ name: "청년 이사비 지원" })).toBe(true);
    expect(isMoveRelated({ name: "청년부동산 중개보수 지원" })).toBe(true);
    expect(isMoveRelated({ name: "전입 축하금" })).toBe(true);
    expect(isMoveRelated({ name: "청년 월세 지원" })).toBe(false);
  });
  it("종류 표지가 없으면 모든 종류에서 보인다", () => {
    expect(kindTags({ name: "청년 월세 지원", what: "" })).toEqual(["wolse"]);
    expect(kindTags({ name: "이사비 지원", what: "" })).toEqual(["jeonse", "wolse", "buy"]);
  });
});

describe("묶기", () => {
  it("모든 시도 파일에서 항목 수가 자료와 같고 한 건도 빠지거나 늘지 않는다", () => {
    for (const [code, s] of Object.entries(index.sido)) {
      const items = file(code).items;
      expect(items.length, `${code} 자료 건수`).toBe(s.count);
      const g = groupSupport(items, s.name);
      expect(countGroups(g), code).toBe(items.length);
      const ids = [...g.sido, ...g.areas.flatMap((a) => a.items)].map((i) => i.id).sort();
      expect(ids, code).toEqual(items.map((i) => i.id).sort());
      const areaIds = g.areas.map((a) => a.id);
      expect(new Set(areaIds).size, `${code} 묶음 id 중복`).toBe(areaIds.length);
      for (const a of g.areas) for (const c of a.codes) expect(sigunguByCode(c)?.sido, `${code} ${c}`).toBe(s.name);
    }
  });
  it("묶음 안은 수정일 최근순이다", () => {
    for (const code of Object.keys(index.sido)) {
      const g = groupSupport(file(code).items, index.sido[code].name);
      for (const list of [g.sido, ...g.areas.map((a) => a.items)]) {
        for (let i = 1; i < list.length; i++) expect(list[i - 1].updated >= list[i].updated).toBe(true);
      }
    }
  });
  it("시군구 지원은 시군구 묶음으로, 시도 지원은 시·도 전체로 간다", () => {
    const g = groupSupport(
      [mk({ id: "a", scope: "시도", sgg: undefined }), mk({ id: "b", sgg: ["41111"] }), mk({ id: "c", sgg: ["41113"], updated: "2026-02-01" })],
      "경기",
    );
    expect(g.sido.map((i) => i.id)).toEqual(["a"]);
    expect(g.areas.map((a) => [a.id, a.items.map((i) => i.id)])).toEqual([["sgg-41111", ["b"]], ["sgg-41113", ["c"]]]);
  });
  it("구가 여럿인 시 단위 지원은 한 묶음에 한 번만 싣는다", () => {
    const g = groupSupport(
      [mk({ id: "x", sgg: ["41111", "41113"], org: "경기도 수원시" }), mk({ id: "y", sgg: ["41113", "41111"], org: "경기도 수원시", updated: "2026-03-01" })],
      "경기",
    );
    expect(g.areas).toHaveLength(1);
    expect(g.areas[0].id).toBe("city-41111");
    expect(g.areas[0].label).toBe("수원시 전체");
    expect(g.areas[0].items.map((i) => i.id)).toEqual(["y", "x"]);
    expect(countGroups(g)).toBe(2);
  });
});

describe("제목·설명", () => {
  const facts = Object.entries(index.sido).map(([code, s]) => ({ code, name: s.name, f: factsOf(file(code).items) }));
  it("16개 제목이 서로 다르고 시도 이름·건수가 자료와 같다", () => {
    const titles = facts.map(({ name, f }) => sidoTitle(name, f));
    expect(new Set(titles).size).toBe(titles.length);
    for (const { name, code, f } of facts) {
      const t = sidoTitle(name, f);
      expect(t.startsWith(`${name} 주거 지원 찾기 — `)).toBe(true);
      expect(t).toContain(`${index.sido[code].count}건`);
      expect(t.endsWith("신청 기한과 신청처")).toBe(true);
    }
  });
  it("제목의 낱말은 그 지역 지원 이름에 실제로 있는 것만이다", () => {
    for (const { code, f } of facts) {
      const names = file(code).items.map((i) => i.name).join("\n");
      const w = titleWords(f);
      if (w.includes("이사비")) expect(names).toContain("이사비");
      else expect(names).not.toContain("이사비");
      if (w.includes("전입")) expect(names).toContain("전입");
      else expect(names).not.toContain("전입");
      if (w.includes("중개보수")) expect(names).toContain("중개보수");
      else expect(names).not.toContain("중개보수");
      const hasWolse = file(code).items.some((i) => T_WOLSE_NAME.test(i.name));
      expect(w.some((x) => x.includes("월세")), code).toBe(hasWolse);
    }
  });
  it("전월세 지원은 월세 지원으로 세지 않는다 — 제목이 '월세'라고 하지 않는다", () => {
    expect(T_WOLSE_NAME.test("청년 월세 지원")).toBe(true);
    expect(T_WOLSE_NAME.test("청년 주택 임차보증금(전월세) 대출이자 지원")).toBe(false);
    expect(sidoTitle("대구", factsOf([{ name: "청년 주택 임차보증금(전월세) 대출이자 지원" }, { name: "이사비 지원" }]))).toBe("대구 주거 지원 찾기 — 이사비 지원 2건, 신청 기한과 신청처");
  });
  it("해당 낱말이 하나도 없으면 '주거 지원'으로 쓴다", () => {
    expect(sidoTitle("세종", factsOf([{ name: "전세 이자 지원" }]))).toBe("세종 주거 지원 찾기 — 주거 지원 1건, 신청 기한과 신청처");
    expect(sidoTitle("경기", factsOf([{ name: "청년 월세 지원" }, { name: "이사비 지원" }]))).toBe("경기 주거 지원 찾기 — 청년 월세·이사비 지원 2건, 신청 기한과 신청처");
    expect(sidoTitle("경기", factsOf([{ name: "월세 지원" }]))).toContain("월세 지원 1건");
    expect(sidoTitle("경기", factsOf([{ name: "월세 지원" }]))).not.toContain("청년");
  });
  it("설명은 160자 이하이고 서로 다르며 혜택을 약속하는 말이 없다", () => {
    const ds = facts.map(({ name, f }) => sidoDescription(name, f, index.fetchedAt));
    expect(new Set(ds).size).toBe(ds.length);
    for (const d of ds) {
      expect(d.length).toBeLessThanOrEqual(160);
      expect(d).not.toMatch(/최대|받는 법|받을 수|지급 확정|무조건/);
    }
    const idx = indexDescription(index.total, index.nation, index.fetchedAt);
    expect(idx.length).toBeLessThanOrEqual(160);
    expect(idx).toContain(String(index.total - index.nation));
    expect(INDEX_TITLE).not.toMatch(/최대|받는 법/);
  });
  it("첫 쪽 제목의 낱말(월세·이사비·전입·중개보수)은 자료 어딘가에 있다", () => {
    const all = facts.flatMap(({ code }) => file(code).items.map((i) => i.name)).join("\n");
    for (const w of ["월세", "이사비", "전입", "중개보수"]) expect(all, w).toContain(w);
  });
});

import { matchesKind, showSection, isAreaHash, T_WOLSE_NAME } from "../housing-support-pages";

describe("화면 거르기 규칙", () => {
  it("종류 — 월세는 월세 표지·이사전입은 data-move", () => {
    expect(matchesKind("all", "wolse", "0")).toBe(true);
    expect(matchesKind("wolse", "wolse", "0")).toBe(true);
    expect(matchesKind("wolse", "jeonse", "0")).toBe(false);
    expect(matchesKind("buy", "jeonse wolse buy", "1")).toBe(true);
    expect(matchesKind("move", "wolse", "1")).toBe(true);
    expect(matchesKind("move", "jeonse wolse buy", "0")).toBe(false);
  });
  it("지역 — 시군구를 고르면 그 묶음과 시·도 전체, 같은 코드에 걸치는 시 단위 묶음도 함께", () => {
    const sido = { id: "sido", codes: [] };
    const gu = { id: "sgg-41117", codes: ["41117"] };
    const city = { id: "city-41111", codes: ["41111", "41113", "41115", "41117"] };
    const other = { id: "sgg-41480", codes: ["41480"] };
    expect([sido, gu, city, other].map((s) => showSection("", [], s))).toEqual([true, true, true, true]);
    expect([sido, gu, city, other].map((s) => showSection("sido", [], s))).toEqual([true, false, false, false]);
    // 구 하나를 고르면: 그 구 + 그 구가 속한 시 단위 지원 + 시·도 전체, 다른 시군구는 숨김
    expect([sido, gu, city, other].map((s) => showSection("sgg-41117", ["41117"], s))).toEqual([true, true, true, false]);
    // 시 단위 묶음을 고르면 그 안의 구 묶음도 함께
    expect([sido, gu, city, other].map((s) => showSection("city-41111", city.codes, s))).toEqual([true, true, true, false]);
  });
  it("주소 조각이 묶음 id 모양인지", () => {
    expect(isAreaHash("#sgg-41117")).toBe(true);
    expect(isAreaHash("city-41111")).toBe(true);
    expect(isAreaHash("#sido")).toBe(true);
    expect(isAreaHash("#footer")).toBe(false);
  });
});
