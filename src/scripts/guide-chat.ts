/**
 * 단계형 안내 화면 — 틀(lib/guide-engine.ts)만 안다. 주제는 lib/guide-topics.ts 에서 data-guide 의 id 로 찾는다.
 *
 * 질문이 말풍선으로 하나씩 나오고, 답은 버튼(선택지)이나 숫자 입력(만원 단위)이다. 앞 답은 "고치기"로 바꾸고,
 * 끝나면 결과 카드(조건에 맞아 보여요 → 확인이 필요해요 → 벗어나요(접힘) 순)가 나온다.
 * 답은 이 브라우저(localStorage)에만 저장하고 서버로 보내지 않는다. 계산은 전부 브라우저 안에서 한다.
 * 집계는 이벤트 이름과 주제 id 만 보낸다(guide_result · guide_helpful · guide_unhelpful). 입력값은 절대 넣지 않는다.
 */
import { guideTopics } from "../lib/guide-topics";
import {
  STATUS_LABEL,
  answerLabel,
  formatManwon,
  isComplete,
  normalizeAnswer,
  pruneAnswers,
  sanitizeAnswers,
  sortResults,
  stepText,
  visibleSteps,
  type Answers,
  type Result,
  type Section,
  type Step,
  type Topic,
} from "../lib/guide-engine";
import { PUSH_API } from "../data/push";

const isSelf = (() => {
  try {
    return localStorage.getItem("jp-admin-self") === "1";
  } catch {
    return false;
  }
})();

/** 횟수만 센다 — 이벤트 이름과 주제 id(k)만 보내고, 답은 어디에도 싣지 않는다. 운영자 본인·개발용 주소는 세지 않는다 */
function track(name: "guide_result" | "guide_helpful" | "guide_unhelpful", topicId: string): void {
  try {
    const g = (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag;
    if (typeof g === "function") g("event", name, { id: topicId });
  } catch {
    /* 분석 도구가 없어도 화면은 그대로 */
  }
  if (isSelf || !/^(www\.)?jupocket\.com$/.test(location.hostname)) return;
  try {
    navigator.sendBeacon(`${PUSH_API}/api/ev`, JSON.stringify({ n: name, k: topicId.slice(0, 40), page: location.pathname }));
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

function mount(root: HTMLElement): void {
  const topic: Topic | undefined = guideTopics[root.dataset.guide ?? ""];
  const logQ = root.querySelector<HTMLElement>("[data-gc-log]");
  const resetQ = root.querySelector<HTMLButtonElement>("[data-gc-reset]");
  if (!topic || !logQ || !resetQ) return;
  const log: HTMLElement = logQ;
  const resetBtn: HTMLButtonElement = resetQ;

  const KEY = `jp-guide-${topic.id}`;
  let answers: Answers = {};
  let editing: string | null = null;
  let resultSent = false;
  let feedbackDone = false;
  let resume: Answers | null = null;

  // ----- 저장(저장이 안 돼도 동작한다) -----
  const load = (): Answers => {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? sanitizeAnswers(topic, (JSON.parse(raw) as { a?: unknown }).a) : {};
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
  const bot = (...children: (Node | string)[]): HTMLElement => {
    const row = h("div", "gc-bot");
    row.append(h("span", "gc-ava", "JU"));
    const body = h("div", "gc-body");
    body.append(...children);
    row.append(body);
    log.append(row);
    return body;
  };
  const user = (text: string, onEdit?: () => void): void => {
    const row = h("div", "gc-user");
    row.append(h("span", "gc-user-text", text));
    if (onEdit) {
      const b = h("button", "gc-edit", "고치기");
      b.type = "button";
      b.setAttribute("aria-label", `${text} 답 고치기`);
      b.addEventListener("click", onEdit);
      row.append(b);
    }
    log.append(row);
  };

  // ----- 질문 -----
  function choiceControls(step: Step): HTMLElement {
    const opts = h("div", "gc-opts");
    opts.setAttribute("role", "group");
    for (const o of step.options ?? []) {
      const b = h("button");
      b.type = "button";
      b.append(h("b", undefined, o.label));
      if (o.hint) b.append(h("small", undefined, o.hint));
      if (answers[step.id] === o.value) b.setAttribute("aria-pressed", "true");
      b.addEventListener("click", () => submit(step, o.value));
      opts.append(b);
    }
    return opts;
  }

  function numberControls(step: Step): HTMLElement {
    const form = h("form", "gc-num");
    form.noValidate = true;
    const id = `gc-${topic!.id}-${step.id}`;
    const label = h("label", "gc-sr", stepText(step, answers));
    label.htmlFor = id;
    const input = h("input");
    input.id = id;
    input.type = "text";
    input.inputMode = "numeric";
    input.autocomplete = "off";
    input.enterKeyHint = "done";
    const cur = answers[step.id];
    if (typeof cur === "number") input.value = cur.toLocaleString("ko-KR");
    const unit = h("span", "gc-unit", step.unit ?? "");
    const preview = h("p", "gc-preview");
    preview.setAttribute("aria-live", "polite");
    const err = h("p", "gc-err");
    err.setAttribute("role", "alert");
    err.hidden = true;
    const go = h("button", "gc-go", "다음");
    go.type = "submit";

    const digits = () => input.value.replace(/[^\d]/g, "");
    const showPreview = () => {
      const d = digits();
      preview.textContent = d && step.format === "manwon" ? formatManwon(Number(d)) : "";
    };
    input.addEventListener("input", () => {
      const d = digits();
      input.value = d ? Number(d).toLocaleString("ko-KR") : "";
      err.hidden = true;
      input.removeAttribute("aria-invalid");
      showPreview();
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = normalizeAnswer(step, digits());
      if (v === null) {
        err.textContent = digits() ? "알맞은 숫자인지 확인해 주세요." : "숫자를 넣어 주세요.";
        err.hidden = false;
        input.setAttribute("aria-invalid", "true");
        input.focus();
        return;
      }
      submit(step, v);
    });
    showPreview();
    const row = h("div", "gc-num-row");
    row.append(input, unit, go);
    form.append(label, row, preview, err);
    return form;
  }

  function question(step: Step, active: boolean): void {
    const kids: (Node | string)[] = [h("p", "gc-q", stepText(step, answers))];
    if (step.hint) kids.push(h("p", "gc-hint", step.hint));
    if (active) kids.push(step.kind === "choice" ? choiceControls(step) : numberControls(step));
    if (active && editing === step.id) {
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

  function submit(step: Step, value: string | number): void {
    answers[step.id] = value;
    answers = pruneAnswers(topic!, answers);
    editing = null;
    save();
    const done = isComplete(topic!, answers);
    render(true);
    if (done && !resultSent) {
      resultSent = true;
      track("guide_result", topic!.id);
    }
  }

  // ----- 결과 -----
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
    if (r.notes.length) {
      const d = h("details", "gc-notes");
      d.append(h("summary", undefined, "참고"));
      const ul = h("ul", "gc-list");
      for (const t of r.notes) ul.append(h("li", undefined, t));
      d.append(ul);
      el.append(d);
    }
    const foot = h("p", "gc-card-foot");
    const a = h("a", undefined, `${topic!.sourceName} 공식 안내 보기`);
    a.href = r.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    foot.append(a, h("span", undefined, ` · 확인일 ${r.verifiedOn}`));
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
      if (it.url) {
        const a = h("a", undefined, it.text);
        a.href = it.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        li.append(a);
      } else {
        li.append(it.text);
      }
      if (it.sub) li.append(h("span", "gc-sub", ` · ${it.sub}`));
      ul.append(li);
    }
    box.append(ul);
    return box;
  }

  function feedback(): HTMLElement {
    const box = h("div", "gc-fb");
    if (feedbackDone) {
      box.append(h("p", "gc-hint", "의견 고마워요. 답은 서버로 보내지 않아요."));
      return box;
    }
    box.append(h("p", "gc-q", "이 결과가 도움이 됐나요?"));
    const row = h("div", "gc-opts gc-fb-row");
    for (const [label, name] of [
      ["도움이 됐어요", "guide_helpful"],
      ["원하는 답이 없었어요", "guide_unhelpful"],
    ] as const) {
      const b = h("button", undefined, label);
      b.type = "button";
      b.addEventListener("click", () => {
        feedbackDone = true;
        track(name, topic!.id);
        box.replaceWith(feedback());
      });
      row.append(b);
    }
    box.append(row);
    return box;
  }

  function results(): void {
    const all = sortResults(topic!.evaluate(answers));
    const fit = all.filter((r) => r.status === "fit");
    const check = all.filter((r) => r.status === "check");
    const out = all.filter((r) => r.status === "out");

    const head: (Node | string)[] = [
      h("p", "gc-q", fit.length ? `조건에 맞아 보이는 것이 ${fit.length}개 있어요.` : "조건에 맞아 보이는 것이 아직 없어요."),
      h("p", "gc-hint", `확인이 필요한 것 ${check.length}개, 조건을 벗어나는 것 ${out.length}개예요.`),
    ];
    if (!fit.length) {
      const p = h("p", "gc-hint", topic!.empty.text + " ");
      const a = h("a", undefined, topic!.empty.linkLabel);
      a.href = topic!.empty.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      p.append(a);
      head.push(p);
    }
    const body = bot(...head);
    body.dataset.result = "1";
    body.tabIndex = -1;

    const wrap = h("div", "gc-results");
    for (const r of [...fit, ...check]) wrap.append(card(r));
    if (out.length) {
      const d = h("details", "gc-out");
      d.append(h("summary", undefined, `이 조건은 벗어나는 대출 ${out.length}개 보기`));
      for (const r of out) d.append(card(r));
      wrap.append(d);
    }
    log.append(wrap);
    log.append(feedback());
    for (const s of topic!.after?.(answers) ?? []) log.append(sectionBox(s));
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

    let finished = true;
    for (const step of visibleSteps(topic!, answers)) {
      const v = answers[step.id];
      if (v !== undefined && editing !== step.id) {
        question(step, false);
        user(answerLabel(step, v), () => {
          editing = step.id;
          render(true);
        });
        continue;
      }
      question(step, true);
      if (v === undefined) {
        finished = false;
        break;
      }
      // 고치는 중이면 뒤 질문은 그대로 보여 준다
    }
    if (finished && editing === null) results();

    if (userMove) {
      const target = log.querySelector<HTMLElement>("[data-result], [data-active]");
      const first = target?.querySelector<HTMLElement>("input, button") ?? target;
      first?.focus({ preventScroll: true });
      (target ?? log.lastElementChild)?.scrollIntoView({ block: "nearest", behavior: reduceMotion() ? "auto" : "smooth" });
    }
  }

  resetBtn.addEventListener("click", () => {
    answers = {};
    editing = null;
    resume = null;
    resultSent = false;
    feedbackDone = false;
    clearSaved();
    render(true);
  });

  const saved = load();
  if (Object.keys(saved).length) resume = saved;
  render(false);
}

document.querySelectorAll<HTMLElement>("[data-guide]").forEach(mount);
