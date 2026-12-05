/**
 * 전월세 대출 가이드 글 6편의 공용 값·표기 도구.
 *
 * 숫자는 전부 JSON 에서 읽는다 — 대출 조건은 rates/housing-loans-2026.json(PRODUCTS),
 * 서류·신청 순서는 rates/housing-loan-docs-2026.json, 그 밖에 안내문에 글자로만 있는 값은
 * rates/housing-loan-guides-2026.json. 글 본문에 금액·퍼센트를 손으로 적지 않는다(housing-loan-guides.test.ts 가 막는다).
 * 대출 찾기의 판정 코드는 건드리지 않고, 타입과 상품 목록만 가져다 쓴다.
 */
import { DATA, PRODUCTS, LTV, AGE, type Product } from "./housing-loans";
import guides from "../rates/housing-loan-guides-2026.json";
import docs from "../rates/housing-loan-docs-2026.json";
import answers from "./housing-loan-answers.json";
import { eokwon, manwon } from "./won";

export { DATA, PRODUCTS, LTV, AGE, guides, docs, answers };
export type { Product };

/** 글에 표시하는 확인일 — 원문 대조일(대출 찾기 자료와 같은 날) */
export const VERIFIED_ON = DATA.verifiedOn;

/** 금액(원) → "1억3천만원", "7,500만원" */
export const m = eokwon;
/** 연 금리 → "연 2.2%" */
export const yr = (p: number) => `연 ${p}%`;
export const pp = (p: number) => `${p}%p`;

export function kdate(s: string): string {
  const [y, mo, d] = s.split("-").map(Number);
  return `${y}년 ${mo}월 ${d}일`;
}

export const P = (id: string): Product => {
  const p = PRODUCTS.find((x) => x.id === id);
  if (!p) throw new Error(`housing-loan-guides: 모르는 상품 ${id}`);
  return p;
};

/** 수도권/그 외 금액 한 쌍 → "수도권 2억5천만원 · 그 밖 1억6천만원" */
export const region = (r: { capital: number; other: number }) =>
  r.capital === r.other ? m(r.capital) : `수도권 ${m(r.capital)}, 그 밖 ${m(r.other)}`;

/** 금리 범위 → "연 1.3%~4.3%" */
export const rateRange = (p: Product) => (p.rate.min === p.rate.max ? yr(p.rate.min) : `연 ${p.rate.min}%~${p.rate.max}%`);

/** 확인한 답(housing-loan-answers.json) 한 건 */
export function answer(id: string) {
  const a = answers.answers.find((x) => x.id === id);
  if (!a) throw new Error(`housing-loan-guides: 모르는 답 ${id}`);
  return a;
}

export const WIN = DATA.applyWindow;
export const ASSET = DATA.assetCap;
export const RURAL = guides.ruralAreaMax;
export const PAGES = guides.pages;
export const FAQ_FROM = guides.faqFrom as Record<string, string[]>;

export { manwon };
