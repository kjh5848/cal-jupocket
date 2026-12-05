/**
 * GET /api/rent-stats?sgg=<시군구 5자리>&kind=jeonse|wolse — "이 지역 최근 전월세 실거래"(2026-12-05~).
 *
 * 국토교통부 실거래가 API(아파트 전월세·연립다세대 전월세)를 워커가 대신 불러 집계만 돌려준다. 인증키(DATA_GO_KR_KEY)는 워커 비밀값에만 있고
 * 브라우저·응답·로그에 나가지 않는다. 사이트는 정적이라 키를 둘 곳이 없다.
 *
 * 주는 것: 주택 종류(아파트·연립다세대) × 전용면적 구간(40㎡ 이하·40~60·60~85·85 초과)별 건수·중간값·사분위·최솟값·최댓값(만원).
 *   구간 건수가 10건 미만이면 값은 내지 않고 건수만 낸다(소수 거래로 개별 거래가 짐작되지 않게).
 * 주지 않는 것: 건물명·지번·도로명·층·동 이름. 원자료에서 면적·보증금·월세 세 숫자만 읽고 나머지는 버린다 — 캐시에도 그 세 숫자뿐이다.
 *
 * 기간: 요청한 날(한국 시간)의 지난 3개월 + 이번 달. 신고는 계약 뒤 30일까지 늦게 들어오므로 이번 달(과 지난달)은 건수가 적을 수 있다.
 * 호출 수: 종류 2 × 월 4 = 8번이 보통이고(numOfRows=10000 으로 한 번에 다 받는다), 캐시에 있으면 0번.
 *   워커 한 요청의 하위 요청 상한(무료 50)을 넘지 않게 캐시 조회·저장까지 세어 45에서 멈춘다. 모자라면 받은 달은 캐시에 남기고
 *   202(reason "warming")로 답한다 — 다시 부르면 남은 달만 이어 받는다.
 * 캐시: Cache API(caches.default). 키는 (종류·시군구·월)로 만든 가짜 주소라 인증키가 들어가지 않는다. 지난달 이전 7일, 이번 달 1일.
 * 남용 막기: 같은 IP 하루 60번(날짜를 섞은 해시로만 센다), 새로 받아야 하는 요청은 서버 전체 하루 400번.
 */
import { sigunguByCode } from "../../../src/data/sigungu";
import { bump, hashIp } from "./chat";

export type RentKind = "jeonse" | "wolse";
export type HouseType = "apt" | "villa";

/** 원자료에서 남기는 것 — 전용면적(㎡), 보증금(만원), 월세(만원). 이것밖에 없다 */
export type Row = [area: number, deposit: number, rent: number];

export const PER_IP_DAY = 60;
export const UPSTREAM_REQUESTS_PER_DAY = 400;
export const MIN_N = 10;
/** 한 번에 달라고 하는 줄 수 — API 는 1,000,000 까지 받아 주고(2026-12-05 확인) 큰 구도 한 달 2,000건 안팎이다. 모자라면 다음 쪽을 받는다 */
export const ROWS_PER_PAGE = 10_000;
const MAX_PAGES = 4;
/** 워커 한 요청의 하위 요청 상한(무료 50)에서 여유를 둔다. 캐시 조회·저장도 센다 */
export const SUBREQUEST_BUDGET = 45;
const FETCH_TIMEOUT_MS = 15_000;
const TTL_PAST = 7 * 86_400;
const TTL_CURRENT = 86_400;

const SERVICE: Record<HouseType, string> = {
  apt: "https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent",
  villa: "https://apis.data.go.kr/1613000/RTMSDataSvcRHRent/getRTMSDataSvcRHRent",
};
export const SOURCE = "국토교통부 실거래가 공개 자료(전월세, 신고 기준)";

export const BANDS = [
  { id: "u40", label: "40㎡ 이하", test: (a: number) => a <= 40 },
  { id: "u60", label: "40㎡ 초과 60㎡ 이하", test: (a: number) => a > 40 && a <= 60 },
  { id: "u85", label: "60㎡ 초과 85㎡ 이하", test: (a: number) => a > 60 && a <= 85 },
  { id: "o85", label: "85㎡ 초과", test: (a: number) => a > 85 },
] as const;

// ---------- 날짜 ----------

/** 한국 날짜(UTC+9) 'YYYY-MM-DD' */
export function kstDate(now: Date): string {
  return new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
}

/** 오늘부터 이번 달 + 앞 3개월, 오래된 달부터. ["2026-09","2026-10","2026-11","2026-12"] */
export function monthsFor(today: string): string[] {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const out: string[] = [];
  for (let back = 3; back >= 0; back--) {
    const t = y * 12 + (m - 1) - back;
    out.push(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`);
  }
  return out;
}

// ---------- 원자료 읽기 ----------

export class UpstreamError extends Error {}

/** 에러 글에서 인증키를 지운다. 키 원문·디코드한 값·주소 속 serviceKey= 값 모두 */
export function scrub(text: string, key?: string): string {
  let t = text.replace(/serviceKey=[^&\s"'<>]+/gi, "serviceKey=***");
  if (key) {
    for (const k of new Set([key, safeDecode(key)])) if (k) t = t.split(k).join("***");
  }
  return t;
}
function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

const tag = (s: string, name: string): string | undefined => {
  const open = `<${name}>`;
  const i = s.indexOf(open);
  if (i < 0) return undefined;
  const j = s.indexOf(`</${name}>`, i + open.length);
  return j < 0 ? undefined : s.slice(i + open.length, j);
};
const num = (v: string | undefined): number | null => {
  if (v === undefined) return null;
  const t = v.replace(/[,\s]/g, "");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};

/** 응답 한 쪽을 읽는다. 오류 응답이면 UpstreamError(글에 키가 들어가지 않는다) */
export function parsePage(xml: string): { rows: Row[]; total: number } {
  if (xml.includes("<cmmMsgHeader>")) {
    const msg = tag(xml, "returnAuthMsg") ?? tag(xml, "errMsg") ?? "오류";
    throw new UpstreamError(`data.go.kr 오류: ${msg.slice(0, 80)}`);
  }
  const code = tag(xml, "resultCode");
  if (code === undefined) throw new UpstreamError("data.go.kr 응답을 읽을 수 없어요");
  if (code !== "000" && code !== "00") throw new UpstreamError(`data.go.kr 오류 ${code.slice(0, 10)}: ${(tag(xml, "resultMsg") ?? "").slice(0, 80)}`);
  const total = num(tag(xml, "totalCount")) ?? 0;
  const rows: Row[] = [];
  let at = 0;
  for (;;) {
    const i = xml.indexOf("<item>", at);
    if (i < 0) break;
    const j = xml.indexOf("</item>", i);
    if (j < 0) break;
    const item = xml.slice(i + 6, j);
    at = j + 7;
    const area = num(tag(item, "excluUseAr"));
    const deposit = num(tag(item, "deposit"));
    const rent = num(tag(item, "monthlyRent"));
    // 면적·보증금·월세가 숫자가 아닌 줄은 쓰지 않는다(월세 칸이 비었다고 전세로 세지 않는다)
    if (area === null || deposit === null || rent === null || area <= 0 || deposit <= 0) continue;
    rows.push([Math.round(area * 100) / 100, Math.round(deposit), Math.round(rent)]);
  }
  return { rows, total };
}

// ---------- 집계 ----------

/** 선형 보간 분위수(엑셀 QUARTILE.INC 와 같다). 정렬된 배열, p 는 0~1. 만원 정수로 반올림 */
export function quantile(sorted: number[], p: number): number {
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return Math.round(sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo));
}

export interface BandStat {
  band: string;
  label: string;
  n: number;
  median?: number;
  q1?: number;
  q3?: number;
  min?: number;
  max?: number;
  rentMedian?: number;
  rentQ1?: number;
  rentQ3?: number;
}

const asc = (a: number, b: number) => a - b;

/** 한 종류(전세 또는 월세)의 거래를 면적 구간별로 집계한다 */
export function aggregate(rows: Row[], kind: RentKind): { total: number; bands: BandStat[] } {
  const mine = rows.filter((r) => (kind === "jeonse" ? r[2] === 0 : r[2] > 0));
  const bands = BANDS.map((b) => {
    const inBand = mine.filter((r) => b.test(r[0]));
    const st: BandStat = { band: b.id, label: b.label, n: inBand.length };
    if (inBand.length < MIN_N) return st;
    const dep = inBand.map((r) => r[1]).sort(asc);
    st.median = quantile(dep, 0.5);
    st.q1 = quantile(dep, 0.25);
    st.q3 = quantile(dep, 0.75);
    st.min = dep[0];
    st.max = dep[dep.length - 1];
    if (kind === "wolse") {
      const rent = inBand.map((r) => r[2]).sort(asc);
      st.rentMedian = quantile(rent, 0.5);
      st.rentQ1 = quantile(rent, 0.25);
      st.rentQ3 = quantile(rent, 0.75);
    }
    return st;
  });
  return { total: mine.length, bands };
}

// ---------- 받기 + 캐시 ----------

export interface CacheLike {
  get(url: string): Promise<string | null>;
  put(url: string, body: string, ttl: number): Promise<void>;
}

export interface Deps {
  key: string;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  cache: CacheLike;
  now: () => Date;
  /** 한 쪽에 달라고 하는 줄 수(시험에서 줄여 쓴다). 기본 ROWS_PER_PAGE */
  pageSize?: number;
  /** 하위 요청 예산(시험에서 줄여 쓴다). 기본 SUBREQUEST_BUDGET */
  budget?: number;
}

/** Cache API 를 CacheLike 로 감싼다. 주소는 가짜(rent-stats.cache.internal)라 키가 들어가지 않는다 */
export function workerCache(): CacheLike {
  return {
    async get(url) {
      const r = await caches.default.match(new Request(url));
      return r ? await r.text() : null;
    },
    async put(url, body, ttl) {
      await caches.default.put(new Request(url), new Response(body, { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ttl}` } }));
    },
  };
}

export const cacheUrl = (type: HouseType, sgg: string, ym: string) => `https://rent-stats.cache.internal/v1/${type}/${sgg}/${ym}`;

class Budget {
  used = 0;
  constructor(private readonly max: number) {}
  take(n = 1): boolean {
    if (this.used + n > this.max) return false;
    this.used += n;
    return true;
  }
}

export interface UnitResult {
  rows: Row[];
  fromCache: boolean;
  /** 예산이 모자라 못 받았다 */
  skipped?: boolean;
  /** 받았지만 쪽이 끝까지 안 와서 일부다(캐시에 넣지 않는다) */
  partial?: boolean;
}

async function loadUnit(type: HouseType, sgg: string, ym: string, current: boolean, deps: Deps, budget: Budget): Promise<UnitResult> {
  const url = cacheUrl(type, sgg, ym);
  if (!budget.take()) return { rows: [], fromCache: false, skipped: true };
  const hit = await deps.cache.get(url);
  if (hit) {
    try {
      const j = JSON.parse(hit) as { v?: number; rows?: Row[] };
      if (j.v === 1 && Array.isArray(j.rows)) return { rows: j.rows, fromCache: true };
    } catch {
      /* 깨진 캐시는 다시 받는다 */
    }
  }
  const rows: Row[] = [];
  let partial = false;
  let seen = 0;
  const size = deps.pageSize ?? ROWS_PER_PAGE;
  for (let page = 1; page <= MAX_PAGES; page++) {
    // 첫 쪽에는 캐시에 넣는 몫까지 미리 잡는다 — 받은 달은 꼭 캐시에 남아야 다음 요청이 이어 받는다
    if (!budget.take(page === 1 ? 2 : 1)) return { rows: [], fromCache: false, skipped: true };
    const q = `${SERVICE[type]}?serviceKey=${deps.key}&LAWD_CD=${sgg}&DEAL_YMD=${ym.replace("-", "")}&pageNo=${page}&numOfRows=${size}`;
    let text: string;
    try {
      const res = await deps.fetch(q, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!res.ok) throw new UpstreamError(`data.go.kr HTTP ${res.status}`);
      text = await res.text();
    } catch (e) {
      throw e instanceof UpstreamError ? e : new UpstreamError(`data.go.kr 호출 실패: ${scrub(String(e instanceof Error ? e.message : e), deps.key).slice(0, 120)}`);
    }
    const p = parsePage(text);
    rows.push(...p.rows);
    // 지금까지 받은 줄이 totalCount 에 닿았거나 빈 쪽이면 끝, 아니면 다음 쪽을 받는다
    const pageItems = (text.match(/<item>/g) ?? []).length;
    seen += pageItems;
    if (seen >= p.total || pageItems === 0) break;
    if (page === MAX_PAGES) partial = true;
  }
  if (!partial) {
    await deps.cache.put(url, JSON.stringify({ v: 1, rows }), current ? TTL_CURRENT : TTL_PAST).catch(() => {});
  }
  return { rows, fromCache: false, partial };
}

export interface RentStats {
  ok: true;
  sgg: string;
  name: string;
  kind: RentKind;
  months: string[];
  asOf: string;
  source: string;
  types: Record<HouseType, { total: number; byMonth: Record<string, number>; bands: BandStat[] }>;
}

export type ComputeResult = { status: 200; body: RentStats } | { status: 202; body: { ok: false; reason: "warming"; done: number; of: number } };

/** 집계 본체 — 캐시에 있는 달은 그대로 쓰고 없는 달만 받는다. 한 요청 예산 안에서 못 끝내면 202 */
export async function computeRentStats(sgg: string, kind: RentKind, deps: Deps): Promise<ComputeResult> {
  const today = kstDate(deps.now());
  const months = monthsFor(today);
  const budget = new Budget(deps.budget ?? SUBREQUEST_BUDGET);
  const types: HouseType[] = ["apt", "villa"];
  const jobs = types.flatMap((t) => months.map((m, i) => ({ t, m, current: i === months.length - 1 })));
  // 달 단위로 차례로 받는다(예산을 아끼고 data.go.kr 에 한꺼번에 몰리지 않게 둘씩)
  const results: UnitResult[] = [];
  for (let i = 0; i < jobs.length; i += 2) {
    const part = await Promise.all(jobs.slice(i, i + 2).map((j) => loadUnit(j.t, sgg, j.m, j.current, deps, budget)));
    results.push(...part);
  }
  const done = results.filter((r) => !r.skipped && !r.partial).length;
  if (results.some((r) => r.skipped || r.partial)) return { status: 202, body: { ok: false, reason: "warming", done, of: jobs.length } };

  const out = {} as RentStats["types"];
  for (const t of types) {
    const idx = jobs.map((j, i) => (j.t === t ? i : -1)).filter((i) => i >= 0);
    const rows = idx.flatMap((i) => results[i].rows);
    const agg = aggregate(rows, kind);
    const byMonth: Record<string, number> = {};
    for (const i of idx) byMonth[jobs[i].m] = aggregate(results[i].rows, kind).total;
    out[t] = { total: agg.total, byMonth, bands: agg.bands };
  }
  return { status: 200, body: { ok: true, sgg, name: sigunguByCode(sgg)?.name ?? sgg, kind, months, asOf: today, source: SOURCE, types: out } };
}

// ---------- 요청 처리 ----------

export interface RentEnv {
  DB: D1Database;
  DATA_GO_KR_KEY?: string;
}

export type HandlerResult = { status: number; body: Record<string, unknown> };

/** GET /api/rent-stats 한 건. 순서: 입력 검사(400) → 키 설정(503) → IP 한도(429) → 집계 */
export async function handleRentStats(
  url: URL,
  env: RentEnv,
  opts: { ip: string; deps?: Partial<Deps> },
): Promise<HandlerResult> {
  const sgg = url.searchParams.get("sgg") ?? "";
  const kind = url.searchParams.get("kind") ?? "";
  if (!/^\d{5}$/.test(sgg) || !sigunguByCode(sgg) || (kind !== "jeonse" && kind !== "wolse")) return { status: 400, body: { ok: false, reason: "bad_request" } };
  const key = env.DATA_GO_KR_KEY;
  if (!key) return { status: 503, body: { ok: false, reason: "not_configured" } };

  const now = opts.deps?.now ?? (() => new Date());
  const day = kstDate(now());
  const ipKey = await hashIp(opts.ip, day);
  if ((await bump(env as never, `rs:${ipKey}`, day)) > PER_IP_DAY) return { status: 429, body: { ok: false, reason: "rate" } };

  const cache = opts.deps?.cache ?? workerCache();
  // 새로 받아야 하는 요청이 하루에 너무 많으면 막는다(캐시에 다 있으면 세지 않는다)
  const guarded: CacheLike = {
    get: (u) => cache.get(u),
    put: (u, b, t) => cache.put(u, b, t),
  };
  const baseFetch = opts.deps?.fetch ?? ((u: string, init?: RequestInit) => fetch(u, init));
  let upstreamBlocked = false;
  // 첫 하위 요청 때 한 번만 세고, 동시에 나가는 요청도 그 결과를 같이 기다린다
  let cap: Promise<number> | null = null;
  const deps: Deps = {
    key,
    cache: guarded,
    now,
    pageSize: opts.deps?.pageSize,
    budget: opts.deps?.budget,
    fetch: async (u, init) => {
      cap ??= bump(env as never, "rs-up", day);
      if ((await cap) > UPSTREAM_REQUESTS_PER_DAY) {
        upstreamBlocked = true;
        throw new UpstreamError("upstream daily cap");
      }
      return baseFetch(u, init);
    },
  };
  try {
    const r = await computeRentStats(sgg, kind, deps);
    return { status: r.status, body: r.body };
  } catch (e) {
    if (upstreamBlocked) return { status: 429, body: { ok: false, reason: "rate" } };
    console.log("rent-stats upstream", scrub(String(e instanceof Error ? e.message : e), key).slice(0, 200));
    return { status: 502, body: { ok: false, reason: "upstream" } };
  }
}
