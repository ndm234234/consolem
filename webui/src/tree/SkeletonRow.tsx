import type { CSSProperties } from "react";

/** Строка, которую ещё читают. */
export function SkeletonRow({ level }: { level: number }) {
  return (
    <div className="n n-skel" style={{ "--l": level } as CSSProperties}>
      <span className="tw" />
      <span className="sk sk-ic" />
      <span className="sk" style={{ width: "40%" }} />
    </div>
  );
}
