/**
 * 가이드 글 맨 아래 "참고용" 고지를 글의 주제에 맞춰 고른다.
 *
 * 예전에는 모든 글에 "실제 세액은 국세청 홈택스 신고 시 확정"이라는 세금 문구 하나가
 * 붙었다. 대출·전세·퇴직금·예금 글에서는 틀린 안내다 — 그 글의 금액을 확정하는 곳은
 * 국세청이 아니다. 사람이 읽어도 "글과 상관없는 문구가 찍혀 나온다"로 보인다.
 *
 * 주제는 clusters.ts 의 묶음에서 온다. 묶음에 없는 글은 general 로 간다.
 */
import { clusters } from "../data/clusters";

export type DisclaimerTopic = "tax" | "loan" | "finance" | "labor" | "retirement" | "contract" | "service" | "moving" | "general";

const BY_CLUSTER: Record<string, DisclaimerTopic> = {
  income: "tax",
  vat: "tax",
  localtax: "tax",
  inheritance: "tax",
  retirement: "retirement",
  labor: "labor",
};

/** 세금 묶음에 들어 있지만 세금이 아니라 계약 조건을 다루는 글 */
const CONTRACT_PATHS = new Set(["/guide/moving-quote-calculator/", "/guide/moving-contract-cancel/"]);
const SERVICE_PATHS = new Set(["/guide/move-in-cleaning-quote-calculator/"]);
/** 지방세 묶음에 들어 있지만 세금이 아닌 이사 준비 글 */
const MOVING_PATHS = new Set(["/guide/moving-checklist/", "/guide/moving-lucky-day/", "/guide/move-in-report/", "/guide/packing-vs-half-packing/", "/guide/moving-maintenance-fee-settlement/"]);

/** money 묶음에 있지만 이자·수수료 계산이 아니라 제도를 다루는 글 */
const GENERAL_PATHS = new Set(["/guide/overseas-payment-cancel-difference/"]);

/** money 묶음 안에서 대출·전세·보증을 다루는 글 */
const LOAN_RE = /(jeonse|wolse|loan|beotimmok|didimdol|dsr|prepay|minus-account)/;

const clusterOf = (path: string): string | undefined =>
  clusters.find((c) => c.links.some((l) => l.href === path))?.id;

export function disclaimerTopicFor(path: string): DisclaimerTopic {
  const p = path.endsWith("/") ? path : `${path}/`;
  if (CONTRACT_PATHS.has(p)) return "contract";
  if (SERVICE_PATHS.has(p)) return "service";
  if (MOVING_PATHS.has(p)) return "moving";
  if (GENERAL_PATHS.has(p)) return "general";
  const id = clusterOf(p);
  if (!id) return "general";
  if (id === "money") return LOAN_RE.test(p) ? "loan" : "finance";
  return BY_CLUSTER[id] ?? "general";
}

export const GUIDE_DISCLAIMER: Record<DisclaimerTopic, string> = {
  tax:
    "이 글은 세금 개념을 이해하기 쉽게 설명한 참고용 콘텐츠이며, 법률·세무 자문이 아닙니다. 실제 세액은 국세청 홈택스 신고 시 확정되며, 개별 사안은 세무사 등 전문가와 상담하시기 바랍니다.",
  loan:
    "이 글은 대출·보증 제도를 이해하기 쉽게 설명한 참고용 콘텐츠이며, 금융·법률 자문이 아닙니다. 실제 대출·보증 가능 여부와 금리·한도는 취급 은행과 보증기관의 심사에서 확정됩니다. 제도는 수시로 바뀌므로 신청하기 전에 해당 기관의 공식 안내를 확인하시기 바랍니다.",
  finance:
    "이 글은 이자와 수수료가 계산되는 방식을 이해하기 쉽게 설명한 참고용 콘텐츠이며, 금융 자문이 아닙니다. 실제 금액은 가입한 상품의 약관과 적용 금리에 따라 달라지므로, 정확한 금액은 해당 금융회사에서 확인하시기 바랍니다.",
  labor:
    "이 글은 근로·사회보험 제도를 이해하기 쉽게 설명한 참고용 콘텐츠이며, 법률·노무 자문이 아닙니다. 실제 금액은 근로계약과 사업장 규정에 따라 달라집니다. 개별 사안은 고용노동부 고객상담센터(국번 없이 1350)나 공인노무사와 상담하시기 바랍니다.",
  retirement:
    "이 글은 연금·퇴직 제도를 이해하기 쉽게 설명한 참고용 콘텐츠이며, 법률·세무·금융 자문이 아닙니다. 실제 수령액과 세액은 국민연금공단·금융회사·국세청의 산정에서 확정되며, 개별 사안은 해당 기관이나 전문가와 상담하시기 바랍니다.",
  contract:
    "이 글은 이사화물 표준약관의 계약금·해제 조항을 이해하기 쉽게 설명한 참고용 콘텐츠이며, 법률 자문이 아닙니다. 표준약관은 권고사항이라 실제 계약서의 내용이 우선하며, 분쟁이 생기면 한국소비자원 등 상담기관이나 전문가에게 확인하시기 바랍니다.",
  service:
    "이 글은 청소 서비스 견적을 받을 때 확인할 항목을 정리한 참고용 콘텐츠이며, 법률 자문이 아닙니다. 실제 작업 범위·금액·책임은 업체와 맺은 계약(견적서)에 따르며, 분쟁이 생기면 한국소비자원 등 상담기관이나 전문가에게 확인하시기 바랍니다.",
  moving:
    "이 글은 이사 준비에 참고하도록 정리한 콘텐츠입니다.",
  general:
    "이 글은 제도와 계산 방식을 이해하기 쉽게 설명한 참고용 콘텐츠이며, 법률·세무·금융 자문이 아닙니다. 실제 금액과 자격은 해당 기관의 산정·심사에서 확정되므로, 개별 사안은 그 기관이나 전문가에게 확인하시기 바랍니다.",
};
