/**
 * 하단 유도 버튼(StickyCta)의 날짜 조건 — 브라우저 스크립트와 테스트가 함께 쓴다.
 *
 * 빌드 시점이 아니라 방문한 사람의 오늘(한국 시간)로 판단한다. 정적 사이트라 빌드 날짜는 그날 하루뿐이라,
 * 신청 기간이 끝난 뒤에도 "지금 계산해 보세요" 문구가 남지 않게 하려는 것이다.
 * rates JSON 을 import 하지 않는다 — 클라이언트 번들에 자료가 딸려 가지 않게.
 */

/** 날짜 조건. 둘 다 없으면 언제나 띄운다. 날짜는 포함(그날까지·그날부터). */
export interface DateWindow {
  /** 이 날부터(YYYY-MM-DD) */
  showFrom?: string;
  /** 이 날까지(YYYY-MM-DD) */
  showUntil?: string;
  /** 해마다 이 날부터(MM-DD). yearlyUntil 이 더 앞이면 해를 넘기는 기간(12-01 ~ 01-31) */
  yearlyFrom?: string;
  /** 해마다 이 날까지(MM-DD) */
  yearlyUntil?: string;
}

/** ymd: "2026-11-30" */
export function isActiveOn(w: DateWindow, ymd: string): boolean {
  if (w.showFrom && ymd < w.showFrom) return false;
  if (w.showUntil && ymd > w.showUntil) return false;
  if (w.yearlyFrom && w.yearlyUntil) {
    const md = ymd.slice(5);
    const inside =
      w.yearlyFrom <= w.yearlyUntil
        ? md >= w.yearlyFrom && md <= w.yearlyUntil
        : md >= w.yearlyFrom || md <= w.yearlyUntil;
    if (!inside) return false;
  }
  return true;
}

/** 한국 시간 기준 오늘(YYYY-MM-DD) */
export function seoulToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
