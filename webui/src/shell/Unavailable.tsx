import { useStore } from "zustand";
import { apiStatus } from "../core/api/status";
import { SourcesNote } from "../form/SourcesNote";

/** Часть источников не ответила: списки могут быть неполными. */
export function Unavailable() {
  const gone = useStore(apiStatus, (s) => s.unavailable) ?? [];
  return <SourcesNote gone={gone} text="tree.unavailable" />;
}
