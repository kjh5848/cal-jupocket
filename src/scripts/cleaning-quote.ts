/**
 * 입주청소 견적 계산기 — /guide/move-in-cleaning-quote-calculator/.
 * 조건 정리본은 src/lib/cleaning-quote.ts, 견적 비교는 src/lib/moving-quote.ts compareQuotes() 가 한다.
 * 입력값은 서버로 보내지 않는다.
 */
import { buildCleaningText, withinQuoteWindow, CLEAN_COMPARE_ITEMS, type CleaningInput, type CleanKind, type HouseState, type YesNo } from "../lib/cleaning-quote";
import { compareQuotes, dateInfo } from "../lib/moving-quote";
import { formatWon, parseAmount, formatAmountInput } from "../lib/money";
import { trackCalculatorUse } from "../lib/track";

const reportUse = trackCalculatorUse("move-in-cleaning-quote");
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const checked = (name: string): string[] =>
  Array.from(document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]:checked`)).map((e) => e.value);
const num = (id: string): number | null => {
  const v = $<HTMLInputElement>(id).value.trim();
  const n = v === "" ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
};

function renderCondition() {
  const input: CleaningInput = {
    kind: $<HTMLSelectElement>("cc-kind").value as CleanKind,
    pyeong: num("cc-pyeong"),
    state: $<HTMLSelectElement>("cc-state").value as HouseState,
    rooms: num("cc-rooms"),
    bathrooms: num("cc-baths"),
    verandas: num("cc-verandas"),
    scope: checked("cc-scope"),
    date: $<HTMLInputElement>("cc-date").value,
    elevator: $<HTMLSelectElement>("cc-elev").value as YesNo,
    parking: $<HTMLSelectElement>("cc-parking").value as YesNo,
    other: $<HTMLInputElement>("cc-other").value,
  };
  const di = dateInfo(input.date);
  if (di) $("cc-date-info").textContent = `${di.weekday}요일, ${di.weekend ? "주말" : "평일"}입니다.`;
  $<HTMLTextAreaElement>("cc-out").value = buildCleaningText(input);
  const ok = withinQuoteWindow(input.date);
  $("cc-aff").hidden = !ok;
  $("cc-aff-wait").hidden = ok;
  $("cc-copy-msg").textContent = "";
}

async function copyCondition() {
  const ta = $<HTMLTextAreaElement>("cc-out");
  try {
    await navigator.clipboard.writeText(ta.value);
    $("cc-copy-msg").textContent = "복사했습니다.";
  } catch {
    ta.focus();
    ta.select();
    $("cc-copy-msg").textContent = "자동 복사가 안 되어 글을 선택해 두었습니다. 직접 복사해 주세요.";
  }
}

const SLOTS = [0, 1, 2];
const cell = (text: string, tag: "td" | "th" = "td", scope = false): HTMLElement => {
  const c = document.createElement(tag);
  if (scope) c.setAttribute("scope", "row");
  c.textContent = text;
  return c;
};
const row = (cells: HTMLElement[]): HTMLElement => {
  const tr = document.createElement("tr");
  tr.append(...cells);
  return tr;
};
function table(head: string[], rows: HTMLElement[]): HTMLElement {
  const t = document.createElement("table");
  const th = document.createElement("thead");
  th.append(row(head.map((h) => cell(h, "th"))));
  const tb = document.createElement("tbody");
  tb.append(...rows);
  t.append(th, tb);
  const d = document.createElement("div");
  d.className = "table-scroll";
  d.append(t);
  return d;
}

function renderCompare() {
  const entries = SLOTS.map((i) => ({
    name: $<HTMLInputElement>(`cr-name-${i}`).value,
    amount: parseAmount($<HTMLInputElement>(`cr-amount-${i}`).value),
    included: checked(`cr-inc-${i}`),
  }));
  const c = compareQuotes(entries, CLEAN_COMPARE_ITEMS);
  const out = $("cr-result");
  if (c.quotes.length === 0) {
    out.replaceChildren();
    return;
  }
  const parts: Node[] = [
    table(["견적", "금액", "가장 낮은 금액과의 차이"], c.quotes.map((q) => row([cell(q.name, "th", true), cell(formatWon(q.amount)), cell(q.lowest ? "가장 낮은 금액" : `+${formatWon(q.diffWon)} (+${q.diffPct}%)`)]))),
    table(["항목", ...c.quotes.map((q) => q.name)], c.matrix.map((m) => row([cell(m.label + (m.differs ? " (견적마다 다름)" : ""), "th", true), ...m.included.map((x) => cell(x ? "포함" : "포함 표시 안 함"))]))),
  ];
  for (const o of c.onlyMissing) {
    if (!o.labels.length) continue;
    const p = document.createElement("p");
    p.textContent = `${o.name}에만 빠진 항목: ${o.labels.join(", ")}`;
    parts.push(p);
  }
  const ask = document.createElement("p");
  ask.textContent = c.reask.length
    ? `같은 조건으로 맞춰 다시 물어볼 항목: ${c.reask.join(", ")}. 포함 여부와 금액을 견적에 나눠 적어 달라고 요청해 보세요.`
    : "체크한 항목은 견적마다 같습니다. 체크하지 않은 항목은 견적에 포함 여부가 적혀 있는지 확인해 보세요.";
  parts.push(ask);
  out.replaceChildren(...parts);
}

const section = document.querySelector<HTMLElement>('[aria-labelledby="cc-h"]')!;
const onCondition = () => {
  renderCondition();
  reportUse(1);
};
section.addEventListener("input", onCondition);
section.addEventListener("change", onCondition);
$("cc-copy").addEventListener("click", copyCondition);

for (const i of SLOTS) {
  const amt = $<HTMLInputElement>(`cr-amount-${i}`);
  amt.addEventListener("input", () => {
    const n = parseAmount(amt.value);
    amt.value = n ? formatAmountInput(n) : "";
    renderCompare();
    reportUse(n);
  });
  $<HTMLInputElement>(`cr-name-${i}`).addEventListener("input", renderCompare);
  for (const c of document.querySelectorAll<HTMLInputElement>(`input[name="cr-inc-${i}"]`)) c.addEventListener("change", renderCompare);
}
renderCondition();
renderCompare();
