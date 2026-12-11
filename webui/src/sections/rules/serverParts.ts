import type { RuleStatus } from "../../core/api/gen/contract.schemas";

/** Части причины «не проверено», если каждая — «имя»: …, как пишет сервер; иначе null (причина как есть) */
export function serverParts(s: Pick<RuleStatus, "state" | "reason">): string[] | null {
  if (s.state !== "unchecked" || !s.reason) return null;
  const parts = s.reason.split(/; (?=«)/);
  return parts.length > 3 && parts.every((x) => /^«[^»]+»: /.test(x)) ? parts : null;
}
