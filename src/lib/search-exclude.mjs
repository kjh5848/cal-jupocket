/**
 * 검색에서 빼는 나라판 도구 — 같은 도구 7종을 12개 나라 말로 옮긴 84쪽.
 *
 * 2026-11-01 에 구글 노출이 사이트 전체에서 사라졌다(10-21~31 23,384회 → 11-01~10 82회).
 * 직접 조치·보안 문제는 없었고(2026-11-27 서치 콘솔 확인), 색인도 남아 있었다.
 * 급락 전 10월 노출의 89%가 나라판이었는데 클릭은 27회뿐이었다. 그중 대부분이
 * 아래 7종 — 나라만 다르고 계산이 같은 산술 도구다. 사이트가 "찍어 낸 페이지 묶음"으로
 * 읽히는 요인을 줄이려고 이 84쪽만 noindex 로 돌린다(사용자 결정, 2026-11-27).
 *
 * 페이지는 그대로 열린다. 검색 결과와 사이트맵, 다른 판의 hreflang 에서만 뺀다.
 * 그 나라 제도를 원문으로 확인해 쓴 글(미국 FICA·영국 인지세·일본 iDeCo 등)과
 * 일본 전용 도구, 나라별 첫 화면은 건드리지 않는다. 한국어판(/tools/…)도 그대로다.
 *
 * 되돌리려면 TOOLS 에서 빼면 된다. 다시 색인되는 데는 몇 주가 걸린다.
 *
 * .mjs 인 이유: astro.config.mjs 의 사이트맵 필터와 BaseHead 가 같은 규칙을 읽어야 한다.
 */
const LOCALES = ["ja", "en-us", "en-gb", "en-ca", "en-au", "en-sg", "de", "fr", "es", "zh-tw", "zh-hk", "id"];
const TOOLS = ["compound", "date-diff", "dday", "debt-payoff", "percent", "sec-convert", "unix-time"];

/**
 * 2026-12-06 넓힘 — 나라판 전체와 한국어 가이드 중 얇은 글 58편(사용자 결정).
 *
 * 2026-12-05 색인 검사(사이트맵 303개): 한국어 가이드 222편 중 색인 91편, 나라판 46쪽은 전부 색인.
 * 구글이 수집을 멈춘 것이 아니라 사이트 전체를 낮게 본 상태였다. 서비스를 "한국 제도에서 내 경우를
 * 따져 주는 곳"으로 좁힌다.
 *  - 나라판: 남아 있던 46쪽(나라별 첫 화면·도구·글)도 뺀다. 급락 전 석 달(8~10월) 노출 2,166회, 클릭 8회.
 *  - 가이드: 색인 안 됨 + 급락 전 석 달 클릭 0회 + 본문 1,500자 미만인 글. 전세·대출 글과 계산기는 남겼다.
 *    목록 근거: docs/reports/검색정리후보_V0_261206.md
 *
 * 글을 보강해 다시 내보내려면 GUIDES 에서 그 줄을 지운다.
 */
const GUIDES = new Set([
  "apartment-acquisition-tax", "business-income-tax", "comprehensive-tax-base", "dc-pension",
  "deposit-interest", "deposit-simple-compound", "diligent-business", "dividend-income-tax",
  "dsr", "dsr-limit", "employment-insurance-premium", "financial-income-tax",
  "health-insurance-premium", "health-insurance-refund", "hometown-donation-credit", "interest-income-tax",
  "irp-cancellation-tax", "jongbu-joint", "jongbu-multi-home", "jongbu-payment",
  "jongbu-rate", "jongbu-reform", "land-capital-gains-rate", "long-term-care-premium",
  "lotto-net-amount", "lotto-tax", "medical-credit-limit", "monthly-rent-brokerage-fee",
  "multi-home-surcharge", "national-tax-refund", "night-shift-pay", "officetel-acquisition-tax",
  "ordinary-hourly-wage", "ordinary-wage", "other-income-tax-rate", "overtime-pay",
  "packing-vs-half-packing", "payment-statement", "payslip", "payslip-issue",
  "pension-income-tax", "pension-mid-withdrawal", "pension-receipt-method", "pension-termination",
  "real-estate-acquisition-tax", "regional-health-insurance", "religious-donation-credit", "resident-tax",
  "severance-interim-settlement", "severance-irp", "severance-tax", "simplified-payment-statement",
  "stock-breakeven", "tax-base", "tax-refund-lookup", "wage-ledger",
  "withholding-status-report", "withholding-tax",
]);

const LOCALE_RE = new RegExp(`^/(${LOCALES.join("|")})(/|$)`);
const GUIDE_RE = /^\/guide\/([^/]+)\/?$/;

/** 경로(또는 전체 주소)가 검색에서 빼는 페이지인가. */
export function isSearchExcluded(pathOrUrl) {
  const s = String(pathOrUrl ?? "");
  const path = /^https?:\/\//.test(s) ? new URL(s).pathname : s;
  if (LOCALE_RE.test(path)) return true;
  const g = path.match(GUIDE_RE);
  return !!g && GUIDES.has(g[1]);
}
