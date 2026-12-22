import { useQuery } from "@tanstack/react-query";
import { useMemo, type ReactNode } from "react";
import { getRule, listAccessUsers } from "../../core/api/gen/contract";
import type { JournalEvent } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { pagePlace } from "../../core/nav/rulesPage";
import { useWithNames } from "../../core/rules";
import { useNav } from "../../core/nav/nav";
import { allPages } from "../../core/units/queries";
import { useNames as useUnitNames } from "../../form/RefField";
import { Button } from "../../ui/Button";
import { toast } from "../../ui/toasts";
import { START, withValue, type Field } from "./conditions";
import { Near } from "./Near";
import { useObjects } from "./queries";
import { refine } from "./state";
import { eventTime, useTime } from "./useTime";
import { levelOf, useNames, useNamesOf } from "./words";

/** Подробности события; tools — действия в шапке: у другого события шапка та же, и фокус остаётся на кнопке. */
export function EventPanel({ event, tools }: { event: JournalEvent; tools: ReactNode }) {
  const names = useNames();
  return (
    <div className="pj-det jr-det">
      <div className="pj-det-hd">
        <b>{names.title(event)}</b>
        {tools}
      </div>
      <Details key={event.id} event={event} />
    </div>
  );
}

function Details({ event }: { event: JournalEvent }) {
  const t = useT();
  const time = useTime();
  const { can, feature, limits } = useSystem();
  const go = useNav((s) => s.go);
  const { deviceId, actor, kind, fields = {} } = event;
  const camera = event.cameraId ?? deviceId;
  const names = useNamesOf(useObjects([...new Set([deviceId, camera].flatMap((id) => id ?? []))]));
  const server = camera && names.isCamera(camera) ? names.unit(camera)?.properties["serverId"] : undefined;
  // Событие объекта СКУД: у объекта могут быть камеры
  const linked = acsCameras(deviceId ? names.unit(deviceId)?.properties["cameras"] : undefined);
  const linkedNames = useUnitNames(linked);
  const serverNames = useNamesOf(useObjects(typeof server === "string" ? [server] : []));
  const problem = useProblemText();
  const openUser = async (login: string) => {
    try {
      const user = can("listAccessUsers") && (await userOf(login, limits.pageMax));
      if (user) go({ app: "acc", node: `user:${user.id}` }, { link: true });
      else toast(t("log.noUser", { login }));
    } catch (e) {
      toast(problem(e));
    }
  };
  const at = eventTime(event);
  const level = levelOf(event);
  const search = feature("journalSearch");
  const open = (node: string, tab: string) => () => {
    go({ app: "hw", node, tab }, { link: true });
  };
  // Кнопка объекта СКУД ведёт в архив камеры к моменту события
  const openAt = (node: string) => () => {
    go({ app: "hw", node, tab: "view", at: new Date(at).toISOString() }, { link: true });
  };
  const text = (key: string) => (typeof fields[key] === "string" ? fields[key] : "");
  const detector = text("detector");
  const changes = fields.changes?.length ? fields.changes : fields.change ? [fields.change] : [];
  const filter = (field: Field, value: string) => search && <Filter field={field} value={value} />;
  const rows: [string, ReactNode][] = [
    [
      t("log.event"),
      <>
        {names.title(event)}
        {kind && filter("kind", kind)}
      </>,
    ],
  ];
  if (deviceId)
    rows.push([
      names.type(deviceId),
      <>
        <button type="button" className="lk" onClick={open(deviceId, "gen")}>
          {names.object(deviceId)}
        </button>
        {filter("deviceId", deviceId)}
      </>,
    ]);
  // Узел, который выполнил действие; событие о самом сервере его уже назвало. Сервер камеры — отдельно, если это другой
  if (fields.node && fields.node.id !== deviceId) rows.push([t("log.server"), fields.node.name]);
  if (typeof server === "string" && camera === deviceId && server !== fields.node?.id)
    rows.push([t(fields.node ? "log.cameraServer" : "log.server"), serverNames.object(server)]);
  if (text("ruleId")) rows.push([t("log.rule"), <RuleLink id={text("ruleId")} />]);
  rows.push(
    [
      t("log.recorded"),
      event.at === (event.occurredAt ?? event.at) ? t("log.sameTime") : time.full(Date.parse(event.at)),
    ],
    [
      t("log.who"),
      <>
        {names.isSystem(actor) ? (
          names.actor(actor)
        ) : (
          <button type="button" className="lk" onClick={() => void openUser(actor)}>
            {actor}
          </button>
        )}
        {filter("actor", actor)}
      </>,
    ],
  );
  const add = (label: string, value: string) => {
    if (value) rows.push([label, value]);
  };
  add(t("log.address"), fields.ip ?? "");
  add(t("log.role"), text("role"));
  add(t("log.storage"), text("storage"));
  add(t("log.detector"), detector === "motion" || detector === "line" ? t(`log.detector.${detector}`) : detector);
  add(t("log.direction"), text("direction"));
  add(t("log.verdict"), text("verdict"));
  if (typeof fields["lostMin"] === "number") add(t("log.lost"), t("log.minutes", { n: fields["lostMin"] }));
  add(t("log.source"), event.source ?? "");
  return (
    <>
      <div className="pj-det-t">
        <span className={`pj-tag pj-c-${level}`}>{names.level(level)}</span> {t("log.happened", { t: time.full(at) })}
      </div>
      <p className="pj-det-x">{event.text}</p>
      {changes.map((c, i) => (
        <div className="pj-diff" key={i}>
          <div className="pj-diff-p">{c.field}</div>
          <div>
            <span className="pj-mu">{t("log.before")}</span>
            <s>{c.before}</s>
          </div>
          <div>
            <span className="pj-mu">{t("log.after")}</span>
            <b>{c.after}</b>
          </div>
        </div>
      ))}
      <dl className="pj-kv">
        {rows.map(([label, value], i) => (
          <Pair key={i} label={label} value={value} />
        ))}
      </dl>
      <div className="pj-acts">
        {camera && names.isCamera(camera) && (
          <Button small primary onClick={open(camera, can("startUnitLive") ? "view" : "rec")}>
            {t("log.video", { t: time.minutes(at) })}
          </Button>
        )}
        {can("startUnitLive") &&
          linked.map((uid, i) => (
            <Button key={uid} small primary={i === 0} onClick={openAt(uid)}>
              {t(i === 0 ? "acs.log.videoMain" : "acs.log.video", { name: linkedNames.get(uid) ?? uid })}
            </Button>
          ))}
        {search && kind && (
          <Button
            small
            title={t(deviceId ? "log.similarObject" : "log.similarKind")}
            onClick={() => {
              refine(
                (c) => ({
                  ...START,
                  range: c.range,
                  span: c.span,
                  service: level === "service",
                  only: { ...START.only, kind: [kind], deviceId: deviceId ? [deviceId] : [] },
                }),
                { typed: "", text: "" },
              );
            }}
          >
            {t("log.similar")}
          </Button>
        )}
      </div>
      {search && <Near event={event} />}
    </>
  );
}

const acsCameras = (x: unknown): string[] =>
  Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : [];

async function userOf(login: string, limit: number) {
  const found = await allPages((page) => listAccessUsers({ q: login, limit, ...page }));
  return found.find((u) => u.login === login);
}

function Pair({ label, value }: { label: string; value: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </>
  );
}

function Filter({ field, value }: { field: Field; value: string }) {
  const t = useT();
  return (
    <span className="pj-fx">
      {(["only", "not"] as const).map((how) => (
        <button
          key={how}
          type="button"
          title={t(`log.filter.${how}`)}
          aria-label={t(`log.filter.${how}`)}
          onClick={() => {
            refine((c) => withValue(c, field, value, how));
          }}
        >
          {how === "only" ? "=" : "≠"}
        </button>
      ))}
    </span>
  );
}

function RuleLink({ id }: { id: string }) {
  const t = useT();
  const { can } = useSystem();
  const go = useNav((s) => s.go);
  const { data } = useQuery({ queryKey: ["journal", "rule", id], enabled: can("getRule"), queryFn: () => getRule(id) });
  const list = useMemo(() => data && [data], [data]);
  const [rule] = useWithNames(list, data?.start === "work") ?? [];
  return (
    <button
      type="button"
      className="lk"
      onClick={() => {
        go(pagePlace({ type: "rule", id }), { link: true });
      }}
    >
      {rule?.name ?? t("log.rule")}
    </button>
  );
}
