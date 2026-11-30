# 조사 7. 모바일 하단 고정 버튼(sticky CTA) — 레퍼런스·정책·효과·권고

작성일 2026-11-30. 코드 수정 없음, 웹 조사만.
표기: [열람] 직접 열어 확인 / [검색] 검색 요약만 봄 / 미확인.

## 0. 한 줄 결론

- 하단 고정 버튼 자체는 정책 위반이 아니다. 위반은 "무엇처럼 보이게 하느냐"와 "광고와 겹치거나 붙느냐"에서 갈린다.
- 이번에 실제 렌더링으로 찾은 하단 고정 CTA 는 6곳뿐이었다. 정부·공공·핀테크 대형 서비스는 대부분 "맨 위로" 버튼만 있고 CTA 띠는 없었다.
- 앵커 광고 + 자기 하단 버튼 동시 사용을 직접 다룬 구글 공식 문구는 찾지 못했다(미확인). 대신 "고정 광고는 다른 콘텐츠와 겹치지 않는다"는 원칙이 근거다.
- 효과 근거는 대부분 쇼핑몰 A/B 사례(공급사·에이전시 발표)다. 정보 사이트에 대한 공개 수치는 못 찾았다.

## 1. 확인 방법과 한계

- 1차: curl 로 모바일 UA(iPhone Safari) HTML·연결 CSS 를 받아 `position:fixed/sticky + bottom` 규칙 검색.
- 2차(결정적): Playwright 로 390x844 뷰포트에서 실제 렌더링, 스크롤 0 / 900~1200 / 2000~3000px 에서 computed style 이 fixed·sticky 이고 화면 하단 200px 안에 걸친 요소를 수집.
- 한계: 헤드리스 브라우저라 광고가 사람 방문과 다르게 뜰 수 있다. 로그인 후 화면, 스크롤 3000px 넘는 지점, 시간 지연(수십 초 뒤) 팝업은 못 봤다 → "확인 못 함".
- 접속 실패: wello.kr(타임아웃), samjeom.com, refund.me, blanclucy.co.kr(301 무한 루프), aboda.kr(타임아웃), moneysavingexpert.com / gov.uk(Playwright 차단). 모두 "확인 못 함".
- 1차 curl 정적 검사는 CTA 띠를 하나도 못 잡았다(전부 JS 삽입). 정적 검사만으로는 부족하다는 뜻.

## 2. 레퍼런스 표 (확인 대상 33곳, 하단 CTA 있음 6곳)

### 2-1. 하단 고정 CTA 가 있었던 곳 [열람, Playwright 렌더링]

| # | URL | 성격 | 문구(그대로) | 목적지 | 닫기 | 높이(390x844) | 금액 | 광고와 구별 |
|---|---|---|---|---|---|---|---|---|
| 1 | healin2me.com/2025/09/blog-post_20.html | 블로그스팟 애드센스 블로그 | "내가 받을 수 있는 돈, 1분이면 계산됩니다 / 실업급여 · 퇴직금 · 육아휴직급여 · 출산 지원금 · 4대보험 · 근로장려금 무료 계산기 바로가기 →" | 자기 사이트 계산기 모음(/p/welfare-calculators.html) = 유형 a | 있음(✕) | 216px = 화면 25.6%, 첫 화면부터 노출 | 없음 | 파란 띠, 광고 표시 없음. 자기 서비스 안내로 읽힘 |
| 1b | 같은 페이지 | 같은 사이트 | "🔥 넷플릭스·디즈니+ 월 ₩4,900~ 공식가 1/3 ⭐ 7년의 신뢰 할인받기 → ✕" | 제휴 링크(gamsgo.com/partner/...) = 유형 c | 있음(✕, 클릭 시 요소 제거) | 75px | 월 4,900원 | 자기 CTA 와 동시에 겹쳐 뜸. 제휴 표시 문구 없음 |
| 1c | 같은 페이지 | 같은 사이트 | (애드센스 앵커 광고) | ins.adsbygoogle, data-anchor-status=ready-to-display | 구글 기본 | 119px, 측정 시 top=-24 → 상단 앵커로 뜬 것으로 보임 | - | 1·1b·1c 가 한 화면에 3겹 |
| 2 | alsn.kr/News/11826/ | 워드프레스 정보 사이트(애드센스 ins 7개) | "💰 민생지원금 60만원 카드사 신청 ▶" | 자기 사이트 글 alsn.kr/News/11096/ = 유형 a | 없음(HTML 상 닫기 요소 없음) | 59px = 7%. 스크롤 1200 에선 안 보이고 3000 에서 보임 → 스크롤 후 노출 | "60만원" 단정 | 빨강 배경, 광고 표시 없음. 정부 지급처럼 읽힘(주의) |
| 3 | tossplace.com/story/smallbusiness_lifeculture_support | 토스 플레이스 블로그(자사 마케팅) | "매장 운영을 더 편하게 하고 싶다면? 단말기 상담받기" | 자사 상담 폼 = 유형 a(영업) | 확인 못 함 | 52px = 6% | 없음 | 광고 아님(자사 서비스) |
| 4 | kakaopay.com (모바일) | 핀테크 공식 | "앱 다운로드" | 앱 설치(자사) | 확인 못 함 | 70px = 8% | 없음 | 자사 |
| 5 | v.daum.net, wikitree 등 | 언론 | "위로", "화면스타일" 원형 버튼 | 기능 버튼 | - | 48px | 없음 | CTA 아님 |

참고: studygov.kr(정책스터디, 애드센스 블로그)은 자체 하단 CTA 는 없고 앵커 광고(ins data-anchor-status=displayed, 하단 fixed, 높이 118px = 14%)와 오른쪽 하단 둥근 버튼 3개(맨 위로·링크 복사·공유, 합 126px 높이 영역)만 있었다. 앵커 광고 바로 위에 사이트 버튼이 떠 있는 구조 [열람].

### 2-2. 하단 CTA 가 없었던 곳 [열람]

| URL | 성격 | 하단 고정 | 비고 |
|---|---|---|---|
| gov.kr/portal/main (정부24) | 공공 | "위로 이동" 56px 버튼만 | 스크롤 후 노출 |
| bokjiro.go.kr | 공공 | 우측 원격 컨트롤 56x256px 세로 위젯 | CTA 아님 |
| youthcenter.go.kr | 공공 | TOP 45px + 챗 위젯 58x88px | |
| sbiz24.kr, hf.go.kr, nhuf.molit.go.kr, k-startup.go.kr, work24.go.kr | 공공 | 없음(hf.go.kr CSS 에 팝업 하단 버튼 규칙만) | 정적 CSS 검사 |
| hometax.go.kr | 공공 | 맨 위로 55px | |
| 3o3.co.kr(삼쩜삼) | 민간 | 없음(챗 위젯 CSS 만) | |
| toss.im | 핀테크 | 없음 | |
| banksalad.com | 핀테크 | 없음 | 모바일 GNB 상단 sticky 만 |
| tossbank.com/articles/youth-monthly-rent, blog.3o3.co.kr | 핀테크 블로그 | 없음 | |
| benefits.gov, usa.gov/benefits | 해외 공공 | "Top" 50x90px 만 | |
| nerdwallet.com | 해외 | 쿠키 배너 220px(25%), 챗봇 56px | 쿠키 배너 외 CTA 없음 |
| blog.ai-fortunate.com, jab-guyver.co.kr(2건), thecheck.co.kr, bizforms.co.kr, wikitree.co.kr, brunch.co.kr, wikidocs.net, tilnote.io, imweb.me/blog, moneyroan.com, foxcg.com | 블로그·정보 | 없음(foxcg.com 은 앵커 광고 ins 존재) | |

### 2-3. 읽는 법

- 정부·대형 핀테크는 지원금 안내 화면에서 하단 CTA 띠를 쓰지 않는다. 쓰는 곳은 자사 영업(토스플레이스, 카카오페이 앱 설치)이거나 개인 블로그다.
- 내 사이트와 같은 유형(정보 블로그 + 자기 도구로 유도)은 healin2me, alsn.kr 두 곳을 확인. 둘 다 문구가 "받을 수 있는 돈", "60만원"처럼 금액·수혜 암시형.
- 15곳 이상 확인 조건은 충족(33곳 열람). 단 "CTA 가 실제 클릭률이 높았는가"는 이 방법으로 알 수 없다(미확인).

## 3. 유형 정리

- (a) 자기 서비스로 보냄: healin2me 계산기 띠, alsn.kr 자기 글 띠, 토스플레이스, 카카오페이.
  - 특징: 광고 정책상 "광고"가 아니므로 직접 위반 소지는 낮다. 문제는 크기(216px), 닫기 없음(alsn), 금액 단정, 앵커와 겹침.
- (b) 공식 신청 사이트로 보냄: 이번 조사에서 하단 고정으로 쓴 사례는 못 찾음(미확인). 본문 안 링크는 흔함.
- (c) 제휴·광고로 보냄: healin2me 의 gamsgo 띠(제휴 표시 없음). 가장 위험한 유형. 아래 4장의 deceptive·misleading 조항과 표시광고법상 "경제적 대가 은폐"(심사지침 개정안)에 닿는다.
- (d) 구글 앵커 광고: studygov(하단 118px), healin2me(119px), 다수 블로그에서 ins 확인. 구글이 자동 삽입하며 게시자가 크기를 정하지 못함. 옵션 `data-overlays="bottom"` 등으로 위치만 제한 가능.

## 4. 정책·법

### 4-1. 구글 애드센스

- 광고 게재위치 정책 [열람] https://support.google.com/adsense/answer/1346295?hl=ko
  - 메뉴·다운로드로 오인: "메뉴, 탐색 기능, 다운로드 링크 등 사이트의 다른 콘텐츠로 착각할 수 있도록 광고를 게재하는 행위가 여기에 포함됩니다."
  - 오해 소지 제목: "'자료' 또는 '유용한 링크' 등 오해의 소지가 있는 제목 아래에 광고를 게재하는 것은 이 정책에 위배됩니다."
  - 우발 클릭: "광고 주변에 배치할 경우에는 의도하지 않은 클릭이 발생할 수 있으니 주의하시기 바랍니다." / "게시자는 어떤 식으로든 사용자가 Google 광고를 클릭하도록 고의로 유도해서는 안 됩니다."
  - 영문판 [열람] https://support.google.com/adsense/answer/1346295?hl=en : 광고에 부자연스러운 관심 금지 — "arrows or other symbols pointing to the ads", "flashy animations"; "Publishers may not implement Google ads in a manner that disguises the ads in any way."; 팝업 "more than three pop-ups" 금지.
  - 고정 요소와 광고 겹침, 콘텐츠 대비 광고 비율: 이 페이지 열람 범위에서는 못 찾음(내용이 잘려 있어 전부 본 것은 아님). 미확인.
- 고정(sticky) 광고 가이드 [열람] https://support.google.com/admanager/answer/7246067?hl=en
  - "Vertical sticky ads must never overlap or underlap any other page content." / "never come too close to content, navigational site functions (including scrollbars), or another ad." / "You must not overload your page with ads."
  - 범위 주의: 이 문서는 Ad Manager 의 세로형 고정 광고용. 모바일 앵커 광고나 사이트 자체 하단 버튼은 다루지 않음("Not addressed"). 즉 유추 적용이지 직접 규정이 아니다.
  - 또 다른 문서(https://support.google.com/adsense/answer/10734935) [열람]: 고정 광고는 "must not overlap or underlap any other page content", 한 번에 한 개만, 모바일에서는 고정 금지 취지. 이 역시 일반 sticky 광고 문서.
- 앵커 광고 옵션 [열람] https://support.google.com/adsense/answer/7478225 : `data-overlays="bottom"` 은 앵커를 하단에만, `"collapsed-bottom"` 은 접히지 않는 하단 앵커만. 수익이 줄 수 있다고 안내. 앵커와 사이트 고정 요소 겹침 규정은 이 페이지에 없음. 미확인.
- 앵커 광고와 자기 하단 고정 버튼 동시 사용: 직접 규정 미확인. [검색] TechRepublic 포럼 글에도 공식 답은 없음. 판단은 "겹치지 않게 설계"가 안전하다는 보수적 추정.
- 게시자 정책 [열람]
  - 오해를 부르는 표현 https://support.google.com/publisherpolicies/answer/11185754?hl=en : 콘텐츠의 목적 등을 "misrepresents, misstates, or conceals" 금지, 제휴·보증이 있는 것처럼 암시 금지.
  - 기만 행위 https://support.google.com/publisherpolicies/answer/11185755?hl=en : "enticing users to engage with content under false or unclear pretenses." / "promoting content, products, or services using false, dishonest, or deceptive claims."
  - 부정 사용 경험 https://support.google.com/publisherpolicies/answer/11128079 : 가짜 메시지·시스템 대화상자 모방, "Unexpected Click Areas", "Misleading Site Behavior"(닫기·스크롤 버튼이 광고로 연결) 등. 닫기 버튼이 광고나 다른 페이지로 가면 해당.
  - 시행: 광고 제한 또는 계정 정지 가능(검색 요약 [검색]).

### 4-2. 구글 검색

- 방해되는 전면 광고 [열람] https://developers.google.com/search/docs/appearance/avoid-intrusive-interstitials : "Don't obscure the entire page with interstitials." / "Instead of full page interstitials, use banners that take up only a small fraction of the screen". 페이지가 "작은 비율"인 배너는 대상 아님. 구체 퍼센트 기준은 이 페이지에 없음(미확인). Page experience 용어는 이 페이지에 없음.
- web.dev 고정 푸터 안내 [열람] https://web.dev/patterns/web-vitals-patterns/notices-pattern-set/notice-sticky-footer?hl=en : 하단 푸터는 레이아웃 이동(CLS)이 적다고 권장. 크기 상한 수치는 없음.
- 스팸 정책 [열람] https://developers.google.com/search/docs/essentials/spam-policies : 해당 항목은 Cloaking, Sneaky redirects, Thin affiliation, Doorway abuse, Misleading functionality, Malicious practices. "유인용 페이지(lure)"라는 제목의 항목은 없음. 하단 버튼이 "금액 낚시"로 클릭을 유도하고 도착 글이 기대와 다르면 Misleading functionality·Malicious practices(기대와 결과의 불일치) 쪽으로 해석될 여지가 있으나, 이는 내 해석이다.

### 4-3. 한국

- 표시광고법 제3조 제1항 [검색, 위키문헌 2011 개정본 요약, 현행 조문은 law.go.kr 확인 필요]: "소비자를 속이거나 소비자로 하여금 잘못 알게 할 우려가 있는 표시·광고 행위로서 공정한 거래질서를 해칠 우려가 있는" 거짓·과장, 기만, 부당 비교 광고 금지. 시정조치 제7조. 직접 열람 실패(law.go.kr 본문 안 열림). https://www.law.go.kr/법령/표시ㆍ광고의공정화에관한법률
- 기만적 표시·광고 심사지침 개정(2025.6 행정예고) [검색] https://news.seoul.go.kr/economy/?p=567338 : 중요 정보 은폐·누락·축소를 기만으로 규정, 경제적 대가 받은 추천 은폐 추가. → 제휴 링크를 광고·제휴 표시 없이 내보내면 걸릴 수 있다는 근거.
- "최대" 표현: 공정위·소비자원이 쇼핑몰에 "일반 할인가"와 "특정 조건 충족 시 최대 할인가"를 구분 표시하라고 권고한 사례 [검색]. 지원금 문구의 "최대 OO만원" 직접 지침은 확인 못 함(미확인). 이 사례를 유추 적용하는 것이 한계.
- 정부지원금 낚시·사칭 관련 [검색]
  - 공정위, 정부지원사업 선정 사칭 등 광고대행업체 18곳 수사 의뢰(2026.5 보도) https://www.ddaily.co.kr/page/view/2026051210451811864 (대상은 광고대행업체 영업 수법. 정보 사이트와는 결이 다름).
  - 경찰, "제조업은 정부지원금을 100% 받을 수 있다" 허위·과장 광고 업체 대표 사기 송치 https://segye.com/newsView/20260720518683
  - KISA·방통위 스미싱 주의 보도: 재난지원금 등을 명목으로 개인정보를 요구하는 링크 입력 금지 안내. 공공기관 사칭형 71.0% [검색].
  - 위 건들은 모두 요약만 봄. 원문 열람은 못 함.
- 방통위·KISA 는 "문자 스미싱"이 주 대상이며, 웹 사이트 하단 버튼 문구에 대한 별도 기준은 못 찾음(미확인).

## 5. 효과 근거 (약함)

모두 쇼핑·구독 상품 페이지 사례이고 발표 주체가 이해관계자다. 정보·계산기 사이트 사례는 못 찾음.

- Conversion Rate Experts [열람] https://conversion-rate-experts.com/sticky-cta-win-report/ : 모바일, 스크롤로 폼을 지나친 뒤 하단 고정 버튼 표시. 최고 안 "Start Your Risk-Free Trial" 판매 +25%, RPV +22%, 모든 안이 대조군보다 8% 이상. 표본·기간·유의성 미공개.
- [검색] Zipify: 모바일 장바구니 클릭 +10%, 전환 +9%(95% 신뢰도 주장).
- [검색] Clean Commit(AFTCO) 전체 기기 전환 +6.2%, 다른 하단 바 테스트에서는 장바구니 +6.8%이나 전환 -7.7%.
- [검색] Convertibles: 위스키 구독 사이트 RPV -2.9%(무효과), 별도 테스트 +20.4%.
- [검색] Convertica: 모바일 주문 완료율 +252.9%(표본·기준값 미공개, 신뢰 낮음).
- 종합: 클릭은 대체로 늘지만 최종 전환은 사이트마다 -8%~+25%. 해석상 "하면 오른다"는 보장 없음.
- 닫기·노출 시점·문구 길이 권고 [검색]: Red Hat 패턴 라이브러리(닫으면 세션 내 재노출 없음), Wix(터치 영역 44px), web.dev 예시(닫기 버튼에 aria-label), Toyota(본문 하단 패딩을 바 높이만큼), Shopify(작은 바가 본문을 읽게 함). 모두 디자인 시스템 문서이며 클릭률 실험은 아님. 스크롤 뒤 표시(CRE 사례와 alsn.kr 의 동작)는 사례는 있으나 "더 낫다"는 비교 수치는 못 찾음(미확인).
- Baymard·NN/g 의 모바일 하단 바 연구는 검색에서 나오지 않음(미확인).

## 6. 권고

### 6-1. 쓸 수 있는 조건 (정책 위반 가능성을 낮추는 설계)

- 목적지: 같은 사이트 안의 계산기·안내 도구. 새 창 열기 없이, 도착 페이지 제목과 버튼 문구가 같은 주제.
- 문구: 행동 + 대상. 예) "내 지원금 대상 확인하기", "근로장려금 자격 확인". 도구가 하는 일을 그대로 말한다. "받기", "신청하기"는 신청 완료가 되는 것처럼 오인되므로 "확인", "알아보기"로.
- 금액: 문구에 금액을 쓰려면 근거 공식 출처와 조건을 도착 페이지 첫 화면에 둔다. "최대 50만원"은 "최대 330만원(근로장려금, 가구 유형별)"처럼 어떤 경우의 최대인지 줄여서라도 붙인다. 모든 이용자가 받는 것처럼 읽히는 문구 금지. 가능하면 금액 없이 시작(CTA 효과 차이는 근거 없음, 위험은 확실).
- 주체 표시: 내 사이트가 공식 기관이 아님이 드러나게. 정부·기관 로고·색(정부24 파랑 등)·"정부"·"복지로" 단어 단독 사용 금지. 예: "[주포켓] 지원금 확인 도구".
- 닫기: 눈에 보이는 ✕, 터치 영역 44px 이상, 닫으면 같은 세션(또는 하루) 재노출 없음. 닫기 버튼이 광고·다른 링크로 가면 안 됨(Misleading Site Behavior).
- 높이: 한 줄 바, 48~56px(화면 높이의 약 6~7%) 이내. 확인한 사례 중 59px(alsn.kr)·52px(토스)·70px(카카오페이)가 이 범위. 216px(healin2me)는 25.6%로 과함. 이 수치는 구글 기준이 아니라 사례 기준이다(구글은 "small fraction"이라고만 함).
- 광고와의 거리: 앵커 광고와 겹치지 않게. 한 화면에 고정 요소는 최대 1개(앵커 + 자기 바 동시 금지가 안전). 확실히 하려면 이 바를 띄우는 페이지에서는 앵커 광고를 `data-overlays` 로 위쪽으로 보내거나 자동 광고에서 해당 페이지 제외. 앵커와 자기 바의 공존 허용 여부는 구글 문서에서 확인 못 했으므로 애드센스 대시보드 정책 센터 경고를 모니터링.
- 광고 근처 금지 문구: 바 안이나 광고 근처에 "후원", "광고 클릭", 화살표, 깜빡임, 진동 애니메이션을 쓰지 않는다. 바를 광고 슬롯과 같은 디자인(박스, 'AD' 느낌)으로 만들지 않는다.
- 뜨는 시점: 첫 화면 즉시 노출 대신 본문 25~50% 스크롤 후, 또는 해당 주제 섹션에 도달한 뒤. 근거는 약함(CRE 사례와 alsn.kr 구현). 보수적 선택이라는 정도로 읽을 것. 처음 로딩 시 CLS 가 생기지 않게 transform 으로 등장시킨다.
- 어느 페이지: 그 도구와 직접 관련된 글에만(청년월세 글 → 청년월세 도구). 전체 사이트 공통 바 금지(주제 무관 노출은 우발 클릭·기만 위험). 계산기 입력 화면, 광고 밀집 구간에서는 숨김. 도구 페이지 자체에는 띄우지 않는다.
- 본문 하단 패딩을 바 높이만큼 줘서 마지막 문장·푸터를 가리지 않게.

### 6-2. 하면 안 되는 것

- 문구에 "지원금 받기", "무조건", "누구나", "100%", 단정적 금액("60만원 신청 ▶")을 쓰는 것. 기관 명의·로고·URL 모방.
- 제휴·광고 링크를 자기 서비스 바와 같은 모양으로 표시 없이 노출(healin2me 의 gamsgo 띠 유형). 제휴면 "광고·제휴" 표시 필요(표시광고법 개정 지침 방향).
- 닫기 없는 고정 바(alsn.kr 유형).
- 앵커 광고 위·옆에 사이트 바를 붙여 우발 클릭을 만드는 것, 한 화면에 고정 요소 3겹.
- ✕ 가 광고나 외부 페이지로 연결, 뒤로 가기 가로채기, 전체화면을 덮는 모달.
- 클릭 시 도착 페이지가 약속과 다른 내용(금액·자격이 문구와 불일치).
- 버튼을 광고 슬롯 근처에 일부러 배치해 광고 클릭 수를 올리려는 설계.

## 7. 미확인·후속

- 앵커 광고와 사이트 자체 하단 고정 요소의 공존: 구글 공식 문구 미확인. 애드센스 지원 문의 또는 소규모 노출 후 정책 센터 경고 확인.
- 표시광고법 현행 조문 원문, 기만적 표시·광고 심사지침 원문, "최대" 표현 직접 지침: 미확인. law.go.kr, 공정위 사이트에서 직접 확인 필요.
- "정부지원금 낚시" 단속 기사는 광고대행업체·사기 사건 위주. 정보 사이트 하단 버튼 단속 사례는 못 찾음.
- 공개된 정보성 사이트의 sticky CTA 클릭률 데이터: 없음. 사이트 자체 A/B(노출 50%)로 측정 필요.
