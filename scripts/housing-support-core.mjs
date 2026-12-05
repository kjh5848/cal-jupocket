/**
 * 주거 지원 수집의 순수 함수들 — 고르기·지역 붙이기·글 정리. 네트워크·파일을 건드리지 않는다(단위 테스트 대상).
 * 실제로 받아 오고 쓰는 일은 scripts/fetch-housing-support.mjs 가 한다.
 *
 * 출처: 행정안전부 대한민국 공공서비스(혜택) 정보(정부24 보조금24), 공공데이터포털 15113968. 이용허락범위 제한 없음.
 *
 * ── 주거 관련으로 고르는 규칙 ────────────────────────────────────────────────
 * 글자는 서비스명·서비스목적요약(= 머리글)에서 찾는다.
 *
 * 포함(아래 중 하나)
 *   A. 머리글에 강한 주거 낱말: 전세, 월세, 주거급여, 주거비, 주거안정, 주거지원·주거복지·주거사다리, 주택자금·주택구입·주택매입·내집마련,
 *      임대주택·공공임대·행복주택·전세임대·매입임대, 이사비, 중개보수·중개수수료, 보증금반환, 입주보증금, 주택도시기금
 *   B. 머리글에 임차·임대·보증금·대출이자·신혼·청년이 있고, 같은 머리글에 주택자금·주택임차·주거자금·주거비·전세·월세·임대차·이사 가 함께 있는 것
 *   (본문 = 지원내용 에만 있는 낱말은 쓰지 않는다. 시험해 보니 걸리는 것이 "긴급복지 지원"처럼 여러 혜택을 나열한 사업의 곁말이어서 잘못 고른 쪽이 훨씬 많았다.)
 *
 * 제외(포함 규칙에 걸려도 뺀다)
 *   1. 사업 현장 임대: 농기계·농기구·어선·선박·수산장비·점포·상가·사무실·공장·산업단지·시설 대관·체육시설·물류·창업(점포)·귀어·귀농·귀산촌 창업 등.
 *      단, 머리글에 전세·월세·주택자금·이사비 같은 강한 낱말(A 중 사업과 무관한 것)이 있으면 남긴다.
 *   2. 집수리·주택개량·주거환경개선·노후주택·편의시설 설치 같은 "고치는" 사업(전월세 대출을 찾는 사람의 목록이 아니다).
 *      단, 머리글에 전세·월세·이사비·구입이 같이 있으면 남긴다.
 *   3. 교육청 소관(학교 사업), 보건·임신·출산 위주 사업(임산부 건강검진 등: 머리글에 주거 낱말이 없고 신혼·전입만 걸린 것).
 *   4. 항상 빼는 목적: 위문금·쓰레기봉투·금연·범죄피해 구조금·주택임대사업자 건설자금·분쟁조정·자격증 응시료·면접·전입장려금·안심장비·
 *      지원 중단·해지 안내·공동전기료·난민 등. ('청년 디딤돌 통장' 같은 이름의 '디딤돌'은 주거 대출이 아니므로 '디딤돌 대출'만 센다.)
 *   5. 서비스명에 주거 낱말이 없고 요약이 혜택을 쉼표로 여럿 늘어놓은 사업(긴급복지·위기가정·생활안정 등): 주거는 곁말이라 뺀다.
 *
 * 지역 붙이기(소관기관명 → sigungu.ts 코드)
 *   시군구 유형: "서울특별시 종로구" → 그 구 한 곳. "경기도 수원시"처럼 구가 있는 시의 시 단위 제도는 그 시의 모든 구.
 *   광역시도 유형: 시도 전체. 중앙행정기관·공공기관: 전국.
 *   지방공기업·지방출자출연기관: 소관기관코드(행정표준코드, 앞 3자리+0000 으로 맞춤)를 같은 자료의 시군구·광역시도 기관 코드와 대 본다. 안 되면 이름 앞머리.
 *   2026-07 개편 전 이름(광주광역시, 전라남도, 인천 중·동·서구)이 오면 LEGACY 표로 새 구역에 옮긴다.
 */

// ---------- 글 정리 ----------

/** 줄바꿈·표 기호·불릿을 걷어 한 줄로 */
export function clean(text) {
  if (typeof text !== "string") return "";
  return text
    .replace(/\r/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ")
    .replace(/[○●◎◦▶▷■□◆◇▪▫※★☆※ㆍ•]/g, " ")
    .replace(/(^|\n)\s*[-*]\s+/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/\|\|/g, " · ")
    .replace(/\s*\n\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** 글자 수(공백 포함)로 자르되 낱말 중간·문장 중간에서 끊지 않으려고 가까운 마침표·공백에서 끊고 말줄임을 붙인다 */
export function clip(text, max) {
  const t = clean(text)
    .replace(/^(지원내용|지원대상|지원금액|신청방법|사업대상|지원기준)\s*[:：]\s*/, "")
    .replace(/(^|\s)[oOㅇ](?=\s[가-힣])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (t.length <= max) return t;
  const head = t.slice(0, max);
  const stop = Math.max(head.lastIndexOf(". "), head.lastIndexOf("다 "), head.lastIndexOf(" "));
  const cut = stop > max * 0.5 ? head.slice(0, stop) : head;
  return cut.replace(/[\s,.;·]+$/, "") + "…";
}

/** "20261023111017" → "2026-10-23". 모양이 다르면 "" */
export function dateOf(v) {
  const m = typeof v === "string" ? v.match(/^(\d{4})(\d{2})(\d{2})/) : null;
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
}

/** 전화문의("과/번호||과/번호") 에서 첫 항목의 번호 부분 */
export function telOf(v) {
  const first = clean(String(v ?? "").split("||")[0]);
  const m = first.match(/(\d{2,4}-\d{3,4}-\d{4}|\d{3,4}-\d{4}|1\d{3}-\d{4}|\b1[0-9]{2}\b)/);
  const num = m ? m[1] : "";
  const dept = first.split("/")[0].trim();
  if (!num) return "";
  return dept && dept !== first && dept.length <= 20 ? `${dept} ${num}` : num;
}

/** 신청기한: 상시면 "상시 신청", 기간설정은 원문 그대로, 직접입력은 짧게 */
export function deadlineOf(item) {
  const type = clean(item.신청기한유형);
  const raw = clean(item.신청기한);
  if (type === "상시신청" || raw === "상시신청") return "상시 신청";
  if (type === "접수기관별상이" || /^접수기관 ?별 ?상이$/.test(raw)) return "접수기관마다 달라요";
  return raw ? clip(raw, 60) : "";
}

// ---------- 주거 관련 고르기 ----------

const STRONG_HEAD = /전세|월세|주거급여|주거비|주거안정|주거지원|주거복지|주거사다리|주택자금|주택 ?구입|주택 ?구매|주택 ?매입|주택 ?마련|내 ?집 ?마련|임대주택|공공임대|행복주택|전세임대|매입임대|영구임대|국민임대|이사비|이사 ?비용|이전비|중개보수|중개수수료|보증금 ?반환|입주 ?보증금|주택도시기금|모기지|디딤돌 ?대출|내 ?집 ?마련 ?디딤돌|버팀목|주택 ?(임대|공급|청약)|임대 ?(주택|아파트)|주거 ?(상향|이전|환경 ?지원)|주거 ?임대료|주거 ?자금|주택 ?임차|임시 ?(거처|거주지|주거)|단기 ?숙소|무주택/;
const WEAK_HEAD = /임차|임대|보증금|대출 ?이자|이자 ?(지원|보전|차액)|신혼|청년/;
const HOME_WORD = /주택 ?(자금|임차)|주거 ?(자금|비|지원|안정)|전세|월세|임차 ?보증금|임대차|이사/;

const BUSINESS = /농기계|농기구|농업|어선|선박|수산|어업|어촌|귀어|귀농|귀산촌|축사|축산|점포|상가|사무실|공장|산업단지|창업|소상공인|물류|장비|체육시설|매점|자판기|조례시설|역구내|시설 ?(대관|임대|사용|이용)|공유 ?오피스|기자재|연구개발|기업/;
const REPAIR = /집 ?수리|주택 ?개량|주택 ?수리|주거 ?환경 ?개선|주거 ?개선|노후 ?주택|(?<!중)개 ?보수|편의시설|보수 ?지원|도배|장판|리모델링|설계비|빈집/;
/** 주거와 관계없는 목적이 분명한 낱말 — 항상 뺀다 */
const ALWAYS_OUT = /위문금|쓰레기|종량제|금연|구조금|범죄|건설자금|중단 ?신청|해지|공동 ?전기|전기 ?(료|요금)|난민|난방비|심리|장학|변경 ?신청|급수|소방|봉사대|변경 ?[·ㆍ] ?중지|주택임대사업|분쟁조정|자격증|응시료|면접|결혼장려|전입장려|전입축하|웰컴키트|안심(장비|보안)|CCTV/i;
const NON_HOUSING_PURPOSE = /장학|건강검진|교육비|보육|의료비|급식|교통비|문화|체육|생활용품|결혼 ?축하|출산|양육|돌봄|건강/;
/** 머리글에 이 낱말이 있으면 사업·수리 제외를 풀어 준다(주거 자체를 지원한다는 뜻이 분명하다) */
const SAVE_FROM_EXCLUDE = /전세|월세|이사비|이사 ?비용|중개보수|중개수수료|주거급여|주거비|주택 ?(구입|자금|매입|임차)|내 ?집 ?마련|임대주택|행복주택|공공임대|입주 ?보증금|주거안정|주택 ?(우선 ?)?공급|주거 ?임대료|임시 ?(거처|거주지)|단기 ?숙소/;

/**
 * 주거 관련인지 가른다. 돌려주는 값: { ok, rule }
 *   rule 은 근거("A","B")나 뺀 까닭("x-biz","x-repair","x-edu","x-purpose","x-other","x-multi","x-none")
 */
export function classify(item) {
  const name = clean(item.서비스명);
  const summary = clean(item.서비스목적요약);
  const head = `${name} ${summary}`;
  if (item.소관기관유형 === "교육청") return { ok: false, rule: "x-edu" };

  let rule = "";
  if (STRONG_HEAD.test(head)) rule = "A";
  else if (WEAK_HEAD.test(head) && HOME_WORD.test(head)) rule = "B";
  if (!rule) return { ok: false, rule: "x-none" };

  if (ALWAYS_OUT.test(head)) return { ok: false, rule: "x-other" };
  // 요약에만 걸린 낱말은, 요약이 여러 혜택을 쉼표로 늘어놓은 사업(긴급복지·위기가정 등)이면 뺀다
  if (rule === "A" && !STRONG_HEAD.test(name) && /[,，、]| 및 /.test(summary)) return { ok: false, rule: "x-multi" };
  const saved = SAVE_FROM_EXCLUDE.test(name) || (rule === "A" && /전세|월세|주거급여|주택 ?(구입|자금|매입)/.test(head));
  if (!saved && BUSINESS.test(head)) return { ok: false, rule: "x-biz" };
  if (!saved && REPAIR.test(head)) return { ok: false, rule: "x-repair" };
  if (rule === "B" && /신혼|청년/.test(head) && !STRONG_HEAD.test(head) && NON_HOUSING_PURPOSE.test(name) && !/주택|주거|전세|월세|이사/.test(name)) {
    return { ok: false, rule: "x-purpose" };
  }
  return { ok: true, rule };
}

// ---------- 지역 붙이기 ----------

/** 정식 이름·옛 이름 → 시도 짧은 이름 */
export function sidoTable(SIDO) {
  const t = new Map();
  for (const s of SIDO) {
    t.set(s.full, s.name);
    t.set(s.name, s.name);
  }
  // 2026-07 개편 전 이름과 줄임말
  t.set("광주광역시", "전남광주");
  t.set("전라남도", "전남광주");
  t.set("전남광주", "전남광주");
  t.set("강원도", "강원");
  t.set("전라북도", "전북");
  t.set("제주도", "제주");
  t.set("서울시", "서울");
  return t;
}

/** 인천 옛 중·동·서구 → 새 구(이름은 sigungu.ts 의 name) */
export const LEGACY_INCHEON = { 중구: ["제물포구", "영종구"], 동구: ["제물포구"], 서구: ["서해구", "검단구"] };

/**
 * 소관기관명 한 개를 지역으로 옮긴다.
 *   돌려주는 값: { scope: "시도", sido } | { scope: "시군구", sido, codes: [...] } | { scope: "전국" } | null(못 맞춤)
 */
export function mapOrgName(orgName, ctx) {
  const name = clean(orgName);
  if (!name) return null;
  const parts = name.split(" ");
  const sido = ctx.sidoByName.get(parts[0]);
  if (!sido) return null;
  if (parts.length === 1) return { scope: "시도", sido };
  const rest = parts.slice(1).join(" ");
  const list = ctx.sigunguBySido.get(sido) ?? [];
  const isGwangju = parts[0] === "광주광역시" || parts[0] === "전남광주통합특별시" || parts[0] === "전남광주";
  const find = (n) => {
    const candidates = isGwangju ? [`광주 ${n}`, n] : [n];
    for (const c of candidates) {
      const exact = list.filter((g) => g.name === c);
      if (exact.length) return exact.map((g) => g.code);
    }
    // 구가 있는 시: "수원시" → 수원시 장안구·권선구·…
    for (const c of candidates) {
      const kids = list.filter((g) => g.name.startsWith(`${c} `));
      if (kids.length) return kids.map((g) => g.code);
    }
    return [];
  };
  let codes = find(rest);
  if (!codes.length && sido === "인천" && LEGACY_INCHEON[rest]) {
    codes = LEGACY_INCHEON[rest].flatMap((n) => list.filter((g) => g.name === n).map((g) => g.code));
  }
  // 광주광역시 "동구"(옛) 가 전남광주 "광주 동구" 로
  if (!codes.length) return null;
  return { scope: "시군구", sido, codes };
}

/** 같은 자료의 시군구·광역시도 소관기관에서 "기관코드 앞 3자리 → 지역" 표를 만든다 */
export function buildCodeMap(items, ctx) {
  const map = new Map();
  for (const it of items) {
    if (it.소관기관유형 !== "시군구" && it.소관기관유형 !== "광역시도") continue;
    const key = codeKey(it.소관기관코드);
    if (!key || map.has(key)) continue;
    const r = mapOrgName(it.소관기관명, ctx);
    if (r) map.set(key, r);
  }
  return map;
}

export function codeKey(code) {
  const n = Number(code);
  return Number.isFinite(n) && n > 0 ? Math.floor(n / 10000) * 10000 : null;
}

/** 이름 앞머리로 시도(와 시군구)를 짐작 — 재단법인·(재) 같은 앞말을 떼고 시도 이름으로 시작하면 시도 */
function guessByName(orgName, ctx) {
  const n = clean(orgName).replace(/^(재단법인|사단법인|\(재\)|\(사\)|\(주\)|학교법인)\s*/, "");
  for (const [k, sido] of ctx.sidoByName) {
    if (k.length >= 2 && n.startsWith(k)) return { scope: "시도", sido };
  }
  return null;
}

export function mapOrg(item, ctx, codeMap) {
  const type = item.소관기관유형;
  const name = item.소관기관명;
  if (type === "중앙행정기관" || type === "공공기관") return { scope: "전국" };
  if (type === "광역시도" || type === "시군구") return mapOrgName(name, ctx);
  // 지방공기업·지방출자출연기관·교육청
  const byName = mapOrgName(name, ctx);
  if (byName) return byName;
  const k = codeKey(item.소관기관코드);
  if (k && codeMap.has(k)) return codeMap.get(k);
  return guessByName(name, ctx);
}

export function makeContext(SIDO, SIGUNGU) {
  const sigunguBySido = new Map();
  for (const g of SIGUNGU) {
    if (!sigunguBySido.has(g.sido)) sigunguBySido.set(g.sido, []);
    sigunguBySido.get(g.sido).push(g);
  }
  return { sidoByName: sidoTable(SIDO), sigunguBySido, sidoCode: new Map(SIDO.map((s) => [s.name, s.code])) };
}

// ---------- 한 건 → 산출 항목 ----------

const GOV_HOST = /(^|\.)gov\.kr$/;

/** 상세조회URL 이 gov.kr 계열이 아니면 null */
export function safeUrl(u) {
  try {
    const x = new URL(String(u));
    if (x.protocol !== "https:" || !GOV_HOST.test(x.hostname)) return null;
    return x.toString();
  } catch {
    return null;
  }
}

/** 지원내용이 '지원대상…'·'공급기준…' 같은 자격 나열로 시작하면 무엇을 지원하는지 말하는 서비스목적요약을 먼저 쓴다. 둘 다 원문 그대로다 */
function whatSource(item) {
  const body = clean(item.지원내용);
  const summary = clean(item.서비스목적요약);
  if (summary.length >= 10 && /^(지원대상|공급기준|사업대상|신청자격|대상)/.test(body)) return summary;
  return body || summary;
}

/** 정부24 원문 한 건 → 산출 항목. 주소가 이상하면 null */
export function toEntry(item, region) {
  const url = safeUrl(item.상세조회URL);
  const id = clean(item.서비스ID);
  if (!url || !id) return null;
  const e = {
    id,
    name: clip(item.서비스명, 80),
    org: clean(item.소관기관명),
    scope: region.scope,
    who: clip(item.지원대상 || item.선정기준, 90),
    what: clip(whatSource(item), 110),
    deadline: deadlineOf(item),
    how: clip(item.신청방법, 70),
    tel: telOf(item.전화문의),
    url,
    updated: dateOf(item.수정일시),
  };
  if (region.scope === "시군구") e.sgg = region.codes;
  return e;
}
