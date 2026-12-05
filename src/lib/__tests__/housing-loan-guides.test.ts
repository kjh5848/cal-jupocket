import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { eokwon } from "../won";
import { HOUSING_LOAN_GUIDES, HOUSING_LOAN_OTHERS, hlHref } from "../../data/housing-loan-guides";
import { clusters, recent } from "../../data/clusters";
import { hubEntries, hubGroups } from "../../data/linkhub";
import { STICKY_CTA } from "../../data/sticky-cta";
import { ctaFor } from "../../data/calc-cta";
import loans from "../../rates/housing-loans-2026.json";
import docs from "../../rates/housing-loan-docs-2026.json";
import answers from "../housing-loan-answers.json";
import g from "../../rates/housing-loan-guides-2026.json";

/**
 * 전월세 대출 가이드 글 6편(src/pages/guide/<slug>/) 가드.
 *
 * 1) 글이 읽는 숫자 — rates/housing-loan-guides-2026.json — 를 기금포털 원문 사본(2026-11-29·30)에서 손으로 옮긴 값에 고정한다.
 *    값을 고치면 원문을 다시 열어 확인하고 이 파일도 같이 고친다.
 * 2) 제목·설명(문자열 리터럴)의 금액·퍼센트가 JSON 에서 나온 값인지, 본문에 손으로 적은 금액이 없는지 본다.
 * 3) 등록(클러스터·링크허브·하단 유도 버튼·옛 주소 넘김)과 FAQ 의 출처(확인한 답)를 본다.
 * 4) dist 가 있으면 한 줄 답 길이·FAQ 짝·설명 길이·내부 링크를 본다(없으면 건너뜀).
 */
const P = (id: string) => loans.products.find((p) => p.id === id)!;
const src = (slug: string) => readFileSync(`src/pages/guide/${slug}/index.astro`, "utf-8");

describe("JSON 고정값 — 기금포털 원문", () => {
  it("신생아 특례(전세·구입) — 소득·한도·금리 범위", () => {
    const j = P("newborn-jeonse") as any;
    const b = P("newborn-buy") as any;
    expect([j.income.max, j.income.dualMax, j.income.dualEachMax]).toEqual([130_000_000, 200_000_000, 130_000_000]);
    expect([j.limit.capital, j.depositMax.capital, j.depositMax.other]).toEqual([240_000_000, 500_000_000, 400_000_000]);
    expect([b.limit.capital, b.priceMax]).toEqual([400_000_000, 900_000_000]);
    expect([j.rate.min, j.rate.max, b.rate.min, b.rate.max]).toEqual([1.3, 4.3, 1.8, 4.5]);
  });
  it("신생아 특례 — 특례금리 기간 4년+4년·최장 12년(전세), 5년+5년·최장 20년(구입)", () => {
    const n = g.newborn;
    expect([n.jeonseSpecialYears, n.jeonseExtendPerChildYears, n.jeonseSpecialMaxYears]).toEqual([4, 4, 12]);
    expect([n.buySpecialYears, n.buyExtendPerChildYears, n.buySpecialMaxYears]).toEqual([5, 5, 20]);
    expect([n.birthSince, n.withinYears, n.adoptUnderAge]).toEqual(["2023-01-01", 2, 2]);
    expect(n.limitBeforeCutoff).toEqual({ cutoff: "2025-06-27", jeonse: 300_000_000, buy: 500_000_000 });
  });
  it("디딤돌 — 소득·집값·한도·30세 미만", () => {
    const d = P("didimdol") as any;
    expect([d.income.max, d.income.firstHomeMax, d.income.twoChildMax, d.income.newlywedMax, d.income.applicantOnlyMax]).toEqual([60_000_000, 70_000_000, 70_000_000, 85_000_000, 60_000_000]);
    expect([d.priceMax, d.priceMaxBoost]).toEqual([500_000_000, 600_000_000]);
    expect([d.limit.capital, d.limitFirstHome, d.limitBoost.capital]).toEqual([200_000_000, 240_000_000, 320_000_000]);
    expect(d.soloOver30).toEqual({ areaMax: 60, priceMax: 300_000_000, limit: 150_000_000, limitFirstHome: 200_000_000 });
    expect(d.supportMonths).toBe(6);
    expect([d.rate.min, d.rate.max]).toEqual([2.85, 4.15]);
    expect(g.didimdol).toMatchObject({ moveInMonths: 1, stayYears: 2, dtiPct: 60, soloOver30RuralAreaMax: 70, extendedMoveInMonths: 2, extraHomeDisposeMonths: 6 });
    expect(g.didimdol.review).toEqual({ sinceDate: "2024-04-30", approveWithinDays: 60, executeWithinDays: 30, desiredDaysAfterApply: 50 });
    expect(g.didimdol.limitBeforeCutoff).toEqual({ cutoff: "2025-06-27", general: 250_000_000, firstHome: 300_000_000, boost: 400_000_000 });
  });
  it("청년전용 버팀목 — 나이·소득·보증금·한도, 글자로 실린 소득 구간별 금리표", () => {
    const y = P("youth-jeonse") as any;
    expect([y.requires.ageMin, y.requires.ageMax, y.requires.ageExtendMax]).toEqual([19, 34, 39]);
    expect([y.income.max, y.income.twoChildMax, y.income.newlywedMax]).toEqual([50_000_000, 60_000_000, 75_000_000]);
    expect([y.depositMax.capital, y.limit.capital, y.under25Solo.limit, y.under25Solo.areaMax]).toEqual([300_000_000, 150_000_000, 120_000_000, 60]);
    expect([y.rate.min, y.rate.max]).toEqual([2.2, 3.3]);
    expect(g.youthJeonse.rateByIncome).toEqual([
      { incomeMax: 20_000_000, ratePct: 2.2 },
      { incomeMax: 40_000_000, ratePct: 2.5 },
      { incomeMax: 60_000_000, ratePct: 2.9 },
      { incomeMax: 75_000_000, ratePct: 3.3 },
    ]);
    expect(g.youthJeonse.rateTableDepositMax).toBe(y.depositMax.capital);
    // 글이 "둘 다 최대 N년"이라고 쓴다 — 25세 미만 우대와 중소기업 우대의 적용 기간이 같아야 한다
    expect(g.youthJeonse.smePrefMaxYears).toBe(g.youthJeonse.under25PrefMaxYears);
    expect([g.youthJeonse.under25PrefPctP, g.youthJeonse.smePrefPct]).toEqual([0.3, 0.3]);
    expect(g.youthJeonse.limitBeforeCutoff).toEqual({ cutoff: "2025-06-27", general: 200_000_000, under25Solo: 150_000_000 });
  });
  it("신혼부부전용 전세 — 소득 7,500만·한 사람 5천만·0.3%p·한도", () => {
    const w = P("newlywed-jeonse") as any;
    expect([w.income.max, w.income.applicantOnlyMax, w.income.applicantOnlySurchargePct]).toEqual([75_000_000, 50_000_000, 0.3]);
    expect([w.depositMax.capital, w.depositMax.other, w.limit.capital, w.limit.other, w.ratioPct]).toEqual([400_000_000, 300_000_000, 250_000_000, 160_000_000, 80]);
    expect([w.rate.min, w.rate.max]).toEqual([1.9, 3.3]);
    expect(g.newlywed).toMatchObject({ marriageYears: 7, plannedMonths: 3, confirmMonths: 3 });
    expect(g.newlywed.limitBeforeCutoff).toEqual({ cutoff: "2025-06-27", capital: 300_000_000, other: 200_000_000 });
  });
  it("신청 기한 — 3개월, 대환 6개월(소득 5천만원 이하), 연장 상환 10%", () => {
    expect([loans.applyWindow.rentMonths, loans.applyWindow.renewMonths, loans.applyWindow.buyAfterRegistryMonths]).toEqual([3, 3, 3]);
    expect(g.refi).toMatchObject({ sixMonths: 6, sixMonthsIncomeMax: 50_000_000 });
    expect(g.beotimmokExtend).toMatchObject({ repayPct: 10, surchargePct: 0.2, surchargeUnder1yPct: 0.1, desiredDaysAfterApply: 30 });
    expect(g.rent.depositPaidPct).toBe(5);
    const b = P("beotimmok") as any;
    expect([b.ratioPct, b.ratioPctBoost, b.income.max, b.income.twoChildMax, b.income.newlywedMax]).toEqual([70, 80, 50_000_000, 60_000_000, 75_000_000]);
  });
  it("월세 대출 두 가지", () => {
    const y = P("youth-wolse") as any;
    const s = P("stable-wolse") as any;
    expect([y.limit.capital, y.rentLoan.max, y.rentLoan.monthlyMax, y.rentLoan.freeUpTo, y.rentLoan.ratePctOver, y.rentLoan.totalRatioPct, y.ratioPct]).toEqual([45_000_000, 12_000_000, 500_000, 200_000, 1, 80, 70]);
    expect([y.depositMax.capital, y.monthlyRentMax, y.areaMax, y.rate.min]).toEqual([65_000_000, 700_000, 60, 1.3]);
    expect([s.rentLoan.max, s.rentLoan.monthlyMax, s.depositMax.capital, s.monthlyRentMax, s.rate.min, s.rate.max]).toEqual([14_400_000, 600_000, 100_000_000, 600_000, 1.3, 1.8]);
    expect(s.preferred).toEqual({ jobSeekerAgeMax: 35, newWorkerAgeMax: 35, newWorkerIncomeMax: 40_000_000, jobSeekerParentIncomeMax: 60_000_000 });
    expect(g.stableWolse).toMatchObject({ newWorkerYears: 5, lifetimeTimes: 1, payYears: 2, payInstallments: 24, recentSupportYears: 1 });
    expect(g.youthWolse.rentFreeRatePct).toBe(0);
  });
  it("그 밖 — 예비 세대주 1개월, 65세 직계존속, 읍·면 100㎡", () => {
    expect(g.household).toMatchObject({ prepMonths: 1, parentExemptAge: 65 });
    expect(g.ruralAreaMax.area).toBe(100);
    for (const id of g.ruralAreaMax.products) expect(loans.products.some((p) => p.id === id), id).toBe(true);
  });
  it("확인일은 대출 찾기 자료와 같다", () => {
    expect(g.verifiedOn).toBe(loans.verifiedOn);
  });
});

describe("출처 주소", () => {
  it("모든 pages 주소가 기금포털 원문 주소다", () => {
    for (const [k, u] of Object.entries(g.pages)) expect(u, k).toMatch(/^https:\/\/nhuf\.molit\.go\.kr\/FP\/FP0\d\/FP0\d{3}\/FP0\d+\.jsp$/);
  });
  it("글이 쓰는 상품 페이지 주소는 대출 찾기 상품 주소와 같다", () => {
    expect(g.pages.newbornJeonse).toBe(P("newborn-jeonse").url);
    expect(g.pages.newbornBuy).toBe(P("newborn-buy").url);
    expect(g.pages.didimdol).toBe(P("didimdol").url);
    expect(g.pages.youthJeonse).toBe(P("youth-jeonse").url);
    expect(g.pages.newlywedJeonse).toBe(P("newlywed-jeonse").url);
    expect(g.pages.beotimmok).toBe(P("beotimmok").url);
    expect(g.pages.youthWolse).toBe(P("youth-wolse").url);
    expect(g.pages.stableWolse).toBe(P("stable-wolse").url);
  });
  it("디딤돌 서류 페이지와 5단계 이름", () => {
    const d = (docs.products as any).didimdol;
    expect(d.url).toBe("https://nhuf.molit.go.kr/FP/FP05/FP0503/FP05030102.jsp");
    expect(d.steps.map((s: string) => s.split(":")[0])).toEqual(["대출 조건 확인", "대출 상담과 대출금액 산정", "대출 심사", "대출 승인", "대출금 수령"]);
    expect(d.docs.map((x: any) => x.group)).toEqual(["본인 확인", "대상자 확인", "재직·사업 확인", "소득 확인(소득 종류별)", "주택 관련"]);
  });
  it("버팀목 서류 페이지와 서류 6단계 이름", () => {
    const d = (docs.products as any).beotimmok;
    expect(d.url).toBe("https://nhuf.molit.go.kr/FP/FP05/FP0502/FP05020102.jsp");
    expect(d.steps.map((s: string) => s.split(":")[0])).toEqual(["대출 조건 확인", "대출 신청", "자산심사(HUG)", "자산심사 결과 안내(HUG)", "서류 제출과 추가 심사(수탁은행)", "대출 승인과 실행"]);
    expect(d.docs.length).toBeGreaterThan(4);
  });
});

describe("FAQ 의 근거 — 확인한 답(housing-loan-answers.json)", () => {
  for (const [slug, ids] of Object.entries(g.faqFrom)) {
    it(`${slug}: 근거 답이 있고 출처가 기금포털이다`, () => {
      expect(HOUSING_LOAN_GUIDES.some((x) => x.slug === slug)).toBe(true);
      for (const id of ids) {
        const a = answers.answers.find((x) => x.id === id);
        expect(a, id).toBeTruthy();
        expect(a!.source, id).toMatch(/^https:\/\/nhuf\.molit\.go\.kr\//);
      }
    });
  }
});

/** 중괄호 식(${...}, {...})을 지운다 — 숫자가 식 안에서 나오는 건 JSON 에서 읽는 것이다 */
function stripExpr(s: string): string {
  let out = "";
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "{") depth++;
    else if (c === "}") depth = Math.max(0, depth - 1);
    else if (depth === 0) out += c;
  }
  return out;
}
const MONEY = /\d[\d,.]*\s*(?:억|천만원|만원|만 원|%p|%)/g;

describe.each(HOUSING_LOAN_GUIDES)("글 $slug", (gd) => {
  const text = src(gd.slug);
  const title = text.match(/^const title =\s*"([^"]+)";/m)?.[1] ?? "";
  const description = text.match(/const description =\s*"([^"]+)";/)?.[1] ?? "";
  const frontEnd = text.indexOf("\n---\n", 5);
  const front = text.slice(0, frontEnd);
  const body = text.slice(frontEnd + 5);

  it("파일이 있고 제목은 목록(data/housing-loan-guides.ts)과 같다", () => {
    expect(existsSync(`src/pages/guide/${gd.slug}/index.astro`)).toBe(true);
    expect(title).toBe(gd.title);
    expect(description.length).toBeGreaterThan(40);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(gd.hubLabel.length).toBeLessThanOrEqual(30);
  });

  it("제목·설명의 금액은 JSON 에서 나온 값이다", () => {
    const allowed = new Set<string>();
    const add = (n: number | undefined) => n !== undefined && allowed.add(eokwon(n));
    for (const p of loans.products as any[]) {
      for (const o of [p.income, p.limit, p.limitBoost, p.depositMax, p.depositMaxBoost, p.rentLoan, p.soloOver30, p.under25Solo]) {
        if (!o) continue;
        for (const v of Object.values(o)) if (typeof v === "number" && v >= 1_000_000) add(v);
      }
      add(p.priceMax);
      add(p.priceMaxBoost);
      add(p.limitFirstHome);
      add(p.monthlyRentMax);
    }
    add(loans.assetCap.rent);
    add(loans.assetCap.buy);
    for (const r of g.youthJeonse.rateByIncome) add(r.incomeMax);
    const head = `${title} ${description}`;
    for (const mt of head.matchAll(/[\d,]+억[\d,]*천?만원|[\d,]+억원|[\d,]+천만원|[\d,]+만원/g)) expect(allowed, mt[0]).toContain(mt[0]);
    // 퍼센트·개월은 이 글들이 쓰는 값만
    const okOther = new Set(["3개월", "0.3%p", "7년", "2년", "34세", "30세"]);
    for (const mt of head.matchAll(/[\d.]+%p?|\d+개월|\d+년|\d+세/g)) expect(okOther, mt[0]).toContain(mt[0]);
  });

  it("본문과 FAQ 문장에 손으로 적은 금액·퍼센트가 없다(식 안은 JSON)", () => {
    const stripped = stripExpr(
      body
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/\/\*[\s\S]*?\*\//g, ""),
    );
    const hits = [...stripped.matchAll(MONEY)].map((x) => x[0]);
    expect(hits).toEqual([]);
    // 앞부분은 `...${식}...` 템플릿 안의 숫자를 본다. 제목·설명·주석 줄은 뺀다
    const frontCode = front
      .split("\n")
      .filter((l) => !/^\s*(\*|\/\*|\/\/)/.test(l) && !/^const title =/.test(l) && !/^  "/.test(l) && !/^\s*"[^"]*";\s*$/.test(l))
      .join("\n")
      .replace(/\$\{[^}]*\}/g, "");
    const fh = [...frontCode.matchAll(MONEY)].map((x) => x[0]);
    expect(fh).toEqual([]);
  });

  it("글 위쪽에 비공식·확인일·출처 줄과 입구 상자가 하나씩 있다", () => {
    expect(body).toContain("<HousingLoanSourceNote");
    expect(body.match(/<GuideEntry topicId="housing-loans" \/>/g)?.length).toBe(1);
    expect(body).toContain("<HousingLoanRelated");
    expect(body.indexOf("<HousingLoanSourceNote")).toBeLessThan(body.indexOf("<GuideEntry"));
  });

  it("왼쪽 색 띠 상자를 새로 만들지 않는다", () => {
    expect(text).not.toMatch(/border-left|border-inline-start/);
    expect(text).not.toMatch(/<style/);
  });

  it("내부 링크가 실제 페이지로 간다", () => {
    for (const mt of body.matchAll(/href="(\/[^"#?]*)"/g)) {
      const p = mt[1].replace(/^\/|\/$/g, "");
      expect(existsSync(`src/pages/${p}/index.astro`) || existsSync(`src/pages/${p}.astro`), mt[1]).toBe(true);
    }
    // 6편은 서로 최소 한 번씩 본문에서 이어진다
    const others = HOUSING_LOAN_GUIDES.filter((x) => x.slug !== gd.slug);
    const linked = others.filter((x) => body.includes(`href="/guide/${x.slug}/"`));
    expect(linked.length).toBeGreaterThanOrEqual(2);
  });

  it("등록 — 클러스터·최근 글·링크허브·유도 버튼·옛 주소 넘김", () => {
    const href = hlHref(gd.slug);
    const money = clusters.find((c) => c.links.some((l) => l.href === href));
    expect(money, "클러스터").toBeTruthy();
    expect(money!.links.find((l) => l.href === href)!.title).toBe(gd.title);
    expect(recent).toContain(href);
    const hub = hubEntries.find((e) => e.href === href);
    expect(hub, "링크허브").toBeTruthy();
    expect(hub!.label).toBe(gd.hubLabel);
    expect(hubGroups.some((gr) => gr.entries.some((e) => e.href === href))).toBe(true);
    expect(STICKY_CTA.find((i) => i.id === "housing-loan")!.pages).toContain(href);
    const redirects = readFileSync("public/_redirects", "utf-8");
    expect(redirects).toContain(`/${gd.slug}/  /guide/${gd.slug}/  301`);
    expect(redirects).toContain(`/${gd.slug}  /guide/${gd.slug}/  301`);
  });

  it("글 위 버튼은 전월세 대출 찾기로 간다", () => {
    expect(ctaFor(hlHref(gd.slug))?.href).toBe("/tools/housing-loan-finder/");
  });
});

describe("링크허브 번호", () => {
  it("6편은 364~369, 번호가 겹치지 않는다", () => {
    const nos = HOUSING_LOAN_GUIDES.map((x) => hubEntries.find((e) => e.href === hlHref(x.slug))!.no);
    expect(nos).toEqual([364, 365, 366, 367, 368, 369]);
    expect(new Set(hubEntries.map((e) => e.no)).size).toBe(hubEntries.length);
  });
  it("관련 글 목록의 기존 글 주소가 실제 페이지다", () => {
    for (const o of HOUSING_LOAN_OTHERS) expect(existsSync(`src/pages${o.href}index.astro`), o.href).toBe(true);
  });
});

const dist = (slug: string) => `dist/guide/${slug}/index.html`;
const text = (h: string) =>
  h.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

for (const gd of HOUSING_LOAN_GUIDES) {
  const file = dist(gd.slug);
  const built = existsSync(file);
  describe.skipIf(!built)(`빌드 결과 /guide/${gd.slug}/`, () => {
    const html = built ? readFileSync(file, "utf-8") : "";
    it("한 줄 답이 220자 이내, 설명 160자 이내, h1 하나", () => {
      const a = text(html.match(/<p class="answer-text"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? "");
      expect(a.length).toBeGreaterThan(40);
      expect(a.length).toBeLessThanOrEqual(220);
      const d = html.match(/<meta name="description" content="(.*?)"/s)?.[1] ?? "";
      expect(d.length).toBeLessThanOrEqual(160);
      expect(html.match(/<h1[\s>]/g)?.length).toBe(1);
    });
    it("FAQ 질문이 <h2> 로, 답이 바로 아래 qa-lead 로 보이고 40~220자다", () => {
      const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).find((x) => x["@type"] === "FAQPage");
      expect(ld, "FAQPage").toBeTruthy();
      expect(ld.mainEntity.length).toBeGreaterThanOrEqual(5);
      const pairs = [...html.matchAll(/<h2[^>]*>((?:(?!<\/?h2)[\s\S])*?)<\/h2>\s*<p class="qa-lead"[^>]*>([\s\S]*?)<\/p>/g)].map((m) => [text(m[1]), text(m[2])] as const);
      for (const q of ld.mainEntity) {
        const pair = pairs.find(([h]) => h === q.name);
        expect(pair, `소제목 바로 아래 답이 없다: ${q.name}`).toBeTruthy();
        expect(pair![1]).toBe(q.acceptedAnswer.text);
        expect(q.acceptedAnswer.text.length, q.name).toBeGreaterThanOrEqual(40);
        expect(q.acceptedAnswer.text.length, q.name).toBeLessThanOrEqual(220);
      }
    });
    it("자리표시·undefined·NaN 이 새지 않는다", () => {
      const body = text(html.match(/<main[\s\S]*<\/main>/)?.[0] ?? "");
      expect(body).not.toMatch(/undefined|NaN|\[object|\$\{|\{[A-Za-z.]+\}/);
    });
    it("내부 링크가 빌드 결과에 있다", () => {
      const main = html.match(/<main[\s\S]*<\/main>/)?.[0] ?? "";
      for (const m of main.matchAll(/href="(\/[^"#?]*)"/g)) {
        const p = m[1].replace(/^\/|\/$/g, "");
        expect(existsSync(`dist/${p}/index.html`) || existsSync(`dist/${p}`), m[1]).toBe(true);
      }
    });
  });
}
