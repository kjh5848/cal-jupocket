/**
 * 단계형 안내 도구의 주제 목록 — 화면(scripts/guide-chat.ts · components/GuideChat.astro)은 여기서 id 로 주제를 찾는다.
 * 새 주제(예: 소상공인 정책자금)는 Topic 을 만들어 이 목록에 한 줄 더하면 같은 화면에 꽂힌다.
 */
import type { Topic } from "./guide-engine";
import { housingLoans } from "./housing-loans";

export const guideTopics: Record<string, Topic> = {
  [housingLoans.id]: housingLoans,
};
