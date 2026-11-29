/**
 * 단계형 안내 도구의 "들어오는 길" 상자(components/GuideEntry.astro)에 들어갈 글 — 주제 id 로 고른다.
 * 새 주제는 한 항목만 더하면 같은 상자를 쓴다. 숫자는 주제의 JSON 자료에서 읽는다.
 */
import rates from "../rates/housing-loans-2026.json";

export interface GuideEntryInfo {
  /** 상자 제목 */
  title: string;
  /** 도구 이름(제목 아래 작은 글) */
  by: string;
  text: string;
  go: { href: string; label: string };
  chips: { href: string; label: string }[];
}

const FINDER = "/tools/housing-loan-finder/";

export const GUIDE_ENTRIES: Record<string, GuideEntryInfo> = {
  "housing-loans": {
    title: "내 조건으로 전월세 대출 찾기",
    by: "JU포켓 전월세 대출 찾기",
    text: `나이·혼인·소득·순자산·보증금을 하나씩 답하면 주택도시기금 대출 ${rates.products.length}가지 중 조건에 맞아 보이는 곳을 골라 줘요. 신청 기한을 날짜로 계산하고 준비할 서류도 볼 수 있어요. 로그인 없이 써요. 주택도시기금·은행이 아닌 JU포켓이 만든 비공식 안내예요.`,
    go: { href: FINDER, label: "내 조건으로 찾아보기 →" },
    chips: [
      { href: `${FINDER}#docs`, label: "준비 서류 보기" },
      { href: `${FINDER}#steps`, label: "신청 순서 보기" },
      { href: `${FINDER}#faq`, label: "자주 묻는 질문" },
    ],
  },
};
