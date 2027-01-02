import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useStore } from "zustand";
import { useRoom } from "../assistant/useRoom";
import { useDomainChoice, useDomains } from "../core/domain/domain";
import { useT } from "../core/i18n/I18n";
import { deletions } from "../core/deletion/deletion";
import { useKeptDrafts } from "../core/draft/keep";
import { leaveGuards } from "../core/draft/leave";
import { useAccepted } from "../core/draft/useAccepted";
import { useKept } from "../core/ops/useKept";
import { learning } from "../core/learn/mode";
import { useSystem } from "../core/kinds/SystemProvider";
import { appPlace, treeAt } from "../core/kinds/system";
import { nav, useNav } from "../core/nav/nav";
import { groupPlace } from "../core/units/group";
import { SectionPage } from "../subsystem/SectionPage";
import { SessionClosed } from "../tree/servers/SessionClosed";
import { useDetectorScope } from "../tree/detectors/useDetectorScope";
import { useSelectionShown } from "../tree/selection";
import { Tree } from "../tree/Tree";
import { treeState } from "../tree/treeState";
import { UnitDialogs } from "../tree/UnitDialogs";
import { LongSelects } from "../ui/LongSelect";
import { Splitter } from "../ui/Splitter";
import { usePlaceScroll } from "../ui/usePlaceScroll";
import { Tips } from "../ui/Tips";
import { Toasts } from "../ui/ToastList";
import { outsideBlocks } from "../ui/useBlock";
import { DeleteToasts } from "./DeleteToasts";
import { DomainSwitch } from "./DomainSwitch";
import { GroupPage } from "./GroupPage";
import { IntegrityNote, useIntegrityNote } from "./IntegrityNote";
import { GlobalSearch } from "./GlobalSearch";
import { Header } from "./Header";
import { toast } from "../ui/toasts";
import { asideWidth, railShownKept } from "./asideWidth";
import { ConnectionNotes } from "./ConnectionNotes";
import { FullScreenButton, useFullScreen } from "./fullScreen";
import { LearnBar } from "./LearnBar";
import { DetectorsPage, Dock, RULE_PARTS, SelectionPage, Wizards } from "./parts";
import { NoAccess } from "./NoAccess";
import { PlanDialog } from "./PlanDialog";
import { Rail } from "./Rail";
import { RightClickMenus } from "./RightClickMenus";
import { SectionFoot } from "./SectionFoot";
import { SECTIONS } from "./sections";
import { Unavailable } from "./Unavailable";
import { leaving } from "./login/leaving";
import { useExit } from "./login/useExit";
import { useIdleExit } from "./useIdleExit";
import { useOtherTabs } from "./login/useOtherTabs";
import { UserMenu } from "./UserMenu";
import { UnitPage } from "./UnitPage";

export function Console() {
  const system = useSystem();
  const { apps, trees, allows } = system;
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const t = useT();
  const [aside, setAside] = useState(asideWidth.read);
  const [railShown, setRailShown] = useState(railShownKept.read);
  const full = useFullScreen();
  const main = useRef<HTMLElement>(null);
  const narrowed = useRoom(main);
  usePlaceScroll(main);
  const [plan, setPlan] = useState(false);
  const deleting = useStore(deletions, (s) => s.list.length);
  const integrity = useIntegrityNote();
  useLeaveWarning();
  useNoFileOpen();
  useIdleExit();
  useOtherTabs();
  const exit = useExit();
  useAccepted();
  useKept();
  useKeptDrafts((n, lost) => {
    toast([n && t("draft.back", { n }), lost && t("draft.lost", { n: lost })].filter(Boolean).join(". "));
  });
  // Необъявленный раздел не открывается ни одним путём
  const asked = place.app === "hw" ? treeAt(system, place)?.id : place.app;
  const current = apps.find((a) => a.id === asked)?.id ?? apps[0]?.id ?? "";
  const hardware = trees.some((tree) => tree.id === current);
  const seekingFrom = useStore(treeState, (s) => s.seekingFrom);
  useSectionOfPlace();
  const section = SECTIONS[current];
  const pageApp = current.startsWith("sec:") && !hardware ? apps.find((a) => a.id === current) : undefined;
  const hasAside = hardware || !!section?.Aside;
  if (!allows("WEB_UI_LOGIN")) return <NoAccess />;
  return (
    <div
      className={["app", learning && "tour-on", integrity && "has-integrity"].filter(Boolean).join(" ")}
      {...outsideBlocks}
    >
      {learning && <LearnBar />}
      {integrity && <IntegrityNote {...integrity} />}
      <div
        className={[
          "ws",
          !hasAside && "one",
          !railShown && "norail",
          full && hardware && "full",
          narrowed && "asst-side",
        ]
          .filter(Boolean)
          .join(" ")}
        id="ws"
        style={{ "--aw": `${aside}px` } as CSSProperties}
      >
        <Rail
          apps={apps}
          current={seekingFrom ?? current}
          domain={<DomainSwitch />}
          user={<UserMenu />}
          onOpen={(app) => {
            if (app === current) return;
            const { last } = nav.getState();
            // Раздел с деревом один — его место навигация не называет
            const only = trees.length === 1 && app === trees[0]?.id ? last["hw"] : undefined;
            go(SECTIONS[app]?.home?.() ?? last[app] ?? only ?? appPlace(system, app));
          }}
        />
        {hardware ? <Tree note={<Unavailable />} /> : section?.Aside && <section.Aside />}
        {hasAside && (
          <Splitter
            label={t("tree.width")}
            min={asideWidth.min}
            onWidth={setAside}
            onDone={() => {
              asideWidth.save(aside);
            }}
          />
        )}
        <Header
          search={section?.Search ? <section.Search common={<GlobalSearch />} /> : <GlobalSearch />}
          railShown={railShown}
          onRail={() => {
            setRailShown(!railShown);
            railShownKept.save(!railShown);
          }}
        />
        <main id="main" ref={main}>
          {hardware ? <Hardware uid={place.node} /> : section && <section.Main key={current} />}
          {section?.plan && <SectionFoot key={`plan ${current}`} plan={section.plan} />}
          {pageApp && <SectionPage key={current} app={pageApp} />}
        </main>
      </div>
      <Dock rules={RULE_PARTS} onPlan={() => setPlan(true)} />
      {plan && <PlanDialog onClose={() => setPlan(false)} />}
      <SessionClosed leave={exit ? () => exit.expire(false) : undefined} />
      <UnitDialogs />
      <Wizards />
      {apps.map(({ id }) => {
        const Background = SECTIONS[id]?.Background;
        return Background && <Background key={id} />;
      })}
      <ConnectionNotes />
      <LongSelects />
      <Tips />
      <RightClickMenus />
      <Toasts count={deleting}>
        <DeleteToasts />
      </Toasts>
    </div>
  );
}

/** Разделов с деревом несколько: навигация пишет в место, в каком оно разделе. */
function useSectionOfPlace() {
  const system = useSystem();
  useLayoutEffect(() => {
    nav.getState().setTreeOf(system.trees.length > 1 ? (place) => treeAt(system, place)?.id : null);
  }, [system]);
}

/** Без открытого объекта открыт первый домен, как в дереве. */
function Hardware({ uid }: { uid: string | undefined }) {
  const domains = useDomains();
  const domain = useDomainChoice();
  const open = uid ?? domain ?? domains.data?.[0]?.uid;
  const selecting = useSelectionShown();
  const isList = useDetectorScope(open);
  if (selecting) return <SelectionPage fullScreen={<FullScreenButton />} />;
  if (isList) return <DetectorsPage />;
  if (open === undefined) return null;
  const group = groupPlace(open);
  return group ? <GroupPage key={open} group={group} /> : <UnitPage uid={open} />;
}

/** Файл бросили мимо места для файлов: без этого браузер открыл бы его вместо консоли. */
function useNoFileOpen() {
  useEffect(() => {
    const stop = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    document.addEventListener("dragover", stop);
    document.addEventListener("drop", stop);
    return () => {
      document.removeEventListener("dragover", stop);
      document.removeEventListener("drop", stop);
    };
  }, []);
}

/** Закрывают вкладку с непримененными правками — браузер спросит. */
function useLeaveWarning() {
  useEffect(() => {
    if (learning) return;
    const ask = (e: BeforeUnloadEvent) => {
      // Остальные обработчики добавлены позже этого: их вопрос тоже не нужен
      if (leaving.getState().on) e.stopImmediatePropagation();
      else if ([...leaveGuards].some((isDirty) => isDirty())) e.preventDefault();
    };
    window.addEventListener("beforeunload", ask);
    return () => {
      window.removeEventListener("beforeunload", ask);
    };
  }, []);
}
