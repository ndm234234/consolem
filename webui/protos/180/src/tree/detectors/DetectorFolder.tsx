import { useT } from "../../core/i18n/I18n";
import { useKept } from "../../core/kept";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useFolders } from "../../core/units/useFolders";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { matches } from "../../ui/pages";
import { canAddFolder, NewFolderRow } from "../contents/NewFolderRow";
import { tasks, useTasks } from "../unitTasks";
import { AddDetectors } from "./AddDetectors";
import { DetectorSearch, DetectorsUnread } from "./DetectorSearch";
import { DetectorTable } from "./DetectorTable";
import { EmptyFolder, type FolderPlace } from "./PlaceDetectors";
import { withNested, type Scope } from "./rows";
import { useDetectorList } from "./useDetectorList";
import { useDetectors } from "./useDetectors";

/** Папка или корень домена одной таблицей: сверху подпапки, под ними детекторы камер этой папки. */
export function DetectorFolder({ folder, domainId }: { folder?: FolderPlace; domainId: string }) {
  const t = useT();
  const system = useSystem();
  const uid = folder?.uid ?? domainId;
  const [nested, setNested] = useKept("dets.nested", false, uid);
  const adding = useTasks((s) => s.addingIn === uid);
  const setAdding = (on: boolean) => tasks.setState({ addingIn: on ? uid : null });
  const whole: Scope = folder ? { of: "folder", uid } : { of: "domain", domainId };
  const own: Scope = folder ? { of: "folder", uid, only: true } : { of: "nofolder", domainId };
  const list = useDetectorList(nested ? whole : own, { place: uid });
  const all = useDetectors(whole).rows;
  const { list: folders } = useFolders();
  const inside = nested
    ? []
    : folders.filter((f) => (folder ? f.parentId === uid : f.parentId === null && f.domainId === domainId));
  if (!list.rows || !all)
    return (
      <div className="card">
        <div className="cb">
          <DetectorsUnread list={list} />
        </div>
      </div>
    );
  const count = (id: string) => {
    const at = withNested(id, folders);
    return all.filter((r) => r.owner?.folders?.some((f) => at.has(f))).length;
  };
  const filtered = Object.keys(list.filter).length > 0;
  const lines = filtered
    ? []
    : inside.filter((f) => matches(list.q, f.name)).map((f) => ({ uid: f.uid, name: f.name, n: count(f.uid) }));
  const addFolder = canAddFolder(system) && (
    <Button
      small
      onClick={() => {
        setAdding(true);
        setNested(false);
      }}
    >
      <Icon name="plus" />
      {t(folder ? "contents.addSubfolder" : "contents.addFolder")}
    </Button>
  );
  const add = <AddDetectors scope={whole} small folder={folder} split />;
  if (folder && !all.length && !inside.length && !adding)
    return <EmptyFolder folder={folder} add={add} more={addFolder} />;
  return (
    <div className="card">
      <div className="cb">
        <DetectorSearch
          list={list}
          actions={
            <>
              <label className="fl-nested">
                <input type="checkbox" checked={nested} onChange={() => setNested(!nested)} />
                <span>{t(folder ? "place.det.nested" : "place.det.nestedAll")}</span>
              </label>
              {addFolder}
              {add}
            </>
          }
        />
        <div className="fl-sum">
          {[
            inside.length && t("contents.folders", { n: inside.length }),
            t("place.det.sum.all", { n: list.rows.length }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
        <DetectorTable
          rows={list.shown}
          byKind={false}
          list={list.name}
          folders={lines}
          first={
            adding && (
              <NewFolderRow parentId={folder ? uid : null} domainId={domainId} onClose={() => setAdding(false)} />
            )
          }
        />
      </div>
    </div>
  );
}
