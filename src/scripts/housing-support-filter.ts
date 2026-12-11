/**
 * 시도별 주거 지원 쪽(/support/housing/<시도>/)의 거르기 — 보이기/숨기기만 한다.
 * 목록은 이미 HTML 에 전부 들어 있고(스크립트가 없어도 다 보인다), 여기서는 종류 버튼·시군구 select·주소 복사만 붙인다.
 * 시군구를 고르면 주소의 # 이 그 묶음 id 로 바뀐다(공유용). 입력·선택은 서버로 보내지 않는다.
 */
import { isAreaHash, matchesKind, showSection } from "../lib/housing-support-pages";

const root = document.querySelector<HTMLElement>(".sup-root");
const controls = document.getElementById("sup-controls");
if (root && controls) {
  const select = document.getElementById("sup-area") as HTMLSelectElement;
  const status = document.getElementById("sup-status")!;
  const empty = document.getElementById("sup-empty")!;
  const kindNote = document.getElementById("sup-kind-note");
  const copyBtn = document.getElementById("sup-copy") as HTMLButtonElement;
  const chips = Array.from(controls.querySelectorAll<HTMLButtonElement>("button[data-kind]"));
  const sections = Array.from(root.querySelectorAll<HTMLElement>("section.sup-area"));
  let kind = "all";

  controls.hidden = false;
  if (kindNote) kindNote.hidden = false;

  const apply = () => {
    const area = select.value;
    const areaCodes = (sections.find((s) => s.dataset.area === area)?.dataset.codes ?? "").split(" ").filter(Boolean);
    let shown = 0;
    for (const sec of sections) {
      const inScope = showSection(area, areaCodes, { id: sec.dataset.area ?? "", codes: (sec.dataset.codes ?? "").split(" ").filter(Boolean) });
      let visible = 0;
      for (const card of Array.from(sec.querySelectorAll<HTMLElement>(".sup-card"))) {
        const ok = inScope && matchesKind(kind, card.dataset.kinds ?? "", card.dataset.move ?? "0");
        card.hidden = !ok;
        if (ok) visible++;
      }
      sec.hidden = visible === 0;
      shown += visible;
    }
    status.textContent = `보이는 지원 ${shown}건`;
    empty.hidden = shown !== 0;
  };

  const setHash = (id: string) => {
    const url = new URL(location.href);
    url.hash = id;
    history.replaceState(null, "", id ? url.href : url.href.replace(/#$/, ""));
  };

  for (const chip of chips) {
    chip.addEventListener("click", () => {
      kind = chip.dataset.kind ?? "all";
      for (const c of chips) c.setAttribute("aria-pressed", c === chip ? "true" : "false");
      apply();
    });
  }

  select.addEventListener("change", () => {
    setHash(select.value);
    apply();
  });

  const fromHash = () => {
    const h = location.hash.replace(/^#/, "");
    if (isAreaHash(h) && Array.from(select.options).some((o) => o.value === h)) {
      select.value = h;
      apply();
      document.getElementById(h)?.scrollIntoView();
    }
  };
  window.addEventListener("hashchange", fromHash);

  copyBtn.addEventListener("click", async () => {
    const url = new URL(location.href);
    url.hash = select.value;
    const text = select.value ? url.href : url.href.replace(/#$/, "");
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = "이 지역 주소를 복사했어요.";
    } catch {
      window.prompt("아래 주소를 복사하세요", text);
    }
  });

  apply();
  fromHash();
}
