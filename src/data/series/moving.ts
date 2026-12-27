/**
 * 이사 시리즈 — 2026-10-31 '이사' 주제 시범 운영(제휴 상자 moving-quote 를 붙일 글). 지방세 — 집·차 클러스터(중개보수·취득세와 같은 집 거래 묶음).
 * 자동완성(keywords/moving-2026-10-31.csv) + 네이버 키워드도구(keywords/naver-searchad-moving-2026-10-31.json):
 * 손없는날 89,900 · 11월손없는날 13,100 · 확정일자 13,020 · 전입신고확정일자 10,670 · 전입신고기간 3,710 ·
 * 이사준비체크리스트 2,850 · 이사체크리스트 2,440 · 이사시해야할일 1,220 · 포장이사반포장이사 440 + 차이 310 · 일반이사 580.
 * 근거: 주민등록법 제16조·제17조·제40조, 주택임대차보호법 제3조·제3조의2·제3조의3·제3조의6, 부동산거래신고법 제6조의2·제6조의5·제28조·시행령 제4조의3
 * (rates: moving-2026.json), 한국천문연구원 음양력 변환(rates: lunar-2026.json).
 *
 * 이사 체크리스트·이사 준비·이사 시 해야 할 일·이사 비용 → 허브 / 손없는날·11월 손없는날·손없는날 이사비용 → 손없는날 /
 * 전입신고 확정일자·전입신고 기간·이사 확정일자 기한·이사 전입신고 예비군 → 전입신고 / 포장이사 반포장이사 차이·일반이사 → 포장 비교
 * 쓰지 않은 축: 이사업체 가격·시세(공식 출처 없음), 이사비용 계산기(검색 60 — 허브의 한 절로), 자동차·운전면허 주소 변경·이사비 연말정산(원문 미확인),
 * 전입신고 과태료 지연 일수별 금액(시행령 별표 4 미확인).
 */
import type { Series } from "./types";

export const movingSeries: Series = {
  id: "moving",
  cluster: "localtax",
  hub: { slug: "moving-checklist", keyword: "이사 체크리스트", label: "이사 체크리스트 — 전·당일·후" },
  items: [
    { slug: "moving-lucky-day", keyword: "손없는날", label: "손없는날 — 음력 9·10·19·20·29·30일" },
    { slug: "move-in-report", keyword: "전입신고 확정일자", label: "전입신고 확정일자 — 14일·기한" },
    { slug: "packing-vs-half-packing", keyword: "포장이사 반포장이사 차이", label: "포장이사 반포장이사 차이" },
    { slug: "moving-contract-cancel", keyword: "이사 계약금 환불", label: "이사 계약금 환불 — 취소 시점·책임별 금액" },
    { slug: "moving-maintenance-fee-settlement", keyword: "이사 관리비 정산 언제", label: "이사 관리비 정산 — 납부·중간정산" },
  ],
};
