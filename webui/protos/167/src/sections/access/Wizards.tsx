import type { ComponentType } from "react";
import { useT } from "../../core/i18n/I18n";
import { Confirm } from "../../ui/Confirm";
import { Dock } from "../../ui/Dock";
import { AccessProvider } from "./AccessProvider";
import { CatalogWizard } from "./CatalogWizard";
import { ConnectGroup } from "./ConnectGroup";
import { GroupWizard } from "./GroupDialog";
import { ImportWizard } from "./ImportWizard";
import { RoleWizard } from "./RoleWizard";
import { SyncOffer } from "./SyncOffer";
import { UserWizard } from "./UserWizard";
import {
  askDrop,
  begun,
  dropWizard,
  resumeWizard,
  sumOf,
  useWizards,
  WIZARD_IDS,
  WIZARDS,
  wizards,
} from "./wizardStore";

const WINDOWS: Record<keyof typeof WIZARDS, ComponentType> = {
  role: RoleWizard,
  user: UserWizard,
  catalog: CatalogWizard,
  group: GroupWizard,
  connect: ConnectGroup,
  import: ImportWizard,
};
/** Мастера «Прав»: открытый — окном, свёрнутые — строками внизу экрана в любом разделе. */
export function Wizards() {
  const t = useT();
  const { open, kept, flash, dropping, replacing } = useWizards();
  const Open = open && WINDOWS[open];
  const note = (id: keyof typeof WIZARDS) => {
    const { steps } = WIZARDS[id];
    const n = kept[id]?.step ?? 0;
    const step = steps[n];
    return [step && t("det.wz.dockStep", { n: n + 1, total: steps.length, step: t(step[1]) }), sumOf(id)]
      .filter(Boolean)
      .join(" · ");
  };
  return (
    <>
      {Open && (
        <AccessProvider wait={null}>
          <Open />
        </AccessProvider>
      )}
      <SyncOffer />
      {WIZARD_IDS.filter((id) => id !== open && begun(id, kept)).map((id) => (
        <Dock
          key={id}
          title={t(WIZARDS[id].title)}
          note={note(id)}
          resume={t("det.wz.continue")}
          drop={t("wizard.dropAction")}
          flash={flash === id}
          onFlashed={() => wizards.setState({ flash: null })}
          onResume={() => resumeWizard(id)}
          onDrop={() => askDrop(id)}
        />
      ))}
      {dropping && (
        <Confirm
          title={t("wizard.drop")}
          action={t("wizard.dropAction")}
          cancel={t("access.wz.stay")}
          onConfirm={() => dropWizard(dropping)}
          onClose={() => wizards.setState({ dropping: null })}
        >
          {t(WIZARDS[dropping].lost)}
        </Confirm>
      )}
      {replacing && (
        <Confirm
          title={t("access.wz.begun")}
          action={t("access.wz.again")}
          cancel={t("access.wz.leave")}
          onConfirm={replacing.start}
          onClose={() => wizards.setState({ replacing: null })}
        >
          {[t(WIZARDS[replacing.id].title), sumOf(replacing.id)].filter(Boolean).join(": ")}
          <div className="cwarn">{t("access.wz.replace")}</div>
        </Confirm>
      )}
    </>
  );
}
