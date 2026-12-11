/**
 * 주거 지원 자료 파일(public/data/housing-support/*.json)을 빌드 때 읽는다.
 *
 * 쪽을 만드는 코드가 자료를 직접 import 하므로, 매주 자료가 새로 커밋되어 빌드가 다시 돌면 쪽도 새 자료로 다시 만들어진다
 * (클라이언트 fetch 가 아니라 정적 HTML 에 들어간다). 수집·형식은 scripts/fetch-housing-support.mjs 소관이고 여기서는 읽기만 한다.
 */
import { parseSupportFile, type SupportFile } from "../lib/housing-support";

const files = import.meta.glob("../../public/data/housing-support/*.json", { eager: true, import: "default" }) as Record<string, unknown>;

const byName = (name: string): unknown => {
  const key = Object.keys(files).find((k) => k.endsWith(`/${name}.json`));
  if (!key) throw new Error(`주거 지원 자료 파일이 없습니다: ${name}.json`);
  return files[key];
};

export interface SupportIndex {
  fetchedAt: string;
  source: string;
  total: number;
  nation: number;
  sido: Record<string, { name: string; count: number; sigungu: number }>;
}

export const supportIndex = byName("index") as SupportIndex;

/** 시도 파일(코드 두 자리) 또는 전국("nation"). 모양이 틀리면 빌드를 멈춘다 */
export function loadSupportFile(code: string): SupportFile {
  const f = parseSupportFile(byName(code));
  if (!f) throw new Error(`주거 지원 자료 모양이 틀립니다: ${code}.json`);
  return f;
}
