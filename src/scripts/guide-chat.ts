/**
 * 단계형 안내 화면 — 틀(lib/guide-engine.ts)만 안다. 주제는 lib/guide-topics.ts 에서 data-guide 의 id 로 찾는다.
 *
 * 질문이 말풍선으로 하나씩 나오고, 답은 버튼(선택지)·숫자 입력(만원 단위)·날짜 입력이다. 앞 답은 "고치기"로 바꾸고,
 * 끝나면 결과 카드(조건에 맞아 보여요 → 확인이 필요해요 → 벗어나요(접힘) 순)가 나온다. 카드에는 "준비할 서류 보기"가 붙는다.
 * 결과 뒤에는 "신청 기한을 날짜로 볼까요?"(주제가 schedule 을 내면)와 용어 칩, 평가가 이어진다.
 * 화면 아래의 입력창은 글로 적은 질문에 주제가 미리 확인해 둔 답(qa)으로 답한다 — 찾으면 답과 원문 링크, 못 찾으면 안내만.
 *
 * 답·날짜·질문 글은 이 브라우저 안에서만 쓴다(localStorage 에는 앞 질문의 답만). 서버로 보내지 않는다. 계산은 전부 브라우저 안이다.
 * 예외 하나: 결과 아래 "이 지역 최근 실거래"(주제가 market 을 내면)를 사용자가 눌렀을 때만 시군구 코드와 전세·월세 구분을 워커(api)에 보내
 * 집계를 받아 온다(누르기 전에는 부르지 않는다). 보증금·소득 같은 답은 보내지 않고, 보증금 비교는 이 브라우저 안에서만 한다.
 * 또 하나: 결과 아래 "우리 지역 추가 지원"(주제가 support 를 내면)은 같은 출처의 정적 파일(/data/housing-support/<시도코드>.json)을 읽을 뿐이라 서버로 답이 가지 않는다.
 * 집계는 이벤트 이름과 주제 id(k)만 보낸다: guide_result · guide_schedule · guide_answer · guide_miss · guide_helpful · guide_unhelpful ·
 * guide_unhelpful_why(k = 주제 id + 이유 id) · guide_market_open(k = 주제 id) · guide_support_open(k = 주제 id) · guide_support_click(k = 주제 id.more|link|nation).
 * 입력값은 절대 넣지 않는다. 답변 id 는 분석 도구(GA4)에만 간다.
 */
import { guideTopics } from "../lib/guide-topics";
import { toDay } from "../lib/date-calc";
import {
  STATUS_LABEL,
  UNHELPFUL_WHY,
  answerLabel,
  clearDependents,
  formatManwon,
  inputError,
  isComplete,
  matchBank,
  normalizeAnswer,
  pruneAnswers,
  sanitizeAnswers,
  sortResults,
  stepHint,
  stepOptions,
  stepText,
  suggestBank,
  termsIn,
  visibleSteps,
  type Answers,
  type BankEntry,
  type MarketRequest,
  type DocGuide,
  type Result,
  type Schedule,
  type ScheduleResult,
  type Section,
  type Step,
  type SupportRequest,
  type Topic,
} from "../lib/guide-engine";
import { PUSH_API } from "../data/push";
import {
  NATION_URL, SHOW_FIRST, SUPPORT_NOTES, countLine, parseSupportFile, pickNation, pickSupport, supportSourceLine, supportUrl,
  type SupportFile, type SupportItem,
} from "../lib/housing-support";
import {
  FAIL_TEXT, NOTES, TYPES, TYPE_LABEL, byMonthText, compareLine, comparable, dateText, endpoint, failKind, hasValues, isEmpty, openLabel, parseStats, periodText, pickBand, rangeText, totalText,
  type BandStat, type FailKind, type HouseType, type RentStatsResponse,
} from "../lib/rent-market";

const supportCache = new Map<string, Promise<SupportFile | null>>();

const isSelf = (() => {
  try {
    return localStorage.getItem("jp-admin-self") === "1";
  } catch {
    return false;
  }
})();

type EventName = "guide_result" | "guide_market_open" | "guide_support_open" | "guide_support_click" | "guide_schedule" | "guide_answer" | "guide_miss" | "guide_helpful" | "guide_unhelpful" | "guide_unhelpful_why";

/** 횟수만 센다 — 이벤트 이름과 주제 id(k)만 보내고, 답·날짜·질문 글은 어디에도 싣지 않는다. 운영자 본인·개발용 주소는 세지 않는다 */
function track(name: EventName, k: string, extra: Record<string, string> = {}): void {
  try {
    const g = (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag;
    if (typeof g === "function") g("event", name, { id: k, ...extra });
  } catch {
    /* 분석 도구가 없어도 화면은 그대로 */
  }
  if (isSelf || !/^(www\.)?jupocket\.com$/.test(location.hostname)) return;
  try {
    navigator.sendBeacon(`${PUSH_API}/api/ev`, JSON.stringify({ n: name, k: k.slice(0, 40), page: location.pathname }));
  } catch {
    /* 집계는 실패해도 화면에 영향이 없다 */
  }
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const reduceMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** 오늘의 일련번호(브라우저의 날짜) */
function todayDay(): number {
  const d = new Date();
  const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return toDay(s) ?? 0;
}

function link(text: string, href: string): HTMLAnchorElement {
  const a = h("a", undefined, text);
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}

type Flow = "main" | "sched";

function mount(root: HTMLElement): void {
  const topic: Topic | undefined = guideTopics[root.dataset.guide ?? ""];
  const logQ = root.querySelector<HTMLElement>("[data-gc-log]");
  const resetQ = root.querySelector<HTMLButtonElement>("[data-gc-reset]");
  if (!topic || !logQ || !resetQ) return;
  const log: HTMLElement = logQ;
  const resetBtn: HTMLButtonElement = resetQ;
  const T: Topic = topic;

  const KEY = `jp-guide-${T.id}`;
  let answers: Answers = {};
  let editing: { flow: Flow; id: string } | null = null;
  let resultSent = false;
  let resume: Answers | null = null;
  /** 결과 평가: ask(처음) → why("원하는 답이 없었어요"를 누름) → done. render 가 다시 그려도 이어지게 여기 둔다 */
  const resultFb: { v: "ask" | "why" | "done" } = { v: "ask" };
  /** 날짜 흐름: idle(묻기 전) · open(진행 중) · declined(괜찮아요) */
  let sched: { stage: "idle" | "open" | "declined"; answers: Answers; sent: boolean } = { stage: "idle", answers: {}, sent: false };

  // ----- 저장(저장이 안 돼도 동작한다) — 앞 질문의 답만. 날짜·질문 글은 저장하지 않는다 -----
  const load = (): Answers => {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? sanitizeAnswers(T, (JSON.parse(raw) as { a?: unknown }).a) : {};
    } catch {
      return {};
    }
  };
  const save = () => {
    try {
      if (Object.keys(answers).length) localStorage.setItem(KEY, JSON.stringify({ v: 1, a: answers }));
      else localStorage.removeItem(KEY);
    } catch {
      /* 저장소를 못 써도 괜찮다 */
    }
  };
  const clearSaved = () => {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* 무시 */
    }
  };

  // ----- 말풍선 -----
  const botIn = (host: HTMLElement, ...children: (Node | string)[]): HTMLElement => {
    const row = h("div", "gc-bot");
    row.append(h("span", "gc-ava", "JU"));
    const body = h("div", "gc-body");
    body.append(...children);
    row.append(body);
    host.append(row);
    return body;
  };
  const bot = (...children: (Node | string)[]) => botIn(log, ...children);
  const userIn = (host: HTMLElement, text: string, onEdit?: () => void): void => {
    const row = h("div", "gc-user");
    row.append(h("span", "gc-user-text", text));
    if (onEdit) {
      const b = h("button", "gc-edit", "고치기");
      b.type = "button";
      b.setAttribute("aria-label", `${text} 답 고치기`);
      b.addEventListener("click", onEdit);
      row.append(b);
    }
    host.append(row);
  };

  // ----- 용어 칩 — 글 속 용어를 눌러서 뜻을 본다 -----
  function termBox(text: string): HTMLElement | null {
    const found = termsIn(T.terms ?? [], text);
    if (!found.length) return null;
    const box = h("div", "gc-terms");
    box.append(h("p", "gc-terms-label", "용어 뜻 보기"));
    const row = h("div", "gc-chips");
    const out = h("div", "gc-term-out");
    out.setAttribute("aria-live", "polite");
    out.hidden = true;
    let openId = "";
    const btns: HTMLButtonElement[] = [];
    for (const t of found) {
      const b = h("button", "gc-chip", t.term);
      b.type = "button";
      b.setAttribute("aria-expanded", "false");
      b.addEventListener("click", () => {
        const same = openId === t.id;
        openId = same ? "" : t.id;
        for (const x of btns) x.setAttribute("aria-expanded", "false");
        out.replaceChildren();
        out.hidden = same;
        if (same) return;
        b.setAttribute("aria-expanded", "true");
        out.append(h("p", undefined, t.d));
        const foot = h("p", "gc-hint");
        if (t.source) {
          foot.append("기금포털 원문에 있는 뜻을 쉽게 옮겼어요. ", link("원문 보기", t.source));
        } else {
          foot.textContent = "원문에 정의가 없는 말이라 JU포켓이 일반적인 뜻만 적었어요.";
        }
        out.append(foot);
      });
      btns.push(b);
      row.append(b);
    }
    box.append(row, out);
    return box;
  }

  // ----- 입력 -----
  function choiceControls(step: Step, store: Answers, onSubmit: (s: Step, v: string | number) => void): HTMLElement {
    const opts = h("div", "gc-opts");
    opts.setAttribute("role", "group");
    for (const o of stepOptions(step, store)) {
      const b = h("button");
      b.type = "button";
      b.append(h("b", undefined, o.label));
      if (o.hint) b.append(h("small", undefined, o.hint));
      if (store[step.id] === o.value) b.setAttribute("aria-pressed", "true");
      b.addEventListener("click", () => onSubmit(step, o.value));
      opts.append(b);
    }
    return opts;
  }

  function numberControls(step: Step, store: Answers, onSubmit: (s: Step, v: string | number) => void): HTMLElement {
    const form = h("form", "gc-num");
    form.noValidate = true;
    const id = `gc-${T.id}-${step.id}`;
    const label = h("label", "gc-sr", stepText(step, store));
    label.htmlFor = id;
    const input = h("input");
    input.id = id;
    input.type = "text";
    input.inputMode = "numeric";
    input.autocomplete = "off";
    input.enterKeyHint = "done";
    const cur = store[step.id];
    if (typeof cur === "number") input.value = cur.toLocaleString("ko-KR");
    const unit = h("span", "gc-unit", step.unit ?? "");
    const preview = h("p", "gc-preview");
    preview.setAttribute("aria-live", "polite");
    const err = h("p", "gc-err");
    err.setAttribute("role", "alert");
    err.hidden = true;
    const confirmBox = h("div", "gc-confirm");
    confirmBox.setAttribute("role", "alert");
    confirmBox.hidden = true;
    const go = h("button", "gc-go", "다음");
    go.type = "submit";

    /** 숫자만 있으면 정수(쉼표·공백은 허용), 아니면 null */
    const parse = (): number | null => {
      const t = input.value.replace(/[,\s]/g, "");
      return /^\d+$/.test(t) ? Number(t) : null;
    };
    const showError = (msg: string) => {
      err.textContent = msg;
      err.hidden = false;
      input.setAttribute("aria-invalid", "true");
    };
    const clearError = () => {
      err.hidden = true;
      confirmBox.hidden = true;
      input.removeAttribute("aria-invalid");
    };
    const showPreview = () => {
      const n = parse();
      preview.textContent = n !== null && step.format === "manwon" ? formatManwon(n) : "";
    };
    input.addEventListener("input", () => {
      clearError();
      const n = parse();
      if (n !== null) {
        // 숫자만 있으면 천 단위 쉼표를 넣어 읽기 쉽게
        const shown = n.toLocaleString("ko-KR");
        if (input.value !== shown) input.value = shown;
      } else if (input.value.trim() !== "") {
        // 글자·기호가 섞이면 버리지 않고 바로 이유를 말한다("3천"이 3만원으로 접수되는 일을 막는다)
        const msg = inputError(step, input.value);
        if (msg) showError(msg);
      }
      showPreview();
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const msg = inputError(step, input.value);
      if (msg) {
        showError(msg);
        input.focus();
        return;
      }
      const n = parse()!;
      if (step.confirmOver !== undefined && n > step.confirmOver) {
        // 상식 밖으로 큰 값은 단위를 한 번 되묻는다 — 만원 단위라 "3,600,000"이 360억원이 되는 실수가 잦다
        confirmBox.replaceChildren();
        confirmBox.append(h("p", "gc-q", `만원 단위예요. ${formatManwon(n)}이 맞나요?`));
        const row = h("div", "gc-opts gc-fb-row");
        const yes = h("button", undefined, "네, 맞아요");
        yes.type = "button";
        yes.addEventListener("click", () => onSubmit(step, n));
        const no = h("button", undefined, "다시 입력");
        no.type = "button";
        no.addEventListener("click", () => {
          confirmBox.hidden = true;
          input.focus();
          input.select();
        });
        row.append(yes, no);
        confirmBox.append(row);
        confirmBox.hidden = false;
        return;
      }
      onSubmit(step, n);
    });
    showPreview();
    const row = h("div", "gc-num-row");
    row.append(input, unit, go);
    form.append(label, row, preview, err, confirmBox);
    return form;
  }

  /**
   * 목록에서 고르는 입력(시도·시군구 등 선택지가 많을 때). 모바일에서는 기기의 선택창이 뜬다.
   * 선택지가 많으면(20개 초과) 이름으로 걸러 볼 수 있는 검색 칸이 위에 붙는다.
   */
  function selectControls(step: Step, store: Answers, onSubmit: (s: Step, v: string | number) => void): HTMLElement {
    const form = h("form", "gc-num gc-select");
    form.noValidate = true;
    const id = `gc-${T.id}-${step.id}`;
    const opts = stepOptions(step, store);
    const label = h("label", "gc-sr", stepText(step, store));
    label.htmlFor = id;
    const sel = h("select");
    sel.id = id;
    const err = h("p", "gc-err");
    err.setAttribute("role", "alert");
    err.hidden = true;
    const cur = typeof store[step.id] === "string" ? (store[step.id] as string) : "";
    const fill = (q: string) => {
      const keep = sel.value || cur;
      sel.replaceChildren();
      const ph = h("option", undefined, step.placeholder ?? "골라 주세요");
      ph.value = "";
      sel.append(ph);
      const hit = opts.filter((o) => !q || o.label.replace(/\s/g, "").includes(q.replace(/\s/g, "")));
      for (const o of hit) {
        const op = h("option", undefined, o.label);
        op.value = o.value;
        sel.append(op);
      }
      sel.value = hit.some((o) => o.value === keep) ? keep : hit.length === 1 && q ? hit[0].value : "";
    };
    const row = h("div", "gc-num-row");
    const kids: HTMLElement[] = [label];
    if (opts.length > 20) {
      const find = h("input", "gc-find");
      find.type = "search";
      find.placeholder = "이름으로 찾기";
      find.setAttribute("aria-label", `${stepText(step, store)} 이름으로 찾기`);
      find.autocomplete = "off";
      find.addEventListener("input", () => fill(find.value.trim()));
      kids.push(find);
    }
    fill("");
    sel.addEventListener("change", () => {
      err.hidden = true;
      sel.removeAttribute("aria-invalid");
    });
    const go = h("button", "gc-go", "확인");
    go.type = "submit";
    row.append(sel, go);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = normalizeAnswer(step, sel.value, store);
      if (v === null) {
        err.textContent = "목록에서 하나를 골라 주세요.";
        err.hidden = false;
        sel.setAttribute("aria-invalid", "true");
        sel.focus();
        return;
      }
      onSubmit(step, v);
    });
    form.append(...kids, row, err);
    return form;
  }

  /** 날짜 입력 — 달력으로 고른다. 확인하면 'YYYY-MM-DD' 로 낸다(브라우저에만 둔다) */
  function dateControls(step: Step, store: Answers, onSubmit: (s: Step, v: string | number) => void): HTMLElement {
    const form = h("form", "gc-num gc-date");
    form.noValidate = true;
    const id = `gc-${T.id}-${step.id}`;
    const label = h("label", "gc-sr", stepText(step, store));
    label.htmlFor = id;
    const input = h("input");
    input.id = id;
    input.type = "date";
    input.min = "2000-01-01";
    input.max = "2099-12-31";
    const cur = store[step.id];
    if (typeof cur === "string") input.value = cur;
    const go = h("button", "gc-go", "확인");
    go.type = "submit";
    const err = h("p", "gc-err");
    err.setAttribute("role", "alert");
    err.hidden = true;
    input.addEventListener("input", () => {
      err.hidden = true;
      input.removeAttribute("aria-invalid");
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = normalizeAnswer(step, input.value);
      if (v === null) {
        err.textContent = "날짜를 골라 주세요.";
        err.hidden = false;
        input.setAttribute("aria-invalid", "true");
        input.focus();
        return;
      }
      onSubmit(step, v);
    });
    const row = h("div", "gc-num-row");
    row.append(input, go);
    form.append(label, row, err);
    return form;
  }

  // ----- 질문(두 흐름 공통) -----
  function question(step: Step, active: boolean, store: Answers, flow: Flow, onSubmit: (s: Step, v: string | number) => void): void {
    const text = stepText(step, store);
    const kids: (Node | string)[] = [h("p", "gc-q", text)];
    const hint = stepHint(step, store);
    if (hint) kids.push(h("p", "gc-hint", hint));
    if (active) kids.push(step.kind === "choice" ? choiceControls(step, store, onSubmit) : step.kind === "select" ? selectControls(step, store, onSubmit) : step.kind === "date" ? dateControls(step, store, onSubmit) : numberControls(step, store, onSubmit));
    if (active) {
      const tb = termBox(`${text} ${hint} ${step.kind === "select" ? "" : stepOptions(step, store).map((o) => `${o.label} ${o.hint ?? ""}`).join(" ")}`);
      if (tb) kids.push(tb);
    }
    if (active && editing && editing.flow === flow && editing.id === step.id) {
      const cancel = h("button", "gc-cancel", "고치지 않고 돌아가기");
      cancel.type = "button";
      cancel.addEventListener("click", () => {
        editing = null;
        render(true);
      });
      kids.push(cancel);
    }
    const body = bot(...kids);
    if (active) body.dataset.active = "1";
  }

  /** 한 흐름의 질문들을 그린다. 끝까지 답했으면 true */
  function flowSteps(steps: Step[], store: Answers, flow: Flow, onSubmit: (s: Step, v: string | number) => void): boolean {
    for (const step of visibleSteps({ steps }, store)) {
      const v = store[step.id];
      const isEditing = editing !== null && editing.flow === flow && editing.id === step.id;
      if (v !== undefined && !isEditing) {
        question(step, false, store, flow, onSubmit);
        userIn(log, answerLabel(step, v, store), () => {
          editing = { flow, id: step.id };
          render(true);
        });
        continue;
      }
      question(step, true, store, flow, onSubmit);
      if (v === undefined) return false;
      // 고치는 중이면 뒤 질문은 그대로 보여 준다
    }
    return true;
  }

  function submitMain(step: Step, value: string | number): void {
    const prev = answers[step.id];
    const changed = prev !== value;
    answers[step.id] = value;
    // 이미 답한 질문을 고쳤으면, 그 답에 기대던 질문(예: 혼인 상태 → 소득)은 다시 묻는다
    if (changed && prev !== undefined) answers = clearDependents(T, answers, step.id);
    answers = pruneAnswers(T, answers);
    editing = null;
    if (changed) sched = { stage: "idle", answers: {}, sent: false };
    save();
    const done = isComplete(T, answers);
    render(true);
    if (done && !resultSent) {
      resultSent = true;
      track("guide_result", T.id);
    }
  }

  // ----- 결과 -----
  function docsBox(d: DocGuide): HTMLElement {
    const el = h("details", "gc-docs");
    el.append(h("summary", undefined, "준비할 서류 보기"));
    el.append(h("p", "gc-card-sub", "신청 방법"));
    const ap = h("ul", "gc-list");
    for (const t of d.apply) ap.append(h("li", undefined, t));
    el.append(ap);
    el.append(h("p", "gc-card-sub", "이용 절차"));
    const ol = h("ol", "gc-list");
    for (const t of d.steps) ol.append(h("li", undefined, t));
    el.append(ol);
    el.append(h("p", "gc-card-sub", "준비 서류"));
    for (const g of d.groups) {
      el.append(h("p", "gc-doc-group", g.group));
      const ul = h("ul", "gc-list");
      for (const t of g.items) ul.append(h("li", undefined, t));
      el.append(ul);
    }
    for (const t of d.extra) el.append(h("p", "gc-hint", t));
    const foot = h("p", "gc-card-foot");
    foot.append(link("기금포털 이용절차 및 준비서류 원문", d.url));
    el.append(foot);
    return el;
  }

  function card(r: Result): HTMLElement {
    const el = h("article", `gc-card gc-${r.status}`);
    const head = h("div", "gc-card-head");
    head.append(h("span", "gc-badge", STATUS_LABEL[r.status]), h("h3", "gc-card-name", r.name));
    el.append(head);
    if (r.reasons.length) {
      el.append(h("p", "gc-card-sub", r.status === "out" ? "벗어나는 조건" : "확인이 필요한 이유"));
      const ul = h("ul", "gc-list");
      for (const t of r.reasons) ul.append(h("li", undefined, t));
      el.append(ul);
    }
    if (r.figures.length) {
      const dl = h("dl", "gc-figs");
      for (const f of r.figures) {
        const row = h("div");
        row.append(h("dt", undefined, f.label), h("dd", undefined, f.value));
        dl.append(row);
      }
      el.append(dl);
    }
    if (r.checks.length) {
      el.append(h("p", "gc-card-sub", "신청 전에 확인할 조건"));
      const ul = h("ul", "gc-list");
      for (const t of r.checks) ul.append(h("li", undefined, t));
      el.append(ul);
    }
    if (r.docs) el.append(docsBox(r.docs));
    if (r.notes.length) {
      const d = h("details", "gc-notes");
      d.append(h("summary", undefined, "참고"));
      const ul = h("ul", "gc-list");
      for (const t of r.notes) ul.append(h("li", undefined, t));
      d.append(ul);
      el.append(d);
    }
    const tb = termBox([r.name, ...r.reasons, ...r.checks, ...r.notes, ...r.figures.map((f) => f.label)].join(" "));
    if (tb) el.append(tb);
    const foot = h("p", "gc-card-foot");
    foot.append(link(`${T.sourceName} 공식 안내 보기`, r.url), h("span", undefined, ` · 확인일 ${r.verifiedOn}`));
    el.append(foot);
    return el;
  }

  function sectionBox(s: Section): HTMLElement {
    const box = h("section", "gc-sec");
    box.append(h("h3", "gc-sec-title", s.title));
    if (s.note) box.append(h("p", "gc-hint", s.note));
    const ul = h("ul", "gc-list");
    for (const it of s.items) {
      const li = h("li");
      if (it.url) li.append(link(it.text, it.url));
      else li.append(it.text);
      if (it.sub) li.append(h("span", "gc-sub", ` · ${it.sub}`));
      ul.append(li);
    }
    box.append(ul);
    return box;
  }

  /**
   * 평가 — "도움이 됐어요" / "원하는 답이 없었어요". 뒤엣것을 누르면 이유를 버튼으로 받는다(글은 받지 않는다).
   * 결과(origin r)와 미리 준비한 답(origin a)에 같은 모양으로 붙는다. 서버에는 이벤트 이름과 주제 id(+이유 id)만 간다.
   */
  function feedbackWidget(origin: "r" | "a", state: { v: "ask" | "why" | "done" }, onChange?: () => void): HTMLElement {
    const box = h("div", "gc-fb");
    const k = origin === "a" ? `${T.id}.a` : T.id;
    const prefix = origin === "a" ? "a-" : "";
    const paint = () => {
      box.replaceChildren();
      if (state.v === "done") {
        box.append(h("p", "gc-hint", "의견 고마워요. 적은 글은 받지 않고, 누른 버튼만 횟수로 세요."));
        return;
      }
      if (state.v === "why") {
        box.append(h("p", "gc-q", "어떤 점이 아쉬웠나요?"));
        const row = h("div", "gc-opts gc-fb-row");
        for (const w of UNHELPFUL_WHY) {
          const b = h("button", undefined, w.label);
          b.type = "button";
          b.addEventListener("click", () => {
            state.v = "done";
            track("guide_unhelpful_why", `${T.id}.${prefix}${w.id}`);
            paint();
            onChange?.();
          });
          row.append(b);
        }
        box.append(row);
        return;
      }
      box.append(h("p", "gc-q", origin === "a" ? "이 답이 도움이 됐나요?" : "이 결과가 도움이 됐나요?"));
      const row = h("div", "gc-opts gc-fb-row");
      for (const [label, name] of [
        ["도움이 됐어요", "guide_helpful"],
        ["원하는 답이 없었어요", "guide_unhelpful"],
      ] as const) {
        const b = h("button", undefined, label);
        b.type = "button";
        b.addEventListener("click", () => {
          track(name, k);
          state.v = name === "guide_helpful" ? "done" : "why";
          paint();
          onChange?.();
        });
        row.append(b);
      }
      box.append(row);
    };
    paint();
    return box;
  }

  // ----- 날짜 흐름 -----
  function scheduleCard(def: Schedule, res: ScheduleResult): HTMLElement {
    void def;
    const el = h("article", "gc-card gc-sched");
    const head = h("div", "gc-card-head");
    head.append(h("span", "gc-badge", "신청 기한"), h("h3", "gc-card-name", "날짜로 계산한 신청 기한"));
    el.append(head);
    const ul = h("ul", "gc-sched-list");
    for (const it of res.items) {
      const li = h("li", "gc-sched-row");
      li.append(link(it.title, it.url));
      if (it.dateText) {
        const when = h("p", "gc-sched-when");
        when.append(h("b", undefined, it.dateText));
        if (it.dday) when.append(h("span", "gc-badge", it.dday));
        li.append(when);
      }
      for (const t of it.lines) li.append(h("p", "gc-hint", t));
      ul.append(li);
    }
    el.append(ul);
    if (res.notes.length) {
      const n = h("ul", "gc-list");
      for (const t of res.notes) n.append(h("li", undefined, t));
      el.append(n);
    }
    const tb = termBox(res.notes.join(" "));
    if (tb) el.append(tb);
    el.append(h("p", "gc-card-foot", `기금포털 상품 안내의 '신청시기' 원문 기준 · 확인일 ${T.verifiedOn}. 날짜는 이 브라우저 안에서만 계산해요.`));
    return el;
  }

  function scheduleSection(): void {
    const def = T.schedule?.(answers) ?? null;
    if (!def) return;
    if (sched.stage === "idle") {
      const opts = h("div", "gc-opts");
      const yes = h("button");
      yes.type = "button";
      yes.append(h("b", undefined, def.yes));
      yes.addEventListener("click", () => {
        sched.stage = "open";
        render(true);
      });
      const no = h("button");
      no.type = "button";
      no.append(h("b", undefined, def.no));
      no.addEventListener("click", () => {
        sched.stage = "declined";
        render(false);
      });
      opts.append(yes, no);
      bot(h("p", "gc-q", def.prompt), h("p", "gc-hint", "잔금일 같은 날짜를 넣으면 마감일을 날짜와 요일, 남은 날로 보여 줘요. 넣은 날짜는 서버로 보내지 않아요."), opts);
      return;
    }
    if (sched.stage === "declined") {
      const b = h("button", "gc-cancel", "신청 기한을 날짜로 보기");
      b.type = "button";
      b.addEventListener("click", () => {
        sched.stage = "open";
        render(true);
      });
      log.append(b);
      return;
    }
    const finished = flowSteps(def.steps, sched.answers, "sched", (step, value) => {
      sched.answers[step.id] = value;
      sched.answers = pruneAnswers({ steps: def.steps }, sched.answers);
      editing = null;
      const done = isComplete({ steps: def.steps }, sched.answers);
      render(true);
      if (done && !sched.sent) {
        sched.sent = true;
        track("guide_schedule", T.id);
      }
    });
    if (finished && editing === null) {
      const res = def.compute(sched.answers, todayDay());
      const body = bot(h("p", "gc-q", "신청 기한을 날짜로 계산했어요."));
      body.dataset.result = "1";
      body.tabIndex = -1;
      log.append(scheduleCard(def, res));
    }
  }

  // ----- 이 지역 최근 실거래(주제가 market 을 낼 때) -----
  /**
   * 처음에는 접힌 버튼만 보인다. 누르면 그때 워커(api)에서 집계를 받아 온다 — 누르기 전에는 아무것도 부르지 않는다.
   * 보내는 것은 시군구 코드와 전세·월세 구분뿐. 결과가 다시 그려져도 같은 지역이면 받은 값을 그대로 쓴다.
   */
  type MarketStage = "closed" | "loading" | "ok" | FailKind;
  const market: { key: string; stage: MarketStage; data: RentStatsResponse | null; pick: string; paint: (() => void) | null } = { key: "", stage: "closed", data: null, pick: "", paint: null };

  async function loadMarket(req: MarketRequest): Promise<void> {
    market.stage = "loading";
    market.paint?.();
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 40_000);
    try {
      const url = endpoint(PUSH_API, req.sgg, req.kind, new URLSearchParams(location.search).get("rentApi"), location.hostname);
      const res = await fetch(url, { signal: ctl.signal });
      const body: unknown = await res.json().catch(() => null);
      const parsed = res.status === 200 ? parseStats(body) : null;
      if (parsed) {
        market.data = parsed;
        market.stage = "ok";
      } else {
        market.stage = res.status === 200 ? "error" : failKind(res.status);
      }
    } catch {
      market.stage = "error";
    } finally {
      clearTimeout(timer);
    }
    market.paint?.();
  }

  function marketTable(r: RentStatsResponse, t: HouseType): HTMLElement {
    const wolse = r.kind === "wolse";
    const wrap = h("div", "gc-table-wrap");
    const table = h("table", "gc-table");
    table.append(h("caption", undefined, `${totalText(r, t)} 가운데 면적 구간별`));
    const head = h("tr");
    for (const c of ["전용면적", "건수", "보증금 중간값", "보증금 범위(25~75%)", ...(wolse ? ["월세 중간값"] : [])]) {
      const th = h("th", undefined, c);
      th.scope = "col";
      head.append(th);
    }
    const thead = h("thead");
    thead.append(head);
    table.append(thead);
    const tb = h("tbody");
    for (const b of r.types[t].bands as BandStat[]) {
      const tr = h("tr");
      const th = h("th", undefined, b.label);
      th.scope = "row";
      const cell = (text: string, label: string): HTMLTableCellElement => {
        const td = h("td", undefined, text);
        td.dataset.label = label; // 좁은 화면에서는 머리글 대신 이 이름이 앞에 붙는다
        return td;
      };
      tr.append(th, cell(`${b.n.toLocaleString("ko-KR")}건`, "건수"));
      if (b.median === undefined || b.q1 === undefined || b.q3 === undefined) {
        const td = h("td", "gc-few", "10건 미만이라 값은 생략해요");
        td.colSpan = wolse ? 3 : 2;
        tr.append(td);
      } else {
        const range = cell(rangeText(b.q1, b.q3), "보증금 범위(25~75%)");
        if (b.min !== undefined && b.max !== undefined) range.append(h("small", undefined, `가장 낮은 ${formatManwon(b.min)} · 가장 높은 ${formatManwon(b.max)}`));
        tr.append(cell(formatManwon(b.median), "보증금 중간값"), range);
        if (wolse) tr.append(cell(b.rentMedian !== undefined ? formatManwon(b.rentMedian) : "-", "월세 중간값"));
      }
      tb.append(tr);
    }
    table.append(tb);
    wrap.append(table);
    return wrap;
  }

  function marketSection(req: MarketRequest): HTMLElement {
    const key = `${req.sgg}|${req.kind}`;
    if (market.key !== key) {
      market.key = key;
      market.stage = "closed";
      market.data = null;
      market.pick = "";
    }
    const box = h("section", "gc-sec gc-market");
    box.setAttribute("aria-label", "이 지역 최근 실거래");
    box.append(h("h3", "gc-sec-title", "이 지역 최근 실거래"));
    const btn = h("button", "gc-action gc-market-btn", openLabel(req.name, req.kind));
    btn.type = "button";
    const out = h("div", "gc-market-out");
    out.setAttribute("aria-live", "polite");
    box.append(btn, out);
    const kindWord = req.kind === "jeonse" ? "전세" : "월세";

    const paint = () => {
      const open = market.stage !== "closed";
      btn.setAttribute("aria-expanded", String(open));
      btn.disabled = market.stage === "loading";
      out.replaceChildren();
      out.hidden = !open;
      if (!open) return;
      if (market.stage === "loading") {
        out.append(h("p", "gc-hint", "불러오는 중이에요. 처음 보는 지역은 10초쯤 걸릴 수 있어요."));
        return;
      }
      if (market.stage !== "ok" || !market.data) {
        const kind: FailKind = market.stage === "ok" || market.stage === "closed" || market.stage === "loading" ? "error" : market.stage;
        out.append(h("p", "gc-q", FAIL_TEXT[kind]));
        if (kind === "error" || kind === "warming") {
          const retry = h("button", "gc-action", "다시 불러오기");
          retry.type = "button";
          retry.addEventListener("click", () => void loadMarket(req));
          out.append(retry);
        }
        out.append(h("p", "gc-hint", NOTES.privacy));
        return;
      }
      const r = market.data!;
      if (isEmpty(r)) {
        out.append(h("p", "gc-q", `${periodText(r.months)}에 신고된 ${req.name} ${kindWord} 거래가 없어요.`));
      } else {
        out.append(h("p", "gc-q", `${req.name}에서 최근 신고된 ${kindWord} 실거래예요.`));
        for (const t of TYPES) {
          if (r.types[t].total === 0) {
            out.append(h("p", "gc-hint", `${TYPE_LABEL[t]}: 신고된 거래가 없어요.`));
            continue;
          }
          out.append(marketTable(r, t), h("p", "gc-hint", `달별 건수 - ${byMonthText(r, t)}`));
        }
        if (!hasValues(r)) out.append(h("p", "gc-hint", "구간마다 10건이 안 돼서 값은 보여 드리지 못해요. 건수만 알려 드려요."));
      }
      // 사용자가 넣은 보증금과의 비교 — 보증금은 이 브라우저 안에서만 쓴다. 사실만 한 줄
      const cmp = comparable(r);
      if (req.deposit !== undefined && cmp.length) {
        const wrap = h("div", "gc-compare");
        const id = `gc-${T.id}-cmp`;
        const lab = h("label", "gc-q", "내 집과 비슷한 종류·면적 구간을 고르면 넣으신 보증금과 견줘 드려요.");
        lab.htmlFor = id;
        const sel = h("select");
        sel.id = id;
        const ph = h("option", undefined, "종류·면적 구간 고르기");
        ph.value = "";
        sel.append(ph);
        for (const c of cmp) {
          const op = h("option", undefined, c.label);
          op.value = c.value;
          sel.append(op);
        }
        sel.value = cmp.some((c) => c.value === market.pick) ? market.pick : "";
        const line = h("p", "gc-compare-line");
        line.setAttribute("aria-live", "polite");
        const show = () => {
          const p = pickBand(r, sel.value);
          line.textContent = p && p.stat.median !== undefined ? compareLine(req.deposit!, p.stat.median) : "";
        };
        sel.addEventListener("change", () => {
          market.pick = sel.value;
          show();
        });
        show();
        wrap.append(lab, sel, line);
        out.append(wrap);
      }
      const src = h("p", "gc-card-foot");
      src.append(`출처: ${r.source} · 기간 ${periodText(r.months)}(이번 달 포함) · 기준일 ${dateText(r.asOf)} · 신고된 거래 ${TYPES.map((t) => totalText(r, t)).join(", ")}`);
      out.append(src, h("p", "gc-hint", NOTES.late), h("p", "gc-hint", NOTES.few), h("p", "gc-hint", NOTES.fact), h("p", "gc-hint", NOTES.privacy));
    };
    market.paint = paint;
    btn.addEventListener("click", () => {
      if (market.stage !== "closed") {
        // 접기 — 받은 값은 그대로 두고 다시 누르면 바로 보인다
        market.stage = "closed";
        paint();
        return;
      }
      track("guide_market_open", T.id);
      if (market.data) {
        market.stage = "ok";
        paint();
      } else {
        void loadMarket(req);
      }
    });
    paint();
    return box;
  }

  /**
   * "우리 지역 추가 지원" — 결과가 나오면 그 시도의 정적 파일 하나만 받아 시군구 → 시도 순으로 보여 준다(처음 5건, 더 보기).
   * 전국 제도는 접어 두고, 펼칠 때 그 파일을 받는다. 파일을 못 받으면 주제가 준 fallback(손으로 넣은 목록)을 보여 주고, 그것도 없으면 구역을 숨긴다.
   * 목록과 정부24 링크만 보여 준다 — 자격 판정은 하지 않는다.
   */
  type SupportStage = "loading" | "ok" | "fail";
  const support: { key: string; stage: SupportStage; file: SupportFile | null; nation: SupportFile | null; nationStage: "closed" | "loading" | "ok" | "fail"; more: boolean; opened: boolean } = {
    key: "", stage: "loading", file: null, nation: null, nationStage: "closed", more: false, opened: false,
  };

  async function fetchSupportFile(url: string): Promise<SupportFile | null> {
    let p = supportCache.get(url);
    if (!p) {
      p = (async () => {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 15_000);
        try {
          const res = await fetch(url, { signal: ctl.signal });
          return res.ok ? parseSupportFile(await res.json().catch(() => null)) : null;
        } catch {
          return null;
        } finally {
          clearTimeout(timer);
        }
      })();
      supportCache.set(url, p);
      void p.then((f) => {
        if (!f) supportCache.delete(url); // 실패는 기억하지 않는다 — 다시 결과를 보면 다시 시도
      });
    }
    return p;
  }

  function supportItem(it: SupportItem): HTMLElement {
    const li = h("li", "gc-sup-item");
    li.append(h("p", "gc-sup-name", it.name), h("p", "gc-hint", it.org));
    if (it.what) li.append(h("p", "gc-sup-what", it.what));
    if (it.deadline) li.append(h("p", "gc-hint", `신청 기한: ${it.deadline}`));
    const a = link(SUPPORT_NOTES.linkLabel, it.url);
    a.addEventListener("click", () => track("guide_support_click", `${T.id}.link`));
    const p = h("p", "gc-sup-link");
    p.append(a);
    li.append(p);
    return li;
  }

  function supportSection(req: SupportRequest): HTMLElement {
    const key = `${req.sidoCode}|${req.sgg ?? ""}|${req.kind}`;
    if (support.key !== key) {
      support.key = key;
      support.stage = "loading";
      support.file = null;
      support.nation = null;
      support.nationStage = "closed";
      support.more = false;
      support.opened = false;
    }
    const box = h("section", "gc-sec gc-support");
    box.setAttribute("aria-label", "우리 지역 추가 지원");
    box.setAttribute("aria-live", "polite");

    const paint = () => {
      box.replaceChildren();
      box.hidden = false;
      if (support.stage === "fail") {
        if (req.fallback) box.append(...sectionBox(req.fallback).childNodes);
        else box.hidden = true;
        return;
      }
      box.append(h("h3", "gc-sec-title", "우리 지역 추가 지원"));
      if (support.stage === "loading" || !support.file) {
        box.append(h("p", "gc-hint", "불러오는 중이에요."));
        return;
      }
      const pick = pickSupport(support.file.items, { sgg: req.sgg, kind: req.kind });
      const list = [...pick.local, ...pick.sido];
      box.append(h("p", "gc-hint", countLine({ localName: req.sgg ? req.sggName : undefined, nLocal: pick.local.length, sidoName: req.sido, nSido: pick.sido.length })));
      if (!support.opened && list.length) {
        support.opened = true;
        track("guide_support_open", T.id);
      }
      if (!list.length) box.append(h("p", "gc-hint", "이 지역에서 골라 둔 지원이 아직 없어요. 아래 전국 지원이나 정부24에서 직접 찾아 보세요."));
      else {
        const ul = h("ul", "gc-list gc-sup-list");
        for (const it of support.more ? list : list.slice(0, SHOW_FIRST)) ul.append(supportItem(it));
        box.append(ul);
      }
      if (list.length > SHOW_FIRST && !support.more) {
        const more = h("button", "gc-action", `더 보기 (${list.length - SHOW_FIRST}건)`);
        more.type = "button";
        more.addEventListener("click", () => {
          support.more = true;
          track("guide_support_click", `${T.id}.more`);
          paint();
        });
        box.append(more);
      }
      // 전국 지원 — 접어 두고, 펼칠 때 받는다
      const det = h("details", "gc-sup-nation");
      det.append(h("summary", undefined, "전국 지원 보기"));
      det.open = support.nationStage !== "closed";
      const body = h("div", "gc-sup-body");
      det.append(body);
      const paintNation = () => {
        body.replaceChildren();
        if (support.nationStage === "loading") body.append(h("p", "gc-hint", "불러오는 중이에요."));
        else if (support.nationStage === "fail") body.append(h("p", "gc-hint", "전국 지원을 불러오지 못했어요. 정부24에서 직접 찾아 보세요."));
        else if (support.nationStage === "ok" && support.nation) {
          const nl = pickNation(support.nation.items, { kind: req.kind });
          body.append(h("p", "gc-hint", `전국 지원 ${nl.length}건`));
          const nul = h("ul", "gc-list gc-sup-list");
          for (const it of nl) nul.append(supportItem(it));
          body.append(nul);
        }
      };
      det.addEventListener("toggle", () => {
        if (!det.open || support.nationStage !== "closed") return;
        track("guide_support_click", `${T.id}.nation`);
        support.nationStage = "loading";
        paintNation();
        void fetchSupportFile(NATION_URL).then((f) => {
          support.nation = f;
          support.nationStage = f ? "ok" : "fail";
          paintNation();
        });
      });
      paintNation();
      box.append(det);
      box.append(
        h("p", "gc-card-foot", supportSourceLine(support.file.fetchedAt)),
        h("p", "gc-hint", SUPPORT_NOTES.changes),
        h("p", "gc-hint", SUPPORT_NOTES.notJudged),
      );
    };
    paint();
    if (support.stage === "loading") {
      void fetchSupportFile(supportUrl(req.sidoCode)).then((f) => {
        if (support.key !== key) return;
        support.file = f;
        support.stage = f ? "ok" : "fail";
        paint();
      });
    }
    return box;
  }

  /** 결과 아래에서 쓰는 처음부터 다시 */
  function doReset(): void {
    answers = {};
    market.key = "";
    editing = null;
    resume = null;
    resultSent = false;
    resultFb.v = "ask";
    sched = { stage: "idle", answers: {}, sent: false };
    clearSaved();
    render(true);
    root.scrollIntoView({ block: "start", behavior: reduceMotion() ? "auto" : "smooth" });
  }

  function results(): void {
    const all = sortResults(T.evaluate(answers));
    const fit = all.filter((r) => r.status === "fit");
    const check = all.filter((r) => r.status === "check");
    const out = all.filter((r) => r.status === "out");

    const head: (Node | string)[] = [
      h("p", "gc-q", fit.length ? `조건에 맞아 보이는 것이 ${fit.length}개 있어요.` : "조건에 맞아 보이는 것이 아직 없어요."),
      h("p", "gc-hint", `확인이 필요한 것 ${check.length}개, 조건을 벗어나는 것 ${out.length}개예요.`),
    ];
    if (!fit.length) {
      const p = h("p", "gc-hint", T.empty.text + " ");
      p.append(link(T.empty.linkLabel, T.empty.url));
      head.push(p);
    }
    // 내 답 요약 — 무엇을 넣고 본 결과인지 한눈에
    const sum = T.summary?.(answers) ?? [];
    if (sum.length) {
      const box = h("div", "gc-summary");
      box.append(h("p", "gc-card-sub", "내가 고른 답"));
      const row = h("ul", "gc-sum-row");
      for (const t of sum) row.append(h("li", "gc-sum-chip", t));
      box.append(row);
      head.push(box);
    }
    // 지금 할 일 — 맞아 보이거나 확인이 필요한 대출이 있을 때만
    const todo = T.todo?.(answers, all) ?? [];
    if (todo.length) {
      const box = h("div", "gc-todo");
      box.append(h("p", "gc-card-sub", "지금 할 일"));
      const ol = h("ol", "gc-list");
      for (const t of todo) ol.append(h("li", undefined, t));
      box.append(ol);
      head.push(box);
    }
    const body = bot(...head);
    body.dataset.result = "1";
    body.tabIndex = -1;

    const wrap = h("div", "gc-results");
    for (const r of [...fit, ...check]) wrap.append(card(r));
    // 맞아 보이는 것도 확인이 필요한 것도 없으면, 가장 가까운 대출과 벗어난 이유를 펼쳐서 보여 준다
    if (!fit.length && !check.length) {
      const n = T.nearest?.(answers, all);
      if (n) {
        const el = h("article", "gc-card gc-near");
        const hd = h("div", "gc-card-head");
        hd.append(h("span", "gc-badge", "가장 가까운 대출"), h("h3", "gc-card-name", n.name));
        el.append(hd, h("p", "gc-card-sub", "벗어난 이유"));
        const ul = h("ul", "gc-list");
        for (const t of n.reasons) ul.append(h("li", undefined, t));
        el.append(ul, h("p", undefined, n.tip));
        wrap.append(el);
      }
    }
    if (out.length) {
      const d = h("details", "gc-out");
      d.append(h("summary", undefined, `이 조건은 벗어나는 대출 ${out.length}개 보기`));
      for (const r of out) d.append(card(r));
      wrap.append(d);
    }
    log.append(wrap);

    // 결과 바로 아래 — 글 질문 칸으로 가는 링크와 처음부터 다시(모바일에서는 결과까지 길어서 맨 위까지 올라가기 힘들다)
    const actions = h("div", "gc-actions");
    if (T.qa) {
      const a = h("a", "gc-action", "궁금한 점을 글로 물어보기");
      a.href = `#gc-qa-${T.id}`;
      a.addEventListener("click", (ev) => {
        const target = root.querySelector<HTMLElement>("[data-gc-qa]");
        if (!target) return;
        ev.preventDefault();
        target.scrollIntoView({ block: "start", behavior: reduceMotion() ? "auto" : "smooth" });
        target.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
      });
      actions.append(a);
    }
    const again = h("button", "gc-action", "처음부터 다시");
    again.type = "button";
    again.addEventListener("click", doReset);
    actions.append(again);
    log.append(actions);

    log.append(feedbackWidget("r", resultFb));
    // 이 지역 최근 실거래 — 전월세이고 시군구를 골랐을 때만. 접힌 버튼만 보이고 누르기 전에는 서버를 부르지 않는다
    const mk = T.market?.(answers) ?? null;
    if (mk) log.append(marketSection(mk));
    // 우리 지역 추가 지원 — 주제가 support 를 내면 정적 파일로 만든 구역이 손으로 넣은 지역 목록(id regional)을 대신한다
    const sp = T.support?.(answers) ?? null;
    const spBox = sp ? supportSection(sp) : null;
    if (spBox) log.append(spBox);
    for (const s of T.after?.(answers) ?? []) {
      if (spBox && s.id === "regional") continue;
      log.append(sectionBox(s));
    }
    scheduleSection();
  }

  // ----- 그리기 -----
  function render(userMove: boolean): void {
    log.replaceChildren();
    resetBtn.hidden = Object.keys(answers).length === 0 && !resume;

    if (resume) {
      const body = bot(h("p", "gc-q", "지난번에 답한 내용이 있어요."), h("p", "gc-hint", "이어서 볼까요? 답은 이 브라우저에만 저장돼 있어요."));
      const opts = h("div", "gc-opts");
      const yes = h("button");
      yes.type = "button";
      yes.append(h("b", undefined, "지난번 답으로 이어 보기"));
      yes.addEventListener("click", () => {
        answers = resume!;
        resume = null;
        render(true);
      });
      const no = h("button");
      no.type = "button";
      no.append(h("b", undefined, "처음부터 새로 시작"));
      no.addEventListener("click", () => {
        resume = null;
        clearSaved();
        render(true);
      });
      opts.append(yes, no);
      body.append(opts);
      body.dataset.active = "1";
      return;
    }

    const finished = flowSteps(T.steps, answers, "main", submitMain);
    if (finished && (editing === null || editing.flow === "sched")) results();

    if (userMove) {
      const target = log.querySelector<HTMLElement>("[data-active]") ?? Array.from(log.querySelectorAll<HTMLElement>("[data-result]")).pop() ?? null;
      const first = target?.querySelector<HTMLElement>("input, button") ?? target;
      first?.focus({ preventScroll: true });
      (target ?? log.lastElementChild)?.scrollIntoView({ block: "nearest", behavior: reduceMotion() ? "auto" : "smooth" });
    }
  }

  resetBtn.addEventListener("click", doReset);

  // ----- 글로 적은 질문 — 미리 확인해 둔 답(qa) -----
  const qa = T.qa;
  const qaBox = root.querySelector<HTMLElement>("[data-gc-qa]");
  if (qa && qaBox) {
    const qaLog = qaBox.querySelector<HTMLElement>("[data-gc-qa-log]")!;
    const form = qaBox.querySelector<HTMLFormElement>("[data-gc-qa-form]")!;
    const input = form.querySelector<HTMLInputElement>("input")!;
    const chipHost = qaBox.querySelector<HTMLElement>("[data-gc-qa-chips]")!;
    const byId = new Map(qa.answers.map((a) => [a.id, a]));
    qaBox.hidden = false;

    const trim = () => {
      // 오래된 대화는 접어 둔다(최근 4번만 보인다)
      while (qaLog.children.length > 4 * 2) qaLog.firstElementChild?.remove();
    };

    function showAnswer(e: BankEntry): void {
      userIn(qaLog, e.q);
      const kids: (Node | string)[] = [h("p", undefined, e.a)];
      const tb = termBox(`${e.q} ${e.a}`);
      if (tb) kids.push(tb);
      const src = h("p", "gc-card-foot");
      src.append(link(`${qa!.sourceName} 원문 보기`, e.source), h("span", undefined, ` · 확인일 ${qa!.verifiedOn}`));
      kids.push(src);
      kids.push(h("p", "gc-hint", `미리 준비해 둔 답이에요. ${qa!.sourceName} 원문에서 JU포켓이 확인한 자료(확인일 ${qa!.verifiedOn})로 썼어요. 내 상황에 그대로 맞는다는 뜻은 아니에요.`));
      const body = botIn(qaLog, ...kids);
      body.append(feedbackWidget("a", { v: "ask" }));
      trim();
      track("guide_answer", T.id, { answer: e.id });
      body.tabIndex = -1;
      body.focus({ preventScroll: true });
      body.scrollIntoView({ block: "nearest", behavior: reduceMotion() ? "auto" : "smooth" });
    }

    function showMiss(text: string): void {
      userIn(qaLog, text);
      const kids: (Node | string)[] = [h("p", "gc-q", "이 질문은 JU포켓이 확인한 자료에 아직 없어요.")];
      const sug = suggestBank(text, qa!.answers, 3, 0.25, qa!.tags, qa!.intents);
      if (sug.length) {
        kids.push(h("p", "gc-hint", "혹시 이런 질문인가요? 눌러 보세요."));
        const opts = h("div", "gc-opts");
        for (const s of sug) {
          const b = h("button");
          b.type = "button";
          b.append(h("b", undefined, s.entry.q));
          b.addEventListener("click", () => showAnswer(s.entry));
          opts.append(b);
        }
        kids.push(opts);
      }
      const p = h("p", "gc-hint");
      p.append(`${qa!.sourceName}의 `, link("자주하는 질문", qa!.faqUrl), "에서 찾아보거나, 아래 상담처에 물어보세요.");
      kids.push(p);
      const ul = h("ul", "gc-list");
      for (const c of qa!.contacts) {
        const li = h("li");
        li.append(`${c.label} `);
        const a = h("a", undefined, c.tel);
        a.href = `tel:${c.tel.replace(/-/g, "")}`;
        li.append(a, h("span", "gc-sub", ` · ${c.note}`));
        ul.append(li);
      }
      kids.push(ul);
      const body = botIn(qaLog, ...kids);
      trim();
      track("guide_miss", T.id);
      body.tabIndex = -1;
      body.focus({ preventScroll: true });
      body.scrollIntoView({ block: "nearest", behavior: reduceMotion() ? "auto" : "smooth" });
    }

    for (const id of qa.chips) {
      const e = byId.get(id);
      if (!e) continue;
      const b = h("button", "gc-chip", e.q.replace(/\?$/, ""));
      b.type = "button";
      b.addEventListener("click", () => showAnswer(e));
      chipHost.append(b);
    }

    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const text = input.value.trim();
      if (text.length < 2) {
        input.focus();
        return;
      }
      const m = matchBank(text, qa.answers, qa.tags, qa.intents);
      input.value = "";
      if (m) showAnswer({ ...m.entry, q: text });
      else showMiss(text);
    });
  }

  const saved = load();
  if (Object.keys(saved).length) resume = saved;
  render(false);
}

document.querySelectorAll<HTMLElement>("[data-guide]").forEach(mount);
