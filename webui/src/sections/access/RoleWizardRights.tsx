import { useDomainChoice } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useAccess } from "./AccessProvider";
import { LevelSelect } from "./Controls";
import { toggle, withCell } from "./edits";
import { byDefault } from "./levels";
import { roleOf, type AccessRole } from "./model";
import { featureParts } from "./parts";
import { letsIn, USERS_RIGHT } from "./people";
import { CAMERAS, wizardFolders } from "./roleBase";
import { DefaultLevels } from "./RoleDefaults";
import { GlobalLevels } from "./RoleFunctions";
import { useBaseText, useMoreText } from "./RoleWizardReview";
import { UserRights } from "./UserRights";
import { useDomainName } from "./useDomainName";
import { useAccessReference, useLabel, useWords } from "./useWords";

interface Props {
  role: AccessRole;
  base: string;
  onChange: (patch: Partial<AccessRole>) => void;
}
export function RoleWizardRights({ role, base, onChange }: Props) {
  const t = useT();
  const global = (patch: object) => onChange({ global: { ...role.global, ...patch } });
  return (
    <div className="wz-cols">
      <div className="wz-col">
        <BaseNote role={role} base={base} />
        {!letsIn(role) && <div className="nt err">{t("access.noLoginRight")}</div>}
        <div className="wsec">{t("access.featureAccess")}</div>
        <Features role={role} onChange={global} />
        <div className="wsec">{t("access.mapsAlerts")}</div>
        <GlobalLevels role={role} locked={false} onChange={(key, level) => global({ [key]: level })} />
        <div className="wsec">{t("access.defaultRights")}</div>
        <DefaultLevels
          role={role}
          locked={false}
          onChange={(cls, level) => onChange({ kindAccess: { ...role.kindAccess, [cls]: level } })}
        />
      </div>
      <div className="wz-col">
        <Folders role={role} onChange={onChange} />
      </div>
    </div>
  );
}

/** Откуда права, чего копия не берёт и что несёт сверх показанного. */
function BaseNote({ role, base }: Pick<Props, "role" | "base">) {
  const t = useT();
  const { state } = useAccess();
  const text = useBaseText(role, base);
  const more = useMoreText(role, base);
  const from = base.startsWith("role:") ? roleOf(state, base.slice(5)) : undefined;
  return (
    <div className="nt">
      {text}
      {more && <div className="role-more">{`${more}. ${t("access.role.copy.where")}`}</div>}
      {from?.global.unr && <div>{t("access.role.copy.admin")}</div>}
      {from && <div>{t("access.role.copy.users")}</div>}
    </div>
  );
}

function Features({ role, onChange }: { role: AccessRole; onChange: (patch: Partial<AccessRole["global"]>) => void }) {
  const label = useLabel();
  const { features } = useAccessReference();
  const byLevel = useSystem().feature("accessUserRights");
  return featureParts(features).map(([part, codes]) => (
    <div key={part} style={{ display: "contents" }}>
      <div className="acc-fgrp-h">{label("part", part)}</div>
      <div className="acc-feat-grid">
        {codes
          .filter((code) => !byLevel || code !== USERS_RIGHT)
          .map((code) => (
            <label key={code} className="acc-chk">
              <input
                type="checkbox"
                checked={role.global.feat.includes(code)}
                onChange={(e) => onChange({ feat: toggle(role.global.feat, code, e.target.checked) })}
              />
              {` ${label("feature", code)}`}
            </label>
          ))}
      </div>
      {byLevel && codes.includes(USERS_RIGHT) && <UserRights role={role} locked={false} onChange={onChange} />}
    </div>
  ));
}

function Folders({ role, onChange }: Pick<Props, "role" | "onChange">) {
  const t = useT();
  const words = useWords();
  const domain = useDomainChoice();
  const domainName = useDomainName();
  const {
    world: { rules, folders },
  } = useAccess();
  if (!rules.folderClasses.includes(CAMERAS)) return null;
  const blind =
    byDefault(rules, role, CAMERAS) === "FORBID" &&
    !Object.values(role.folderAccess).some((x) => x[CAMERAS] && x[CAMERAS] !== "FORBID");
  return (
    <>
      <div className="wsec">{t("access.titleIn", { title: t("access.camerasByFolder"), domain: domainName })}</div>
      {blind && <div className="nt">{t("access.noCameras")}</div>}
      <div className="acc-wz-grp">
        <table className="acc-tbl">
          <tbody>
            {wizardFolders(folders, domain).map((f) => (
              <tr key={f.id}>
                <td style={{ paddingInlineStart: 8 + f.depth * 16 }}>{words.place(f.id)}</td>
                <td className="acc-sel">
                  <LevelSelect
                    cls={CAMERAS}
                    label={f.name}
                    unset={t("common.notSet")}
                    value={role.folderAccess[f.id]?.[CAMERAS] ?? ""}
                    onChange={(level) => onChange({ folderAccess: withCell(role.folderAccess, f.id, CAMERAS, level) })}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
