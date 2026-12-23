import { useEffect, useEffectEvent } from "react";
import { useStore } from "zustand";
import { useT } from "../../../core/i18n/I18n";
import { newRule, type RuleSeed } from "../../../core/nav/newRule";
import { DeleteDialog as DeleteUnits } from "../../../tree/DeleteDialog";
import { Confirm } from "../../../ui/Confirm";
import { NewScriptDialog } from "../scripts/NewScriptDialog";
import { openDialog, useView, view } from "../view";
import { DeletePackDialog } from "../work/DeletePackDialog";
import { DeleteUnitDialog } from "../work/DeleteUnitDialog";
import { InstallDialog } from "../work/InstallDialog";
import { LaunchDialog } from "../work/LaunchDialog";
import { NewTaskDialog } from "../work/NewTaskDialog";
import { CheckDialog } from "./CheckDialog";
import { DeleteDialog } from "./DeleteDialog";
import { MuteDialog } from "./MuteDialog";
import { useNewRule } from "./NewDialog";
import { StateDialog } from "./StateDialog";
import { TurnOnDialog } from "./TurnOnDialog";

const forget = () => newRule.setState({ seed: null });
function startFrom(seed: RuleSeed) {
  const template = seed.template ?? "";
  view.setState({
    newRule: { step: template ? "template" : "start", start: seed.start, template, q: "", seed },
  });
  forget();
  openDialog({ type: "new" });
}

/** Из карточки объекта пришли за новым правилом; есть незаконченное — сначала вопрос. */
function Seeded() {
  const t = useT();
  const seed = useStore(newRule, (s) => s.seed);
  const { now, started } = useNewRule();
  const arrive = useEffectEvent(() => {
    if (seed && !started) startFrom(seed);
  });
  useEffect(() => {
    arrive();
  }, [seed]);
  if (!seed || !started) return null;
  return (
    <Confirm
      title={t("det.wz.unfinished")}
      action={t("det.wz.restart")}
      cancel={t("anew.keep")}
      warn={t("lic.wz.restartText")}
      onConfirm={() => startFrom(seed)}
      onClose={forget}
    >
      {`${t("rules.new")}: ${t(`rules.start.${now.start}`)}`}
    </Confirm>
  );
}

/** Окна раздела: их открывают список слева и карточка правила. */
export function RuleDialogs() {
  return (
    <>
      <Seeded />
      <Opened />
    </>
  );
}

function Opened() {
  const dialog = useView((s) => s.dialog);
  const close = () => openDialog(null);
  switch (dialog?.type) {
    case "check":
      return <CheckDialog onClose={close} />;
    case "mute":
      return <MuteDialog ids={dialog.ids} onClose={close} />;
    case "delete":
      return <DeleteDialog ids={dialog.ids} onClose={close} />;
    case "newTask":
      return <NewTaskDialog onClose={close} />;
    case "deleteUnit":
      return <DeleteUnitDialog what={dialog.what} uid={dialog.uid} onClose={close} />;
    case "newScript":
      return <NewScriptDialog server={dialog.server} onClose={close} />;
    case "deleteScript":
      return <DeleteUnits ids={[dialog.uid]} onClose={close} />;
    case "install":
      return <InstallDialog onClose={close} />;
    case "deletePack":
      return <DeletePackDialog uid={dialog.uid} onClose={close} />;
    case "launch":
      return <LaunchDialog id={dialog.id} onClose={close} />;
    case "turnOn":
      return <TurnOnDialog id={dialog.id} onClose={close} />;
    case "state":
      return <StateDialog ids={dialog.ids} mode={dialog.mode} onClose={close} />;
    // «Новое правило» живёт вне раздела: DraftKeeper
    case "new":
    case undefined:
      return null;
  }
}
