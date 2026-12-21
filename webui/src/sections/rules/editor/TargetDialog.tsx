import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { RuleTarget, Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSettled } from "../../../form/export/useOrder";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { matches } from "../../../ui/pages";
import { useDevices, type Devices } from "../deviceMap";
import { isEmptyTarget } from "../model";
import { useReference } from "../queries";
import type { TargetUse } from "../targetWords";
import type { RuleWords } from "../words";
import { isEventRef, useCanEventRef } from "./eventRef";
import { FoundDevices, FoundServers, PickChips } from "./PickDevices";
import { PickRow, type PickRowData } from "./PickRow";
import { usePickRows, type WhyNot } from "./pickRows";
import { ptzOnly } from "../kindMarks";
import { PickSummary, PickTail } from "./PickSummary";
import { tokOf, usePick } from "./usePick";

interface Props {
  target: RuleTarget | null;
  kinds: readonly string[];
  words: RuleWords;
  use: TargetUse;
  fromEvent: boolean;
  /** Можно выбрать камеру объекта из события (прототип 177) */
  eventRef?: boolean;
  /** Подсказка «Устройство из события», если у команды она своя (прототип 177) */
  fromEventHint?: string;
  eventRefHint?: string;
  /** Выбирают одно устройство, без областей */
  single?: boolean;
  /** Почему объект нельзя выбрать; пусто — можно. Строка видна, причина — в ней */
  whyNot?: WhyNot;
  /** units — выбранные поимённо объекты, как их прочитало окно */
  onChange: (target: RuleTarget | null, units: readonly Unit[]) => void;
  onClose: () => void;
}
// Положение кнопки «Папки» общее для всех окон, пока открыта страница
const view = { folders: true };
const EMPTY: Devices["domains"] = [];
const ANY: WhyNot = () => "";

/** Окно выбора: области целиком, отдельные устройства, исключения. */
export function TargetDialog(props: Props) {
  const map = useDevices(props.kinds);
  // Пока устройства читаются, окно уже открыто и поиск принимает ввод: набранное сразу после щелчка не теряется (68cef2e5)
  return <PickDialog {...props} map={map} />;
}

// Раскрыто сразу: первый домен и ветки до выбранных устройств
function openedAtStart(map: Devices, target: RuleTarget | null): Set<string> {
  const [first] = map.domains;
  const units = (target?.include ?? EMPTY).flatMap((i) => map.devices.find((u) => u.uid === i.uid) ?? []);
  return new Set([
    ...map.domains.flatMap((d) => [`srvs:${d.uid}`, `fols:${d.uid}`]),
    ...(first ? [`dom:${first.uid}`] : []),
    ...units.flatMap((u) => [
      `dom:${u.domainId}`,
      `dt:s:${map.serverOf(u)}`,
      ...map
        .path(u)
        .slice(0, -1)
        .map((x) => `dt:${x.uid}`),
    ]),
  ]);
}

function PickDialog({
  target,
  kinds,
  words,
  use,
  fromEvent,
  eventRef = false,
  fromEventHint,
  eventRefHint,
  single = false,
  whyNot = ANY,
  onChange,
  onClose,
  map,
}: Props & { map: Devices | null }) {
  const t = useT();
  const canFromEvent = useReference()?.ruleTargets.fromEvent === true;
  const canEventRef = useCanEventRef();
  const pick = usePick(target, map, single);
  // Что раскрыто: пока не трогали — по устройствам, когда они прочитаны
  const [touched, setOpened] = useState<Set<string> | null>(null);
  const opened = touched ?? (map ? openedAtStart(map, target) : new Set<string>());
  const [folders, setFolders] = useState(view.folders && !single);
  const [all, setAll] = useState(false);
  const [typed, setTyped] = useState("");
  const q = useSettled(typed.trim().toLowerCase());
  const search = useRef<HTMLInputElement>(null);
  // Фокус в поиске сразу, а не после появления окна: ввод сразу после щелчка иначе терялся (68cef2e5)
  useLayoutEffect(() => search.current?.focus(), []);
  // Как поиск остальных списков: каждое слово — в любом из полей (имя, вид, сервер, путь), раскладка прощается
  const hit = (...texts: string[]) => matches(q, ...texts);
  const fold = (key: string) =>
    setOpened(new Set(opened.has(key) ? [...opened].filter((x) => x !== key) : [...opened, key]));
  const { value } = pick;
  const servers = words.noun(kinds) === "server";
  const empty = isEmptyTarget(value);

  const source = t("rules.target.fromEvent");
  const cameras = t("rules.target.eventCameras");
  const plainSource = value.fromEvent && !value.eventRef;
  return (
    <Dialog
      wide
      firm
      className="bbox-pick"
      title={t("rules.target.title", { what: t(`rules.noun.all.${words.noun(kinds)}`) })}
      focus={search}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("rules.cancel")}</Button>
          <Button
            primary
            disabled={empty}
            onClick={() => {
              const next = ordered(target, value);
              onChange(next, map?.devices.filter((u) => next.include.some((i) => i.uid === u.uid)) ?? []);
              onClose();
            }}
          >
            {t("rules.target.done")}
          </Button>
        </>
      }
    >
      <div className="rl-pkw">
        {ptzOnly(kinds) && <p className="sub rl-pk-edge">{t("rules.target.ptzNote")}</p>}
        <div className="rl-pq-row">
          <input
            ref={search}
            type="text"
            className="rl-pq"
            placeholder={t(servers ? "rules.target.findServer" : "rules.target.find")}
            aria-label={t("rules.target.findLabel")}
            autoComplete="off"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          {!single && (
            <button
              type="button"
              className={folders ? "ph-choice on" : "ph-choice"}
              aria-pressed={folders}
              title={t(folders ? "rules.target.showTree" : "rules.target.showFolders")}
              onClick={() => {
                view.folders = !folders;
                setFolders(!folders);
              }}
            >
              <Icon name="folder" />
              <span>{t("rules.target.folders")}</span>
            </button>
          )}
        </div>
        <div className="rl-pl">
          {fromEvent && canFromEvent && hit(source) && (
            <button
              type="button"
              role="radio"
              aria-checked={plainSource}
              className={plainSource ? "rl-pk rl-src on" : "rl-pk rl-src"}
              onClick={pick.toggleFromEvent}
            >
              <span className={plainSource ? "rl-cb on" : "rl-cb"} aria-hidden="true">
                {plainSource && <Icon name="check" />}
              </span>
              <span>{source}</span>
              <small>{fromEventHint ?? t("rules.target.fromEventHint")}</small>
            </button>
          )}
          {eventRef && canFromEvent && canEventRef && hit(cameras) && (
            <button
              type="button"
              role="radio"
              aria-checked={isEventRef(value)}
              className={isEventRef(value) ? "rl-pk rl-src on" : "rl-pk rl-src"}
              onClick={pick.toggleEventRef}
            >
              <span className={isEventRef(value) ? "rl-cb on" : "rl-cb"} aria-hidden="true">
                {isEventRef(value) && <Icon name="check" />}
              </span>
              <span>{cameras}</span>
              <small>{eventRefHint ?? t("rules.target.eventCamerasHint")}</small>
            </button>
          )}
          {map ? (
            <PickList
              {...{ map, pick, kinds, words, single, whyNot, opened, fold, q, hit, folders }}
              tail={<PickTail map={map} pick={pick} kinds={kinds} words={words} all={all} />}
            />
          ) : (
            <p className="sub">{t("common.loading")}</p>
          )}
        </div>
        <div className="rl-sum">
          {map && (
            <PickSummary
              map={map}
              pick={pick}
              kinds={kinds}
              words={words}
              use={use}
              all={all}
              onAll={() => setAll(!all)}
            />
          )}
        </div>
      </div>
    </Dialog>
  );
}

interface ListProps {
  map: Devices;
  pick: ReturnType<typeof usePick>;
  kinds: readonly string[];
  words: RuleWords;
  single: boolean;
  whyNot: WhyNot;
  opened: ReadonlySet<string>;
  fold: (key: string) => void;
  q: string;
  hit: (...texts: string[]) => boolean;
  folders: boolean;
  tail: ReactNode;
}
/** Список окна выбора, когда устройства прочитаны: дерево или области, найденное, чипы. */
function PickList(props: ListProps) {
  const { map, pick, kinds, words, single, whyNot, opened, fold, q, hit, folders, tail } = props;
  const t = useT();
  const rows = usePickRows({ map, pick, kinds, words, single, whyNot, isOpen: (key) => opened.has(key) });
  const servers = words.noun(kinds) === "server";
  const tree = (label: string, list: readonly PickRowData[], none?: string) => (
    <>
      <div className="rl-pk-g">{label}</div>
      <div role="tree" aria-label={label}>
        {list.map((row, i) => (
          <PickRow
            key={row.key}
            row={row}
            on={row.tok !== undefined && pick.has(row.tok)}
            insideText={t("rules.target.inside")}
            partText={(p) => t("rules.target.partial", p)}
            tabbable={i === 0}
            onToggle={() => row.tok !== undefined && pick.toggle(row.tok)}
            onFold={() => fold(row.key)}
          />
        ))}
        {!list.length && none !== undefined && <p className="sub">{none}</p>}
      </div>
    </>
  );
  const body = () => {
    if (q)
      return (
        <>
          {tree(t("rules.target.areas"), rows.foundAreas(hit), t("rules.target.noAreas"))}
          <div className="rl-pk-g">{t("rules.target.devices")}</div>
          {servers ? (
            <FoundServers map={map} pick={pick} hit={hit} />
          ) : (
            <FoundDevices map={map} pick={pick} hit={hit} whyNot={whyNot} />
          )}
          {/* Чипы — под найденными: отметка строки добавляет чип, и чип над списком сдвигал бы строки (68cef2e5) */}
          <PickChips
            map={map}
            pick={pick}
            words={words}
            kinds={kinds}
            inTree={false}
            head={t("rules.target.separately")}
          />
        </>
      );
    if (folders)
      return (
        <>
          {tree(t("rules.target.areas"), rows.areas())}
          <div className="rl-pk-g">{t("rules.target.single")}</div>
          <PickChips map={map} pick={pick} words={words} kinds={kinds} inTree={false} />
          <p className="sub">{t(servers ? "rules.target.typeServer" : "rules.target.typeName")}</p>
        </>
      );
    return (
      <>
        {tree(t("rules.target.tree"), rows.devices())}
        <PickChips map={map} pick={pick} words={words} kinds={kinds} inTree />
      </>
    );
  };
  return (
    <>
      {body()}
      {tail}
    </>
  );
}

/** Состав по порядку записи, как в старой консоли; тот же состав в другом порядке — прежняя запись. */
function ordered(was: RuleTarget | null, next: RuleTarget): RuleTarget {
  const key = (items: RuleTarget["include"]) => items.map(tokOf).toSorted().join();
  if (
    was &&
    key(was.include) === key(next.include) &&
    [...was.exclude].sort().join() === [...next.exclude].sort().join()
  )
    return { ...next, include: was.include, exclude: was.exclude };
  const byTok = (a: RuleTarget["include"][number], b: RuleTarget["include"][number]) =>
    tokOf(a) < tokOf(b) ? -1 : tokOf(a) > tokOf(b) ? 1 : 0;
  return { ...next, include: next.include.toSorted(byTok), exclude: next.exclude.toSorted() };
}
