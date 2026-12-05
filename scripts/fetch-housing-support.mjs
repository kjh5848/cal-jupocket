/**
 * 주거 지원 제도 수집 — 행정안전부 공공서비스(혜택) API 에서 전체 목록을 받아 주거 관련만 골라 시도별 정적 파일로 만든다.
 * "전월세 대출 찾기"(/tools/housing-loan-finder/)의 '우리 지역 추가 지원' 구역이 이 파일을 읽는다.
 *
 * 실행
 *   npm run support:fetch                 전체 목록을 받아 public/data/housing-support/ 를 새로 만든다(약 6번 호출, 1분 안쪽)
 *   node scripts/fetch-housing-support.mjs --from <원문.json>   이미 받아 둔 전체 목록 파일로 만든다(호출 없음, 시험·재현용)
 *   node scripts/fetch-housing-support.mjs --dump <원문.json>   전체 목록을 그 파일에 저장만 한다(저장소 밖 경로에 쓸 것)
 *   --out <폴더>   기본 public/data/housing-support
 *
 * 인증키: 저장소 .env 의 DATA_GO_KR_KEY (공공데이터포털 인코딩 키, 퍼센트 인코딩된 그대로). 없으면 환경변수.
 *   키는 화면·로그·산출 파일 어디에도 쓰지 않는다. 오류 글에서도 지운다.
 *
 * 안전장치: 중간에 한 번이라도 실패하거나(재시도 3회 뒤) 받은 건수가 totalCount 와 다르면 아무것도 덮어쓰지 않고 멈춘다.
 *   산출은 임시 폴더에 다 만든 뒤 한 번에 바꿔 놓는다. 고른 건수가 너무 적어도(200건 미만) 멈춘다.
 *
 * 고르는 규칙·지역 붙이기·글 정리는 scripts/housing-support-core.mjs (테스트 있음)에 있다.
 * 출처: 행정안전부 대한민국 공공서비스(혜택) 정보(정부24 보조금24) · 이용허락범위 제한 없음.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SIDO, SIGUNGU } from "../src/data/sigungu.ts";
import { buildCodeMap, classify, makeContext, mapOrg, toEntry } from "./housing-support-core.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API = "https://api.odcloud.kr/api/gov24/v3/serviceList";
const PER_PAGE = 2000; // 실제 호출로 확인: 2000 은 되고 3000 부터 오류 코드(-1)가 온다
const GAP_MS = 700;
const SOURCE = "행정안전부 대한민국 공공서비스(혜택) 정보(정부24 보조금24)";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const OUT = path.resolve(ROOT, opt("--out") ?? "public/data/housing-support");

function readKey() {
  if (process.env.DATA_GO_KR_KEY) return process.env.DATA_GO_KR_KEY.trim();
  try {
    const m = fs.readFileSync(path.join(ROOT, ".env"), "utf8").match(/^DATA_GO_KR_KEY=(.*)$/m);
    if (m) return m[1].trim();
  } catch {
    /* .env 가 없으면 아래에서 안내 */
  }
  return "";
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getPage(key, page) {
  const redact = (s) => String(s).split(key).join("<key>").split(encodeURIComponent(key)).join("<key>");
  let lastErr = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`${API}?page=${page}&perPage=${PER_PAGE}&serviceKey=${key}`, { signal: AbortSignal.timeout(60_000) });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = JSON.parse(text);
      if (!Array.isArray(j.data)) throw new Error(`응답에 data 가 없어요(code ${j.code ?? "?"})`);
      return j;
    } catch (e) {
      lastErr = redact(e instanceof Error ? e.message : e);
      if (attempt < 3) await sleep(2000 * attempt);
    }
  }
  throw new Error(`${page}쪽을 받지 못했어요: ${lastErr}`);
}

async function fetchAll() {
  const key = readKey();
  if (!key) throw new Error("DATA_GO_KR_KEY 가 없어요(.env 또는 환경변수).");
  const all = [];
  let total = Infinity;
  for (let page = 1; all.length < total; page++) {
    const j = await getPage(key, page);
    total = j.totalCount;
    all.push(...j.data);
    console.log(`  ${page}쪽: ${j.data.length}건 (누적 ${all.length}/${total})`);
    if (j.data.length === 0) break;
    await sleep(GAP_MS);
  }
  if (all.length !== total) throw new Error(`받은 건수(${all.length})가 totalCount(${total})와 달라요. 아무것도 쓰지 않아요.`);
  return all;
}

const kstDate = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

function build(all) {
  const ctx = makeContext(SIDO, SIGUNGU);
  const codeMap = buildCodeMap(all, ctx);
  const rules = {};
  const unmapped = new Map();
  const byId = new Map();
  for (const it of all) {
    const c = classify(it);
    rules[c.rule] = (rules[c.rule] ?? 0) + 1;
    if (!c.ok) continue;
    const region = mapOrg(it, ctx, codeMap);
    if (!region) {
      unmapped.set(`${it.소관기관유형}|${it.소관기관명}`, (unmapped.get(`${it.소관기관유형}|${it.소관기관명}`) ?? 0) + 1);
      continue;
    }
    const e = toEntry(it, region);
    if (!e) continue;
    const prev = byId.get(e.id);
    if (!prev || prev.entry.updated < e.updated) byId.set(e.id, { entry: e, sido: region.sido });
  }
  const nation = [];
  const bySido = new Map(SIDO.map((s) => [s.name, []]));
  for (const { entry, sido } of byId.values()) {
    if (entry.scope === "전국") nation.push(entry);
    else bySido.get(sido).push(entry);
  }
  const newest = (a, b) => (a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : a.id.localeCompare(b.id));
  nation.sort(newest);
  for (const l of bySido.values()) l.sort(newest);
  return { nation, bySido, rules, unmapped, kept: byId.size };
}

function writeAll(res, totalAll) {
  const tmp = `${OUT}.tmp`;
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const put = (name, obj) => fs.writeFileSync(path.join(tmp, name), JSON.stringify(obj), "utf8");
  const index = {
    fetchedAt: kstDate(),
    source: SOURCE,
    license: "이용허락범위 제한 없음",
    totalListed: totalAll,
    total: res.kept,
    nation: res.nation.length,
    sido: {},
  };
  const head = { fetchedAt: index.fetchedAt, source: SOURCE };
  put("nation.json", { ...head, items: res.nation });
  for (const s of SIDO) {
    const items = res.bySido.get(s.name);
    put(`${s.code}.json`, { ...head, sido: s.name, code: s.code, items });
    index.sido[s.code] = { name: s.name, count: items.length, sigungu: items.filter((e) => e.scope === "시군구").length };
  }
  put("index.json", index);
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.renameSync(tmp, OUT);
  return index;
}

function report(res) {
  console.log("고르기 결과(규칙별):", JSON.stringify(res.rules));
  const sg = [...res.bySido.values()].flat().filter((e) => e.scope === "시군구").length;
  const sd = [...res.bySido.values()].flat().filter((e) => e.scope === "시도").length;
  console.log(`산출 ${res.kept}건 = 전국 ${res.nation.length} + 시도 ${sd} + 시군구 ${sg}`);
  const un = [...res.unmapped.entries()].sort((a, b) => b[1] - a[1]);
  console.log(`지역을 못 맞춘 기관 ${un.length}곳(주거로 골랐지만 뺀 ${un.reduce((n, [, c]) => n + c, 0)}건):`, un.map(([k, c]) => `${k}(${c})`).join(", ") || "없음");
}

async function main() {
  const dump = opt("--dump");
  const from = opt("--from");
  let all;
  if (from) all = JSON.parse(fs.readFileSync(path.resolve(from), "utf8"));
  else {
    console.log("전체 목록을 받아요…");
    all = await fetchAll();
  }
  if (dump) {
    fs.writeFileSync(path.resolve(dump), JSON.stringify(all), "utf8");
    console.log(`${all.length}건을 ${dump} 에 저장했어요.`);
    return;
  }
  const res = build(all);
  report(res);
  if (res.kept < 200) throw new Error(`고른 건수(${res.kept})가 너무 적어요. 규칙이나 원문이 바뀌었는지 확인하세요. 아무것도 쓰지 않아요.`);
  const index = writeAll(res, all.length);
  console.log(`쓴 곳: ${path.relative(ROOT, OUT)} (받아 온 날 ${index.fetchedAt})`);
}

main().catch((e) => {
  console.error("실패:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
