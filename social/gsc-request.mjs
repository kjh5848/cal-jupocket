/**
 * 구글 Search Console 에서 색인 안 된 주소의 "색인 생성 요청"을 누른다 (jupocket.com 본체).
 * app-jupocket 저장소의 social/gsc-request.mjs 와 같은 방식이다. 에고 라이트 "네닉" 프로필로 돈다.
 *
 * 실행 (Git Bash, 저장소 폴더에서):  ego-browser nodejs < social/gsc-request.mjs
 *
 * 무엇을 하나
 * - 순서: 아래 PRIORITY(새 서비스 쪽 → 집중 묶음 고정 4쪽) → social/index-status.json 의 미색인 안내 글.
 * - 최근 7일 안에 요청한 주소는 건너뛴다. 한 번에 MAX 건까지.
 * - 한도는 속성(sc-domain:jupocket.com)에 걸려 app.jupocket.com 과 나눠 쓴다. 두 저장소의 기록을 합쳐
 *   최근 24시간 요청이 DAY_BUDGET 건에 닿으면 누르지 않는다(2026-12-11 23시 8건 + 12-12 11시 3건 뒤 한도 안내가 떴다).
 * - 한도 안내·로봇 확인·로그인 화면이 나오면 거기서 멈춘다(풀지 않는다).
 * - 결과는 social/gsc-requested.json 에 남는다(커밋하지 않는다).
 *
 * 하지 않는 것: 로그인, 비밀번호·인증 입력, 로봇 확인 풀기, Search Console 설정 변경.
 */
const REPO = "C:/Users/kjh58/Desktop/김주혁/workspace/cal";
const APP_HISTORY = "C:/Users/kjh58/Desktop/김주혁/workspace/app-jupocket/social/gsc-requested.json";
const PROPERTY = "sc-domain:jupocket.com";
const PROFILE_NAME = "네닉";
const MAX = 8;
const DAY_BUDGET = 10;
const SKIP_DAYS = 7;
const SITE = "https://jupocket.com";
const SIDO = ["seoul", "gyeonggi", "incheon", "busan", "daegu", "daejeon", "ulsan", "sejong", "gangwon", "chungbuk", "chungnam", "jeonbuk", "jeonnam-gwangju", "gyeongbuk", "gyeongnam", "jeju"];
const PRIORITY = [
  "/guide/moving-quote-calculator/",
  "/guide/move-in-cleaning-quote-calculator/",
  "/support/housing/",
  ...SIDO.map((s) => `/support/housing/${s}/`),
  "/guide/brokerage-fee-calculator/",
  "/guide/move-in-report/",
  "/guide/moving-checklist/",
  "/guide/moving-lucky-day/",
].map((p) => SITE + p);

const fs = await import("node:fs/promises");
const HISTORY = `${REPO}/social/gsc-requested.json`;
const readJson = async (p, d) => { try { return JSON.parse(await fs.readFile(p, "utf8")); } catch { return d; } };
const history = await readJson(HISTORY, {});
const appHistory = await readJson(APP_HISTORY, {});
const status = await readJson(`${REPO}/social/index-status.json`, { results: [] });

const now = Date.now();
const recently = (u) => history[u] && now - Date.parse(history[u].at) < SKIP_DAYS * 86400000 && ["requested", "already-indexed"].includes(history[u].result);
const used24 = [...Object.values(history), ...Object.values(appHistory)].filter((v) => v.result === "requested" && now - Date.parse(v.at) < 86400000).length;
const quotaHit = [...Object.values(history), ...Object.values(appHistory)].some((v) => v.result === "quota" && now - Date.parse(v.at) < 6 * 3600000);
const room = Math.max(0, Math.min(MAX, DAY_BUDGET - used24));
const indexed = new Set((status.results ?? []).filter((r) => r.verdict === "PASS").map((r) => r.url));
const rest = (status.results ?? []).filter((r) => r.verdict !== "PASS" && /\/guide\/[^/]+\/$/.test(r.url ?? "")).map((r) => r.url);
const all = [...new Set([...PRIORITY, ...rest])].filter((u) => !indexed.has(u) && !recently(u));
const targets = quotaHit ? [] : all.slice(0, room);
console.log(`최근 24시간 요청 ${used24}건(app 포함) · 남은 자리 ${room}건 · 대기 ${all.length}쪽${quotaHit ? " · 6시간 안에 한도 안내가 떠서 쉰다" : ""}`);

console.log(`대상 ${targets.length}건`);
if (targets.length === 0) {
  console.log("요청할 주소 없음");
} else {
  const profile = (await profiles()).find((p) => p.name === PROFILE_NAME);
  if (!profile) throw new Error(`프로필 "${PROFILE_NAME}" 없음`);
  const task = await taskSpace(`gsc index request ${new Date().toISOString().slice(0, 16)}`, { profileId: profile.id });
  const page = task.page("p1");
  const bodyText = () => page.evaluate(() => document.body.innerText);
  const save = () => fs.writeFile(HISTORY, JSON.stringify(history, null, 2));
  let stop = "";

  for (const url of targets) {
    await page.goto(`https://search.google.com/search-console?resource_id=${encodeURIComponent(PROPERTY)}`, { timeout: 60000 });
    await page.waitForTimeout(3000);
    if (!/search-console/.test(await page.url()) || /로그인|Sign in/.test((await page.title()) ?? "")) {
      stop = "로그인 화면";
      break;
    }
    // 창이 좁으면 검사창이 접혀 있다. 접혀 있으면 돋보기 단추를 눌러 편다.
    const box = await page.evaluate(() => {
      const input = [...document.querySelectorAll("input")].find((i) => /URL 검사/.test(i.getAttribute("aria-label") ?? ""));
      const vis = (e) => e && e.getBoundingClientRect().width > 0;
      if (vis(input)) {
        const r = input.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2, open: true };
      }
      const btn = [...document.querySelectorAll("button,[role=button]")].find(
        (b) => vis(b) && /검색/.test(b.getAttribute("aria-label") ?? "") && b.getBoundingClientRect().y < 80,
      );
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, open: false };
    });
    if (!box) {
      stop = "URL 검사창을 찾지 못함";
      break;
    }
    await page.mouse.click(box.x, box.y, { label: "open URL inspect box" });
    await page.waitForTimeout(800);
    await page.keyboard.type(url);
    await page.keyboard.press("Enter");

    let state = "";
    for (let i = 0; i < 18; i++) {
      await page.waitForTimeout(5000);
      const t = await bodyText();
      if (/로봇이 아닙니다|reCAPTCHA/.test(t)) { state = "captcha"; break; }
      if (t.includes(url) && /색인 생성 요청/.test(t) && /URL이 Google에|페이지 색인 생성/.test(t)) { state = "ready"; break; }
    }
    if (state === "captcha") { stop = "로봇 확인"; break; }
    if (state !== "ready") {
      history[url] = { at: new Date().toISOString(), result: "검사 화면이 뜨지 않음" };
      console.log(`[건너뜀] ${url} 검사 화면이 뜨지 않음`);
      continue;
    }
    const before = await bodyText();
    if (/URL이 Google에 등록되어 있음/.test(before)) {
      history[url] = { at: new Date().toISOString(), result: "already-indexed" };
      console.log(`[이미 색인] ${url}`);
      await save();
      continue;
    }
    await page.click("text=색인 생성 요청", { label: "request indexing" });

    let result = "";
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(5000);
      const d = await page.evaluate(() => [...document.querySelectorAll("[role=dialog],[role=alertdialog]")].map((e) => e.innerText).join(" || "));
      if (/로봇이 아닙니다|reCAPTCHA/.test(d)) { result = "captcha"; break; }
      if (/색인 생성 요청됨|우선순위 크롤링 대기열에 추가/.test(d)) { result = "requested"; break; }
      if (/할당량|한도를 초과|quota/i.test(d)) { result = "quota"; break; }
      if (/문제가 발생|오류/.test(d) && !/테스트/.test(d)) { result = "error: " + d.replace(/\s+/g, " ").slice(0, 120); break; }
    }
    history[url] = { at: new Date().toISOString(), result: result || "시간 초과(결과 창을 읽지 못함)" };
    await save();
    console.log(`[${history[url].result}] ${url}`);
    if (result === "captcha") { stop = "로봇 확인"; break; }
    if (result === "quota") { stop = "하루 한도"; break; }
    await page.keyboard.press("Escape");
  }
  await save();
  if (stop) console.log(`멈춤: ${stop}`);
  if (stop === "로그인 화면" || stop === "로봇 확인") {
    console.log("사람이 해야 하는 화면이라 브라우저를 그대로 둔다.");
  } else {
    await task.finish({ keep: [] });
  }
}
