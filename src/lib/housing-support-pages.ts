/**
 * "내 지역 주거 지원 찾기"(/support/housing/) — 시도별 쪽의 주소·묶기·거르기 표지·제목을 만든다.
 *
 * 자료는 public/data/housing-support/ (scripts/fetch-housing-support.mjs 가 만든다). 여기서는 읽은 항목을 묶고 이름을 붙일 뿐이다.
 * 원칙: 신청 기한은 해석하지 않는다(마감·신청 가능 판정 없음). 자격도 판단하지 않는다. 자료에 없는 말은 쓰지 않는다.
 */
import { kindsOf, newest, type SupportItem, type SupportKind } from "./housing-support";
import { SIGUNGU, sigunguByCode } from "../data/sigungu";

export const SUPPORT_BASE_PATH = "/support/housing/";

/** 시도 코드 → 주소 조각(영문). 자료에 새 시도 코드가 생기면 빌드가 멈춘다(slugOf) */
export const SIDO_SLUGS: Record<string, string> = {
  "11": "seoul",
  "12": "jeonnam-gwangju",
  "26": "busan",
  "27": "daegu",
  "28": "incheon",
  "30": "daejeon",
  "31": "ulsan",
  "36": "sejong",
  "41": "gyeonggi",
  "43": "chungbuk",
  "44": "chungnam",
  "47": "gyeongbuk",
  "48": "gyeongnam",
  "50": "jeju",
  "51": "gangwon",
  "52": "jeonbuk",
};

export function slugOf(code: string): string {
  const s = SIDO_SLUGS[code];
  if (!s) throw new Error(`시도 코드 ${code} 에 주소 조각이 없습니다 — lib/housing-support-pages.ts 의 SIDO_SLUGS 에 추가하세요`);
  return s;
}

export const codeOfSlug = (slug: string): string | undefined => Object.keys(SIDO_SLUGS).find((c) => SIDO_SLUGS[c] === slug);

export const sidoPath = (code: string): string => `${SUPPORT_BASE_PATH}${slugOf(code)}/`;

// ---------- 거르기 표지 ----------

/** "이사·전입" 거르기 — 이름에 이사비·중개보수·전입이 든 것 */
const T_MOVE = /이사비|중개보수|전입/;
export const isMoveRelated = (it: Pick<SupportItem, "name">): boolean => T_MOVE.test(it.name);

/** 종류 표지. 표지가 없는 지원(kindsOf 가 빈 배열)은 어느 종류를 골라도 보이도록 모든 종류를 단다 — 대출 찾기 쪽 고르기 규칙과 같다 */
export function kindTags(it: Pick<SupportItem, "name" | "what">): SupportKind[] {
  const ks = kindsOf(it);
  return ks.length ? ks : ["jeonse", "wolse", "buy"];
}

export const KIND_FILTERS = [
  { key: "all", label: "전체" },
  { key: "wolse", label: "월세" },
  { key: "jeonse", label: "전세" },
  { key: "buy", label: "집 구입" },
  { key: "move", label: "이사·전입" },
] as const;

// ---------- 묶기 ----------

export interface SupportArea {
  /** 쪽 안 주소(#) — 시군구 하나면 sgg-<코드>, 시 단위 제도(구가 여럿)면 city-<첫 구 코드> */
  id: string;
  /** 제목에 쓰는 이름 */
  label: string;
  /** 부제 — 시 단위 제도가 어느 구들에 걸리는지 */
  note?: string;
  codes: string[];
  items: SupportItem[];
}

export interface SupportGroups {
  /** 시·도 단위 지원("시·도 전체" 묶음) */
  sido: SupportItem[];
  /** 시군구 묶음 — 시군구 코드(자료 순서) 기준 */
  areas: SupportArea[];
}

/** sigungu.ts 의 목록 순서 = 화면 순서 */
const SGG_ORDER = new Map(SIGUNGU.map((g, i) => [g.code, i]));
const sggPos = (code: string): number => SGG_ORDER.get(code) ?? Number.MAX_SAFE_INTEGER;

/**
 * 한 시도 파일의 항목을 "시·도 전체"와 지역 묶음으로 나눈다. 항목은 하나도 빼거나 늘리지 않는다(건수가 자료와 같다).
 *  - 시군구가 하나인 지원: 그 시군구 묶음.
 *  - 시군구가 여럿인 지원(구가 있는 시의 시 단위 제도): 그 시의 구들을 한 묶음으로 — 같은 지원을 구마다 되풀이해 싣지 않는다.
 *  묶음 안·시·도 묶음 안 정렬은 수정일 최근순(대출 찾기와 같은 규칙).
 */
export function groupSupport(items: SupportItem[], sidoName: string): SupportGroups {
  const sido = items.filter((it) => it.scope === "시도").sort(newest);
  const byKey = new Map<string, SupportArea>();
  for (const it of items) {
    if (it.scope !== "시군구") continue;
    const codes = [...(it.sgg ?? [])].sort((a, b) => sggPos(a) - sggPos(b));
    const key = codes.join(",");
    let area = byKey.get(key);
    if (!area) {
      const one = codes.length === 1;
      area = one
        ? { id: `sgg-${codes[0]}`, label: sigunguByCode(codes[0])?.name ?? codes[0], codes, items: [] }
        : { id: `city-${codes[0]}`, label: cityLabel(it, codes, sidoName), note: `${codes.map((c) => sigunguByCode(c)?.name ?? c).join("·")} 모두에 걸치는 지원`, codes, items: [] };
      byKey.set(key, area);
    }
    area.items.push(it);
  }
  const areas = [...byKey.values()].sort((a, b) => sggPos(a.codes[0]) - sggPos(b.codes[0]) || a.codes.length - b.codes.length);
  for (const a of areas) a.items.sort(newest);
  return { sido, areas };
}

/** 시 단위 묶음 이름 — 소관기관명(예: "경기도 수원시")에서 시도 이름을 뗀 나머지, 없으면 구 이름들의 공통 앞부분 */
function cityLabel(it: SupportItem, codes: string[], sidoName: string): string {
  const rest = it.org.split(/\s+/).slice(1).join(" ");
  if (rest) return `${rest} 전체`;
  const names = codes.map((c) => sigunguByCode(c)?.name ?? c);
  return `${names[0].split(" ")[0] || sidoName} 전체`;
}

export const countGroups = (g: SupportGroups): number => g.sido.length + g.areas.reduce((n, a) => n + a.items.length, 0);

// ---------- 제목·설명 ----------

export interface SidoFacts {
  total: number;
  wolse: number;
  youthWolse: number;
  move: number;
  jeon: number;
  brokerage: number;
}

/** 이름의 "월세" — "전월세"(전세·월세를 함께 부르는 말)는 월세 지원으로 세지 않는다 */
export const T_WOLSE_NAME = /(?<!전)월세/;

/** 이름에 든 말로 센다(이름에 없으면 세지 않는다 — 내용을 짐작해 채우지 않는다) */
export function factsOf(items: Pick<SupportItem, "name">[]): SidoFacts {
  const has = (re: RegExp) => items.filter((i) => re.test(i.name)).length;
  return {
    total: items.length,
    wolse: has(T_WOLSE_NAME),
    youthWolse: items.filter((i) => T_WOLSE_NAME.test(i.name) && /청년/.test(i.name)).length,
    move: has(/이사비/),
    jeon: has(/전입/),
    brokerage: has(/중개보수/),
  };
}

/** 제목에 넣는 낱말 — 그 지역 지원 이름에 실제로 있는 것만 */
export function titleWords(f: SidoFacts): string[] {
  const out: string[] = [];
  if (f.wolse) out.push(f.youthWolse ? "청년 월세" : "월세");
  if (f.move) out.push("이사비");
  if (f.jeon) out.push("전입");
  if (f.brokerage) out.push("중개보수");
  return out;
}

export function sidoTitle(name: string, f: SidoFacts): string {
  const w = titleWords(f);
  const what = w.length ? `${w.join("·")} 지원 ${f.total}건` : `주거 지원 ${f.total}건`;
  return `${name} 주거 지원 찾기 — ${what}, 신청 기한과 신청처`;
}

export function sidoDescription(name: string, f: SidoFacts, fetchedAt: string): string {
  const w = titleWords(f);
  const lead = w.length ? `${name}의 ${w.join("·")} 등 주거 지원 ${f.total}건` : `${name}의 주거 지원 ${f.total}건`;
  return `${lead}을 시·도와 시군구별로 모았어요. 신청 기한·신청 방법·전화는 정부24 원문 그대로이고, 자격은 판단하지 않아요. 출처: 정부24 보조금24, ${fetchedAt} 기준.`;
}

export const INDEX_TITLE = "내 지역 주거 지원 찾기 — 시·도별 월세·이사비·전입·중개보수 지원과 신청 기한";
export function indexDescription(total: number, nation: number, fetchedAt: string): string {
  return `지역을 고르면 그 지역의 주거 지원 ${total - nation}건과 전국 공통 ${nation}건을 신청 기한·신청처와 함께 보여 줘요. 출처: 정부24 보조금24, ${fetchedAt} 기준. 자격은 판단하지 않아요.`;
}

// ---------- 화면 거르기(보이기/숨기기) ----------

export type KindFilterKey = (typeof KIND_FILTERS)[number]["key"];

/** 카드의 data-kinds("wolse jeonse")·data-move("1"/"0") 가 고른 종류에 맞는지 */
export function matchesKind(kind: string, dataKinds: string, dataMove: string): boolean {
  if (kind === "all") return true;
  if (kind === "move") return dataMove === "1";
  return dataKinds.split(/\s+/).includes(kind);
}

/**
 * 고른 지역(area, 묶음 id)에서 이 묶음(sec)을 보여 줄지.
 *  - 지역을 안 골랐으면(빈 값) 전부, 시·도 전체 묶음은 시군구를 골라도 늘 함께.
 *  - "시·도 전체"를 골랐으면 그것만.
 *  - 시군구(또는 시 단위 묶음)를 골랐으면 그 묶음과, 같은 시군구 코드에 걸치는 다른 묶음(예: 구 하나를 골랐을 때 그 구가 속한 시 단위 지원)까지.
 */
export function showSection(area: string, areaCodes: string[], sec: { id: string; codes: string[] }): boolean {
  if (!area) return true;
  if (sec.id === "sido" || sec.id === area) return true;
  if (area === "sido") return false;
  return sec.codes.some((c) => areaCodes.includes(c));
}

/** 주소의 #조각이 이 쪽의 묶음 id 모양인가(sido · sgg-코드5자리 · city-코드5자리) */
export const isAreaHash = (h: string): boolean => /^(sido|sgg-\d{5}|city-\d{5})$/.test(h.replace(/^#/, ""));
