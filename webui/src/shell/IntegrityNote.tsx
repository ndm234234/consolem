import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useIntl } from "react-intl";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { meQuery } from "../core/kinds/queries";
import { useSystem } from "../core/kinds/SystemProvider";
import { hasProfile } from "../core/kinds/system";
import { useNav } from "../core/nav/nav";
import { firstUnitsQuery } from "../core/units/lists";
import { usePolicy } from "../sections/options/useSettings";
import { SLICE_READ_MAX } from "../tree/useSliceFill";
import { Icon } from "../ui/Icon";
import "./integrity.css";

const NAMED = 3;
const isBroken = (u: Unit) => {
  const integrity = u.status?.observed?.["integrity"];
  return (
    typeof integrity === "object" && integrity !== null && "state" in integrity && integrity.state === "compromised"
  );
};

/**
 * Серверы с нарушенной целостностью, если вошедшему о них говорят: warnAll — всем, остальные реакции — администраторам.
 * Список серверов тот же, что у числа на срезе «Серверы»: один общий запрос, поток обновляет его строки.
 */
export function useIntegrityNote() {
  const { kinds } = useSystem();
  const policy = usePolicy();
  const rights = useQuery(meQuery).data?.rights;
  const servers = useQuery({
    ...firstUnitsQuery({ implements: "vms.server/1" }, SLICE_READ_MAX),
    enabled: hasProfile(kinds, "vms.server/1"),
  }).data;
  const [hidden, setHidden] = useState("");
  const broken = (servers ?? []).filter(isBroken);
  const admin = !rights || rights.admin;
  const told = admin || policy?.integrityAction === "warnAll";
  // Новое нарушение или новая проверка меняют подпись: полоса возвращается
  const stamp = broken.map((u) => `${u.uid}@${JSON.stringify(u.status?.observed?.["integrity"])}`).join("|");
  if (!broken.length || !told || stamp === hidden) return null;
  return {
    broken,
    hide: () => {
      setHidden(stamp);
    },
  };
}

/** Полоса над консолью: система сообщает, что её файлы нарушены. */
export function IntegrityNote({ broken, hide }: NonNullable<ReturnType<typeof useIntegrityNote>>) {
  const t = useT();
  const intl = useIntl();
  const go = useNav((s) => s.go);
  // До трёх серверов — все по именам, больше — первые два и число остальных
  const named = broken.slice(0, broken.length > NAMED ? NAMED - 1 : NAMED);
  // Раздела «Оборудование» нет у вошедшего — карточку не открыть: имя без ссылки
  const opens = useSystem().apps.some((a) => a.id === "hw");
  const link = (u: Unit) =>
    !opens ? (
      <b key={u.uid}>{u.name}</b>
    ) : (
      <button
        key={u.uid}
        type="button"
        className="int-note-b"
        onClick={() => {
          go({ app: "hw", node: u.uid, tab: "gen" }, { link: true });
        }}
      >
        {u.name}
      </button>
    );
  const names = intl.formatList(named.map(link));
  const text =
    broken.length === 1
      ? intl.formatMessage({ id: "integrity.note" }, { name: names })
      : broken.length <= NAMED
        ? intl.formatMessage({ id: "integrity.note.many" }, { names })
        : intl.formatMessage(
            { id: "integrity.note.more" },
            { names: intl.formatList(named.map(link), { type: "unit" }), n: broken.length - named.length },
          );
  return (
    <div className="int-note" role="alert">
      <Icon name="triangle-alert" size={14} />
      <span className="int-note-t">{text}</span>
      <button
        type="button"
        className="int-note-x"
        aria-label={t("integrity.note.hide")}
        data-tip={t("integrity.note.hide")}
        onClick={hide}
      >
        <Icon name="x" size={14} />
      </button>
    </div>
  );
}
