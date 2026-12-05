/**
 * 전월세 대출 가이드 글 6편의 목록 — 글끼리 서로 거는 링크와 등록(clusters·linkhub·sticky-cta)이 같은 값을 읽는다.
 * 제목은 각 글의 `const title` 과 같아야 한다(housing-loan-guides.test.ts 가 대조).
 */
export interface HousingLoanGuide {
  slug: string;
  /** 링크 글자로 쓰는 짧은 이름 */
  label: string;
  /** 허브(linkhub) 라벨 — 30자 이내 */
  hubLabel: string;
  /** 글의 제목 — const title 과 같다 */
  title: string;
}

export const HOUSING_LOAN_GUIDES: HousingLoanGuide[] = [
  {
    slug: "newborn-special-loan",
    label: "신생아 특례대출 조건",
    hubLabel: "신생아 특례대출 조건·한도·특례금리",
    title: "신생아 특례대출 조건 — 소득 1억3천만원(맞벌이 2억원), 출산 2년 안, 버팀목 한도 2억4천만원·디딤돌 4억원",
  },
  {
    slug: "didimdol-loan-conditions",
    label: "디딤돌대출 조건",
    hubLabel: "디딤돌대출 조건 — 만 30세 미만은?",
    title: "디딤돌대출 조건 — 만 30세 미만 단독세대주는 빠지고, 소득 6천만원·집값 5억원·한도 2억원에서 시작합니다",
  },
  {
    slug: "youth-beotimmok-jeonse",
    label: "청년전용 버팀목전세자금",
    hubLabel: "청년 버팀목 전세대출 조건·한도",
    title: "청년 버팀목 전세대출 조건 — 만 34세까지, 소득 5천만원, 보증금 3억원 이하, 한도 1억5천만원",
  },
  {
    slug: "newlywed-jeonse-loan",
    label: "신혼부부전용 전세자금",
    hubLabel: "신혼부부 전세대출 조건·소득 예외",
    title: "신혼부부 전세대출 조건 — 소득 7,500만원을 넘어도 신청인 한 사람이 5천만원 이하면 됩니다",
  },
  {
    slug: "beotimmok-apply-deadline",
    label: "버팀목 대출 신청 기한과 서류",
    hubLabel: "버팀목 대출 신청기간·서류·대환",
    title: "버팀목 전세대출 신청기간과 서류 — 잔금일·전입일 중 빠른 날부터 3개월, 갱신과 은행 대출 대환",
  },
  {
    slug: "youth-wolse-loan",
    label: "청년 월세 대출 두 가지",
    hubLabel: "청년 월세 대출 — 보증부월세·주거안정",
    title: "청년 월세 대출 두 가지 — 청년전용 보증부월세대출과 주거안정월세대출의 대상·한도·금리 비교",
  },
];

/** 6편 밖에서 같이 읽을 만한 기존 글 */
export const HOUSING_LOAN_OTHERS: { href: string; label: string }[] = [
  { href: "/guide/hug-jeonse-checklist/", label: "HUG 전세대출 체크리스트 — 계약일·잔금일을 넣으면 신청 날짜가 나옵니다" },
  { href: "/guide/hug-jeonse-guarantee-calculator/", label: "HUG 전세보증 가능 여부 계산기" },
  { href: "/guide/move-in-report/", label: "전입신고와 확정일자 — 기한과 순서" },
  { href: "/guide/jeonse-special-clauses/", label: "전세 계약서 특약 문구" },
  { href: "/guide/monthly-rent-brokerage-fee/", label: "월세 중개수수료 계산" },
];

export const hlHref = (slug: string) => `/guide/${slug}/`;
