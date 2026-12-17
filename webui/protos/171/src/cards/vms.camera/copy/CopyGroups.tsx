export interface CopyGroup<Id extends string = string> {
  id: Id;
  label: string;
  text: string;
  /** Кому годится */
  tag?: string | undefined;
  /** Копировать нечего */
  off?: boolean;
}
interface GroupsProps<Id extends string> {
  groups: readonly CopyGroup<Id>[];
  /** Заголовок столбца, когда столбцов два */
  title?: string | undefined;
  note: string;
  value: ReadonlySet<Id>;
  onChange: (next: ReadonlySet<Id>) => void;
}
/** «Что копировать». */
export function CopyGroups<Id extends string>({ title, groups, note, value, onChange }: GroupsProps<Id>) {
  return (
    <section className="cp-col">
      {title && <div className="cp-h">{title}</div>}
      <div className="cp-scroll">
        {groups.map(({ id, label, text, tag, off = false }) => (
          <label key={id} className={off ? "cp-group off" : "cp-group"} title={text}>
            <input
              type="checkbox"
              checked={value.has(id)}
              disabled={off}
              onChange={(e) => {
                const next = new Set(value);
                if (e.target.checked) next.add(id);
                else next.delete(id);
                onChange(next);
              }}
            />
            <span>
              <b>{label}</b>
              {tag && <span className="bk-hint-inline"> {tag}</span>}
              <small>{text}</small>
            </span>
          </label>
        ))}
      </div>
      <p className="sub cp-src">{note}</p>
    </section>
  );
}
