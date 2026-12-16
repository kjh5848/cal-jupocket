/**
 * 2026-12-16 — 한 글이 큐 전체를 막고, 놓친 글이 다음 날 몰아서 나간 사고의 재발 방지.
 * 145 답글이 503자라 --due 가 네 번 실패했고, 뒤의 147~150 이 함께 묶였다가 12-16 에 30분 간격으로 쏟아졌다.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parsePost, checkPost, postDate, dateState } from "../parse.mjs";

const NOW = new Date(2026, 11, 16, 12, 10);

describe("dateState — 게시 날짜는 그 날 하루만", () => {
  it("오늘·지난 날·앞날을 가른다", () => {
    expect(dateState("2026-12-16", NOW)).toBe("today");
    expect(dateState("2026-12-15", NOW)).toBe("past");
    expect(dateState("2026-12-17", NOW)).toBe("future");
  });
  it("날짜가 없으면 none, 형식이 틀리면 invalid", () => {
    expect(dateState(null, NOW)).toBe("none");
    expect(dateState("", NOW)).toBe("none");
    expect(dateState("12-16", NOW)).toBe("invalid");
  });
  it("date: 를 먼저 보고, 없으면 예전 on: 을 쓴다", () => {
    expect(postDate({ date: "2026-12-17", on: "2026-12-15" })).toBe("2026-12-17");
    expect(postDate({ on: "2026-12-15" })).toBe("2026-12-15");
    expect(postDate({})).toBeNull();
  });
});

describe("checkPost — 게시하면 실패할 글을 미리 잡는다", () => {
  const file = "999-test.md";
  it("답글 500자 초과를 잡는다 (145 사고)", () => {
    const meta = { at: "12:00", on: "2026-12-16", reply: "가".repeat(503) };
    const p = checkPost(file, meta, "본문");
    expect(p.join(" ")).toContain("답글 503자");
  });
  it("본문 500자 초과·빈 본문·본문 링크를 잡는다", () => {
    expect(checkPost(file, {}, "가".repeat(501)).join(" ")).toContain("본문 501자");
    expect(checkPost(file, {}, "").join(" ")).toContain("본문이 비었습니다");
    expect(checkPost(file, {}, "자세한 건 https://jupocket.com/link/").join(" ")).toContain("링크");
  });
  it("멀쩡한 글은 문제가 없다", () => {
    expect(checkPost(file, { at: "12:00", on: "2026-12-16", reply: "요점" }, "본문")).toEqual([]);
  });
});

describe("실제 큐 — 아직 안 나간 글은 전부 게시 가능한 상태다", () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "queue");
  const ledgerPath = join(dir, "..", "posted.json");
  const posted = new Set(existsSync(ledgerPath) ? JSON.parse(readFileSync(ledgerPath, "utf8")).map((e) => e.file) : []);
  const pending = readdirSync(dir).filter((f) => f.endsWith(".md") && !posted.has(f));
  it.each(pending.length ? pending : ["(없음)"])("%s", (f) => {
    if (f === "(없음)") return;
    const { meta, text } = parsePost(readFileSync(join(dir, f), "utf8"));
    expect(checkPost(f, meta, text)).toEqual([]);
  });
});
