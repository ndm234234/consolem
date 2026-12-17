import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useIntl } from "react-intl";
import { listJournal } from "../../core/api/gen/contract";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { useTime } from "../../form/frame/time";
import { Icon } from "../../ui/Icon";
import { matches } from "../../ui/pages";
import { Pager } from "../../ui/Pager";
import { SearchBox } from "../../ui/SearchBox";
import { Tiles, type Tile } from "../../ui/Tiles";
import { usePages } from "../../ui/usePages";
import { integrityOf, MANIFESTS, REASONS, type Integrity as State } from "./integrityState";
import "./integrityFiles.css";

const ICONS = { trusted: "circle-check", compromised: "triangle-alert", unknown: "circle-pause" } as const;

/** Слова состояния: нужны и в оглавлении карточки. */
export function useIntegrityWords() {
  const t = useT();
  return (state: State["state"]) => t(`server.integrity.state.${state}`);
}

/** Последнее событие нарушения этого сервера: журнал открывается на нём. */
function useLastEvent(uid: string, broken: boolean) {
  const { can, apps } = useSystem();
  return useQuery({
    queryKey: ["journal", "integrity", uid],
    enabled: broken && can("listJournal") && apps.some((a) => a.id === "log"),
    queryFn: async () => (await listJournal({ kind: "integrity.violation", deviceId: uid, limit: 1 })).items[0]?.id,
  }).data;
}

/** Раздел «Целостность»: что показала проверка файлов сервера. */
export function Integrity({ unit }: { unit: Unit }) {
  const t = useT();
  const time = useTime();
  const intl = useIntl();
  const go = useNav((s) => s.go);
  const state = integrityOf(unit.status?.observed);
  const [q, setQ] = useState("");
  const reason = (error: string) => {
    const known = REASONS.find((r) => r === error);
    return known ? t(`server.integrity.error.${known}`) : error;
  };
  const files = (state?.files ?? []).filter((f) => matches(q, f.path, reason(f.error)));
  const pages = usePages(files, `integrity:${unit.uid}`);
  const event = useLastEvent(unit.uid, state?.state === "compromised");
  if (!state) return null;
  const checked = state.checkedAt ? Date.parse(state.checkedAt) : NaN;
  const tiles: Tile[] = [
    {
      id: "state",
      label: t("server.integrity.state"),
      value: (
        <>
          <Icon name={ICONS[state.state]} size={14} /> {t(`server.integrity.state.${state.state}`)}
        </>
      ),
      warn: state.state === "compromised",
    },
    {
      id: "checked",
      label: t("server.integrity.checked"),
      value: Number.isNaN(checked) ? t("server.integrity.never") : time.full(checked),
      words: true,
    },
    ...(state.filesChecked === undefined
      ? []
      : [{ id: "files", label: t("server.integrity.files"), value: intl.formatNumber(state.filesChecked) }]),
    ...(state.manifest
      ? [
          {
            id: "manifest",
            label: t("server.integrity.manifest"),
            value: t(`server.integrity.manifest.${MANIFESTS.find((m) => m === state.manifest) ?? "error"}`),
            words: true,
            warn: state.manifest !== "trusted",
          },
        ]
      : []),
  ];
  return (
    <>
      <Tiles items={tiles} />
      {event && (
        <p className="sub" style={{ marginBlockStart: 10 }}>
          <button
            type="button"
            className="lk lk-act"
            onClick={() => {
              go({ app: "log", event }, { link: true });
            }}
          >
            {t("server.integrity.log")}
          </button>
        </p>
      )}
      {state.files.length > 0 && (
        <div style={{ marginBlockStart: 10 }}>
          <SearchBox
            value={q}
            placeholder={t("server.integrity.find")}
            onChange={(v) => {
              setQ(v);
              pages.setPage(1);
            }}
          />
          <div className="pg-rows">
            {pages.rows.map((f) => (
              <div key={f.path} className="int-file">
                <span className="int-path" data-tip={f.path}>
                  {f.path}
                </span>
                <b className="int-why">{reason(f.error)}</b>
              </div>
            ))}
            {!files.length && <p className="sub">{t("common.nothing")}</p>}
          </div>
          <Pager {...pages} noun={t("server.integrity.n", { n: files.length })} />
        </div>
      )}
    </>
  );
}
