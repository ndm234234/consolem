import { useId, useState } from "react";
import type { UnitCreate } from "../../../core/api/gen/contract.schemas";
import type { Path } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useFieldError } from "../../../form/errorText";
import { PathInput } from "../../../form/files/PathInput";
import { asFields } from "../../../form/schema";
import { Button } from "../../../ui/Button";
import { CodeEditor } from "../../../ui/CodeEditor";
import { Dialog } from "../../../ui/Dialog";
import { toast } from "../../../ui/toasts";
import { Segment, SwitchLine } from "../parts";
import { usePage } from "../view";
import { useCreateWork } from "../work/useCreateWork";
import { LoadText } from "./LoadText";
import { lacksAdmin, scriptKind, sourceOf, useScripts, useServers, type Source } from "./scripts";
import "./scripts.css";

const SOURCES: readonly Source[] = ["body", "file"];
interface Props {
  /** Сервер, с карточки которого пришли */
  server?: string | undefined;
  onClose: () => void;
}
/** Новый скрипт: сервер и источник потом не меняют, поэтому их спрашивают сразу. */
export function NewScriptDialog({ server: first = "", onClose }: Props) {
  const t = useT();
  const id = useId();
  const kind = scriptKind(useSystem());
  const errorText = useFieldError();
  const { open } = usePage();
  const servers = useServers();
  const { units: known } = useScripts();
  const [enabled, setEnabled] = useState(false);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState(first);
  const [source, setSource] = useState<Source>("body");
  const [body, setBody] = useState("");
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const only = servers?.length === 1 ? servers[0]?.uid : undefined;
  // Сервера с карточки или из отбора в списке может не быть: он удалён из домена, а его скрипты остались
  const server = servers?.some((s) => s.uid === picked) ? picked : (only ?? "");
  const labels: Record<string, string> = {
    name: t("card.name"),
    path: t("script.path"),
    body: t("script.text"),
    enabled: t("script.on"),
    // Нет права на сервер — отказ о самом объекте
    kind: t("script.server"),
  };
  const { errors, clear, run } = useCreateWork((at: Path) => labels[at.at(-1) ?? ""] ?? at.join("/"));
  const errorAt = (field: string) => {
    const found = errors.find((e) => e.field === field);
    return found && errorText(found);
  };
  if (!kind) return null;
  const max = asFields(kind.schema).properties?.["body"]?.maxLength ?? Infinity;
  const chosen = servers?.find((s) => s.uid === server);
  const denied = chosen !== undefined && lacksAdmin(chosen);
  const needs = [
    !name.trim() && t("script.need.name"),
    !server && t("script.need.server"),
    source === "file" && !path.trim() && t("script.need.path"),
  ].filter((x) => x !== false);
  const edit =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      clear();
      set(v);
    };
  const submit = async () => {
    if (busy || denied || needs.length) return;
    setBusy(true);
    const item: UnitCreate = {
      kind: kind.kind,
      parentId: server,
      name: name.trim(),
      properties: { enabled, sourceType: source, ...(source === "file" ? { path: path.trim() } : { body }) },
    };
    try {
      // Ответ потерялся: второй такой скрипт выполнял бы тот же код ещё раз
      const made = await run(
        item,
        null,
        (u) =>
          !known?.some((x) => x.uid === u.uid) &&
          u.parentId === server &&
          u.name === item.name &&
          sourceOf(u) === source &&
          u.properties[source === "file" ? "path" : "body"] === (source === "file" ? path.trim() : body),
      );
      if (!made) return;
      toast(t("script.created", { name: name.trim() }));
      onClose();
      open({ type: "script", id: made.id });
    } finally {
      setBusy(false);
    }
  };
  const nameError = errorAt("/name");
  const pathError = errorAt("/properties/path");
  const bodyError = errorAt("/properties/body");
  return (
    <Dialog
      wide
      firm
      title={t("script.new")}
      onClose={onClose}
      onEnter={() => void submit()}
      foot={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button primary busy={busy} disabled={denied || needs.length > 0} onClick={() => void submit()}>
            {t("card.create")}
          </Button>
        </>
      }
    >
      <div className="scr-new">
        <p className="sub">{t("script.sub")}</p>
        <SwitchLine
          label={t("script.on")}
          hint={t(enabled ? "script.new.startHint" : "script.offHint")}
          on={enabled}
          onChange={setEnabled}
        />
        <div className="g g-form">
          <div>
            <label htmlFor={`${id}n`}>{t("card.name")} *</label>
            <input
              id={`${id}n`}
              type="text"
              value={name}
              className={nameError === undefined ? undefined : "bad sf-bad"}
              aria-invalid={nameError !== undefined || undefined}
              onChange={(e) => edit(setName)(e.target.value)}
            />
            {nameError !== undefined && (
              <div className="fld-err" role="alert">
                {nameError}
              </div>
            )}
          </div>
          <div>
            <label htmlFor={`${id}s`}>{t("script.server")} *</label>
            <select
              id={`${id}s`}
              value={server}
              className={denied ? "bad sf-bad" : undefined}
              aria-invalid={denied || undefined}
              onChange={(e) => edit(setPicked)(e.target.value)}
            >
              {!server && <option value="">{t("script.server.choose")}</option>}
              {servers?.map((s) => (
                <option key={s.uid} value={s.uid}>
                  {s.status?.link === "offline" ? t("files.serverOffline", { name: s.name }) : s.name}
                </option>
              ))}
            </select>
            {denied && (
              <div className="fld-err" role="alert">
                {t("script.server.denied")}
              </div>
            )}
          </div>
        </div>
        <div className="scr-code">
          <div className="scr-code-h">
            <Segment
              label={t("script.source")}
              options={SOURCES.map((x) => ({ id: x, label: t(`script.source.${x}`) }))}
              value={source}
              onChange={edit(setSource)}
            />
            {source === "body" && (
              <LoadText
                value={body}
                max={max}
                onLoad={(text, file) => {
                  edit(setBody)(text);
                  if (!name.trim()) setName(file);
                }}
              />
            )}
          </div>
          {source === "body" ? (
            <>
              <CodeEditor
                id={`${id}b`}
                label={t("script.text")}
                value={body}
                invalid={bodyError !== undefined}
                hintId={`${id}h`}
                onChange={edit(setBody)}
              />
              {bodyError !== undefined && (
                <div className="fld-err" role="alert">
                  {bodyError}
                </div>
              )}
              <small className="sub" id={`${id}h`}>
                {t("script.editor.hint")}
              </small>
            </>
          ) : (
            <div>
              <label htmlFor={`${id}p`}>{t("script.path")} *</label>
              <PathInput
                id={`${id}p`}
                mode="file"
                owner={server ? { serverId: server } : null}
                value={path}
                className={pathError === undefined ? undefined : "bad sf-bad"}
                aria-invalid={pathError !== undefined || undefined}
                aria-describedby={`${id}ph`}
                onChange={edit(setPath)}
              />
              {pathError !== undefined && (
                <div className="fld-err" role="alert">
                  {pathError}
                </div>
              )}
              <small className="sub" id={`${id}ph`}>
                {t("script.path.hint")}
              </small>
            </div>
          )}
        </div>
        {needs.length > 0 && <p className="sub">{t("script.needs", { list: needs.join(", ") })}</p>}
      </div>
    </Dialog>
  );
}
