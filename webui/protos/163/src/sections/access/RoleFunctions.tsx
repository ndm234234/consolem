import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { useAccess } from "./AccessProvider";
import { Labeled, SwitchLine } from "./Controls";
import { patchGlobal, patchRole, toggle, without } from "./edits";
import { featureParts } from "./parts";
import { equal, roleOf, type AccessRole } from "./model";
import { Card } from "./Page";
import { isEmptyRole, letsIn, LOGIN_RIGHT, USERS_RIGHT } from "./people";
import { useAccessReference, useLabel, useNote } from "./useWords";
import { Supervision } from "./Supervision";

export interface Props {
  role: AccessRole;
  locked: boolean;
}
/** Роль, «Функции»: что роль даёт в системе, кроме устройств. */
export function RoleFunctions({ role, locked }: Props) {
  const t = useT();
  const { feature } = useSystem();
  const { server } = useAccess();
  const [setting, setSetting] = useState(false);
  if (role.global.unr) return <div className="nt">{t("access.adminHasAll")}</div>;
  const touched = !equal(roleOf(server, role.id)?.global, role.global);
  if (isEmptyRole(role) && !setting && !locked && !touched)
    return (
      <div className="card">
        <div className="cb acc-empty">
          <p>{t("access.emptyRole")}</p>
          <Button primary onClick={() => setSetting(true)}>
            {t("access.set")}
          </Button>
        </div>
      </div>
    );
  return (
    <>
      {!letsIn(role) && <div className="nt err">{t("access.noLoginRight")}</div>}
      <Features role={role} locked={locked} />
      <Globals role={role} locked={locked} />
      {feature("accessUserRights") && <UserRights role={role} locked={locked} />}
      <Limits role={role} locked={locked} />
    </>
  );
}

function Features({ role, locked }: Props) {
  const t = useT();
  const label = useLabel();
  const note = useNote();
  const { features } = useAccessReference();
  const { change, admin } = useAccess();
  const [asking, setAsking] = useState(false);
  const put = (feat: string[]) => change(patchGlobal(role.id, () => ({ feat })));
  return (
    <Card title={t("access.featureAccess")}>
      <div className="acc-feats acc-g2">
        {featureParts(features).map(([part, codes]) => (
          <div className="acc-fgrp" key={part}>
            <div className="acc-fgrp-h">{label("part", part)}</div>
            {codes.map((code) => (
              <SwitchLine
                key={code}
                on={role.global.feat.includes(code)}
                label={label("feature", code)}
                disabled={locked || (code === USERS_RIGHT && !admin)}
                note={note("featureNote", code)}
                onChange={(on) => {
                  if (!on && code === LOGIN_RIGHT) setAsking(true);
                  else put(toggle(role.global.feat, code, on));
                }}
              />
            ))}
          </div>
        ))}
      </div>
      {asking && (
        <Confirm
          title={t("access.forbidLoginAsk")}
          action={t("access.forbid")}
          danger
          onClose={() => setAsking(false)}
          onConfirm={() => put(toggle(role.global.feat, LOGIN_RIGHT, false))}
        >
          {t("access.forbidLoginNote", { name: role.name })}
        </Confirm>
      )}
    </Card>
  );
}

function Globals({ role, locked }: Props) {
  const t = useT();
  const { change } = useAccess();
  return (
    <Card title={t("access.mapsAlerts")}>
      <GlobalLevels
        role={role}
        locked={locked}
        onChange={(key, level) => change(patchGlobal(role.id, () => ({ [key]: level })))}
      />
    </Card>
  );
}
export function GlobalLevels({ role, locked, onChange }: Props & { onChange: (key: string, level: string) => void }) {
  const label = useLabel();
  const { globals } = useAccessReference();
  const values = role.global as unknown as Record<string, string>;
  return (
    <div className="g acc-g3">
      {globals.map(({ key, levels }) => (
        <Labeled key={key} label={label("global", key)}>
          {(id) => (
            <GlobalSelect
              id={id}
              cls={levels}
              value={values[key] ?? ""}
              disabled={locked}
              onChange={(v) => onChange(key, v)}
            />
          )}
        </Labeled>
      ))}
    </div>
  );
}
function GlobalSelect({
  id,
  cls,
  value,
  disabled,
  onChange,
}: {
  id: string;
  cls: string;
  value: string;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  const label = useLabel();
  const { levels } = useAccessReference();
  return (
    <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {(levels[cls] ?? []).map((code) => (
        <option key={code} value={code}>
          {label(`level.${cls}`, code)}
        </option>
      ))}
    </select>
  );
}

function UserRights({ role, locked }: Props) {
  const t = useT();
  const label = useLabel();
  const { change } = useAccess();
  return (
    <Card title={t("access.userRights")}>
      <div className="g">
        <Labeled label={t("access.ur")}>
          {(id) => (
            <select
              id={id}
              aria-label={t("access.userRights")}
              value={role.global.ur}
              disabled={locked}
              onChange={(e) =>
                change(patchGlobal(role.id, () => ({ ur: e.target.value as AccessRole["global"]["ur"] })))
              }
            >
              {["NO", "DEV", "ALL"].map((code) => (
                <option key={code} value={code}>
                  {label("level.ur", code)}
                </option>
              ))}
            </select>
          )}
        </Labeled>
        <p className="sub" style={{ margin: "22px 0 0" }}>
          {t("access.userRightsNote")}
        </p>
      </div>
    </Card>
  );
}

function Limits({ role, locked }: Props) {
  const t = useT();
  const label = useLabel();
  const note = useNote();
  const { feature } = useSystem();
  const { restrictions } = useAccessReference();
  const { change } = useAccess();
  const { depth, restr } = role.global;
  const bans = feature("accessRestrictions") ? restrictions : [];
  if (!feature("accessDepth") && !feature("accessSupervision") && !bans.length) return null;
  return (
    <Card title={t("access.limits")}>
      <div className="g">
        {feature("accessDepth") && (
          <Labeled label={t("access.depth")}>
            {(id) => (
              <div className="acc-pwd">
                <input
                  id={id}
                  type="number"
                  min={0}
                  style={{ maxWidth: 120 }}
                  value={Math.round(depth / 24)}
                  disabled={locked}
                  onChange={(e) =>
                    change(
                      patchGlobal(role.id, () => ({ depth: Math.max(0, Math.round(Number(e.target.value))) * 24 })),
                    )
                  }
                />
                <span className="sub" style={{ alignSelf: "center" }}>
                  {t("access.depthUnit")}
                </span>
              </div>
            )}
          </Labeled>
        )}
        {feature("accessSupervision") && (role.supervision.roleId || !locked) && (
          <Supervision
            role={role}
            locked={locked}
            onChange={(supervision) => change(patchRole(role.id, () => ({ supervision })))}
          />
        )}
      </div>
      {bans.length > 0 && (
        <div className="acc-feats" style={{ marginBlockStart: 10 }}>
          {bans.map((code) => (
            <SwitchLine
              key={code}
              on={restr[code] === true}
              label={label("restriction", code)}
              note={note("restrictionNote", code)}
              disabled={locked}
              onChange={(on) =>
                change(
                  patchGlobal(role.id, (g) => ({ restr: on ? { ...g.restr, [code]: true } : without(g.restr, code) })),
                )
              }
            />
          ))}
        </div>
      )}
    </Card>
  );
}
