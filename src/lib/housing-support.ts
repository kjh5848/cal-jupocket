/**
 * "우리 지역 추가 지원" — 정부24(보조금24) 자료에서 주거 관련만 골라 시도별로 나눈 정적 파일을 읽고, 화면에 보일 항목을 고른다.
 *
 * 파일은 scripts/fetch-housing-support.mjs 가 만든다(public/data/housing-support/). 화면(scripts/guide-chat.ts)은 DOM 만 만들고,
 * 파일 검사·고르기·정렬·문구는 여기서 한다(테스트 대상).
 * 원칙: 목록과 공식 상세 링크만 보여 준다. 자격 판정은 하지 않는다 — "받을 수 있다"는 말을 쓰지 않는다.
 */

export type SupportKind = "jeonse" | "wolse" | "buy";
export type SupportScope = "전국" | "시도" | "시군구";

export interface SupportItem {
  id: string;
  name: string;
  /** 소관기관명(예: 서울특별시 종로구) */
  org: string;
  scope: SupportScope;
  /** scope 가 시군구일 때 걸리는 시군구 코드들(구가 있는 시의 시 단위 제도는 그 시의 모든 구) */
  sgg?: string[];
  who: string;
  what: string;
  deadline: string;
  how: string;
  tel: string;
  /** 정부24 상세 주소(gov.kr 계열) */
  url: string;
  /** 정부24 수정일(yyyy-mm-dd) */
  updated: string;
}

export interface SupportFile {
  fetchedAt: string;
  source: string;
  items: SupportItem[];
}

export const SUPPORT_SOURCE = "행정안전부 대한민국 공공서비스(혜택) 정보(정부24 보조금24)";
export const SUPPORT_BASE = "/data/housing-support";

/** 파일 주소 — 시도 코드 두 자리, 전국은 "nation" */
export const supportUrl = (code: string): string => `${SUPPORT_BASE}/${code}.json`;
export const NATION_URL = `${SUPPORT_BASE}/nation.json`;

const GOV_HOST = /(^|\.)gov\.kr$/;
export function isGovUrl(u: unknown): u is string {
  if (typeof u !== "string") return false;
  try {
    const x = new URL(u);
    return x.protocol === "https:" && GOV_HOST.test(x.hostname);
  } catch {
    return false;
  }
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");

function parseItem(v: unknown): SupportItem | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const scope = o.scope;
  if (scope !== "전국" && scope !== "시도" && scope !== "시군구") return null;
  if (!str(o.id) || !str(o.name) || !isGovUrl(o.url)) return null;
  const sgg = Array.isArray(o.sgg) ? o.sgg.filter((c): c is string => typeof c === "string" && /^\d{5}$/.test(c)) : undefined;
  if (scope === "시군구" && (!sgg || !sgg.length)) return null;
  return {
    id: str(o.id),
    name: str(o.name),
    org: str(o.org),
    scope,
    ...(scope === "시군구" ? { sgg } : {}),
    who: str(o.who),
    what: str(o.what),
    deadline: str(o.deadline),
    how: str(o.how),
    tel: str(o.tel),
    url: o.url as string,
    updated: str(o.updated),
  };
}

/** 받은 JSON 이 약속한 모양인지 보고, 모양이 틀린 항목은 버린다. 파일 자체가 이상하면 null */
export function parseSupportFile(json: unknown): SupportFile | null {
  if (!json || typeof json !== "object") return null;
  const o = json as Record<string, unknown>;
  if (!Array.isArray(o.items) || !/^\d{4}-\d{2}-\d{2}$/.test(str(o.fetchedAt))) return null;
  const items = o.items.map(parseItem).filter((x): x is SupportItem => x !== null);
  return { fetchedAt: str(o.fetchedAt), source: str(o.source) || SUPPORT_SOURCE, items };
}

// ---------- 종류(전세·월세·구입)에 맞는지 ----------

const T_WOLSE = /월세|임차료|월 ?임대료|주거비|월 ?임차/;
const T_JEONSE = /전세|임차 ?보증금|보증금 ?(반환|대출|이자|지원)|임대보증금|전 ?[·,]? ?월세/;
const T_BUY = /구입|구매|매입|주택 ?자금|주택 ?마련|모기지|주택 ?융자|분양|청약|내 ?집/;

/** 이 제도가 어느 종류에 해당하는지. 아무 표지도 없으면(이사비·중개보수·임대주택 공급 등) 빈 배열 = 어느 종류에서나 보인다 */
export function kindsOf(it: Pick<SupportItem, "name" | "what">): SupportKind[] {
  const t = `${it.name} ${it.what}`;
  const out: SupportKind[] = [];
  if (T_JEONSE.test(t)) out.push("jeonse");
  if (T_WOLSE.test(t)) out.push("wolse");
  if (T_BUY.test(t)) out.push("buy");
  return out;
}

const fits = (it: SupportItem, kind: SupportKind): boolean => {
  const ks = kindsOf(it);
  return ks.length === 0 || ks.includes(kind);
};

// ---------- 고르기·정렬 ----------

export interface SupportPick {
  /** 고른 시군구에 걸리는 제도 */
  local: SupportItem[];
  /** 시도 단위 제도 */
  sido: SupportItem[];
}

const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
export const newest = (a: SupportItem, b: SupportItem) => (a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : a.id.localeCompare(b.id));

/** 같은 서비스ID, 또는 같은 기관의 같은 이름이면 하나로 */
function dedupe(items: SupportItem[]): SupportItem[] {
  const ids = new Set<string>();
  const names = new Set<string>();
  const out: SupportItem[] = [];
  for (const it of items) {
    const nk = `${norm(it.org)}|${norm(it.name)}`;
    if (ids.has(it.id) || names.has(nk)) continue;
    ids.add(it.id);
    names.add(nk);
    out.push(it);
  }
  return out;
}

/**
 * 한 시도 파일의 항목에서 보여 줄 것을 고른다.
 *   sgg: 고른 시군구 코드(구입처럼 시군구를 묻지 않으면 undefined — 이때는 시도 단위만).
 *   정렬은 시군구 → 시도 순, 그 안에서는 수정일 최신순. 각각 limit 건까지.
 */
export function pickSupport(items: SupportItem[], opts: { sgg?: string; kind: SupportKind; limit?: number }): SupportPick {
  const limit = opts.limit ?? 30;
  const ok = items.filter((it) => fits(it, opts.kind));
  const local = opts.sgg ? ok.filter((it) => it.scope === "시군구" && it.sgg!.includes(opts.sgg!)) : [];
  const sido = ok.filter((it) => it.scope === "시도");
  return { local: dedupe(local.sort(newest)).slice(0, limit), sido: dedupe(sido.sort(newest)).slice(0, limit) };
}

/** 전국 단위 제도 — 시도 파일과 따로 받는다 */
export function pickNation(items: SupportItem[], opts: { kind: SupportKind; limit?: number }): SupportItem[] {
  return dedupe(items.filter((it) => it.scope === "전국" && fits(it, opts.kind)).sort(newest)).slice(0, opts.limit ?? 30);
}

// ---------- 문구 ----------

/** "강남구 지원 3건 · 서울 지원 5건 · 전국 지원은 접어 둠". 시군구를 묻지 않았으면(구입) 시군구 칸은 없다 */
export function countLine(c: { localName?: string; nLocal: number; sidoName: string; nSido: number }): string {
  const parts: string[] = [];
  if (c.localName) parts.push(`${c.localName} 지원 ${c.nLocal}건`);
  parts.push(`${c.sidoName} 지원 ${c.nSido}건`);
  parts.push("전국 지원은 접어 둠");
  return parts.join(" · ");
}

/** 처음에 보일 건수 */
export const SHOW_FIRST = 5;

export const SUPPORT_NOTES = {
  changes: "신청 기간과 조건은 바뀔 수 있어요. 정부24 원문에서 확인하세요.",
  notJudged: "JU포켓이 자격을 판단한 목록이 아니에요.",
  linkLabel: "정부24에서 자세히 보기",
} as const;

export const supportSourceLine = (fetchedAt: string): string => `출처: ${SUPPORT_SOURCE} · 받아 온 날 ${fetchedAt}`;
