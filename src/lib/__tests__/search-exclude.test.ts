import { describe, expect, it } from "vitest";
// @ts-expect-error — astro.config.mjs 와 같이 쓰려고 .mjs 로 둔 파일이라 타입 선언이 없다
import { isSearchExcluded } from "../search-exclude.mjs";

describe("검색에서 빼는 페이지", () => {
  it.each(["/ja/", "/en-us/fica-tax/", "/id/tools/date-diff/", "https://jupocket.com/zh-tw/", "/guide/payslip/", "/guide/dsr"])(
    "%s 는 뺀다",
    (p) => expect(isSearchExcluded(p)).toBe(true),
  );

  it.each([
    "/",
    "/tools/housing-loan-finder/",
    "/guide/youth-wolse-loan/",
    "/guide/hug-jeonse-checklist/",
    "/guide/severance-tax-calculator/",
    "/guide/vat-final-return/",
    "/identity/",
  ])("%s 는 남긴다", (p) => expect(isSearchExcluded(p)).toBe(false));
});
