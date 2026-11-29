import { describe, expect, it } from "vitest";
import rates from "../../rates/housing-loans-2026.json";
import { toDay } from "../date-calc";
import { dateLabel, isComplete, normalizeAnswer, answerLabel, visibleSteps, type Answers } from "../guide-engine";
import { WINDOW, afterMonths, buyDeadline, computeSchedule, earlier, renewDeadline, rentDeadline, scheduleFor } from "../housing-loan-schedule";
import { housingLoans, docsFor, evaluate } from "../housing-loans";

const day = (s: string) => toDay(s)!;

describe("신청 기한 — 개월 수는 JSON 에서 읽는다", () => {
  it("applyWindow 가 JSON 과 같다", () => {
    expect(WINDOW).toEqual(rates.applyWindow);
    expect(WINDOW.rentMonths).toBe(3);
  });
  it("상품마다 신청시기 규칙이 있고 셋 중 하나다", () => {
    for (const p of rates.products) expect(["rent", "contract-end", "buy"], p.id).toContain((p as { applyRule: string }).applyRule);
    const rule = Object.fromEntries(rates.products.map((p) => [p.id, (p as { applyRule: string }).applyRule]));
    expect(rule["stable-wolse"]).toBe("contract-end");
    expect(["newborn-buy", "newlywed-buy", "didimdol"].map((i) => rule[i])).toEqual(["buy", "buy", "buy"]);
    expect(["beotimmok", "youth-jeonse", "newlywed-jeonse", "newborn-jeonse", "youth-wolse"].map((i) => rule[i])).toEqual(["rent", "rent", "rent", "rent", "rent"]);
  });
});

describe("신규 계약 — 잔금일과 전입일 중 빠른 날부터 3개월", () => {
  it("같은 날이면 그날부터 3개월 뒤", () => {
    expect(rentDeadline("2026-12-15", "2026-12-15")).toEqual({ base: "2026-12-15", basis: "same", deadline: "2027-03-15" });
  });
  it("잔금일≠전입일이면 빠른 날이 기준이다", () => {
    expect(rentDeadline("2026-12-20", "2026-12-05")).toEqual({ base: "2026-12-05", basis: "move", deadline: "2027-03-05" });
    expect(rentDeadline("2026-12-05", "2026-12-20")).toEqual({ base: "2026-12-05", basis: "pay", deadline: "2027-03-05" });
  });
  it("월말: 그 달에 없는 날이면 말일로", () => {
    expect(rentDeadline("2026-11-30", "2026-11-30")!.deadline).toBe("2027-02-28");
    expect(rentDeadline("2026-08-31", "2026-08-31")!.deadline).toBe("2026-11-30");
    expect(rentDeadline("2026-12-31", "2026-12-31")!.deadline).toBe("2027-03-31");
  });
  it("윤년 2월", () => {
    expect(rentDeadline("2027-11-29", "2027-11-29")!.deadline).toBe("2028-02-29");
    expect(rentDeadline("2027-11-30", "2027-11-30")!.deadline).toBe("2028-02-29");
    expect(rentDeadline("2028-11-30", "2028-11-30")!.deadline).toBe("2029-02-28");
    expect(rentDeadline("2023-11-30", "2023-11-30")!.deadline).toBe("2024-02-29");
  });
  it("연말을 넘겨도 맞다", () => {
    expect(rentDeadline("2026-10-15", "2026-10-15")!.deadline).toBe("2027-01-15");
  });
  it("전세 도우미(hug-jeonse)와 같은 방식(addMonths 그대로)이다", () => {
    expect(afterMonths("2026-12-15", 3)).toBe("2027-03-15");
  });
  it("날짜가 아니면 null", () => {
    expect(rentDeadline("", "2026-12-15")).toBeNull();
    expect(rentDeadline("2026-02-30", "2026-12-15")).toBeNull();
  });
  it("earlier 는 빠른 날", () => {
    expect(earlier("2026-12-20", "2026-12-05")).toBe("2026-12-05");
    expect(earlier("2026-12-05", "2026-12-05")).toBe("2026-12-05");
  });
});

describe("계약 갱신·구입", () => {
  it("갱신은 갱신일부터 3개월", () => {
    expect(renewDeadline("2026-12-01")).toBe("2027-03-01");
    expect(renewDeadline("2028-11-29")).toBe("2029-02-28");
    expect(renewDeadline("x")).toBeNull();
  });
  it("구입은 등기 전이면 날짜 마감이 없고, 등기했으면 접수일부터 3개월", () => {
    expect(buyDeadline(null)).toBeNull();
    expect(buyDeadline("2026-11-30")).toBe("2027-02-28");
    expect(buyDeadline("2027-11-30")).toBe("2028-02-29");
  });
});

describe("날짜 문구", () => {
  it("날짜·요일", () => {
    expect(dateLabel("2026-11-29")).toBe("2026년 11월 29일 (일)");
    expect(dateLabel("2027-03-05")).toBe("2027년 3월 5일 (금)");
    expect(dateLabel("nope")).toBe("nope");
  });
});

describe("date 질문 종류", () => {
  const step = { id: "d", text: "날짜", kind: "date" as const };
  it("올바른 날짜만 받는다", () => {
    expect(normalizeAnswer(step, "2026-12-15")).toBe("2026-12-15");
    expect(normalizeAnswer(step, " 2026-12-15 ")).toBe("2026-12-15");
    expect(normalizeAnswer(step, "2026-02-30")).toBeNull();
    expect(normalizeAnswer(step, "")).toBeNull();
    expect(normalizeAnswer(step, 20261215)).toBeNull();
    expect(normalizeAnswer(step, "1999-12-31")).toBeNull();
    expect(normalizeAnswer(step, "2100-01-01")).toBeNull();
  });
  it("말풍선 글은 날짜·요일", () => {
    expect(answerLabel(step, "2026-12-15")).toBe("2026년 12월 15일 (화)");
  });
});

describe("날짜 흐름 구성", () => {
  const main = (kind: string): Answers => ({ kind });
  it("종류를 모르면 흐름이 없다", () => {
    expect(scheduleFor({})).toBeNull();
    expect(scheduleFor({ kind: "other" })).toBeNull();
    expect(housingLoans.schedule?.({})).toBeNull();
  });
  it("전세: 신규면 잔금일 → 전입 같은 날 → (다르면 전입일)", () => {
    const s = scheduleFor(main("jeonse"))!;
    const ids = (a: Answers) => visibleSteps(s, a).map((x) => x.id);
    expect(ids({})).toEqual(["contractType"]);
    expect(ids({ contractType: "new" })).toEqual(["contractType", "payDay", "moveSame"]);
    expect(ids({ contractType: "new", moveSame: "diff" })).toEqual(["contractType", "payDay", "moveSame", "moveIn"]);
    expect(ids({ contractType: "renew" })).toEqual(["contractType", "renewDay"]);
    expect(isComplete(s, { contractType: "new", payDay: "2026-12-15", moveSame: "same" })).toBe(true);
    expect(isComplete(s, { contractType: "new", payDay: "2026-12-15", moveSame: "diff" })).toBe(false);
  });
  it("월세는 만기일 질문이 더 붙는다", () => {
    const s = scheduleFor(main("wolse"))!;
    const ids = visibleSteps(s, { contractType: "new", wantEnd: "yes" }).map((x) => x.id);
    expect(ids).toContain("wantEnd");
    expect(ids).toContain("endDay");
    expect(visibleSteps(s, { contractType: "new", wantEnd: "no" }).map((x) => x.id)).not.toContain("endDay");
  });
  it("구입은 등기 여부 → (했으면 접수일)", () => {
    const s = scheduleFor(main("buy"))!;
    expect(visibleSteps(s, { registry: "before" }).map((x) => x.id)).toEqual(["registry"]);
    expect(visibleSteps(s, { registry: "done" }).map((x) => x.id)).toEqual(["registry", "registryDay"]);
  });
});

describe("날짜 계산 결과", () => {
  const today = day("2026-11-30");
  it("전세 신규 — 4개 상품이 같은 마감일, 요일·D-day", () => {
    const r = computeSchedule("jeonse", { contractType: "new", payDay: "2026-12-15", moveSame: "same" }, today);
    expect(r.items).toHaveLength(4);
    for (const it of r.items) {
      expect(it.date).toBe("2027-03-15");
      expect(it.dateText).toBe("2027년 3월 15일 (월)");
      expect(it.dday).toBe("D-105");
      expect(it.url).toMatch(/^https:\/\/nhuf\.molit\.go\.kr\//);
    }
    expect(r.notes.join(" ")).toContain("3개월 이내까지 신청해요");
    expect(r.notes.join(" ")).toContain("담보부 보증(HF, HUG 등)");
    expect(r.notes.join(" ")).not.toContain("이미 지난");
  });
  it("전입일이 더 빠르면 전입일 기준이라고 알린다", () => {
    const r = computeSchedule("jeonse", { contractType: "new", payDay: "2026-12-20", moveSame: "diff", moveIn: "2026-12-05" }, today);
    expect(r.items[0].date).toBe("2027-03-05");
    expect(r.notes[0]).toContain("전입일(2026년 12월 5일 (토))이 잔금지급일(2026년 12월 20일 (일))보다 빨라서");
  });
  it("이미 지난 날짜면 알린다", () => {
    const r = computeSchedule("jeonse", { contractType: "new", payDay: "2026-06-01", moveSame: "same" }, today);
    expect(r.items[0].dday).toBe(`${today - day("2026-09-01")}일 지남`);
    expect(r.notes.join(" ")).toContain("이미 지난 날짜");
  });
  it("갱신 — 갱신일부터 3개월, HF 갱신 안내가 붙는다", () => {
    const r = computeSchedule("jeonse", { contractType: "renew", renewDay: "2026-12-01" }, today);
    expect(r.items[0].date).toBe("2027-03-01");
    expect(r.notes.join(" ")).toContain("묵시적 갱신");
  });
  it("월세 — 청년 보증부월세는 날짜, 주거안정월세는 만기일 이내", () => {
    const a = computeSchedule("wolse", { contractType: "new", payDay: "2026-12-15", moveSame: "same", wantEnd: "no" }, today);
    expect(a.items.map((i) => i.title)).toEqual(["청년전용 보증부월세대출", "주거안정월세대출"]);
    expect(a.items[0].date).toBe("2027-03-15");
    expect(a.items[1].date).toBeUndefined();
    expect(a.items[1].lines[0]).toContain("만기일 이내");
    const b = computeSchedule("wolse", { contractType: "new", payDay: "2026-12-15", moveSame: "same", wantEnd: "yes", endDay: "2028-12-14" }, today);
    expect(b.items[1].date).toBe("2028-12-14");
    expect(b.notes.join(" ")).toContain("보증 신청 시기는 제한이 없어요");
  });
  it("구입 — 등기 전이면 날짜 없음, 했으면 3개월, 대환 제한 없음 안내", () => {
    const a = computeSchedule("buy", { registry: "before" }, today);
    expect(a.items).toHaveLength(3);
    for (const it of a.items) expect(it.date).toBeUndefined();
    expect(a.notes.join(" ")).toContain("대환대출은 대출 신청 시기에 제한이 없어요");
    const b = computeSchedule("buy", { registry: "done", registryDay: "2026-11-30" }, today);
    for (const it of b.items) expect(it.date).toBe("2027-02-28");
  });
});

describe("결과에 서류가 붙는다", () => {
  it("모든 상품 결과에 docs 가 있다", () => {
    for (const kind of ["jeonse", "wolse", "buy"]) {
      const res = evaluate({ kind, age: 30, marital: "single", solo: "yes", children: "0", birthWithin2y: "no", homeless: "yes", income: 3000, asset: "rent", sido: "서울", deposit: 20000, monthlyRent: 40, price: 30000, firstHome: "yes" });
      expect(res.length).toBeGreaterThan(0);
      for (const r of res) expect(r.docs, r.id).toBeDefined();
    }
    expect(docsFor("nope")).toBeUndefined();
  });
  it("주제에 질문 묶음·용어·날짜 흐름이 꽂혀 있다", () => {
    expect(housingLoans.qa?.answers.length).toBeGreaterThanOrEqual(40);
    expect(housingLoans.terms?.length).toBeGreaterThanOrEqual(18);
    expect(housingLoans.schedule).toBeTypeOf("function");
  });
});

// ---------- 2026-11-30 QA 반영: U6(벗어난 대출의 기한은 묻지도 안내하지도 않는다) · U7(날짜 표기) ----------
import { dayInfo } from "../guide-engine";

describe("U6 — 벗어난 대출의 기한은 묻지도 안내하지도 않는다", () => {
  const today = day("2026-11-30");
  const live = (...ids: string[]) => new Set(ids);
  it("월세: 청년 보증부월세가 벗어나고 주거안정월세만 남으면 잔금·전입일 대신 만기일만 묻는다", () => {
    const s = scheduleFor({ kind: "wolse" }, live("stable-wolse"))!;
    expect(visibleSteps(s, {}).map((x) => x.id)).toEqual(["endDay"]);
    const r = s.compute({ endDay: "2027-08-31" }, today);
    expect(r.items.map((i) => i.title)).toEqual(["주거안정월세대출"]);
    expect(r.items[0].dateText).toBe("2027년 8월 31일 (화)");
    // 청년 보증부월세 규칙(잔금지급일부터 3개월)이 이 대출 규칙처럼 붙지 않는다
    expect(r.notes.join(" ")).not.toContain("잔금지급일");
    expect(r.notes.join(" ")).not.toContain("3개월 이내까지 신청");
  });
  it("월세: 주거안정월세가 벗어나고 청년 보증부월세만 남으면 만기일 질문이 없다", () => {
    const s = scheduleFor({ kind: "wolse" }, live("youth-wolse"))!;
    const ids = visibleSteps(s, { contractType: "new", payDay: "2026-12-10", moveSame: "same" }).map((x) => x.id);
    expect(ids).not.toContain("wantEnd");
    expect(ids).not.toContain("endDay");
    const r = s.compute({ contractType: "new", payDay: "2026-12-10", moveSame: "same" }, today);
    expect(r.items.map((i) => i.title)).toEqual(["청년전용 보증부월세대출"]);
    expect(r.notes.join(" ")).not.toContain("HF 월세자금보증");
  });
  it("둘 다 살아 있으면(또는 live 를 안 주면) 예전처럼 전부", () => {
    for (const s of [scheduleFor({ kind: "wolse" }, live("youth-wolse", "stable-wolse"))!, scheduleFor({ kind: "wolse" })!]) {
      expect(visibleSteps(s, { contractType: "new", wantEnd: "yes" }).map((x) => x.id)).toContain("endDay");
    }
  });
  it("구입: 벗어난 상품은 빠지고, 신생아 특례 대환 문장은 그 상품이 있을 때만", () => {
    const s = scheduleFor({ kind: "buy" }, live("didimdol"))!;
    const r = s.compute({ registry: "before" }, today);
    expect(r.items.map((i) => i.title)).toEqual(["내집마련디딤돌대출"]);
    expect(r.notes.join(" ")).not.toContain("신생아 특례");
    const r2 = scheduleFor({ kind: "buy" }, live("newborn-buy", "didimdol"))!.compute({ registry: "before" }, today);
    expect(r2.notes.join(" ")).toContain("신생아 특례 디딤돌대출의 대환대출");
  });
  it("housingLoans.schedule 은 결과가 벗어난 상품을 걸러 넘긴다", () => {
    // 29세·혼자 사는 미혼 월세 — 청년 보증부월세는 맞고, 주거안정월세는 월세가 한도를 넘어 벗어난다
    const a: Answers = { kind: "wolse", homeless: "yes", age: 29, marital: "single", solo: "yes", children: "0", income: 3000, asset: "rent", sido: "서울", deposit: 3000, monthlyRent: 65 };
    const live = new Set(evaluate(a).filter((r) => r.status !== "out").map((r) => r.id));
    expect(live.has("stable-wolse")).toBe(false);
    expect(live.has("youth-wolse")).toBe(true);
    const ids = visibleSteps(housingLoans.schedule!(a)!, { contractType: "new" }).map((x) => x.id);
    expect(ids).not.toContain("wantEnd");
  });
});

describe("U7 — 날짜 표기", () => {
  const today = day("2026-11-30");
  it("안내 문장의 날짜도 '2027년 3월 10일 (수)' 한 가지로 쓴다", () => {
    const r = computeSchedule("jeonse", { contractType: "new", payDay: "2026-12-10", moveSame: "same" }, today);
    expect(r.items[0].dateText).toBe("2027년 3월 10일 (수)");
    expect(r.notes[0]).toContain("2026년 12월 10일 (목)");
    expect(r.notes.join(" ")).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    const reg = computeSchedule("buy", { registry: "done", registryDay: "2026-11-02" }, today);
    expect(reg.notes.join(" ")).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(reg.notes[0]).toContain("2026년 11월 2일 (월)");
  });
  it("갱신 문장: 갱신일이 괄호 안에 들어가지 않는다", () => {
    const r = computeSchedule("jeonse", { contractType: "renew", renewDay: "2026-11-01" }, today);
    expect(r.notes[0]).toContain("갱신일(월세에서 전세로 전환했다면 전환일) 2026년 11월 1일 (일)부터");
    expect(r.notes[0]).not.toContain("전환일 2026");
    expect(r.notes[0]).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
  it("지난 날짜는 'N일 지남', 앞으로는 D-N, 오늘은 D-Day", () => {
    expect(dayInfo(day("2026-09-01"), today).dday).toBe("90일 지남");
    expect(dayInfo(day("2026-11-29"), today).dday).toBe("1일 지남");
    expect(dayInfo(day("2027-03-10"), today).dday).toBe("D-100");
    expect(dayInfo(today, today).dday).toBe("D-Day");
  });
});
