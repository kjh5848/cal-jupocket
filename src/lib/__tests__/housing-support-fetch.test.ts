import { describe, it, expect } from "vitest";
import { SIDO, SIGUNGU } from "../../data/sigungu";
// 수집 스크립트의 순수 함수들(scripts/ 는 타입이 없다)
// @ts-ignore
import { buildCodeMap, classify, clean, clip, codeKey, dateOf, deadlineOf, makeContext, mapOrg, mapOrgName, safeUrl, telOf, toEntry } from "../../../scripts/housing-support-core.mjs";
import sample from "./housing-support-sample.json";

// 정부24 공공서비스(혜택) API 실제 응답에서 뽑은 표본(긴 글은 잘랐다). 인증키·개인정보 없음
type Raw = Record<string, string>;
const raw = sample as Raw[];
const by = (name: string, org?: string): Raw => {
  const x = raw.find((r) => r.서비스명.includes(name) && (!org || r.소관기관명 === org));
  if (!x) throw new Error(`표본에 없음: ${name}`);
  return x;
};
const ctx = makeContext(SIDO, SIGUNGU);

describe("주거 관련 고르기", () => {
  it("전세·월세·이사비·대출이자·임대주택 지원은 고른다", () => {
    for (const n of ["청년월세 지원", "버팀목전세자금대출", "저소득 가구 이사비 지원", "저소득장애인 이사비 지원", "신혼부부 전세자금 대출이자 지원", "귀농인 이사비용 지원", "청년 신혼부부 주거자금 대출이자 지원", "영구임대주택 임대보증금 지원", "서울시 청년 월세 지원", "제주 청년 이사비 지원"]) {
      expect(classify(by(n)).ok, n).toBe(true);
    }
  });
  it("사업장 임대·집수리·여러 혜택 나열·딴 목적은 뺀다", () => {
    const out: [string, string][] = [
      ["수산장비 임대", "x-none"],
      ["장애인 창업점포 지원사업", "x-biz"],
      ["농업인 경영부담 완화를 위한 농기계 임대료 감면", "x-none"],
      ["노원구 저소득층 소규모 집수리 지원", "x-none"],
      ["저소득 위기가정 지원", "x-multi"],
      ["생활터 금연환경조성", "x-other"],
      ["영구임대주택 난방비 등 지원", "x-other"],
    ];
    for (const [n, why] of out) {
      const c = classify(by(n));
      expect(c.ok, n).toBe(false);
      expect(c.rule, n).toBe(why);
    }
    for (const n of ["청년 문화예술패스", "예비부부 및 신혼부부 무료 건강검진", "임산부 및 예비·신혼부부 검사 지원"]) expect(classify(by(n)).ok, n).toBe(false);
  });
  it("이름에 디딤돌이 들어간 통장·카드는 주거 대출이 아니다", () => {
    expect(classify(by("청년 사회진입 활동비 지원")).ok).toBe(false);
    expect(classify(by("영암군 청년 희망 디딤돌 통장")).ok).toBe(false);
  });
  it("교육청 소관은 뺀다", () => {
    expect(classify({ ...by("청년월세 지원"), 소관기관유형: "교육청" })).toEqual({ ok: false, rule: "x-edu" });
  });
  it("지원내용에만 낱말이 있는 것은 고르지 않는다", () => {
    expect(classify({ 서비스명: "상담 지원", 서비스목적요약: "상담 제공", 지원내용: "전세자금 대출 안내", 소관기관유형: "시군구" }).ok).toBe(false);
  });
});

describe("지역 붙이기", () => {
  const codeMap = buildCodeMap(raw, ctx);
  it("시군구 한 곳", () => {
    expect(mapOrgName("서울특별시 종로구", ctx)).toEqual({ scope: "시군구", sido: "서울", codes: ["11110"] });
    expect(mapOrgName("경상북도 봉화군", ctx)).toEqual({ scope: "시군구", sido: "경북", codes: ["47920"] });
  });
  it("구가 있는 시의 시 단위 제도는 그 시의 모든 구", () => {
    expect(mapOrgName("경기도 수원시", ctx)?.codes).toEqual(["41111", "41113", "41115", "41117"]);
    expect(mapOrgName("경기도 부천시", ctx)?.codes).toHaveLength(3);
    expect(mapOrgName("경기도 화성시", ctx)?.codes).toHaveLength(4);
  });
  it("같은 이름이어도 시도로 가른다 - 경기 광주시와 광주 동구", () => {
    expect(mapOrgName("경기도 광주시", ctx)?.codes).toEqual(["41610"]);
    expect(mapOrgName("전남광주통합특별시 동구", ctx)?.codes).toEqual(["12210"]);
    expect(mapOrgName("전남광주통합특별시 목포시", ctx)?.codes).toEqual(["12110"]);
  });
  it("2026-07 개편 전 이름은 새 구역으로 옮긴다", () => {
    expect(mapOrgName("광주광역시 북구", ctx)).toEqual({ scope: "시군구", sido: "전남광주", codes: ["12300"] });
    expect(mapOrgName("전라남도 여수시", ctx)?.codes).toEqual(["12130"]);
    expect(mapOrgName("광주광역시", ctx)).toEqual({ scope: "시도", sido: "전남광주" });
    expect(mapOrgName("인천광역시 중구", ctx)?.codes).toEqual(["28125", "28155"]);
    expect(mapOrgName("인천광역시 서구", ctx)?.codes).toEqual(["28275", "28290"]);
  });
  it("광역시도는 시도 전체, 중앙·공공기관은 전국, 모르는 이름은 null", () => {
    expect(mapOrg(by("버팀목전세자금대출"), ctx, codeMap)).toEqual({ scope: "전국" });
    expect(mapOrgName("서울특별시", ctx)).toEqual({ scope: "시도", sido: "서울" });
    expect(mapOrgName("없는시 어딘가", ctx)).toBeNull();
    expect(mapOrgName("서울특별시 없는구", ctx)).toBeNull();
  });
  it("지방공기업은 기관코드를 같은 자료의 시군구·시도 코드와 맞춘다", () => {
    expect(codeKey("3180000")).toBe(3180000);
    expect(codeKey("4211000")).toBe(4210000);
    expect(codeKey("abc")).toBeNull();
    const dev = by("영구임대주택 임대보증금 지원");
    expect(dev.소관기관유형).toBe("지방공기업");
    const r = mapOrg(dev, ctx, codeMap);
    expect(r?.scope).toBe("시도");
    expect(r?.sido).toBe("대구");
  });
});

describe("글 정리", () => {
  it("줄바꿈·기호를 걷어 한 줄로 만든다", () => {
    expect(clean("○ 가나\r\n - 다라\n\n  ※ 마바")).toBe("가나 다라 마바");
    expect(clean("과/02-1||과/02-2")).toContain("·");
    expect(clean(undefined)).toBe("");
  });
  it("길면 낱말 끝에서 잘라 말줄임을 붙이고, 앞의 항목 이름표는 뗀다", () => {
    const t = clip("지원내용 : " + "가나다 ".repeat(60), 40);
    expect(t.length).toBeLessThanOrEqual(41);
    expect(t.endsWith("…")).toBe(true);
    expect(t.startsWith("지원내용")).toBe(false);
    expect(clip("짧은 글", 40)).toBe("짧은 글");
  });
  it("날짜·전화·기한", () => {
    expect(dateOf("20261023111017")).toBe("2026-10-23");
    expect(dateOf("x")).toBe("");
    expect(telOf("주택정책과/051-888-3531||다른과/051-1")).toBe("주택정책과 051-888-3531");
    expect(telOf("")).toBe("");
    expect(deadlineOf({ 신청기한유형: "상시신청", 신청기한: "상시신청" })).toBe("상시 신청");
    expect(deadlineOf({ 신청기한유형: "기간설정", 신청기한: "2026.10.01~2026.10.31" })).toBe("2026.10.01~2026.10.31");
    expect(deadlineOf({ 신청기한유형: "접수기관별상이", 신청기한: "접수기관 별 상이" })).toBe("접수기관마다 달라요");
  });
  it("정부24 계열 주소만 받는다", () => {
    expect(safeUrl("https://plus.gov.kr/portal/benefitV2?svcId=1")).toContain("plus.gov.kr");
    expect(safeUrl("https://www.gov.kr/portal/rcvfvrSvc/dtlEx/1")).not.toBeNull();
    expect(safeUrl("http://plus.gov.kr/x")).toBeNull();
    expect(safeUrl("https://evil.example.com/gov.kr")).toBeNull();
    expect(safeUrl("https://gov.kr.evil.com/x")).toBeNull();
    expect(safeUrl("javascript:alert(1)")).toBeNull();
  });
});

describe("산출 항목", () => {
  it("원문 한 건을 항목으로 옮긴다", () => {
    const it = by("저소득장애인 이사비 지원");
    const e = toEntry(it, mapOrg(it, ctx, buildCodeMap(raw, ctx)));
    expect(e).toMatchObject({ id: it.서비스ID, name: it.서비스명, org: "경기도 수원시", scope: "시군구", sgg: ["41111", "41113", "41115", "41117"], url: it.상세조회URL });
    expect(e!.what.length).toBeLessThanOrEqual(111);
    expect(e!.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(JSON.stringify(e)).not.toMatch(/serviceKey/i);
  });
  it("주소가 이상하면 버린다", () => {
    expect(toEntry({ ...by("청년월세 지원"), 상세조회URL: "http://x.example.com" }, { scope: "전국" })).toBeNull();
  });
});
