import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { hasAbility, isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { toast } from "../../ui/toasts";
import { BulkPlanDialog } from "./BulkPlanDialog";
import { bulk, changeSent, useBulk } from "./draft";
import { Foot } from "./Foot";
import { GeneralTab } from "./GeneralTab";
import { Head } from "./Head";
import { Members } from "./Members";
import { allStepsOf, NO_CHANGE, type Change } from "./plan";
import { Scope } from "./Scope";
import { soloOf } from "./scopeOf";
import { SoloCard } from "./SoloCard";
import { ArchiveTab, DetectorTab, VideoTab } from "./Tabs";
import { useMore } from "./useMore";
import { useSelected, useWorld } from "./useSelected";
import { useAskedFree, useQueueFree } from "../../form/useQueueFree";
import { useSelection } from "../selection";

const CAMERA_TABS = ["gen", "video", "arch", "det"] as const;

/** Карточка выборки: отмечено несколько объектов. Что отмечено, ещё читается — полей нет: вводить некуда. */
export function SelectionPage(props: { fullScreen: ReactNode }) {
  const few = useSelection((s) => s.ids.size < 2);
  return few ? <Loading /> : <Selected {...props} />;
}
function Loading() {
  const t = useT();
  return (
    <div className="sc">
      <p className="sub" role="status">
        {t("common.loading")}
      </p>
    </div>
  );
}
function Selected({ fullScreen }: { fullScreen: ReactNode }) {
  const t = useT();
  const system = useSystem();
  const problemText = useProblemText();
  const selected = useSelected();
  const { units, items, targets, offline, servers, error, loading } = selected;
  const world = useWorld(offline);
  const reading = useSelection((s) => s.reading.size > 0);
  const { change, tab, ask } = useBulk((s) => s);
  const [plan, setShown] = useState<Change | null>(null);
  // Идёт операция — плана нет, как в старой (bulkBusyGuard)
  const free = useQueueFree();
  const setPlan = (next: Change | null) => {
    if (next === null || free()) setShown(next);
  };
  const [focus, setFocus] = useState(false);
  const more = useMore(selected, world, {
    plan: setPlan,
    access: () => {
      bulk.setState({ tab: "gen" });
      setFocus(true);
    },
  });
  const ready = ask !== null && units.length > 0;
  const closePlan = () => {
    bulk.setState({ ask: null });
    setPlan(null);
  };
  // Просьба из меню дерева: план открыт, пока она не выполнена
  const asked = useAskedFree(ready && ask !== "csv", closePlan);
  const shownPlan = asked ? { ...NO_CHANGE, values: { enabled: ask === "on" } } : plan;
  const csv = useEffectEvent(() => {
    bulk.setState({ ask: null });
    more.save();
  });
  useEffect(() => {
    if (ready && ask === "csv") csv();
  }, [ready, ask]);
  const solo = targets.filter((u) => soloOf(system, u.kind));
  const nodes = targets.filter((u) => !soloOf(system, u.kind));
  const cameras = nodes.length > 0 && nodes.every((u) => isOf(system, u.kind, "vms.camera/1"));
  const open = cameras ? (CAMERA_TABS.find((x) => x === tab) ?? "gen") : "gen";
  const write = system.can("createOperation");
  const lost = nodes.filter((u) => offline.has(String(u.properties["serverId"])));
  const lostAt = servers.filter((s) => lost.some((u) => u.properties["serverId"] === s.uid)).map((s) => s.name);
  /** Сразу в план; менять нечего — сказать */
  const quick = (part: Partial<Change>, none: string) => {
    const next = { ...NO_CHANGE, ...part };
    if (allStepsOf(nodes, next, world).size) setPlan(next);
    else toast(none);
  };
  const show = (id: string) => {
    setFocus(false);
    bulk.setState({ tab: id });
  };
  if (loading) return <Loading />;
  return (
    <>
      <Head
        units={units}
        tabs={cameras ? CAMERA_TABS : null}
        tab={open}
        onTab={show}
        switched={
          write ? nodes.filter((u) => hasAbility(system, u.kind, "enable") && world.has(u, "enabled")).length : 0
        }
        foldered={write ? nodes.filter(world.inFolders).length : 0}
        onEnable={(on) => quick({ values: { enabled: on } }, t(on ? "bulk.allOn" : "bulk.allOff"))}
        onFolder={(addTo) => quick({ addTo }, t("bulk.allInFolder"))}
        more={more.items}
        fullScreen={fullScreen}
      />
      <div className="sc">
        {error && <div className="nt err">{problemText(error)}</div>}
        <Scope items={items} />
        {lost.length > 0 && (
          <div className="nt" role="status">
            {t("bulk.lost", { n: lost.length, servers: lostAt.join(", ") })}
          </div>
        )}
        {write &&
          nodes.length > 0 &&
          (open === "video" ? (
            <VideoTab units={nodes} />
          ) : open === "arch" ? (
            <ArchiveTab units={nodes} />
          ) : open === "det" ? (
            <DetectorTab units={nodes} />
          ) : (
            <GeneralTab units={nodes} world={world} focus={focus} />
          ))}
        {solo.length > 0 && open === "gen" && <SoloCard units={solo} only={!nodes.length} actions={more.actions} />}
        <Members units={units} items={items} />
      </div>
      {write && (
        <Foot
          n={nodes.length}
          steps={allStepsOf(targets, change, world)}
          waits={reading}
          onPlan={() => setPlan(change)}
        />
      )}
      {shownPlan && (
        <BulkPlanDialog
          units={targets}
          change={shownPlan}
          world={world}
          onClose={closePlan}
          onDone={(sent) => {
            closePlan();
            if (sent && shownPlan === change) changeSent();
          }}
        />
      )}
      {more.dialogs}
    </>
  );
}
