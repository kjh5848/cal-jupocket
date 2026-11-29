/**
 * 신청 기한을 날짜로 — 전월세 대출 찾기 결과 뒤에 이어 묻는 흐름의 계산(2026-11-29).
 *
 * 규칙은 기금포털 각 상품 '대출안내'의 "신청시기" 절을 그대로 따른다. 상품마다 규칙이 셋이다.
 * - rent: 임대차계약서상 잔금지급일과 주민등록등본상 전입일 중 빠른 날로부터 3개월 이내(계약갱신은 갱신일부터 3개월 이내)
 * - contract-end: 임대차계약서 만기일 이내(주거안정월세대출)
 * - buy: 소유권이전등기를 하기 전에 신청, 이미 등기했다면 이전등기 접수일부터 3개월 이내(신생아 특례 디딤돌의 대환은 제한 없음)
 * 몇 개월인지는 rates/housing-loans-2026.json 의 applyWindow 에서 읽는다. 마감일은 addMonths(기준일, 개월) —
 * /jeonse-chat/(lib/hug-jeonse.ts)와 같은 방식이라 두 도구가 같은 날짜를 낸다. 휴일·주말로 미루지 않는다(원문에 그런 말이 없다).
 * 결과에서 벗어난(out) 대출의 기한은 묻지도, 안내하지도 않는다(live 로 받는다). 날짜는 "2027년 3월 10일 (수)" 한 가지 표기로 쓴다.
 * 순수 함수만 있다(DOM·네트워크 없음).
 */
import raw from "../rates/housing-loans-2026.json";
import { addMonths, fromDay, toDay } from "./date-calc";
import { dateLabel, dayInfo, type Answers, type Schedule, type ScheduleItem, type ScheduleResult, type Step } from "./guide-engine";

export type ApplyRule = "rent" | "contract-end" | "buy";

export const WINDOW = raw.applyWindow as { rentMonths: number; renewMonths: number; buyAfterRegistryMonths: number };

interface P {
  id: string;
  name: string;
  kind: string;
  url: string;
  applyRule: ApplyRule;
}
const PRODUCTS = raw.products as unknown as P[];

/** 두 날짜('YYYY-MM-DD') 중 빠른 날. 같으면 첫째 */
export function earlier(a: string, b: string): string {
  return toDay(b)! < toDay(a)! ? b : a;
}

/** n 일련번호에서 months 개월 뒤(그 달에 없는 날이면 말일). 'YYYY-MM-DD' 로 */
export function afterMonths(day: string, months: number): string {
  return fromDay(addMonths(toDay(day)!, months));
}

export interface RentDeadline {
  /** 기준이 된 날(잔금지급일과 전입일 중 빠른 날) */
  base: string;
  basis: "pay" | "move" | "same";
  deadline: string;
}

/** 신규 계약: 잔금지급일과 전입일 중 빠른 날부터 rentMonths 개월 이내 */
export function rentDeadline(payDay: string, moveIn: string, months: number = WINDOW.rentMonths): RentDeadline | null {
  if (toDay(payDay) === null || toDay(moveIn) === null) return null;
  const base = earlier(payDay, moveIn);
  return { base, basis: payDay === moveIn ? "same" : base === payDay ? "pay" : "move", deadline: afterMonths(base, months) };
}

/** 계약 갱신(월세에서 전세로 전환이면 전환일): 갱신일부터 renewMonths 개월 이내 */
export function renewDeadline(renewDay: string, months: number = WINDOW.renewMonths): string | null {
  return toDay(renewDay) === null ? null : afterMonths(renewDay, months);
}

/** 구입: 소유권이전등기를 이미 했다면 이전등기 접수일부터 buyAfterRegistryMonths 개월 이내. 등기 전이면 날짜 마감이 없다(null) */
export function buyDeadline(registryDay: string | null, months: number = WINDOW.buyAfterRegistryMonths): string | null {
  return registryDay && toDay(registryDay) !== null ? afterMonths(registryDay, months) : null;
}

const productsOf = (kind: string, rule: ApplyRule) => PRODUCTS.filter((p) => p.kind === kind && p.applyRule === rule);

const dateStep = (id: string, text: string, hint?: string, when?: Step["when"]): Step => ({ id, text, kind: "date", hint, when });

/**
 * 이 답(전세·월세·구입)에 맞는 날짜 흐름. 종류를 모르면 null.
 * live: 조건에 맞아 보이거나 확인이 필요한 상품 id. 있으면 그 대출 기준으로만 묻고 안내한다.
 */
export function scheduleFor(main: Answers, live?: ReadonlySet<string>): Schedule | null {
  const kind = main.kind;
  if (kind !== "jeonse" && kind !== "wolse" && kind !== "buy") return null;

  const isLive = (id: string) => !live || live.has(id);
  const rentLive = PRODUCTS.some((p) => p.kind === kind && p.applyRule === "rent" && isLive(p.id));
  const endLive = kind === "wolse" && PRODUCTS.some((p) => p.applyRule === "contract-end" && isLive(p.id));

  const steps: Step[] = [];
  if (kind === "buy") {
    steps.push(
      {
        id: "registry",
        text: "소유권이전등기는 했나요?",
        kind: "choice",
        options: [
          { value: "before", label: "아직 안 했어요" },
          { value: "done", label: "이미 했어요" },
        ],
      },
      dateStep("registryDay", "소유권이전등기 접수일은 언제예요?", "등기 접수일을 기준으로 계산해요.", (a) => a.registry === "done"),
    );
  } else if (!rentLive) {
    // 주거안정월세대출만 남았으면 잔금·전입일은 묻지 않고 만기일만 묻는다
    steps.push(dateStep("endDay", "임대차계약서에 적힌 만기일은 언제예요?", "주거안정월세대출은 임대차계약서 만기일 이내에 신청해요."));
  } else {
    steps.push(
      {
        id: "contractType",
        text: "어떤 계약인가요?",
        kind: "choice",
        options: [
          { value: "new", label: "새로 계약해요", hint: "이미 계약했거나 계약할 예정이에요" },
          { value: "renew", label: "기존 계약을 갱신해요", hint: "월세에서 전세로 바꾸는 전환 계약도 여기예요" },
        ],
      },
      dateStep("payDay", "잔금을 지급하는 날은 언제예요?", "임대차계약서에 적힌 잔금지급일이에요. 예정일도 괜찮아요.", (a) => a.contractType === "new"),
      {
        id: "moveSame",
        text: "주민등록 전입신고도 같은 날 하나요?",
        kind: "choice",
        when: (a) => a.contractType === "new",
        options: [
          { value: "same", label: "네, 같은 날이에요" },
          { value: "diff", label: "아니요, 다른 날이에요" },
        ],
      },
      dateStep("moveIn", "전입신고(주민등록등본상 전입일)는 언제예요?", undefined, (a) => a.contractType === "new" && a.moveSame === "diff"),
      dateStep("renewDay", "계약갱신일은 언제예요?", "월세에서 전세로 전환했다면 전환일이에요.", (a) => a.contractType === "renew"),
    );
    if (endLive) {
      steps.push(
        {
          id: "wantEnd",
          text: "주거안정월세대출도 날짜로 볼까요? 이 대출은 임대차계약서 만기일 이내에 신청해요.",
          kind: "choice",
          options: [
            { value: "yes", label: "네, 만기일을 넣을게요" },
            { value: "no", label: "아니요, 넘어갈게요" },
          ],
        },
        dateStep("endDay", "임대차계약서에 적힌 만기일은 언제예요?", undefined, (a) => a.wantEnd === "yes"),
      );
    }
  }

  return {
    prompt: "신청 기한을 날짜로 볼까요?",
    yes: "네, 날짜로 볼게요",
    no: "괜찮아요",
    steps,
    compute: (sa, today) => computeSchedule(kind, sa, today, live),
  };
}

const gone = (deadline: string, today: number) => toDay(deadline)! < today;

function row(p: P, date: string, today: number, line?: string): ScheduleItem {
  const info = dayInfo(toDay(date)!, today);
  return { title: p.name, ...info, lines: line ? [line] : [], url: p.url };
}

export function computeSchedule(kind: "jeonse" | "wolse" | "buy", sa: Answers, today: number, live?: ReadonlySet<string>): ScheduleResult {
  const items: ScheduleItem[] = [];
  const notes: string[] = [];
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const pick = (ps: P[]) => ps.filter((p) => !live || live.has(p.id));

  if (kind === "buy") {
    const done = sa.registry === "done" && toDay(str(sa.registryDay)) !== null;
    const ps = pick(PRODUCTS.filter((p) => p.kind === "buy"));
    if (done) {
      const deadline = buyDeadline(str(sa.registryDay))!;
      for (const p of ps) items.push(row(p, deadline, today));
      notes.push(`소유권이전등기를 한 경우 이전등기 접수일(${dateLabel(str(sa.registryDay))})부터 ${WINDOW.buyAfterRegistryMonths}개월 이내까지 신청해요.`);
      if (gone(deadline, today)) notes.push("이미 지난 날짜예요. 신청이 아직 가능한지 수탁은행에 문의해 보세요.");
    } else {
      for (const p of ps) items.push({ title: p.name, lines: ["소유권이전등기를 하기 전에 신청해요. 날짜로 정해진 마감은 없어요."], url: p.url });
      notes.push("소유권이전등기를 하기 전에 신청해야 해요. 이미 등기를 했다면 이전등기 접수일부터 날짜를 계산해 드려요.");
    }
    if (ps.some((p) => p.id === "newborn-buy")) notes.push("신생아 특례 디딤돌대출의 대환대출은 대출 신청 시기에 제한이 없어요.");
    return { items, notes };
  }

  const rentPs = pick(productsOf(kind, "rent"));
  if (rentPs.length && sa.contractType === "renew") {
    const renew = str(sa.renewDay);
    const deadline = renewDeadline(renew);
    if (deadline) {
      for (const p of rentPs) items.push(row(p, deadline, today));
      notes.push(`계약을 갱신하는 경우에는 갱신일(월세에서 전세로 전환했다면 전환일) ${dateLabel(renew)}부터 ${WINDOW.renewMonths}개월 이내에 신청해요. 갱신은 기존 임대차계약 만기가 도래해 체결한 계약을 원칙으로 해요.`);
      if (gone(deadline, today)) notes.push("이미 지난 날짜예요. 신청이 아직 가능한지 수탁은행에 문의해 보세요.");
    }
  } else if (rentPs.length) {
    const pay = str(sa.payDay);
    const move = sa.moveSame === "diff" && toDay(str(sa.moveIn)) !== null ? str(sa.moveIn) : pay;
    const d = rentDeadline(pay, move);
    if (d) {
      for (const p of rentPs) items.push(row(p, d.deadline, today));
      const which = d.basis === "same" ? `잔금지급일과 전입일이 같은 날(${dateLabel(d.base)})이라 그날` : d.basis === "pay" ? `잔금지급일(${dateLabel(d.base)})이 전입일(${dateLabel(move)})보다 빨라서 잔금지급일` : `전입일(${dateLabel(d.base)})이 잔금지급일(${dateLabel(pay)})보다 빨라서 전입일`;
      notes.push(`${which}부터 ${WINDOW.rentMonths}개월 이내까지 신청해요. 임대차계약서상 잔금지급일과 주민등록등본상 전입일 중 빠른 날이 기준이에요.`);
      if (gone(d.deadline, today)) notes.push("이미 지난 날짜예요. 신청이 아직 가능한지 수탁은행에 문의해 보세요.");
    }
  }

  if (kind === "wolse") {
    const endPs = pick(productsOf("wolse", "contract-end"));
    for (const p of endPs) {
      const end = str(sa.endDay);
      const asked = sa.wantEnd === "yes" || (sa.wantEnd === undefined && sa.endDay !== undefined);
      if (asked && toDay(end) !== null) items.push(row(p, end, today, "임대차계약서 만기일 이내에 신청해요."));
      else items.push({ title: p.name, lines: ["임대차계약서 만기일 이내에 신청해요. 만기일을 넣으면 날짜로 보여 드려요."], url: p.url });
    }
    if (endPs.length) notes.push("주거안정월세대출은 기금 대출과 별도로 담보부 보증(HF 월세자금보증)도 신청을 마쳐야 하고, 보증 신청 시기는 제한이 없어요.");
  } else {
    notes.push("기금 전세자금 대출과 별도로 담보부 보증(HF, HUG 등)도 보증 신청 기한 안에 신청을 끝내야 해요.");
    if (sa.contractType === "renew") {
      notes.push(`HF 전세자금보증은 계약갱신일 기준 ${WINDOW.renewMonths}개월 이내이고 주민등록전입일로부터 ${WINDOW.renewMonths}개월 이상 지나야 해요. 묵시적 갱신이면 연장개시일로부터 ${WINDOW.renewMonths}개월 이내예요.`);
    }
    notes.push("자세한 보증 요건과 기한은 신청 수탁은행에 문의해야 해요.");
  }
  return { items, notes };
}
