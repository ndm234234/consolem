import { useDeferredValue, useState, type KeyboardEvent, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { useNames } from "../RefField";
import { FileField } from "./FileField";
import { FileList } from "./FileList";
import { FolderSummary } from "./FolderSummary";
import { NetLogin } from "./NetLogin";
import { isNet, nasRoot, parentPath, samePath } from "./paths";
import { useFolder, type FileItem, type FileSource, type Login } from "./readFolder";
import { pickTarget } from "./target";
import "./files.css";

export interface FileType {
  label: MessageKey;
  extensions: readonly string[];
}
export interface FilesProps {
  mode: "folder" | "file";
  source: FileSource;
  start: string;
  /** Можно назвать папку или файл, которых ещё нет */
  allowNew?: boolean;
  type?: FileType | undefined;
  /** Другие типы файлов в том же списке */
  moreTypes?: readonly FileType[] | undefined;
  login?: Login | undefined;
  /** Почему этот путь брать нельзя */
  refuse?: ((path: string) => string | null) | undefined;
  onPick: (path: string, login: Login) => void;
  /** Над строкой пути */
  head?: ReactNode;
}
/** «Обзор…»: папка или файл на сервере, папка NAS. */
export function ServerFiles({ onClose, ...props }: FilesProps & { onClose: () => void }) {
  const { mode, source, start, allowNew = false, type, moreTypes = [], refuse, onPick } = props;
  const t = useT();
  const file = mode === "file";
  const first = file ? parentPath(start) : start;
  const [path, setPath] = useState(first);
  const [typed, setTyped] = useState<string | null>(file ? start.slice(first.length).replace(/^[\\/]+/, "") : null);
  const [picked, setPicked] = useState(file ? start : "");
  const [search, setSearch] = useState("");
  const types = type ? [type, ...moreTypes] : [];
  // Номер типа в списке; null — все файлы
  const [shown, setShown] = useState<number | null>(0);
  const chosenType = shown === null ? undefined : types[shown];
  const [note, setNote] = useState(false);
  const [net, setNet] = useState(props.login ?? { login: "", password: "" });
  const [login, setLogin] = useState(net);
  const q = useDeferredValue(search.trim());
  const only = file ? chosenType?.extensions : ("folder" as const);
  const read = useFolder({ source, path, q, only, ...login }, first);
  const server = useNames(source.serverId === null ? [] : [source.serverId]).get(source.serverId ?? "");
  const top = read.data?.pages[0];
  const at = top?.path ?? path;
  const items = read.data?.pages.flatMap((p) => p.items) ?? [];
  const field = typed ?? (file ? "" : (top?.missing ?? at));
  const root = source.nas ? nasRoot(start) : null;
  const atTop = root === null ? at === "" : samePath(at, root);
  const into = (to: string) => {
    setPath(to);
    setTyped(file ? "" : null);
    setPicked("");
    setSearch("");
    setNote(false);
  };
  const up = () => {
    if (!atTop) into(top?.parentPath ?? (parentPath(at) || (root ?? "")));
  };
  const reread = () => {
    setLogin(net);
    setNote(false);
    void read.refetch();
  };
  const target = pickTarget({ mode, path: at, typed: field, items, allowNew: allowNew && !q });
  const bad =
    target.path === null
      ? t(target.why, { name: target.name ?? "", path: target.name ?? "" })
      : root !== null && samePath(target.path, root)
        ? t("files.nasRoot")
        : (refuse?.(target.path) ?? null);
  const why = read.isPending ? t("stor.folder.reading") : bad;
  const ready = read.isSuccess && bad === null;
  const choose = (chosen = target.path) => {
    if (chosen === null) return;
    onPick(chosen, net);
    onClose();
    toast(t(file ? "files.picked.file" : "files.picked.folder", { path: chosen }));
  };
  const pick = (item: FileItem) => {
    setPicked(item.path);
    setTyped(item.type === "file" ? item.name : item.path);
  };
  const open = (item: FileItem) => {
    if (item.type !== "file") into(item.path);
    else if (file) choose(item.path);
  };
  return (
    <Dialog
      wide
      cross
      title={
        server
          ? t(file ? "files.title.file" : "files.title.folder", { name: server })
          : t(file ? "files.file" : "files.folder")
      }
      className="files-win"
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button primary disabled={!ready} title={ready ? undefined : (why ?? undefined)} onClick={() => choose()}>
            {t(file ? "files.pick.file" : "files.pick.folder")}
          </Button>
        </>
      }
    >
      {props.head}
      <div className="sp-bar">
        <Button
          small
          disabled={atTop}
          title={atTop ? t(source.nas ? "files.top.nas" : "files.top") : undefined}
          onClick={up}
        >
          <Icon name="arrow-up" />
          {t("files.up")}
        </Button>
        <b className="sp-path" title={at}>
          <bdi>{at}</bdi>
        </b>
        <button
          type="button"
          className="btn-icon"
          title={t("files.refresh")}
          aria-label={t("files.refresh")}
          onClick={reread}
        >
          <Icon name="refresh-cw" />
        </button>
      </div>
      <input
        type="search"
        className="sp-q"
        autoFocus
        placeholder={t("stor.folder.search")}
        aria-label={t("stor.folder.search")}
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPicked("");
        }}
      />
      <div className="sp-head" aria-hidden="true">
        <span>{t("card.name")}</span>
        <span className="sp-sz">{t("stor.size")}</span>
        <span>{t("files.changed")}</span>
      </div>
      <FileList
        read={read}
        items={items}
        at={at}
        q={q}
        server={server}
        source={source}
        picked={picked}
        foldersOnly={!file}
        empty={file && chosenType ? "files.emptyType" : "files.empty"}
        onPick={pick}
        onOpen={open}
        onUp={up}
        onStale={() => setNote(true)}
      />
      <FolderSummary read={read} count={items.length} at={at} note={note} />
      {(source.nas || isNet(at)) && <NetLogin value={net} onChange={setNet} onConnect={reread} />}
      <FileField
        mode={mode}
        value={field}
        types={types}
        shown={shown}
        error={read.isSuccess && field.trim() ? bad : null}
        fresh={target.path === null ? undefined : target.fresh}
        onShow={(next) => {
          setShown(next);
          setPicked("");
        }}
        onChange={(v) => {
          setTyped(v);
          setPicked("");
        }}
        onEnter={(e: KeyboardEvent) => {
          e.preventDefault();
          if (ready) choose();
        }}
      />
    </Dialog>
  );
}
