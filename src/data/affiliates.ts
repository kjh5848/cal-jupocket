/**
 * CPA 제휴 광고 등록부.
 *
 * 링크가 바뀌면 이 줄만 고친다. 글(src/pages)에는 추적 링크를 직접 쓰지
 * 않는다 — 네트워크가 준 링크는 유효기간이 있고 캠페인이 끝나면 바뀌는데,
 * 글마다 박아 두면 죽은 링크가 어디 남았는지 아무도 모른다. 글에는
 * `<AffiliateBox id="..." />` 만 두고, 주소·기간·켜고 끄기는 여기서 한다.
 *
 * 등록 방법
 *   1. 네트워크(디비디비딥·애드릭스·디비센스)에서 캠페인 승인 → 추적 링크 발급.
 *      한 광고주는 한 네트워크에서만 신청한다(중복 신청은 무효 처리).
 *      캠페인의 허용 채널(구글전용·당근전용 등)에 "웹사이트/검색"이 있는지 먼저 본다.
 *   2. 아래 항목의 url 에 링크, issuedOn 에 발급일, expiresOn 에 만료일
 *      (모르면 비움)을 넣고 active: true 로 바꾼다.
 *      예) { id: "moving-quote", ..., url: "https://...발급받은링크", issuedOn: "2026-11-02", expiresOn: "2026-12-31", active: true }
 *   3. 글에 `<AffiliateBox id="moving-quote" />` 를 넣는다(후보 목록: docs/affiliates.md).
 *   4. `npx vitest run src/lib/__tests__/affiliates.test.ts` — 만료 14일 전부터
 *      테스트가 깨져 갱신할 때를 알려 준다.
 *
 * 화면 판단은 빌드 시점 날짜(한국 시각)로 한다. 정적 사이트라 만료일이 지나도
 * 다음 빌드 전까지는 상자가 남을 수 있다 — 그래서 테스트가 14일 앞서 알린다.
 */

export type AffiliateNetwork = "dbdbdeep" | "adlix" | "dbsense" | "linkprice" | "tenping";
/** car-lease 는 자동차 리스·렌트만 — 타이어 렌탈은 주제 무관이라 넣지 않는다. */
export type AffiliateCategory = "moving" | "legal" | "cleaning" | "startup" | "car-lease" | "travel";

export interface Affiliate {
  /** 글에서 부르는 이름. 바꾸면 그 id 를 쓰는 글도 같이 고쳐야 한다(테스트가 잡는다). */
  id: string;
  network: AffiliateNetwork;
  /** 광고주(업체) 이름 — 한 광고주는 한 네트워크에서만. */
  advertiser: string;
  category: AffiliateCategory;
  /** 네트워크가 발급한 추적 링크. https 만. 비어 있으면 active 일 수 없다. */
  url: string;
  /** 발급일 YYYY-MM-DD */
  issuedOn: string;
  /** 만료일 YYYY-MM-DD(그날까지 유효). 모르면 생략. */
  expiresOn?: string;
  active: boolean;
  /** 상자 제목 */
  title: string;
  /** 상자 한 줄 설명 */
  blurb: string;
  /** 버튼 글자. 없으면 "바로 가기". */
  cta?: string;
  /**
   * 버튼 아래 고지. 견적 신청처럼 연락처가 업체로 넘어가는 링크는 그 사실을 반드시 적는다
   * (수익화 대책 V1 6절). 링크프라이스 광고주는 네트워크가 정한 대가성 문구를 원문 그대로 쓴다.
   */
  notice?: string;
}

/** 링크프라이스 필수 대가성 문구(광고주 상세 화면 원문, 2026-12-06 확인). 고쳐 쓰지 않는다. */
const LP_NOTICE = "이 포스팅은 제휴마케팅이 포함된 광고로 커미션을 지급 받습니다.";

export const affiliates: Affiliate[] = [
  {
    id: "moving-quote",
    network: "dbdbdeep",
    // 디비디비딥 캠페인 '모두이사(신규)' — 캠페인명 'jupocket 이사글', 승인율 86%·등급별 최고 21,000원(2026-11-01 발급).
    // 만료일 안내가 없어 expiresOn 은 비워 둔다. 링크가 바뀌면 이 url 한 줄만 고친다.
    advertiser: "모두이사",
    category: "moving",
    url: "https://dbdbdeep.com/ma/link.php?lncd=S00280362TC06061977L",
    issuedOn: "2026-11-01",
    active: true,
    title: "이사 견적, 여러 업체 한 번에 받아 보기",
    blurb: "날짜·짐 양을 한 번 적으면 이사업체 견적을 비교해 볼 수 있습니다.",
    cta: "견적 신청하러 가기",
    notice:
      "신청하면 적은 이름·연락처가 이사업체에 전달되고, 업체에서 전화나 문자가 옵니다. 이 링크로 신청이 접수되면 JU포켓이 광고비를 받습니다.",
  },
  // ── 링크프라이스(여행) — 2026-12-06 사용자 승인. 광고주 화면의 요율표 종료일이 2026-12-31 이라
  //    연초에 요율·금지 사항을 다시 확인한다(링크 자체의 만료일 안내는 없어 expiresOn 은 비움).
  //    문구에 할인율·혜택·"최저가"를 쓰지 않는다 — 클룩은 없는 혜택·과장 표현이 있으면 실적 무효·제휴 종료.
  //    쪽마다 id 를 따로 둬서 어느 쪽에서 눌렸는지 센다.
  {
    id: "klook-overseas-fee",
    network: "linkprice",
    advertiser: "클룩",
    category: "travel",
    url: "https://linkmoa.kr/click.php?m=klook&a=A100711214&l=9999&l_cd1=3&l_cd2=0&tu=https%3A%2F%2Fwww.klook.com%2Fko%2F",
    issuedOn: "2026-12-06",
    active: true,
    title: "여행지 입장권·교통패스, 출발 전에 예약하기",
    blurb: "클룩에서 입장권·투어·교통패스를 미리 예약할 수 있습니다.",
    cta: "클룩에서 보기",
    notice: LP_NOTICE,
  },
  {
    id: "klook-japan",
    network: "linkprice",
    advertiser: "클룩",
    category: "travel",
    url: "https://linkmoa.kr/click.php?m=klook&a=A100711214&l=9999&l_cd1=3&l_cd2=0&tu=https%3A%2F%2Fwww.klook.com%2Fko%2Fcoureg%2F12-japan-things-to-do%2F",
    issuedOn: "2026-12-06",
    active: true,
    title: "일본 교통패스·입장권, 출발 전에 예약하기",
    blurb: "클룩에서 일본 지역별 교통패스·입장권·투어를 볼 수 있습니다.",
    cta: "클룩에서 보기",
    notice: LP_NOTICE,
  },
  {
    id: "mrt-duty-free",
    network: "linkprice",
    advertiser: "마이리얼트립",
    category: "travel",
    url: "https://linkmoa.kr/click.php?m=myrealtrip&a=A100711214&l=9999&l_cd1=3&l_cd2=0&tu=https%3A%2F%2Fwww.myrealtrip.com%2F",
    issuedOn: "2026-12-06",
    active: true,
    title: "현지 투어·입장권, 출국 전에 미리 보기",
    blurb: "마이리얼트립에서 여행지별 투어·입장권 상품을 볼 수 있습니다.",
    cta: "마이리얼트립에서 보기",
    notice: LP_NOTICE,
  },
  {
    id: "mrt-liquor",
    network: "linkprice",
    advertiser: "마이리얼트립",
    category: "travel",
    url: "https://linkmoa.kr/click.php?m=myrealtrip&a=A100711214&l=9999&l_cd1=3&l_cd2=0&tu=https%3A%2F%2Fwww.myrealtrip.com%2F",
    issuedOn: "2026-12-06",
    active: true,
    title: "현지 투어·입장권, 출국 전에 미리 보기",
    blurb: "마이리얼트립에서 여행지별 투어·입장권 상품을 볼 수 있습니다.",
    cta: "마이리얼트립에서 보기",
    notice: LP_NOTICE,
  },
  {
    id: "legal-registry",
    network: "adlix",
    advertiser: "(미정) 법무사 등기 상담",
    category: "legal",
    url: "",
    issuedOn: "",
    active: false,
    title: "등기·상속 서류, 법무사 상담 받아 보기",
    blurb: "소유권 이전·상속 등기 비용과 필요 서류를 법무사에게 물어볼 수 있습니다.",
  },
  {
    id: "cleaning-movein",
    network: "tenping",
    // 텐핑 '서경석의 이사방 청소서비스'(CampaignID 2024071216400001). 홍보 지침 화면 2026-12-11 확인:
    // 소문 배너를 "블로그나 웹사이트에" 붙이는 방법을 안내하고 웹사이트 게시 금지 조항 없음. 단가 8,000원, 그날 잔여 18건.
    // 금지: 경쟁사 브랜드명, 직원 사칭, 메타 채널, 원룸·용달·오피스텔 키워드, 네이버 파워링크·파워콘텐츠, 보상형 광고 서비스.
    // 이사할 때 하는 청소만 해당(일반 청소 아님) — 이사·입주청소 쪽에만 붙인다. 이사일 60일 이후·미정은 무효.
    advertiser: "서경석의 이사방 청소서비스",
    category: "cleaning",
    url: "https://iryan.kr/t8hg8ttln8",
    issuedOn: "2026-12-06",
    active: true,
    title: "입주청소 견적 받아 보기",
    blurb: "이사 날짜와 평수를 적으면 이사할 때 하는 청소 견적을 받아 볼 수 있습니다.",
    cta: "견적 신청하러 가기",
    notice:
      "신청하면 적은 이름·연락처가 청소업체에 전달되고, 업체에서 전화나 문자가 옵니다. 이 링크로 신청이 접수되면 JU포켓이 광고비를 받습니다.",
  },
  {
    id: "startup-consult",
    network: "dbdbdeep",
    advertiser: "(미정) 창업 상담",
    category: "startup",
    url: "",
    issuedOn: "",
    active: false,
    title: "창업 준비, 상담 받아 보기",
    blurb: "사업자등록·세금 신고·지원 제도를 창업 상담 업체에 물어볼 수 있습니다.",
  },
  {
    id: "car-lease-quote",
    network: "adlix",
    advertiser: "(미정) 자동차 리스·렌트 견적",
    category: "car-lease",
    url: "",
    issuedOn: "",
    active: false,
    title: "자동차 리스·장기렌트 견적 비교",
    blurb: "차종과 기간을 고르면 리스·장기렌트 월 납입금을 비교해 볼 수 있습니다.",
  },
];

/** 오늘(한국 시각) YYYY-MM-DD */
export function todayKst(now = new Date()): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

/**
 * 화면에 내보낼 항목. 없거나, 꺼져 있거나, 링크가 비었거나, 만료됐으면 null.
 * expiresOn 당일까지는 유효로 본다.
 */
export function affiliateLink(id: string, today: string = todayKst()): Affiliate | null {
  const a = affiliates.find((x) => x.id === id);
  if (!a || !a.active || !a.url) return null;
  if (a.expiresOn && a.expiresOn < today) return null;
  return a;
}
