import { describe, expect, it } from "vitest";
import { disclaimerTopicFor, GUIDE_DISCLAIMER } from "../disclaimer-topic";

describe("가이드 글 고지 문구는 글의 주제를 따른다", () => {
  it.each([
    ["/guide/newborn-special-loan/", "loan"],
    ["/guide/youth-wolse-loan/", "loan"],
    ["/guide/hug-jeonse-checklist/", "loan"],
    ["/guide/dsr/", "loan"],
    ["/guide/parking-account-interest/", "finance"],
    ["/guide/minimum-wage/", "labor"],
    ["/guide/moving-quote-calculator/", "contract"],
    ["/guide/move-in-cleaning-quote-calculator/", "service"],
    ["/guide/moving-lucky-day/", "moving"],
    ["/guide/moving-contract-cancel/", "contract"],
    ["/guide/없는-글/", "general"],
  ])("%s → %s", (path, topic) => {
    expect(disclaimerTopicFor(path)).toBe(topic);
  });

  it("세금이 아닌 글에 홈택스 문구가 나가지 않는다", () => {
    for (const [topic, text] of Object.entries(GUIDE_DISCLAIMER)) {
      if (topic === "tax") continue;
      expect(text).not.toContain("홈택스");
    }
  });
});
