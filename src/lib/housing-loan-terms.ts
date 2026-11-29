/**
 * 전월세·구입 대출 용어 풀이 — 질문·결과·답 글 속에 나오면 눌러서 뜻을 본다(2026-11-29).
 *
 * 내용은 housing-loan-terms.json 에 있다. source 가 있는 항목은 기금포털(nhuf.molit.go.kr) 원문에 정의가 있는 것을
 * 쉬운 말로 옮긴 것이고, source 가 빈 항목은 원문에 정의가 없는 일반 용어라 한 줄 일반 풀이만 쓴다.
 * 순자산 기준 숫자는 rates/housing-loans-2026.json 의 assetCap 에서 읽어 {{…}} 자리에 채운다.
 */
import data from "./housing-loan-terms.json";
import raw from "../rates/housing-loans-2026.json";
import { formatWonAsManwon, type Term } from "./guide-engine";

const FILL: Record<string, string> = {
  assetYear: String(raw.assetCap.year),
  assetRent: formatWonAsManwon(raw.assetCap.rent),
  assetBuy: formatWonAsManwon(raw.assetCap.buy),
};

const fill = (s: string) => s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => FILL[k] ?? `{{${k}}}`);

export const TERMS: Term[] = (data.terms as Term[]).map((t) => ({ ...t, d: fill(t.d) }));
