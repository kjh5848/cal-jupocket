/**
 * 글 아래 고정 유도 버튼의 동작 — components/StickyCta.astro.
 *
 * - 본문을 30% 읽은 뒤 transform 으로 올라온다(레이아웃을 밀지 않는다). 움직임 줄이기면 바로 나타난다.
 * - 날짜 조건은 방문한 사람의 오늘(한국 시간)로 판단한다. 맞는 항목이 없으면 아무것도 하지 않는다.
 * - 닫으면 그 세션 동안 사이트 전체에서 다시 뜨지 않는다(sessionStorage 한 키, 모바일·PC 공통).
 * - 숨기는 때: 목적지 자신·도구·채팅·관리자, 입력 칸에 포커스, 홈 화면 추가 팝업·계산기 하단 막대·알림이 떠 있을 때,
 *   구글 앵커 광고가 떠 있을 때, 광고 슬롯이 띠 자리를 지나갈 때.
 * - 측정: sticky_cta_view / _click / _close (id, device). gtag 가 없으면 조용히 넘어간다. 서버로는 보내지 않는다.
 */
import { isActiveOn, seoulToday } from "../lib/sticky-cta-date";

interface Item {
  id: string;
  topic: string;
  label: string;
  action: string;
  href: string;
  showFrom?: string;
  showUntil?: string;
  yearlyFrom?: string;
  yearlyUntil?: string;
}

const KEY = "jp-sticky-cta-closed";
const SHOW_AT = 0.3; // 문서 길이의 30%
const HIDE_PATHS = ["/tools/", "/jeonse-chat/", "/admin/"];
const norm = (p: string) => (p.endsWith("/") ? p : `${p}/`);

function init() {
  const root = document.getElementById("sticky-cta");
  const dataEl = document.getElementById("sticky-cta-data");
  const link = document.getElementById("sticky-cta-link") as HTMLAnchorElement | null;
  const closeBtn = document.getElementById("sticky-cta-x");
  if (!root || !dataEl || !link || !closeBtn) return;

  const path = norm(location.pathname);
  if (HIDE_PATHS.some((p) => path.startsWith(p))) return;
  try {
    if (sessionStorage.getItem(KEY) === "1") return;
  } catch {
    /* 저장이 막혀 있으면 이번 페이지에서만 닫힌 채로 둔다 */
  }

  let items: Item[] = [];
  try {
    items = JSON.parse(dataEl.textContent || "[]");
  } catch {
    return;
  }
  const today = seoulToday();
  const item = items.find((i) => norm(i.href) !== path && isActiveOn(i, today));
  if (!item) return;

  link.href = item.href;
  (document.getElementById("sticky-cta-src") as HTMLElement).textContent = `JU포켓 도구 · ${item.topic}`;
  (document.getElementById("sticky-cta-label") as HTMLElement).textContent = item.label;
  (document.getElementById("sticky-cta-go-m") as HTMLElement).textContent = item.action;
  (document.getElementById("sticky-cta-go-d") as HTMLElement).textContent = `${item.action}하기`;

  const desktopMq = matchMedia("(min-width: 768px)");
  const cardMq = matchMedia("(min-width: 1400px)");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const device = () => (desktopMq.matches ? "desktop" : "mobile");
  const track = (name: string) => {
    if (typeof window.gtag === "function") window.gtag("event", name, { id: item.id, device: device() });
  };

  document.body.classList.add("has-sticky-cta");

  let reached = false; // 한 번 30% 를 넘으면 위로 되돌아가도 유지한다
  let shown = false;
  let counted = false; // 노출 측정은 페이지당 한 번
  let closed = false;
  let hideTimer = 0;
  let raf = 0;

  const typing = () => {
    const a = document.activeElement as HTMLElement | null;
    return !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
  };

  /** 다른 고정 요소가 떠 있는가 */
  const otherFixed = () =>
    !!document.querySelector(
      "#install-app:not([hidden]), #install-ios:not([hidden]), .ux-dock.on, .collect-toast.on, ins.adsbygoogle[data-anchor-status='displayed']",
    );

  /** 광고 슬롯이 띠(카드) 자리와 그 위 24px 안에 들어와 있는가 */
  const adNear = () => {
    const vw = innerWidth;
    const vh = innerHeight;
    const zone = cardMq.matches
      ? { l: vw - 24 - 320 - 24, t: vh - 220, r: vw, b: vh }
      : { l: 0, t: vh - 56 - 12 - 24 - 40, r: vw, b: vh }; // 띠 + 아래 간격 + 위 여유 24px (+ 안전 영역)
    return [...document.querySelectorAll(".ad-slot")].some((el) => {
      const r = el.getBoundingClientRect();
      return r.bottom > zone.t && r.top < zone.b && r.right > zone.l && r.left < zone.r;
    });
  };

  const show = () => {
    if (shown) return;
    shown = true;
    clearTimeout(hideTimer);
    root.hidden = false;
    if (reduce) {
      root.classList.add("on");
    } else {
      void root.offsetWidth; // 숨김을 푼 뒤 한 프레임 두어야 올라오는 움직임이 걸린다
      root.classList.add("on");
    }
    if (!counted) {
      counted = true;
      track("sticky_cta_view");
    }
  };
  const hide = () => {
    if (!shown) return;
    shown = false;
    root.classList.remove("on");
    clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      if (!shown) root.hidden = true;
    }, reduce ? 0 : 260);
  };

  const update = () => {
    raf = 0;
    if (closed) return;
    const h = document.documentElement.scrollHeight - innerHeight;
    if (!reached && h > 0 && scrollY / h >= SHOW_AT) reached = true;
    const ok = reached && !typing() && !otherFixed() && !adNear();
    if (ok) show();
    else hide();
  };
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(update);
  };

  const close = () => {
    if (closed) return;
    closed = true;
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {
      /* 저장이 막혀 있으면 이번 페이지에서만 닫힌다 */
    }
    track("sticky_cta_close");
    document.body.classList.remove("has-sticky-cta");
    hide();
    removeEventListener("scroll", schedule);
    removeEventListener("resize", schedule);
    document.removeEventListener("focusin", schedule);
    document.removeEventListener("focusout", onFocusOut);
    document.removeEventListener("keydown", onKey);
    mo.disconnect();
  };
  const onFocusOut = () => setTimeout(schedule, 0);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && shown) close();
  };

  closeBtn.addEventListener("click", (e) => {
    e.preventDefault(); // 닫기는 어디로도 이동하지 않는다
    e.stopPropagation();
    close();
  });
  link.addEventListener("click", () => track("sticky_cta_click"));

  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule);
  document.addEventListener("focusin", schedule);
  document.addEventListener("focusout", onFocusOut);
  document.addEventListener("keydown", onKey);
  // 팝업·막대·알림이 뜨고 지는 것은 클래스·hidden 속성 변화로 안다(우리 자신의 변화는 무시)
  const mo = new MutationObserver((recs) => {
    if (recs.every((r) => root.contains(r.target))) return;
    schedule();
  });
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden", "data-anchor-status"] });
  schedule();
}

init();
