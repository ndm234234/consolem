import { useId } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { shown } from "../../../core/draft/draft";
import { covers, editUnit, useDrafts } from "../../../core/draft/drafts";
import { useIsPending } from "../../../core/deletion/deletion";
import { useT } from "../../../core/i18n/I18n";
import { canRename } from "../../../core/kinds/abilities";
import { denialOf } from "../../../core/kinds/rights";
import { useDenialText } from "../../../core/kinds/useDenialText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { BaseName } from "../../../form/BaseName";
import { ChangedAt } from "../../../form/ChangedMark";
import { useFieldError } from "../../../form/errorText";
import { NameField } from "../../../form/NameField";
import { useNames } from "../../../form/RefField";
import type { FieldSchema } from "../../../form/schema";
import { UnitField } from "../../../form/SchemaFields";
import { UnitLink } from "../../../form/storage/UnitLink";
import { useUnitSchema } from "../../../form/useUnitSchema";
import { ButtonChevron } from "../../../ui/Chevron";
import { CodeEditor } from "../../../ui/CodeEditor";
import { Icon } from "../../../ui/Icon";
import { Menu } from "../../../ui/Menu";
import { Sections } from "../../../ui/Sections";
import { PageHead } from "../parts";
import { ObjectFoot, PendingBand, useObjectLocked } from "../work/ObjectFields";
import { LoadText } from "./LoadText";
import { useScriptMenu } from "./scriptMenu";
import { isOn, sourceOf, textOf } from "./scripts";
import "../work/flow.css";
import "./scripts.css";

const BODY = ["properties", "body"];
const ENABLED = ["properties", "enabled"];
const PATH = ["properties", "path"];
const NO_FIELDS: FieldSchema = {};

/** Карточка скрипта: включён ли, имя, место и текст или путь к файлу. */
export function ScriptPage({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const schema = useUnitSchema(unit) ?? NO_FIELDS;
  const locked = useObjectLocked(unit);
  const source = sourceOf(unit);
  const on = useDrafts((s) => shown(unit, s.drafts[unit.uid], ENABLED)) === true;
  const { enabled, path } = schema.properties ?? {};
  const server = useNames(unit.parentId ? [unit.parentId] : []).get(unit.parentId ?? "");
  return (
    <>
      <PageHead
        under={t("script.title")}
        title={
          <span className="rl-h1" title={unit.name}>
            <span className="rl-ic">
              <Icon name="file-code" size={14} />
            </span>{" "}
            {unit.name}
          </span>
        }
        sub={[server, t(isOn(unit) ? "script.on" : "script.off")].filter(Boolean).join(" · ")}
        actions={<More unit={unit} />}
      />
      <div className="sc">
        <PendingBand uid={unit.uid} />
        <Sections
          page="rules.script"
          items={[
            {
              id: "main",
              title: t("card.main"),
              body: (
                <div className="g g-form">
                  {enabled && (
                    <UnitField
                      unit={unit}
                      parent={schema}
                      path={ENABLED}
                      schema={enabled}
                      label={t("script.on")}
                      locked={locked}
                    />
                  )}
                  <p className="sub scr-on">{t(on ? "script.onHint" : "script.offHint")}</p>
                  {!locked && canRename(system, unit) ? <NameField unit={unit} /> : <BaseName unit={unit} />}
                  <div>
                    <label>{t("script.server")}</label>
                    <div className="scr-val">
                      {unit.parentId && <UnitLink uid={unit.parentId}>{server ?? "…"}</UnitLink>}
                    </div>
                  </div>
                  <div>
                    <label>{t("script.source")}</label>
                    <div className="scr-val" title={t("script.source.fixed")}>
                      {t(`script.source.${source}`)}
                    </div>
                  </div>
                  {source === "file" && path && (
                    <UnitField
                      unit={unit}
                      parent={schema}
                      path={PATH}
                      schema={path}
                      hint={<small className="sub">{t("script.path.hint")}</small>}
                      locked={locked}
                    />
                  )}
                </div>
              ),
            },
            ...(source === "body"
              ? [
                  {
                    id: "text",
                    title: t("script.text"),
                    mark: <ChangedAt unit={unit} path={BODY} />,
                    actions: <LoadBody unit={unit} max={schema.properties?.["body"]?.maxLength ?? Infinity} />,
                    body: <Body unit={unit} />,
                  },
                ]
              : []),
          ]}
        />
      </div>
      <ObjectFoot uid={unit.uid} />
    </>
  );
}

function useBody(unit: Unit) {
  const value = useDrafts((s) => shown(unit, s.drafts[unit.uid], BODY));
  // Нет права на правку — сервер текста не отдаёт
  const denial = denialOf(unit, "edit");
  return { value: textOf(value), denial, locked: useObjectLocked(unit, "body") };
}
function LoadBody({ unit, max }: { unit: Unit; max: number }) {
  const { value, locked } = useBody(unit);
  return locked ? null : <LoadText value={value} max={max} onLoad={(text) => editUnit(unit, BODY, text)} />;
}
function Body({ unit }: { unit: Unit }) {
  const t = useT();
  const id = useId();
  const errorText = useFieldError();
  const denialText = useDenialText();
  const { value, denial, locked } = useBody(unit);
  const error = useDrafts((s) => s.errors[unit.uid])?.find((e) => covers(e, BODY));
  if (denial && unit.properties["body"] === undefined)
    return <p className="sub">{t("script.hidden", { why: denialText(denial) })}</p>;
  return (
    <div className="scr-code">
      <CodeEditor
        id={id}
        label={t("script.text")}
        value={value}
        readOnly={locked}
        invalid={error !== undefined}
        hintId={`${id}h`}
        onChange={(next) => editUnit(unit, BODY, next)}
      />
      {error && (
        <div className="fld-err" role="alert">
          {errorText(error)}
        </div>
      )}
      <small className="sub" id={`${id}h`}>
        {!locked && t("script.editor.hint")}
      </small>
    </div>
  );
}

function More({ unit }: { unit: Unit }) {
  const t = useT();
  const pending = useIsPending(unit.uid);
  const items = useScriptMenu()(unit);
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
