import { describe, it, expect } from "vitest";
import { normalizeAnswer, sanitizeAnswers, answerLabel, stepOptions, isComplete, nextStep, type Step } from "../guide-engine";

/** 주제와 상관없는 범용 select 질문 — 앞 답에 따라 선택지가 달라진다 */
const parent: Step = { id: "p", text: "큰 갈래", kind: "select", options: [{ value: "a", label: "에이" }, { value: "b", label: "비" }] };
const child: Step = {
  id: "c",
  text: "작은 갈래",
  kind: "select",
  options: (a) => (a.p === "a" ? [{ value: "a1", label: "에이-1" }] : a.p === "b" ? [{ value: "b1", label: "비-1" }, { value: "b2", label: "비-2" }] : []),
};
const topic = { steps: [parent, child] };

describe("범용 select 질문", () => {
  it("선택지는 목록 또는 앞 답을 받는 함수", () => {
    expect(stepOptions(parent).map((o) => o.value)).toEqual(["a", "b"]);
    expect(stepOptions(child, { p: "b" }).map((o) => o.value)).toEqual(["b1", "b2"]);
    expect(stepOptions(child, {})).toEqual([]);
  });
  it("목록에 있는 값만 답으로 받는다", () => {
    expect(normalizeAnswer(parent, "a")).toBe("a");
    expect(normalizeAnswer(parent, "z")).toBeNull();
    expect(normalizeAnswer(parent, 3)).toBeNull();
    expect(normalizeAnswer(child, "b1", { p: "b" })).toBe("b1");
    expect(normalizeAnswer(child, "b1", { p: "a" })).toBeNull();
  });
  it("저장된 답 복원: 앞 답과 맞지 않는 값은 버린다", () => {
    expect(sanitizeAnswers(topic, { p: "b", c: "b2" })).toEqual({ p: "b", c: "b2" });
    expect(sanitizeAnswers(topic, { p: "a", c: "b2" })).toEqual({ p: "a" });
    expect(sanitizeAnswers(topic, { c: "b2" })).toEqual({});
  });
  it("답 이름과 진행", () => {
    expect(answerLabel(child, "b2", { p: "b" })).toBe("비-2");
    expect(nextStep(topic, { p: "a" })?.id).toBe("c");
    expect(isComplete(topic, { p: "a", c: "a1" })).toBe(true);
  });
});
