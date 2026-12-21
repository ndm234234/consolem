import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { openUnitSetupUi } from "../core/api/gen/contract";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useDrafts } from "../core/draft/drafts";
import { pointerPath } from "../core/draft/draft";
import { useT } from "../core/i18n/I18n";
import { useText } from "../core/i18n/useText";
import { useSystem } from "../core/kinds/SystemProvider";
import { unitQuery } from "../core/units/queries";
import { Button } from "../ui/Button";
import { createDraftSync } from "./draftSync";
import { fieldLabel } from "./fieldLabel";
import { Frame } from "./Frame";
import { isStrings } from "./messages";
import { openPage } from "./openPage";

interface Props {
  unit: Unit;
  hidden: boolean;
  onFail: (reason: string) => void;
  /** Открыть «Все параметры» */
  onAll: () => void;
}
/** Своя страница подсистемы в карточке объекта. */
export function UnitFrame({ unit, hidden, onFail, onAll }: Props) {
  const t = useT();
  const text = useText();
  const client = useQueryClient();
  const { kinds } = useSystem();
  const { uid } = unit;
  const kind = kinds.get(unit.kind);
  const draft = useDrafts((s) => s.drafts[uid]);
  const steps = useDrafts((s) => s.steps[uid]);
  const [page, setPage] = useState<{ readOnly: boolean; fields: readonly string[] }>({ readOnly: false, fields: [] });
  useEffect(() => {
    // После ответа странице на её вызов: сначала result, потом draft
    const timer = setTimeout(() => openPage.getState().sync?.reconcile());
    return () => {
      clearTimeout(timer);
    };
  }, [unit, draft, steps]);
  return (
    <>
      {page.readOnly && !hidden && <div className="nt">{t("page.readOnly")}</div>}
      <Frame
        owner={{ uid, section: null, label: text(kind?.label) || unit.kind }}
        open={() => openUnitSetupUi(uid)}
        origin={kind?.setupUi?.origin}
        hidden={hidden}
        loading={t("page.loading")}
        draft={(post, readOnly) => {
          const sync = createDraftSync({
            uid,
            readOnly,
            post,
            schema: () => kind?.schema,
            cached: () => client.getQueryData(unitQuery(uid).queryKey),
            read: () => client.query({ ...unitQuery(uid), staleTime: 0 }),
            onInvalid: (invalid) => {
              openPage.setState({ invalid });
            },
          });
          openPage.setState({ sync, invalid: false });
          return sync;
        }}
        onReady={({ fields }, readOnly) => {
          const shown = isStrings(fields) ? fields : [];
          setPage({ readOnly, fields: shown });
          openPage.setState({ fields: shown });
        }}
        onClose={() => {
          openPage.setState({ sync: null, invalid: false, fields: [] });
        }}
        onFail={onFail}
      />
      {!hidden && <OtherErrors unit={unit} shown={page.fields} onAll={onAll} />}
    </>
  );
}

/** Сервер отверг поля, которых на странице нет: их правят в «Все параметры». */
function OtherErrors({ unit, shown, onAll }: { unit: Unit; shown: readonly string[]; onAll: () => void }) {
  const t = useT();
  const text = useText();
  const { kinds } = useSystem();
  const errors = useDrafts((s) => s.errors[unit.uid]) ?? [];
  const schema = kinds.get(unit.kind)?.schema;
  const names = errors
    .filter((e) => e.field && !shown.includes(e.field))
    .map((e) => pointerPath(e.field ?? "")[1] ?? "");
  if (!names.length) return null;
  return (
    <div className="nt err">
      <div>{t("page.errors")}</div>
      <ul>
        {[...new Set(names)].map((name) => (
          <li key={name}>{text(fieldLabel(schema, name))}</li>
        ))}
      </ul>
      <Button small onClick={onAll}>
        {t("page.all")}
      </Button>
    </div>
  );
}
