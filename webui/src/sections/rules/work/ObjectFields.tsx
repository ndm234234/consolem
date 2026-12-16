import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useIsPending, usePending } from "../../../core/deletion/deletion";
import { useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { isWritable } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { NewWorkKind } from "../../../core/nav/rulesPage";
import { useObjectFoot } from "../../../core/objectFoot";
import { BaseName } from "../../../form/BaseName";
import { NameField } from "../../../form/NameField";
import { entries, tabsOf, type Entry, type FieldSchema } from "../../../form/schema";
import { SchemaFields } from "../../../form/SchemaFields";
import { ButtonChevron } from "../../../ui/Chevron";
import { Menu } from "../../../ui/Menu";
import type { Section } from "../../../ui/Sections";
import { useObjectMenu } from "./create";

/** Править нельзя: система этого не умеет, объект удаляется или сервер закрыл само поле (Unit.writable). */
export function useObjectLocked(unit: Unit, field?: string): boolean {
  const { kinds, can } = useSystem();
  const pending = useIsPending(unit.uid);
  return pending || !kinds.has(unit.kind) || !can("patchUnit") || (field !== undefined && !isWritable(unit, field));
}

interface Props {
  unit: Unit;
  schema: FieldSchema;
  fields: Entry[];
}
/** Имя объекта и поля без группы — сетку вокруг даёт карточка. */
export function MainFields({ unit, schema, fields }: Props) {
  const locked = useObjectLocked(unit);
  const kind = useSystem().kinds.get(unit.kind);
  const canRename = !locked && kind?.capabilities?.includes("rename") === true;
  return (
    <>
      {canRename ? <NameField unit={unit} /> : <BaseName unit={unit} />}
      <SchemaFields unit={unit} schema={schema} fields={fields} locked={locked} />
    </>
  );
}
function GroupBody({ unit, schema, fields }: Props) {
  return (
    <div className="g g-form">
      <SchemaFields unit={unit} schema={schema} fields={fields} locked={useObjectLocked(unit)} />
    </div>
  );
}

/** Поля объекта по схеме вида: без группы — в главную секцию, каждая группа — своей. own — их карточка рисует сама. */
export function useObjectSections(unit: Unit, schema: FieldSchema, own: readonly string[]) {
  const text = useText();
  const main: Entry[] = [];
  const groups: Section[] = [];
  for (const tab of tabsOf(entries(schema)))
    for (const { label, fields } of tab.groups) {
      const left = fields.filter(([name]) => !own.includes(name));
      const title = text(label ?? undefined) || text(tab.label ?? undefined);
      if (!title) main.push(...left);
      else if (left.length)
        groups.push({
          id: `${tab.id}:${label?.key ?? title}`,
          title,
          body: <GroupBody unit={unit} schema={schema} fields={left} />,
        });
    }
  return { main, groups };
}

/** «Ещё» карточки объекта: копия и удаление. */
export function ObjectMore({ what, unit }: { what: NewWorkKind; unit: Unit }) {
  const t = useT();
  const pending = useIsPending(unit.uid);
  const items = useObjectMenu()(what, unit);
  if (!items.length) return null;
  return (
    <Menu
      align="end"
      items={items}
      button={
        <button type="button" className="btn s" disabled={pending}>
          {t("common.more")}
          <ButtonChevron />
        </button>
      }
    />
  );
}
/** Объект удаляется: отсчёт и как отменить. */
export function PendingBand({ uid }: { uid: string }) {
  const t = useT();
  const pending = usePending(uid);
  return (
    pending && (
      <div className="nt" role="status">
        {t("work.pendingBand", { n: Math.ceil(pending.leftMs / 1000) })}
      </div>
    )
  );
}

/** Под карточкой объекта — тот же план, что в «Оборудовании». */
export function ObjectFoot({ uid }: { uid: string }) {
  const { Foot } = useObjectFoot();
  // Пока правок нет, подвала нет: и файл его не нужен
  const any = useDrafts((s) => Object.keys(s.drafts).length > 0);
  return any && Foot && <Foot uid={uid} />;
}
