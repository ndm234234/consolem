import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError } from "../../../core/api/problem";
import { createAction } from "../../../core/api/action";
import { createUnits } from "../../../core/api/gen/contract";
import { runKind } from "../../../core/ops/kindAction";
import type { UnitsCreateRequest, UnitsCreateResult } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { isOf } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNav } from "../../../core/nav/nav";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Dock } from "../../../ui/Dock";
import { toast } from "../../../ui/toasts";
import { WizardWindow } from "../../../ui/WizardWindow";
import { useNames } from "../../RefField";
import { useArchiveWords } from "../archive";
import { useVolumeRefusal } from "../useVolumeRefusal";
import { checkSpec } from "../checkSpec";
import { str } from "../volume";
import {
  closeArchive,
  dropArchive,
  editArchive,
  hasWork,
  startArchive,
  STEPS,
  useArchiveWizard,
  wizard,
  type ArchiveDraft,
} from "./draft";
import { CheckStep, KindStep, SettingsStep, VolumeStep } from "./steps";
import { useSizeText } from "../size";
import { archiveRefusal } from "./archiveRefusal";
import { useArchiveForm } from "./useArchiveForm";

const VIEWS = { kind: KindStep, set: SettingsStep, volume: VolumeStep, check: CheckStep } as const;

/** Мастер «Новое хранилище»: окно, а пока оно закрыто — строка с черновиком. */
export function NewArchive() {
  const t = useT();
  const words = useArchiveWords();
  const draft = useArchiveWizard((s) => s.draft);
  const open = useArchiveWizard((s) => s.open);
  const asked = useArchiveWizard((s) => s.asked);
  const flash = useArchiveWizard((s) => s.flash);
  const [dropping, setDropping] = useState(false);
  if (!draft) return null;
  const sum = draft.name.trim() || words.kind(draft.kind);
  const step = t("det.wz.dockStep", {
    n: STEPS.indexOf(draft.step) + 1,
    total: STEPS.length,
    step: t(`anew.step.${draft.step}`),
  });
  const drop = () => {
    if (hasWork(draft)) setDropping(true);
    else dropArchive();
  };
  return (
    <>
      {open ? (
        <Window draft={draft} onDrop={drop} />
      ) : (
        hasWork(draft) && (
          <Dock
            title={t("anew.title")}
            note={`${step} · ${sum}`}
            resume={t("det.wz.continue")}
            drop={t("det.wz.dropAction")}
            flash={flash}
            onFlashed={() => wizard.setState({ flash: false })}
            onResume={() => wizard.setState({ open: true })}
            onDrop={drop}
          />
        )
      )}
      {dropping && (
        <Confirm
          title={t("anew.drop")}
          action={t("det.wz.dropAction")}
          cancel={t("anew.drop.stay")}
          onConfirm={dropArchive}
          onClose={() => setDropping(false)}
        >
          {t("anew.drop.about")}
        </Confirm>
      )}
      {asked && (
        <Confirm
          title={t("det.wz.unfinished")}
          action={t("det.wz.restart")}
          cancel={t("anew.keep")}
          warn={t("anew.restart.about")}
          onConfirm={() => startArchive(asked)}
          onClose={() => wizard.setState({ asked: null })}
        >
          {`${t("anew.title")}: ${sum}`}
        </Confirm>
      )}
    </>
  );
}

function Window({ draft, onDrop }: { draft: ArchiveDraft; onDrop: () => void }) {
  const t = useT();
  const system = useSystem();
  const problemText = useProblemText();
  const volumeRefusal = useVolumeRefusal();
  const size = useSizeText();
  const client = useQueryClient();
  const go = useNav((s) => s.go);
  const [busy, setBusy] = useState(false);
  const [send] = useState(() =>
    createAction<UnitsCreateRequest, UnitsCreateResult>((body) =>
      createUnits(body, system.feature("autoRules") ? { autoRules: true } : undefined),
    ),
  );
  const archive = useArchiveForm(draft);
  const { spec, problem, serverId, domainId } = archive;
  const { kind: kindName } = useArchiveWords();
  const owner = serverId ?? domainId ?? "";
  const names = useNames([owner]);
  const at = STEPS.indexOf(draft.step);
  const blockOf = (id: string) => (id === "kind" || id === "volume" ? problem[id] : null);
  const last = at === STEPS.length - 1;
  // На последнем шаге — причина с любого прежнего
  const block = last ? (problem.kind ?? problem.volume) : blockOf(draft.step);
  const canReach = (i: number) => STEPS.slice(0, i).every((s) => !blockOf(s));
  const step = (i: number) => {
    const id = STEPS[i];
    if (id) editArchive({ step: id });
  };
  const Step = VIEWS[draft.step];

  const create = async () => {
    const item = archive.item();
    setBusy(true);
    try {
      const { done, failed } = await send({ items: [item] });
      const refused = failed[0];
      if (refused) {
        const attach = refused.field?.endsWith("attachExisting");
        const mismatch = refused.params?.["reason"] === "storageMismatch";
        const why =
          archiveRefusal(t, size, item, refused) ??
          volumeRefusal(item.children[0], refused, "anew.notMade") ??
          problemText(refused);
        toast(attach ? t(mismatch ? "anew.attach.mismatch" : "anew.attach.gone") : why);
        if (attach) editArchive({ volume: { ...draft.volume, found: null } });
        return;
      }
      for (const key of ["tree", "units"]) void client.invalidateQueries({ queryKey: [key] });
      const units = done[0]?.units ?? [];
      const unformatted = units.some((u) => u.properties["state"] === "unfmt");
      toast(
        t(draft.volume.source === "found" ? "anew.done.records" : unformatted ? "anew.done.unformatted" : "anew.done"),
      );
      dropArchive();
      const created = units.find((u) => isOf(system, u.kind, "vms.archive/1"));
      if (created) go({ app: "hw", node: created.uid, tab: "arch" }, { link: true });
    } catch (e) {
      const why = e instanceof ApiError && e.problem && archiveRefusal(t, size, item, e.problem);
      toast(why || problemText(e));
    } finally {
      setBusy(false);
    }
  };

  const check = async () => {
    setBusy(true);
    try {
      const [child] = archive.item().children;
      const { result } = await runKind(draft.kind, "check", {
        params: {
          provider: archive.provider,
          volume: checkSpec(system, draft.kind, { ...child?.properties, name: child?.name }),
        },
      });
      toast(
        result["ok"] === true
          ? t(spec.address === "bucket" ? "stor.checked.bucket" : "stor.checked.nas")
          : problemText({ code: str(result["code"]) }),
      );
    } catch (e) {
      toast(problemText(e));
    }
    setBusy(false);
  };

  const server = serverId && names.get(serverId);
  return (
    <WizardWindow
      title={[t("anew.title"), names.get(owner)].filter(Boolean).join(" · ")}
      steps={STEPS.map((id, i) => ({ id, label: t(`anew.step.${id}`), reach: canReach(i) }))}
      current={draft.step}
      onStep={(id) => step(STEPS.findIndex((s) => s === id))}
      className={at ? "wz-m" : "wz-l"}
      closeLabel={t("det.wz.close")}
      onClose={closeArchive}
      foot={
        <>
          <Button onClick={onDrop}>{t("common.cancel")}</Button>
          {draft.step === "volume" && spec.check && system.can("runKindAction") && (
            <Button busy={busy} onClick={() => void check()}>
              {t("stor.check.bucket")}
            </Button>
          )}
          <span className="tfoot-gap" />
          <span className="dc-sum">
            {block ? t(block) : [draft.name.trim() || kindName(draft.kind), server].filter(Boolean).join(" · ")}
          </span>
          {at > 0 && <Button onClick={() => step(at - 1)}>{t("common.back")}</Button>}
          <Button
            primary
            busy={last && busy}
            disabled={block !== null}
            onClick={() => (last ? void create() : step(at + 1))}
          >
            {t(last ? "anew.create" : "anew.next")}
          </Button>
        </>
      }
    >
      <section className="cp-col">
        <div className="cp-scroll wz-scroll">
          <Step archive={archive} />
        </div>
      </section>
    </WizardWindow>
  );
}
