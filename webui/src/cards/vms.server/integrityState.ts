import { isRecord } from "../../core/draft/draft";

export const STATES = ["unknown", "compromised", "trusted"] as const;
export const MANIFESTS = ["trusted", "notFound", "unsigned", "signatureError", "error"] as const;
export const REASONS = ["notFound", "modified", "forbidden"] as const;

export interface IntegrityFile {
  path: string;
  error: string;
}
export interface Integrity {
  state: (typeof STATES)[number];
  checkedAt?: string;
  filesChecked?: number;
  manifest?: (typeof MANIFESTS)[number];
  files: IntegrityFile[];
}

const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined => list.find((x) => x === v);

/** status.observed.integrity сервера; undefined — сервер целостность не сообщает. */
export function integrityOf(observed: Record<string, unknown> | undefined): Integrity | undefined {
  const raw = observed?.["integrity"];
  if (!isRecord(raw)) return undefined;
  const state = oneOf(STATES, raw["state"]);
  if (!state) return undefined;
  const manifest = oneOf(MANIFESTS, raw["manifest"]);
  const files = Array.isArray(raw["files"])
    ? raw["files"].flatMap((f: unknown) =>
        isRecord(f) && typeof f["path"] === "string"
          ? [{ path: f["path"], error: typeof f["error"] === "string" ? f["error"] : "" }]
          : [],
      )
    : [];
  return {
    state,
    files,
    ...(typeof raw["checkedAt"] === "string" && { checkedAt: raw["checkedAt"] }),
    ...(typeof raw["filesChecked"] === "number" && { filesChecked: raw["filesChecked"] }),
    ...(manifest && { manifest }),
  };
}
