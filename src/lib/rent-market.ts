/**
 * "이 지역 최근 실거래" — 워커(workers/api/src/rent-stats.ts)가 돌려주는 집계를 읽고 글로 옮기는 순수 함수들.
 *
 * 화면(scripts/guide-chat.ts)은 DOM 만 만들고, 응답 검사·숫자 표기·비교 문장은 여기서 만든다(테스트 대상).
 * 원칙: "시세"라고 하지 않는다. 신고된 거래의 중간값과 범위만 보여 주고, 사용자가 넣은 보증금과의 비교는 사실만 한 줄로 말한다(판단·권유 없음).
 * 서버로 가는 값은 시군구 코드와 kind 뿐이다 — 보증금은 여기서 브라우저 안에서만 쓴다.
 */
import { formatManwon } from "./guide-engine";

export type MarketKind = "jeonse" | "wolse";
export type HouseType = "apt" | "villa";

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

export interface RentStatsResponse {
  ok: true;
  sgg: string;
  name: string;
  kind: MarketKind;
  months: string[];
  asOf: string;
  source: string;
  types: Record<HouseType, { total: number; byMonth: Record<string, number>; bands: BandStat[] }>;
}

export const TYPE_LABEL: Record<HouseType, string> = { apt: "아파트", villa: "연립·다세대" };
export const TYPES: HouseType[] = ["apt", "villa"];

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** 응답이 약속한 모양인지 보고, 맞으면 돌려준다(서버가 모양을 바꿨거나 엉뚱한 응답이면 null) */
export function parseStats(raw: unknown): RentStatsResponse | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.ok !== true || typeof r.sgg !== "string" || typeof r.name !== "string" || (r.kind !== "jeonse" && r.kind !== "wolse")) return null;
  if (!Array.isArray(r.months) || !r.months.length || !r.months.every((m) => typeof m === "string" && /^\d{4}-\d{2}$/.test(m))) return null;
  if (typeof r.asOf !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.asOf) || typeof r.source !== "string") return null;
  const t = r.types as Record<string, unknown> | undefined;
  if (!t || typeof t !== "object") return null;
  for (const k of TYPES) {
    const x = t[k] as { total?: unknown; byMonth?: unknown; bands?: unknown } | undefined;
    if (!x || !isNum(x.total) || !x.byMonth || typeof x.byMonth !== "object" || !Array.isArray(x.bands)) return null;
    for (const b of x.bands as Record<string, unknown>[]) {
      if (!b || typeof b.band !== "string" || typeof b.label !== "string" || !isNum(b.n)) return null;
      for (const f of ["median", "q1", "q3", "min", "max", "rentMedian", "rentQ1", "rentQ3"]) if (b[f] !== undefined && !isNum(b[f])) return null;
    }
  }
  return raw as RentStatsResponse;
}

/** 값을 내는(10건 이상) 구간이 하나라도 있나 */
export const hasValues = (r: RentStatsResponse): boolean => TYPES.some((k) => r.types[k].bands.some((b) => b.median !== undefined));

/** 거래가 하나도 없나 */
export const isEmpty = (r: RentStatsResponse): boolean => TYPES.every((k) => r.types[k].total === 0);

const kindName = (k: MarketKind) => (k === "jeonse" ? "전세" : "월세");

/** "2026년 9월 ~ 2026년 12월" 꼴. 같은 해면 뒤의 연도를 줄인다 */
export function periodText(months: string[]): string {
  const f = (m: string) => ({ y: Number(m.slice(0, 4)), mo: Number(m.slice(5, 7)) });
  const a = f(months[0]);
  const b = f(months[months.length - 1]);
  return a.y === b.y ? `${a.y}년 ${a.mo}월 ~ ${b.mo}월` : `${a.y}년 ${a.mo}월 ~ ${b.y}년 ${b.mo}월`;
}

/** "2026-12-05" → "2026년 12월 5일" */
export function dateText(d: string): string {
  return `${Number(d.slice(0, 4))}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
}

/** "5,000만원 ~ 8,000만원" */
export const rangeText = (lo: number, hi: number): string => `${formatManwon(lo)} ~ ${formatManwon(hi)}`;

/** 한 종류의 합계 건수 한 줄 — "아파트 전세 1,234건" */
export const totalText = (r: RentStatsResponse, t: HouseType): string => `${TYPE_LABEL[t]} ${kindName(r.kind)} ${r.types[t].total.toLocaleString("ko-KR")}건`;

/** 달별 건수 — "9월 557건 · 10월 657건 …" */
export function byMonthText(r: RentStatsResponse, t: HouseType): string {
  return r.months.map((m) => `${Number(m.slice(5, 7))}월 ${(r.types[t].byMonth[m] ?? 0).toLocaleString("ko-KR")}건`).join(" · ");
}

/** 보증금 비교에 고를 수 있는 "집 종류 · 면적 구간"(값을 내는 구간만) */
export function comparable(r: RentStatsResponse): { value: string; label: string; median: number }[] {
  const out: { value: string; label: string; median: number }[] = [];
  for (const t of TYPES) for (const b of r.types[t].bands) if (b.median !== undefined) out.push({ value: `${t}|${b.band}`, label: `${TYPE_LABEL[t]} · ${b.label}`, median: b.median });
  return out;
}

/** 중간값의 ±5% 안이면 비슷하다고 본다. 이 숫자는 제도 기준이 아니라 읽기 쉽게 정한 표시용 폭이다 */
export const SIMILAR = 0.05;

export type Side = "higher" | "lower" | "similar";
export function compareSide(deposit: number, median: number): Side {
  if (Math.abs(deposit - median) <= median * SIMILAR) return "similar";
  return deposit > median ? "higher" : "lower";
}

/** 사실만 말하는 한 줄 — 판단·권유 없음 */
export function compareLine(deposit: number, median: number): string {
  const side = compareSide(deposit, median);
  const word = side === "higher" ? "보다 높아요" : side === "lower" ? "보다 낮아요" : "과 비슷해요";
  return `넣으신 보증금 ${formatManwon(deposit)}은 이 구간 중간값 ${formatManwon(median)}${word}.`;
}

export function pickBand(r: RentStatsResponse, value: string): { stat: BandStat; type: HouseType } | null {
  const [t, band] = value.split("|");
  if (t !== "apt" && t !== "villa") return null;
  const stat = r.types[t].bands.find((b) => b.band === band && b.median !== undefined);
  return stat ? { stat, type: t } : null;
}

/** 워커 주소. 개발용 주소(localhost)에서만 ?rentApi=http://localhost:8787 로 바꿔 볼 수 있다 */
export function endpoint(base: string, sgg: string, kind: MarketKind, override?: string | null, host = ""): string {
  const local = host === "localhost" || host === "127.0.0.1";
  const b = local && override && /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/.test(override) ? override : base;
  return `${b}/api/rent-stats?sgg=${encodeURIComponent(sgg)}&kind=${kind}`;
}

/** 지역 이름 + 종류로 만든 버튼 글 — "강남구 최근 전세 실거래 보기" */
export const openLabel = (name: string, kind: MarketKind): string => `${name} 최근 ${kindName(kind)} 실거래 보기`;

export type FailKind = "unset" | "rate" | "warming" | "error";

/** 상태별 안내 문구 */
export const FAIL_TEXT: Record<FailKind, string> = {
  unset: "이 기능은 아직 준비 중이에요. 곧 열릴 거예요.",
  rate: "오늘은 조회를 너무 많이 했어요. 내일 다시 눌러 주세요.",
  warming: "이 지역 자료를 처음 모으는 중이에요. 30초쯤 뒤에 다시 눌러 주세요.",
  error: "실거래 자료를 지금 불러오지 못했어요. 잠시 뒤에 다시 눌러 주세요.",
};

/** 응답 상태 코드 → 실패 종류 */
export function failKind(status: number): FailKind {
  if (status === 503) return "unset";
  if (status === 429) return "rate";
  if (status === 202) return "warming";
  return "error";
}

export const NOTES = {
  privacy: "서버로 보내는 것은 시군구 코드와 전세·월세 구분뿐이에요. 넣은 보증금·소득 같은 답은 보내지 않아요.",
  late: "신고가 늦게 올라와 최근 달은 건수가 적을 수 있어요.",
  fact: "신고된 거래를 모아 본 통계예요. 시세나 알맞은 가격을 알려 주는 것이 아니에요.",
  few: "10건 미만이면 값을 내지 않고 건수만 보여 줘요.",
} as const;
