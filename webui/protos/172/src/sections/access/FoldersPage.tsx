import { useDomainChoice } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useAccess } from "./AccessProvider";
import { List } from "./List";
import { ListPage, PlainCard } from "./Page";
import { useDomainName } from "./useDomainName";
import { Ici } from "./Ici";
import { useGo } from "./useGo";
import { useWords } from "./useWords";

export function FoldersPage() {
  const t = useT();
  const go = useGo();
  const words = useWords();
  const domain = useDomainChoice();
  const { world } = useAccess();
  const domainName = useDomainName();
  return (
    <ListPage at="folders">
      <PlainCard label={t("access.titleIn", { title: t("access.folders"), domain: domainName })}>
        <List
          name="acc:folders"
          items={[...world.folders.values()].filter((f) => !domain || f.domain === domain)}
          unit="access.unit.folders"
          text={(f) => [f.name, world.folders.get(f.domain)?.name]}
          placeholder={t("access.findFolder")}
          empty={t("access.noFolders")}
          row={(f) => (
            <button
              key={f.id}
              type="button"
              className="it"
              style={{ textAlign: "start" }}
              onClick={() => go(`grp:${f.id}`, "rights")}
            >
              <Ici name={f.parent === null ? "house" : "folder"} />
              <span>
                {words.place(f.id)}
                {f.parent !== null && <small>{world.folders.get(f.domain)?.name}</small>}
              </span>
            </button>
          )}
        />
      </PlainCard>
    </ListPage>
  );
}
