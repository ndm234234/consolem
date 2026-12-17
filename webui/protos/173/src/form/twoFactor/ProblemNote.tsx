import type { Problems } from "./useDisableMany";

/** Что сервер не сделал, и с кем. */
export function ProblemNote({ title, list }: Problems) {
  return (
    <div className="nt err" role="alert">
      {title}
      {list.length > 0 && (
        <ul className="tfa-left">
          {list.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
