import { useKeptQuery } from "../core/kept";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { getTreePaths } from "../core/api/gen/contract";
import type { Unit } from "../core/api/gen/contract.schemas";
import { shown } from "../core/draft/draft";
import { editUnit, useDrafts } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { useNav } from "../core/nav/nav";
import { nodePlace } from "../core/nav/usualTab";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { matches } from "../ui/pages";
import { Pager } from "../ui/Pager";
import { SearchBox } from "../ui/SearchBox";
import { usePageHeight } from "../ui/usePageHeight";
import { usePages } from "../ui/usePages";
import { ServerNote } from "./ServerNote";
import { useAllFolders, type FolderName } from "./useAllFolders";

const FOLDERS = ["folders"];

interface Props {
  unit: Unit;
  note?: ReactNode;
  /** Объект кладут в папку иначе, чем правкой */
  onAdd?: (folder: FolderName) => void;
  /** Папку, где объект уже стоит, предложить ещё раз: в неё кладут что-то вместе с ним */
  offersAgain?: (folder: string) => boolean;
}
/** Папки, в которых лежит объект. */
export function FoldersSection({ unit, note, onAdd, offersAgain }: Props) {
  const t = useT();
  const go = useNav((s) => s.go);
  const place = useNav((s) => s.place);
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const name = `devfld:${unit.uid}`;
  const [q, setQ] = useKeptQuery(name);
  const { all, groups } = useAllFolders();
  const domain = groups.find((g) => g.domain.uid === unit.domainId)?.domain;
  const direct = (shown(unit, draft, FOLDERS) ?? []) as string[];
  const set = (next: string[]) => {
    const was = unit.folders ?? [];
    const back = next.length === was.length && next.every((uid) => was.includes(uid));
    editUnit(unit, FOLDERS, back ? was : next);
  };
  // Папки только своего домена: чужую сервер не примет (старая предлагает все и падает при «Применить»)
  const own = all?.filter((f) => f.domainId === unit.domainId);
  const free = own?.filter(({ uid }) => !direct.includes(uid) || offersAgain?.(uid));
  const why = free?.length === 0 ? t(own?.length ? "folder.inAll" : "folder.noneYet") : undefined;
  const rows = useFoldersOf(unit, direct, all);
  const found = rows?.filter((f) => matches(q, f.name)) ?? [];
  const pages = usePages(found, name);
  const list = usePageHeight(pages);
  const open = (uid: string) => go(nodePlace(place, uid), { link: true });
  return (
    <>
      <div className="lst-bar">
        {rows && rows.length > 0 && (
          <SearchBox
            value={q}
            placeholder={t("folder.findOwn")}
            onChange={(v) => {
              setQ(v);
              pages.setPage(1);
            }}
          />
        )}
        <select
          className="lst-add"
          aria-label={t("folder.add")}
          value=""
          disabled={why !== undefined}
          title={why}
          onChange={({ target: { value } }) => {
            const folder = all?.find((f) => f.uid === value);
            if (onAdd && folder) onAdd(folder);
            else set([...direct, value]);
          }}
        >
          <option value="" hidden>
            {t("folder.addPlus")}
          </option>
          {domain && (
            <optgroup label={domain.name}>
              {free?.map((f) => (
                <option key={f.uid} value={f.uid}>
                  {f.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </div>
      {rows?.length === 0 && <p className="sub">{t("folder.none")}</p>}
      {rows && rows.length > 0 && (
        <div className="pg-rows" ref={list}>
          {pages.rows.map(({ uid, name }) => (
            <div
              className="it"
              data-unit={uid}
              key={uid}
              role="link"
              tabIndex={0}
              onClick={() => open(uid)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.target === e.currentTarget) open(uid);
              }}
            >
              <span>
                <span className="ici ici-folder">
                  <Icon name="folder" />
                </span>
              </span>
              <span>
                {name}
                <small>{t(direct.includes(uid) ? "folder.direct" : "folder.viaParent")}</small>
              </span>
              {direct.includes(uid) && (
                <Button
                  small
                  onClick={(e) => {
                    e.stopPropagation();
                    set(direct.filter((f) => f !== uid));
                  }}
                >
                  {t("folder.remove")}
                </Button>
              )}
            </div>
          ))}
          {!found.length && <p className="sub">{t("common.nothing")}</p>}
        </div>
      )}
      {note}
      <ServerNote unit={unit} />
      <Pager {...pages} emptied={(rows?.length ?? 0) > pages.size} noun={t("folder.noun", { n: found.length })} />
    </>
  );
}

/** Папки объекта и его устройства. direct — с черновиком. У камеры регистратора — только свои: она стоит не там, где регистратор. */
function useFoldersOf(
  unit: Unit,
  direct: readonly string[],
  all: readonly FolderName[] | undefined,
): FolderName[] | undefined {
  const system = useSystem();
  const paths = useQuery({
    queryKey: ["path", "folders", unit.uid, direct.join()],
    enabled: unit.parentId !== null && !isOf(system, unit.kind, "vms.camera/1"),
    queryFn: () => getTreePaths({ layout: "folders", ids: unit.uid }),
    placeholderData: (was) => was,
  });
  const above = (paths.data?.items[0]?.chains ?? []).flatMap((chain) => {
    const last = chain.findLast((n) => isOf(system, n.kind, "core.folder/1"));
    return last ? [last.id] : [];
  });
  const ids = new Set([...direct, ...above]);
  return all?.filter((f) => ids.has(f.uid));
}
