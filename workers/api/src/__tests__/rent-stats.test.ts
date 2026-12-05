import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  aggregate, quantile, parsePage, monthsFor, kstDate, scrub, computeRentStats, handleRentStats, cacheUrl, MIN_N, PER_IP_DAY, type CacheLike, type Deps, type Row,
} from "../rent-stats";

const dir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const APT = readFileSync(join(dir, "rent-apt-sample.xml"), "utf8");
const VILLA = readFileSync(join(dir, "rent-villa-sample.xml"), "utf8");
const KEY = "TESTKEY%2Babc%3D%3D";

const memCache = (): CacheLike & { store: Map<string, { body: string; ttl: number }> } => {
  const store = new Map<string, { body: string; ttl: number }>();
  return { store, get: async (u) => store.get(u)?.body ?? null, put: async (u, body, ttl) => void store.set(u, { body, ttl }) };
};
const xmlOf = (items: string[], total = items.length) =>
  `<?xml version="1.0"?><response><header><resultCode>000</resultCode><resultMsg>OK</resultMsg></header><body><items>${items.join("")}</items><totalCount>${total}</totalCount></body></response>`;
const item = (area: number, dep: string, rent: number) => `<item><excluUseAr>${area}</excluUseAr><deposit>${dep}</deposit><monthlyRent>${rent}</monthlyRent></item>`;
const NOW = new Date("2026-12-05T03:00:00Z"); // 한국 12월 5일 낮

function deps(over: Partial<Deps> & { respond?: (url: string) => string }): { d: Deps; calls: string[]; cache: ReturnType<typeof memCache> } {
  const calls: string[] = [];
  const cache = memCache();
  const { respond, ...rest } = over;
  const d: Deps = {
    key: KEY,
    cache,
    now: () => NOW,
    fetch: async (url) => {
      calls.push(url);
      const body = respond ? respond(url) : url.includes("RHRent") ? VILLA : APT;
      return new Response(body, { status: 200 });
    },
    ...rest,
  };
  return { d, calls, cache };
}

describe("기간", () => {
  it("이번 달과 앞 3개월을 오래된 달부터", () => {
    expect(monthsFor("2026-12-05")).toEqual(["2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(monthsFor("2027-01-31")).toEqual(["2026-10", "2026-11", "2026-12", "2027-01"]);
    expect(monthsFor("2026-03-01")).toEqual(["2025-12", "2026-01", "2026-02", "2026-03"]);
  });
  it("한국 날짜 기준 — UTC 15시가 넘으면 다음 날", () => {
    expect(kstDate(new Date("2026-11-30T14:59:00Z"))).toBe("2026-11-30");
    expect(kstDate(new Date("2026-11-30T15:00:00Z"))).toBe("2026-12-01");
  });
});

describe("원자료 읽기", () => {
  it("아파트 조각: 쉼표 든 보증금·소수 면적을 읽고 건수가 맞다", () => {
    const { rows, total } = parsePage(APT);
    expect(total).toBe(44);
    expect(rows).toHaveLength(44);
    expect(rows.every((r) => r[0] > 0 && r[1] > 0 && r[2] >= 0)).toBe(true);
    expect(rows.some((r) => r[1] >= 10_000)).toBe(true); // 1억 이상
  });
  it("연립다세대 조각도 같은 모양으로 읽는다", () => {
    const { rows, total } = parsePage(VILLA);
    expect(total).toBe(30);
    expect(rows).toHaveLength(30);
  });
  it("전세(월세 0)와 월세(0 초과)를 가른다", () => {
    const { rows } = parsePage(APT);
    const j = aggregate(rows, "jeonse").total;
    const w = aggregate(rows, "wolse").total;
    expect(j).toBe(rows.filter((r) => r[2] === 0).length);
    expect(j + w).toBe(rows.length);
    expect(j).toBeGreaterThan(0);
    expect(w).toBeGreaterThan(0);
  });
  it("숫자가 아닌 줄은 쓰지 않는다 — 월세 칸이 비었다고 전세로 세지 않는다", () => {
    const x = xmlOf([
      item(59, "30,000", 0),
      `<item><excluUseAr>59</excluUseAr><deposit>30,000</deposit><monthlyRent> </monthlyRent></item>`,
      `<item><excluUseAr></excluUseAr><deposit>1</deposit><monthlyRent>0</monthlyRent></item>`,
    ]);
    expect(parsePage(x).rows).toEqual([[59, 30000, 0]]);
  });
  it("건물명·지번·도로명·층은 읽지도 남기지도 않는다", () => {
    const x = xmlOf([`<item><aptNm>비밀아파트</aptNm><jibun>12-3</jibun><roadnm>가나다로 1</roadnm><floor>7</floor><excluUseAr>84.9</excluUseAr><deposit>50,000</deposit><monthlyRent>0</monthlyRent></item>`]);
    const { rows } = parsePage(x);
    expect(rows).toEqual([[84.9, 50000, 0]]);
    expect(JSON.stringify(rows)).not.toMatch(/비밀|가나다|12-3/);
  });
  it("오류 응답은 UpstreamError", () => {
    const auth = `<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg><returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>`;
    expect(() => parsePage(auth)).toThrow(/SERVICE_KEY_IS_NOT_REGISTERED/);
    expect(() => parsePage(`<response><header><resultCode>99</resultCode><resultMsg>LIMIT</resultMsg></header></response>`)).toThrow(/99/);
    expect(() => parsePage("<html>502</html>")).toThrow();
  });
  it("scrub: 인증키(원문·디코드·주소 속)를 지운다", () => {
    const t = scrub(`fetch failed https://x/y?serviceKey=${KEY}&a=1 and ${decodeURIComponent(KEY)} and ${KEY}`, KEY);
    expect(t).not.toContain("TESTKEY");
    expect(t).not.toContain("abc");
  });
});

describe("집계", () => {
  const rowsOf = (areas: number[], dep = (i: number) => 1000 + i * 100): Row[] => areas.map((a, i) => [a, dep(i), 0]);
  it("분위수: 선형 보간(엑셀 QUARTILE.INC)과 같다", () => {
    expect(quantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 0.5)).toBe(6);
    expect(quantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 0.25)).toBe(4); // 위치 2.5 → 3.5 → 4
    expect(quantile([10, 20, 30, 40], 0.5)).toBe(25);
    expect(quantile([10, 20, 30, 40], 0.25)).toBe(18); // 17.5 → 18
    expect(quantile([7], 0.75)).toBe(7);
  });
  it("면적 구간 경계: 40 이하·40 초과 60 이하·60 초과 85 이하·85 초과", () => {
    const a = aggregate(rowsOf([40, 40.01, 60, 60.01, 85, 85.01]), "jeonse");
    expect(a.bands.map((b) => [b.band, b.n])).toEqual([["u40", 1], ["u60", 2], ["u85", 2], ["o85", 1]]);
  });
  it("10건 미만이면 건수만 — 값이 없다", () => {
    const a = aggregate(rowsOf(Array(MIN_N - 1).fill(59)), "jeonse");
    const b = a.bands.find((x) => x.band === "u60")!;
    expect(b).toEqual({ band: "u60", label: "40㎡ 초과 60㎡ 이하", n: MIN_N - 1 });
    expect("median" in b).toBe(false);
  });
  it("10건이면 값을 낸다: 중간값·사분위·최솟값·최댓값", () => {
    const rows = rowsOf(Array(10).fill(59), (i) => (i + 1) * 1000); // 1000..10000
    const b = aggregate(rows, "jeonse").bands.find((x) => x.band === "u60")!;
    expect(b).toMatchObject({ n: 10, median: 5500, q1: 3250, q3: 7750, min: 1000, max: 10000 });
  });
  it("보증금이 정렬 안 된 채 들어와도 같다", () => {
    const rows: Row[] = [9000, 1000, 5000, 3000, 7000, 2000, 10000, 4000, 8000, 6000].map((d) => [59, d, 0]);
    expect(aggregate(rows, "jeonse").bands[1].median).toBe(5500);
  });
  it("월세: 월세>0 거래만, 보증금과 월세를 따로 집계", () => {
    const rows: Row[] = [];
    for (let i = 1; i <= 12; i++) rows.push([30, i * 100, i * 10]);
    rows.push([30, 99999, 0]); // 전세는 월세 집계에 안 들어간다
    const a = aggregate(rows, "wolse");
    expect(a.total).toBe(12);
    expect(a.bands[0]).toMatchObject({ n: 12, median: 650, rentMedian: 65, min: 100, max: 1200 });
    expect(aggregate(rows, "jeonse").bands[0].n).toBe(1);
  });
  it("전세 집계에는 월세 값이 붙지 않는다", () => {
    expect(aggregate(rowsOf(Array(12).fill(30)), "jeonse").bands[0].rentMedian).toBeUndefined();
  });
});

describe("computeRentStats — 받기·캐시·쪽 이어받기", () => {
  it("종류 2 × 월 4 = 8번 받고 응답 모양이 맞다", async () => {
    const { d, calls } = deps({});
    const r = await computeRentStats("11680", "jeonse", d);
    expect(r.status).toBe(200);
    expect(calls).toHaveLength(8);
    if (r.status !== 200) return;
    expect(r.body).toMatchObject({ ok: true, sgg: "11680", name: "강남구", kind: "jeonse", asOf: "2026-12-05", months: ["2026-09", "2026-10", "2026-11", "2026-12"] });
    expect(r.body.source).toContain("국토교통부 실거래가");
    expect(Object.keys(r.body.types)).toEqual(["apt", "villa"]);
    expect(r.body.types.apt.bands).toHaveLength(4);
    // 같은 조각을 네 달 모두 받으므로 건수는 4배
    expect(r.body.types.apt.total).toBe(aggregate(parsePage(APT).rows, "jeonse").total * 4);
    expect(Object.keys(r.body.types.apt.byMonth)).toEqual(r.body.months);
  });
  it("요청 주소에 인증키가 붙고 numOfRows=10000, 캐시 주소에는 키가 없다", async () => {
    const { d, calls, cache } = deps({});
    await computeRentStats("11680", "jeonse", d);
    expect(calls[0]).toContain(`serviceKey=${KEY}`);
    expect(calls[0]).toContain("numOfRows=10000");
    expect(calls[0]).toContain("LAWD_CD=11680");
    for (const [u, v] of cache.store) {
      expect(u).not.toContain("TESTKEY");
      expect(v.body).not.toContain("TESTKEY");
    }
    expect([...cache.store.keys()]).toContain(cacheUrl("apt", "11680", "2026-11"));
  });
  it("캐시 기간: 이번 달 1일, 지난달 이전 7일", async () => {
    const { d, cache } = deps({});
    await computeRentStats("11680", "wolse", d);
    expect(cache.store.get(cacheUrl("apt", "11680", "2026-12"))!.ttl).toBe(86_400);
    expect(cache.store.get(cacheUrl("villa", "11680", "2026-11"))!.ttl).toBe(7 * 86_400);
    expect(cache.store.get(cacheUrl("apt", "11680", "2026-09"))!.ttl).toBe(7 * 86_400);
  });
  it("캐시에 있으면 다시 받지 않는다 — 전세→월세도 같은 원자료를 쓴다", async () => {
    const { d, calls } = deps({});
    expect((await computeRentStats("11680", "jeonse", d)).status).toBe(200);
    expect(calls).toHaveLength(8);
    expect((await computeRentStats("11680", "wolse", d)).status).toBe(200);
    expect(calls).toHaveLength(8);
    expect((await computeRentStats("26350", "jeonse", d)).status).toBe(200);
    expect(calls).toHaveLength(16);
  });
  it("쪽 이어받기: totalCount 에 닿을 때까지 pageNo 를 올려 받는다", async () => {
    const all = Array.from({ length: 7 }, (_, i) => item(59, `${10_000 + i}`, 0));
    const { d, calls } = deps({
      pageSize: 3,
      respond: (url) => {
        const page = Number(/pageNo=(\d+)/.exec(url)![1]);
        return xmlOf(all.slice((page - 1) * 3, page * 3), 7);
      },
    });
    const r = await computeRentStats("11680", "jeonse", d);
    expect(r.status).toBe(200);
    if (r.status !== 200) return;
    expect(r.body.types.apt.byMonth["2026-12"]).toBe(7);
    expect(calls.filter((u) => u.includes("AptRent") && u.includes("DEAL_YMD=202612")).map((u) => /pageNo=(\d+)/.exec(u)![1])).toEqual(["1", "2", "3"]);
    expect(calls).toHaveLength(8 * 3);
  });
  it("쪽이 너무 많아 끝까지 못 받으면 202 이고 그 달은 캐시하지 않는다", async () => {
    const { d, cache } = deps({ pageSize: 2, respond: () => xmlOf([item(59, "10,000", 0), item(59, "11,000", 0)], 99) });
    const r = await computeRentStats("11680", "jeonse", d);
    expect(r.status).toBe(202);
    expect(cache.store.size).toBe(0);
  });
  it("하위 요청 예산이 모자라면 받은 달만 캐시에 남기고 202, 다시 부르면 남은 달만 이어 받는다", async () => {
    const { d, calls, cache } = deps({ budget: 10 });
    const r1 = await computeRentStats("11680", "jeonse", d);
    expect(r1.status).toBe(202);
    expect(calls.length).toBeLessThan(8);
    expect(cache.store.size).toBe(calls.length); // 받은 달은 모두 캐시에 남았다
    const r2 = await computeRentStats("11680", "jeonse", { ...d, budget: 45 });
    expect(r2.status).toBe(200);
    expect(calls).toHaveLength(8); // 같은 달을 두 번 받지 않았다
  });
  it("하위 요청은 캐시 조회·저장까지 24번, 상한 45 안이다", async () => {
    let used = 0;
    const base = deps({});
    const wrapped: Deps = {
      ...base.d,
      fetch: async (u, i) => (used++, base.d.fetch(u, i)),
      cache: { get: async (u) => (used++, base.cache.get(u)), put: async (u, b, t) => (used++, base.cache.put(u, b, t)) },
    };
    await computeRentStats("11680", "jeonse", wrapped);
    expect(used).toBe(24);
    expect(used).toBeLessThanOrEqual(45);
  });
  it("data.go.kr 오류 응답이면 던진다", async () => {
    const { d } = deps({ respond: () => `<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>x</errMsg><returnAuthMsg>LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR</returnAuthMsg></cmmMsgHeader></OpenAPI_ServiceResponse>` });
    await expect(computeRentStats("11680", "jeonse", d)).rejects.toThrow(/LIMITED/);
  });
});

function fakeEnv(key: string | undefined) {
  const counts = new Map<string, number>();
  const DB = {
    prepare: () => ({
      bind: (k: string, day: string) => ({
        first: async () => {
          const id = `${k}|${day}`;
          counts.set(id, (counts.get(id) ?? 0) + 1);
          return { n: counts.get(id)! };
        },
      }),
    }),
  };
  return { env: { DB, DATA_GO_KR_KEY: key } as never, counts };
}
const req = (q: string) => new URL(`https://api.jupocket.com/api/rent-stats?${q}`);

describe("handleRentStats — 입력 검사·키 미설정·한도·오류", () => {
  afterEach(() => vi.restoreAllMocks());

  it("목록에 없는 시군구·잘못된 종류·빠진 값은 400", async () => {
    const { env } = fakeEnv(KEY);
    // 41190(부천시)은 2026-07 구 신설로 없어진 옛 코드라 목록에 없다
    for (const q of ["sgg=99999&kind=jeonse", "sgg=abc&kind=jeonse", "sgg=11680&kind=buy", "sgg=11680", "kind=jeonse", "sgg=1168&kind=jeonse", "sgg=11680%20&kind=wolse", "sgg=41190&kind=jeonse"]) {
      const r = await handleRentStats(req(q), env, { ip: "1.1.1.1" });
      expect(r.status, q).toBe(400);
    }
  });
  it("키가 없으면 503 not_configured", async () => {
    const { env } = fakeEnv(undefined);
    const r = await handleRentStats(req("sgg=11680&kind=jeonse"), env, { ip: "1.1.1.1" });
    expect(r).toEqual({ status: 503, body: { ok: false, reason: "not_configured" } });
  });
  it("정상: 200 이고 응답에 키·개인정보가 없다", async () => {
    const { env } = fakeEnv(KEY);
    const { d } = deps({});
    const r = await handleRentStats(req("sgg=11680&kind=wolse"), env, { ip: "1.1.1.1", deps: { fetch: d.fetch, cache: d.cache, now: d.now } });
    expect(r.status).toBe(200);
    const text = JSON.stringify(r.body);
    expect(text).not.toContain("TESTKEY");
    expect(text).not.toMatch(/aptNm|mhouseNm|jibun|roadnm|floor|umdNm/);
    expect(r.body.kind).toBe("wolse");
  });
  it("data.go.kr 오류는 502 — 로그에 인증키가 없다", async () => {
    const { env } = fakeEnv(KEY);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const r = await handleRentStats(req("sgg=11680&kind=jeonse"), env, {
      ip: "2.2.2.2",
      deps: {
        cache: memCache(),
        now: () => NOW,
        fetch: async (u) => {
          throw new Error(`network down for ${u}`);
        },
      },
    });
    expect(r).toEqual({ status: 502, body: { ok: false, reason: "upstream" } });
    expect(log).toHaveBeenCalled();
    const logged = log.mock.calls.flat().join(" ");
    expect(logged).not.toContain("TESTKEY");
    expect(logged).toContain("serviceKey=***");
  });
  it("같은 IP 하루 한도를 넘으면 429", async () => {
    const { env } = fakeEnv(KEY);
    const { d } = deps({});
    const o = { ip: "3.3.3.3", deps: { fetch: d.fetch, cache: d.cache, now: d.now } };
    for (let i = 0; i < PER_IP_DAY; i++) expect((await handleRentStats(req("sgg=11680&kind=jeonse"), env, o)).status).toBe(200);
    expect((await handleRentStats(req("sgg=11680&kind=jeonse"), env, o)).status).toBe(429);
    expect((await handleRentStats(req("sgg=11680&kind=jeonse"), env, { ...o, ip: "4.4.4.4" })).status).toBe(200); // 다른 IP 는 영향이 없다
  });
  it("서버 전체 하루 상한을 넘기면 새로 받지 않고 429", async () => {
    const { env, counts } = fakeEnv(KEY);
    const { d, calls } = deps({});
    counts.set("rs-up|2026-12-05", 400);
    const r = await handleRentStats(req("sgg=11680&kind=jeonse"), env, { ip: "5.5.5.5", deps: { fetch: d.fetch, cache: d.cache, now: d.now } });
    expect(r.status).toBe(429);
    expect(calls).toHaveLength(0);
  });
});
