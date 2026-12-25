import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";
import { createAction } from "../../core/api/action";
import { createUnits } from "../../core/api/gen/contract";
import type { UnitsCreateRequest, UnitsCreateResult } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { unitsByIds, unitsQuery } from "../../core/units/lists";
import { unitKey } from "../../core/units/queries";
import { useNames } from "../../form/RefField";
import {
  applyStoreModePatch,
  clusterSummaryOf,
  StoreModePicker,
  StoreModeToggle,
  type StoreMode,
} from "../../form/storeMode";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { Dock } from "../../ui/Dock";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { WizWindow } from "../../ui/WizWindow";
import { useAccept } from "./AcceptDialog";
import {
  closeAddServers,
  dropAddServers,
  editServersDraft,
  flashedServers,
  hasServersWork,
  keepServers,
  resumeServers,
  startServers,
  useServersDock,
  useServersDraft,
} from "./openAddServers";
import { ServerPick } from "./ServerPick";
import { isNew, serverRows, type ServerRow } from "./serverRows";
import { isAllocated, isOffline } from "./useServerMove";
import { useSeats } from "./useSeats";

/** Мастер «Добавить серверы»: найденные в сети и по адресам. */
export function AddServers() {
  const t = useT();
  const { domainId, draft, flash, asked } = useServersDock();
  const name = useNames(draft.of ? [draft.of] : []).get(draft.of);
  const [dropping, setDropping] = useState(false);
  const work = hasServersWork(draft);
  const sum = draft.marked.size ? t("det.wz.chosen", { n: draft.marked.size }) : name;
  const cancel = () => (work ? setDropping(true) : dropAddServers());
  return (
    <>
      {domainId !== null && <Window key={domainId} domainId={domainId} onCancel={cancel} />}
      {/* Домена больше нет — продолжать негде */}
      {domainId === null && work && name !== undefined && (
        <Dock
          title={t("addsrv.dock")}
          note={[
            t("det.wz.dockStep", {
              n: draft.step === "pick" ? 1 : 2,
              total: 2,
              step: t(`addsrv.step.${draft.step}`),
            }),
            sum,
          ].join(" · ")}
          resume={t("det.wz.continue")}
          drop={t("det.wz.dropAction")}
          flash={flash}
          onFlashed={flashedServers}
          onResume={resumeServers}
          onDrop={cancel}
        />
      )}
      {dropping && (
        <Confirm
          title={t("wizard.drop")}
          action={t("det.wz.dropAction")}
          cancel={t("access.wz.stay")}
          onConfirm={() => {
            setDropping(false);
            dropAddServers();
          }}
          onClose={() => setDropping(false)}
        >
          {t("addsrv.lost")}
        </Confirm>
      )}
      {asked !== null && (
        <Confirm
          title={t("det.wz.unfinished")}
          action={t("det.wz.restart")}
          cancel={t("access.wz.leave")}
          warn={t("access.wz.replace")}
          onConfirm={() => startServers(asked)}
          onClose={keepServers}
        >
          {[t("addsrv.dock"), sum].filter(Boolean).join(": ")}
        </Confirm>
      )}
    </>
  );
}

const create = createAction<UnitsCreateRequest, UnitsCreateResult>((body) => createUnits(body));

function Window({ domainId, onCancel }: { domainId: string; onCancel: () => void }) {
  const t = useT();
  const problemText = useProblemText();
  const { can, limits } = useSystem();
  const client = useQueryClient();
  const go = useNav((s) => s.go);
  const domain = useNames([domainId]).get(domainId) ?? "";
  const { kinds } = useSystem();
  const read = useQuery(
    unitsQuery(
      kinds.has("platform.server") && ![...kinds.values()].some((k) => k.implements?.includes("vms.server/1"))
        ? { kind: "platform.server", domainId }
        : { implements: "vms.server/1", domainId },
    ),
  );
  const { step, marked, probed } = useServersDraft();
  const setStep = (next: typeof step) => editServersDraft({ step: next });
  const [failed, setFailed] = useState<ReadonlyMap<string, string>>(new Map());
  const [busy, setBusy] = useState(false);
  const [defaultMode, setDefaultMode] = useState<StoreMode>("replica");
  const [rowModes, setRowModes] = useState<Readonly<Record<string, StoreMode>>>({});
  const seats = useSeats(domainId);
  const { accept, dialog } = useAccept(domainId, {
    waitLink: true,
    // Что не добавилось, остаётся на проверке с причиной
    onDone: (_, why) => {
      if (why.size || failed.size) {
        setFailed(new Map([...failed, ...why]));
        editServersDraft({ marked: new Set([...why.keys(), ...failed.keys()]) });
      } else dropAddServers();
    },
  });
  // Сервер уже в домене или в другом — назван по имени, как в старой
  const names = useNames(probed.flatMap((p) => p.serverId ?? []));
  const rows = serverRows(read.data?.filter((s) => !isAllocated(s)) ?? [], probed, names);
  const picked = rows.filter((r) => marked.has(r.key) && isNew(r));
  const onCheck = step === "check" && picked.length > 0;
  const why = seats(picked.map((r) => r.unit));
  const cluster = read.data ? clusterSummaryOf(read.data.filter(isAllocated)) : null;
  const modeOf = (row: ServerRow): StoreMode => rowModes[row.key] ?? defaultMode;

  /** Адреса, которых система не знает, сначала заводим; известным непринятым применяем выбранный storeMode. */
  const add = async () => {
    setBusy(true);
    try {
      const fresh = picked.filter((r) => r.serverId === null);
      const made = fresh.length
        ? await create({
            items: fresh.map((row) => ({
              kind: "server",
              domainId,
              properties: { ip: row.ip, port: row.port, storeMode: modeOf(row) },
            })),
          })
        : { done: [], failed: [] };
      setFailed(new Map(made.failed.map((f) => [fresh[f.index]?.key ?? "", problemText(f)])));
      const rowById = new Map(picked.flatMap((r) => (r.serverId ? [[r.serverId, r] as const] : [])));
      const knownRaw = await unitsByIds(
        picked.flatMap((r) => r.serverId ?? []),
        limits.idsMax,
      );
      const canPatch = can("patchUnit");
      const known = await Promise.all(
        knownRaw.map(async (u) => {
          const row = rowById.get(u.uid);
          if (!row) return u;
          const patched = await applyStoreModePatch(u, modeOf(row), canPatch);
          if (patched !== u) client.setQueryData(unitKey(patched.uid), patched);
          return patched;
        }),
      );
      const all = [...known, ...made.done.flatMap((d) => d.units.slice(0, 1))];
      if (all.length) accept(all);
    } catch (e) {
      toast(problemText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <WizWindow
        title={t("addsrv.title")}
        steps={[
          { id: "pick", label: t("addsrv.step.pick"), reach: true },
          { id: "check", label: t("addsrv.step.check"), reach: picked.length > 0 },
        ]}
        current={onCheck ? "check" : "pick"}
        onStep={(id) => setStep(id === "check" ? "check" : "pick")}
        className={onCheck ? "wz-l" : "wz-l server-add"}
        closeLabel={t("det.wz.close")}
        onClose={closeAddServers}
        foot={
          <>
            <Button onClick={onCancel}>{t("common.cancel")}</Button>
            <span className="tfoot-gap" />
            <div id="wizFoot" className={why && "wiz-lic"}>
              {why ? (
                <>
                  <Icon name="triangle-alert" /> <span className="srv-lic-why">{why}</span>{" "}
                  <button
                    type="button"
                    className="ch-act"
                    onClick={() => {
                      closeAddServers();
                      go({ app: "sys", option: "lic" }, { link: true, domain: domainId });
                    }}
                  >
                    {t("addsrv.seats.open")}
                  </button>
                </>
              ) : (
                t(picked.length ? "addsrv.picked" : "addsrv.hint", { n: picked.length, domain })
              )}
            </div>
            {onCheck && <Button onClick={() => setStep("pick")}>{t("add.back")}</Button>}
            <Button
              id="wn"
              primary
              busy={busy}
              disabled={!picked.length || why !== ""}
              title={why || undefined}
              onClick={() => (onCheck ? void add() : setStep("check"))}
            >
              {onCheck ? t("addsrv.apply", { n: picked.length }) : t("add.next")}
            </Button>
          </>
        }
      >
        {onCheck ? (
          <Check
            rows={picked}
            domain={domain}
            failed={failed}
            defaultMode={defaultMode}
            modeOf={modeOf}
            leaderApi={cluster?.leaderApi}
            voterCount={cluster?.voters}
            onDefaultMode={(mode) => {
              setDefaultMode(mode);
              setRowModes({});
            }}
            onRowMode={(key, mode) => setRowModes((prev) => ({ ...prev, [key]: mode }))}
          />
        ) : (
          <ServerPick
            domainId={domainId}
            rows={rows}
            marked={marked}
            failed={failed}
            busy={read.isFetching}
            onMark={(next) => editServersDraft({ marked: next })}
            onRefresh={() =>
              void read.refetch().then((r) => toast(r.isError ? problemText(r.error) : t("addsrv.refreshed")))
            }
          />
        )}
      </WizWindow>
      {dialog}
    </>
  );
}

const bold = (parts: ReactNode[]) => <b>{parts}</b>;
interface CheckProps {
  rows: readonly ServerRow[];
  domain: string;
  failed: ReadonlyMap<string, string>;
  defaultMode: StoreMode;
  modeOf: (row: ServerRow) => StoreMode;
  leaderApi: string | undefined;
  voterCount: number | undefined;
  onDefaultMode: (mode: StoreMode) => void;
  onRowMode: (key: string, mode: StoreMode) => void;
}
function Check({
  rows,
  domain,
  failed,
  defaultMode,
  modeOf,
  leaderApi,
  voterCount,
  onDefaultMode,
  onRowMode,
}: CheckProps) {
  const t = useT();
  const { feature } = useSystem();
  const offline = feature("moveWaitLink") ? "addsrv.later" : "addsrv.now";
  const sampleId = rows.length === 1 ? rows[0]?.name || rows[0]?.ip : undefined;
  return (
    <>
      <p className="dc-total">
        <FormattedMessage id="addsrv.total" values={{ n: rows.length, domain, b: bold }} />
      </p>
      <div style={{ marginBlockEnd: 12 }}>
        <StoreModePicker
          value={defaultMode}
          onChange={onDefaultMode}
          serverId={sampleId}
          leaderApi={leaderApi}
          voterCount={voterCount}
        />
      </div>
      <table className="bk-table">
        <thead>
          <tr>
            <th>#</th>
            <th>{t("add.f.server")}</th>
            <th>{t("addsrv.address")}</th>
            <th>{t("addsrv.from")}</th>
            <th>{t("srv.store.colMode")}</th>
            <th>{t("addsrv.result")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const why = failed.get(r.key);
            return (
              <tr key={r.key}>
                <td className="bk-num">{i + 1}</td>
                <td>{r.name || r.ip}</td>
                <td>{r.status === "net" ? r.ip : `${r.ip}:${r.port}`}</td>
                <td>{t(r.status === "net" ? "addsrv.fromNet" : "addsrv.fromAddress")}</td>
                <td>
                  <StoreModeToggle
                    value={modeOf(r)}
                    onChange={(mode) => onRowMode(r.key, mode)}
                    label={t("srv.store.rowModeAria", { name: r.name || r.ip })}
                  />
                </td>
                <td>
                  {why ? (
                    <span className="dl-warn">
                      <Icon name="triangle-alert" size={11} /> {why}
                    </span>
                  ) : (
                    t(r.unit && isOffline(r.unit) ? offline : "addsrv.will")
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="sub dc-note">{t("addsrv.prints")}</p>
    </>
  );
}
