/**
 * 포장이사 견적 계산기 — /guide/moving-quote-calculator/.
 * 계산은 src/lib/moving-quote.ts 가 한다(조건 정리 글·견적 비교·계약금 배상). 여기서는 입력을 읽고 결과를 그린다.
 * 입력값은 서버로 보내지 않는다.
 */
import {
  movingQuote,
  buildConditionText,
  compareQuotes,
  dateInfo,
  type CancelTiming,
  type ConditionInput,
  type MoveType,
  type Distance,
  type ElevatorAnswer,
  type Place,
} from "../lib/moving-quote";
import { formatWon, parseAmount, formatAmountInput } from "../lib/money";
import { trackCalculatorUse } from "../lib/track";

const reportUse = trackCalculatorUse("moving-quote");
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const checked = (name: string): string[] =>
  Array.from(document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]:checked`)).map((e) => e.value);
const num = (el: HTMLInputElement): number | null => {
  const n = el.value.trim() === "" ? NaN : Number(el.value);
  return Number.isFinite(n) ? n : null;
};

/* ───────── 1. 견적 조건표 ───────── */
function place(p: "from" | "to"): Place {
  return {
    floor: num($<HTMLInputElement>(`ct-${p}-floor`)),
    elevator: $<HTMLSelectElement>(`ct-${p}-elev`).value as ElevatorAnswer,
    ladder: $<HTMLInputElement>(`ct-${p}-ladder`).checked,
  };
}

function renderCondition() {
  const input: ConditionInput = {
    type: $<HTMLSelectElement>("ct-type").value as MoveType,
    pyeong: num($<HTMLInputElement>("ct-pyeong")),
    bigItems: checked("ct-big"),
    bigOther: $<HTMLInputElement>("ct-big-other").value,
    from: place("from"),
    to: place("to"),
    distance: $<HTMLSelectElement>("ct-distance").value as Distance,
    distanceNote: $<HTMLInputElement>("ct-distance-note").value,
    date: $<HTMLInputElement>("ct-date").value,
    extras: checked("ct-extra"),
  };
  const di = dateInfo(input.date);
  if (di) {
    const lucky = di.lucky === null ? "손없는날 여부는 표 범위 밖이라 표시하지 않습니다" : di.lucky ? "손없는날입니다" : "손없는날이 아닙니다";
    $("ct-date-info").textContent = `${di.weekday}요일, ${di.weekend ? "주말" : "평일"} · ${lucky}.`;
  }
  $<HTMLTextAreaElement>("ct-out").value = buildConditionText(input);
  $("ct-copy-msg").textContent = "";
}

async function copyCondition() {
  const ta = $<HTMLTextAreaElement>("ct-out");
  try {
    await navigator.clipboard.writeText(ta.value);
    $("ct-copy-msg").textContent = "복사했습니다.";
  } catch {
    ta.focus();
    ta.select();
    $("ct-copy-msg").textContent = "자동 복사가 안 되어 글을 선택해 두었습니다. 직접 복사해 주세요.";
  }
}

/* ───────── 2. 견적 비교 ───────── */
const SLOTS = [0, 1, 2];

function td(text: string, th = false): HTMLElement {
  const c = document.createElement(th ? "th" : "td");
  if (th) c.setAttribute("scope", "row");
  c.textContent = text;
  return c;
}

function renderCompare() {
  const entries = SLOTS.map((i) => ({
    name: $<HTMLInputElement>(`cq-name-${i}`).value,
    amount: parseAmount($<HTMLInputElement>(`cq-amount-${i}`).value),
    included: checked(`cq-inc-${i}`),
  }));
  const out = $("cq-result");
  const c = compareQuotes(entries);
  if (c.quotes.length === 0) {
    out.replaceChildren();
    return;
  }
  const parts: Node[] = [];

  const t1 = document.createElement("table");
  const h1 = document.createElement("tr");
  h1.replaceChildren(...["견적", "금액", "가장 낮은 금액과의 차이"].map((h) => Object.assign(document.createElement("th"), { textContent: h })));
  const b1 = document.createElement("tbody");
  for (const q of c.quotes) {
    const tr = document.createElement("tr");
    tr.append(td(q.name, true), td(formatWon(q.amount)), td(q.lowest ? "가장 낮은 금액" : `+${formatWon(q.diffWon)} (+${q.diffPct}%)`));
    b1.append(tr);
  }
  const th1 = document.createElement("thead");
  th1.append(h1);
  t1.append(th1, b1);
  parts.push(wrap(t1));

  const t2 = document.createElement("table");
  const h2 = document.createElement("tr");
  h2.replaceChildren(...["항목", ...c.quotes.map((q) => q.name)].map((h) => Object.assign(document.createElement("th"), { textContent: h })));
  const th2 = document.createElement("thead");
  th2.append(h2);
  const b2 = document.createElement("tbody");
  for (const m of c.matrix) {
    const tr = document.createElement("tr");
    tr.append(td(m.label + (m.differs ? " (견적마다 다름)" : ""), true), ...m.included.map((x) => td(x ? "포함" : "포함 표시 안 함")));
    b2.append(tr);
  }
  t2.append(th2, b2);
  parts.push(wrap(t2));

  for (const o of c.onlyMissing) {
    if (!o.labels.length) continue;
    const p = document.createElement("p");
    p.textContent = `${o.name}에만 빠진 항목: ${o.labels.join(", ")}`;
    parts.push(p);
  }
  const ask = document.createElement("p");
  ask.textContent = c.reask.length
    ? `같은 조건으로 맞춰 다시 물어볼 항목: ${c.reask.join(", ")}. 포함 여부와 금액을 견적서에 나눠 적어 달라고 요청해 보세요.`
    : "체크한 항목은 견적마다 같습니다. 체크하지 않은 항목은 견적서에 포함 여부가 적혀 있는지 확인해 보세요.";
  parts.push(ask);

  const bw = document.createElement("p");
  bw.append("이 금액으로 3번 계산하기: ");
  for (const q of c.quotes) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = `${q.name} ${formatWon(q.amount)}`;
    b.addEventListener("click", () => {
      $<HTMLInputElement>("mq-quote").value = formatAmountInput(q.amount);
      renderDeposit();
    });
    bw.append(b);
  }
  parts.push(bw);
  out.replaceChildren(...parts);
}

function wrap(t: HTMLElement): HTMLElement {
  const d = document.createElement("div");
  d.className = "table-scroll";
  d.append(t);
  return d;
}

/* ───────── 3. 계약금·취소 ───────── */
const quote = $<HTMLInputElement>("mq-quote");
const deposit = $<HTMLInputElement>("mq-deposit");
const timing = $<HTMLSelectElement>("mq-timing");

const mult = (m: number | null) => (m === null ? "조항 없음" : m === 1 ? "계약금" : `계약금의 ${m}배액`);

function renderDeposit() {
  const d = parseAmount(deposit.value);
  const x = movingQuote({ quote: parseAmount(quote.value), deposit: d > 0 ? d : undefined });
  $("mq-hero").textContent = formatWon(x.standardDeposit);
  $("mq-note").textContent = x.depositGiven ? "견적 금액의 10% · 아래 배상은 입력한 계약금 기준" : "견적 금액의 10% · 계약금을 비워 이 금액으로 계산";
  $("mq-quote-out").textContent = formatWon(x.quote);
  $("mq-std").textContent = formatWon(x.standardDeposit);
  $("mq-used").textContent = formatWon(x.deposit);
  $("mq-diff").textContent = !x.depositGiven ? "입력 안 함" : x.depositDiff > 0 ? `표준약관 기준보다 ${formatWon(x.depositDiff)} 많음` : x.depositDiff < 0 ? `표준약관 기준보다 ${formatWon(-x.depositDiff)} 적음` : "기준과 같음";

  const sel = x.rows.find((r) => r.key === (timing.value as CancelTiming));
  $("mq-pick").hidden = !sel;
  if (sel) {
    $("mq-pick-label").textContent = sel.label;
    $("mq-me").textContent = sel.customerPays === null ? "조항 없음" : formatWon(sel.customerPays);
    $("mq-biz").textContent = formatWon(sel.businessPays);
  }

  $("mq-rows").replaceChildren(
    ...x.rows.map((r) => {
      const tr = document.createElement("tr");
      tr.append(
        td(r.label, true),
        td(r.customerPays === null ? "조항 없음" : `${formatWon(r.customerPays)} (${mult(r.customerMultiple)})`),
        td(`${formatWon(r.businessPays)} (${mult(r.businessMultiple)})`),
      );
      return tr;
    }),
  );
}

/* ───────── 이벤트 ───────── */
function onCondition() {
  renderCondition();
  reportUse(1);
}
const ctSection = document.querySelector<HTMLElement>('[aria-labelledby="ct-h"]')!;
ctSection.addEventListener("input", onCondition);
ctSection.addEventListener("change", onCondition);
$("ct-copy").addEventListener("click", copyCondition);

for (const i of SLOTS) {
  const amt = $<HTMLInputElement>(`cq-amount-${i}`);
  amt.addEventListener("input", () => {
    const n = parseAmount(amt.value);
    amt.value = n ? formatAmountInput(n) : "";
    renderCompare();
    reportUse(n);
  });
  $<HTMLInputElement>(`cq-name-${i}`).addEventListener("input", renderCompare);
  for (const c of document.querySelectorAll<HTMLInputElement>(`input[name="cq-inc-${i}"]`)) c.addEventListener("change", renderCompare);
}

for (const el of [quote, deposit]) {
  el.addEventListener("input", () => {
    const n = parseAmount(el.value);
    el.value = n ? formatAmountInput(n) : "";
    renderDeposit();
    reportUse(parseAmount(quote.value));
  });
}
timing.addEventListener("input", () => {
  renderDeposit();
  reportUse(parseAmount(quote.value));
});

renderCondition();
renderCompare();
renderDeposit();
