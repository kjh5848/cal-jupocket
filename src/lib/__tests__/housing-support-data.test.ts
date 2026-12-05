import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { SIDO, sigunguByCode } from "../../data/sigungu";
import { isGovUrl } from "../housing-support";

// 산출 파일(public/data/housing-support/) 모양 검사 - scripts/fetch-housing-support.mjs 가 만든 것
const DIR = path.resolve(__dirname, "../../../public/data/housing-support");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));

describe("산출 파일", () => {
  const index = read("index.json");
  it("index.json - 날짜·출처·건수", () => {
    expect(index.fetchedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(index.source).toContain("정부24");
    expect(index.total).toBeGreaterThan(100);
    const sum = index.nation + Object.values(index.sido as Record<string, { count: number }>).reduce((n, s) => n + s.count, 0);
    expect(sum).toBe(index.total);
  });
  it("시도 코드는 sigungu.ts 의 16곳이고 파일이 하나씩 있다", () => {
    expect(Object.keys(index.sido).sort()).toEqual(SIDO.map((s) => s.code).sort());
    for (const s of SIDO) expect(fs.existsSync(path.join(DIR, `${s.code}.json`)), s.code).toBe(true);
    expect(fs.existsSync(path.join(DIR, "nation.json"))).toBe(true);
  });
  it("항목 필수 필드·gov.kr 주소·범위·중복 없음", () => {
    const ids = new Set<string>();
    for (const f of [...SIDO.map((s) => `${s.code}.json`), "nation.json"]) {
      const file = read(f);
      expect(file.fetchedAt).toBe(index.fetchedAt);
      const sidoName = SIDO.find((s) => `${s.code}.json` === f)?.name;
      for (const e of file.items) {
        for (const k of ["id", "name", "org", "scope", "who", "what", "deadline", "how", "tel", "url", "updated"]) expect(typeof e[k], `${f} ${e.id} ${k}`).toBe("string");
        expect(e.id && e.name && e.org).toBeTruthy();
        expect(isGovUrl(e.url), e.url).toBe(true);
        expect(e.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(e.what.length).toBeLessThanOrEqual(112);
        expect(ids.has(e.id), `중복 ${e.id}`).toBe(false);
        ids.add(e.id);
        if (f === "nation.json") expect(e.scope).toBe("전국");
        else {
          expect(["시도", "시군구"]).toContain(e.scope);
          if (e.scope === "시군구") {
            expect(e.sgg.length).toBeGreaterThan(0);
            for (const c of e.sgg) expect(sigunguByCode(c)?.sido, `${e.id} ${c}`).toBe(sidoName);
          }
        }
      }
    }
  });
  it("인증키·키 이름이 없다", () => {
    const all = fs.readdirSync(DIR).map((f) => fs.readFileSync(path.join(DIR, f), "utf8")).join("\n");
    expect(all).not.toMatch(/serviceKey|DATA_GO_KR/i);
    try {
      const env = fs.readFileSync(path.resolve(__dirname, "../../../.env"), "utf8").match(/^DATA_GO_KR_KEY=(.+)$/m);
      if (env) {
        const key = env[1].trim();
        expect(all.includes(key)).toBe(false);
        expect(all.includes(decodeURIComponent(key))).toBe(false);
      }
    } catch {
      /* .env 가 없으면(CI 등) 위 이름 검사만 */
    }
  });
});
