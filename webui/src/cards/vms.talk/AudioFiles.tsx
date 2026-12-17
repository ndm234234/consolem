import { useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useKeptQuery } from "../../core/kept";
import { isWritable } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import type { FieldSchema } from "../../form/schema";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Icon } from "../../ui/Icon";
import { matches } from "../../ui/pages";
import { Pager } from "../../ui/Pager";
import { SearchBox } from "../../ui/SearchBox";
import { usePages } from "../../ui/usePages";
import { asFiles, fileLimits, fileName, moved, type AudioFile } from "./files";

const PATH = ["properties", "audioFiles"];

/** Звуки динамика: их проигрывают правила и «Тест». */
export function AudioFiles({ unit, schema }: { unit: Unit; schema: FieldSchema }) {
  const t = useT();
  const text = useText();
  const { can } = useSystem();
  const files = asFiles(useDrafts((s) => shown(unit, s.drafts[unit.uid], PATH)));
  const [adding, setAdding] = useState(false);
  const name = `spkf:${unit.uid}`;
  const [query, setQuery] = useKeptQuery(name);
  const found = files.map((file, i) => ({ file, i })).filter(({ file }) => matches(query, fileName(file), file.path));
  const pages = usePages(found, name);
  const field = schema.properties?.["audioFiles"];
  if (!field) return null;
  const canEdit = can("patchUnit") && isWritable(unit, "audioFiles");
  const limits = fileLimits(field);
  const full = files.length >= limits.files;
  const set = (next: AudioFile[]) => editUnit(unit, PATH, next);
  return (
    <Card title={text(field["x-label"])}>
      {canEdit && (
        <div className="lst-bar">
          <Button
            small
            disabled={full}
            title={full ? t("spk.full", { n: limits.files }) : undefined}
            onClick={() => setAdding(true)}
          >
            <Icon name="plus" /> {t("spk.add")}
          </Button>
        </div>
      )}
      {adding && (
        <AddFile
          files={files}
          maxLength={limits.path}
          onClose={() => setAdding(false)}
          onAdd={(path) => set([...files, { path }])}
        />
      )}
      {files.length > 0 && (
        <SearchBox
          placeholder={t("spk.find")}
          value={query}
          onChange={(q) => {
            setQuery(q);
            pages.setPage(1);
          }}
        />
      )}
      {!files.length && <p className="sub">{t("spk.empty")}</p>}
      {pages.rows.map(({ file, i }) => (
        <div className="it spk-file" key={file.path}>
          <Icon name="volume-2" />
          <span>
            {fileName(file)}
            <small>{file.path}</small>
          </span>
          {canEdit && (
            <span className="spk-file-act">
              <Button small disabled={i === 0} onClick={() => set(moved(files, i, -1))}>
                {t("spk.up")}
              </Button>
              <Button small disabled={i === files.length - 1} onClick={() => set(moved(files, i, 1))}>
                {t("spk.down")}
              </Button>
              <Button small onClick={() => set(files.filter((f) => f !== file))}>
                {t("spk.drop")}
              </Button>
            </span>
          )}
        </div>
      ))}
      {files.length > 0 && !found.length && <p className="sub">{t("common.nothing")}</p>}
      <Pager {...pages} emptied={files.length > pages.size} noun={t("spk.noun", { n: found.length })} />
    </Card>
  );
}

interface AddProps {
  files: AudioFile[];
  maxLength: number;
  onAdd: (path: string) => void;
  onClose: () => void;
}
function AddFile({ files, maxLength, onAdd, onClose }: AddProps) {
  const t = useT();
  const [typed, setTyped] = useState("");
  const path = typed.trim();
  const why = !path ? "spk.needPath" : files.some((f) => f.path === path) ? "spk.taken" : null;
  const add = () => {
    if (why) return;
    onAdd(path);
    onClose();
  };
  return (
    <div className="spk-add">
      <label htmlFor="spkPath">{t("spk.path")}</label>
      <div className="spk-add-row">
        <input
          id="spkPath"
          type="text"
          autoFocus
          autoComplete="off"
          maxLength={maxLength}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") add();
            if (e.key === "Escape") onClose();
          }}
        />
        <Button small primary disabled={why !== null} title={why ? t(why) : undefined} onClick={add}>
          {t("card.add")}
        </Button>
        <Button small onClick={onClose}>
          {t("common.undo")}
        </Button>
      </div>
    </div>
  );
}
