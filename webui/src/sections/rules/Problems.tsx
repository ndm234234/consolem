import { Fragment } from "react";

/** Что не так с правилом: красной полосой, каждое — с новой строки. note — что теперь можно делать. */
export function Problems({ list, note }: { list: readonly string[]; note?: string | undefined }) {
  if (!list.length) return null;
  return (
    <div className="nt err" role="status">
      {list.map((text, i) => (
        <Fragment key={text}>
          {i > 0 && <br />}
          {text}
        </Fragment>
      ))}
      {note && (
        <>
          <br />
          {note}
        </>
      )}
    </div>
  );
}
