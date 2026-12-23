import { useEffect, useRef, useState } from "react";
import { useIntl } from "react-intl";
import { createAction } from "../../../core/api/action";
import { runUnitAction } from "../../../core/api/gen/contract";
import type { Operation, Unit, UnitActionRequest, UnitActionResult } from "../../../core/api/gen/contract.schemas";
import { useDomains } from "../../../core/domain/domain";
import { useT } from "../../../core/i18n/I18n";
import { denialOf } from "../../../core/kinds/rights";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useDenialText } from "../../../core/kinds/useDenialText";
import { nav } from "../../../core/nav/nav";
import {
  bindAction,
  cloudName,
  cloudOf,
  hostOf,
  shortHost,
  unbindAction,
  webLink,
  defaultUrl,
  type Cloud,
} from "../../../form/cloud/model";
import { asFields } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { isOffline, useShownDomains } from "../useSettings";
import { Where } from "../Where";
import { ConnectWindow } from "./ConnectWindow";
import { DisconnectQuestion } from "./DisconnectQuestion";
import { usePutDomain } from "./usePutDomain";
import { useRefusal } from "./useRefusal";
import "./cloud.css";

const FLASH_MS = 2200;
const STATES = ["connected", "connectionLost", "disconnected", "connecting", "disconnecting"] as const;
const DOTS = {
  connected: "st-run",
  connectionLost: "st-license",
  disconnected: "st-off",
  connecting: "st-license",
  disconnecting: "st-license",
} as const;
const ERRORS = ["tokenRejected", "unreachable", "configError"] as const;
const known = <T extends string>(list: readonly T[], value: string | undefined) => list.find((x) => x === value);

/** Подключение доменов к облаку. Команды идут сразу, не через план: ни черновика, ни подвала у страницы нет. */
export function CloudPage() {
  const t = useT();
  const { kinds } = useSystem();
  const name = cloudName(kinds) ?? t("opt.page.cloud");
  const shown = useShownDomains();
  const all = useDomains().data;
  const put = usePutDomain();
  const refusal = useRefusal();
  const [connect, setConnect] = useState<Unit | null>(null);
  const [ask, setAsk] = useState<Unit | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  /** Кого отключают: об итоге скажем, когда сервер отключит */
  const leaving = useRef(new Set<string>());
  // Пришли по ссылке — моргнуть: куда смотреть
  const [flash, setFlash] = useState(() => nav.getState().linked === nav.getState().place);
  useEffect(() => {
    const timer = setTimeout(() => setFlash(false), FLASH_MS);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    for (const d of all ?? []) {
      const state = cloudOf(d)?.state;
      // Отключается — ждём дальше; любое другое состояние значит, что отключение уже кончилось
      if (state === "disconnecting" || !leaving.current.delete(d.uid)) continue;
      if (state === "disconnected") toast(t("cloud.done.disconnected", { domain: d.name, cloud: name }));
    }
  }, [all, t, name]);

  const unbind = async (domain: Unit, done: boolean) => {
    const { uid } = domain;
    setBusy((was) => new Set(was).add(uid));
    const call = createAction<UnitActionRequest, UnitActionResult | Operation>((body) =>
      runUnitAction(uid, "cloud.unbind", body),
    );
    try {
      const state = cloudOf((await put(uid, await call({}))) ?? undefined)?.state;
      // Домен уже отключили в другой консоли: список не изменится, поэтому говорим сразу
      if (done && state === "disconnected") toast(t("cloud.done.disconnected", { domain: domain.name, cloud: name }));
      else if (done) leaving.current.add(uid);
    } catch (e) {
      refusal.say(done ? "cloud.failed.unbind" : "cloud.failed.cancel", domain, e);
    } finally {
      setBusy((was) => new Set([...was].filter((x) => x !== uid)));
    }
  };

  const connecting = all?.find((d) => d.uid === connect?.uid);
  const asked = all?.find((d) => d.uid === ask?.uid);
  // Домен удалили, пока окно или вопрос открыты: они закрываются, и причину надо назвать
  const gone = all && !connecting && !asked ? (connect ?? ask)?.name : undefined;
  useEffect(() => {
    if (gone !== undefined) toast(t("cloud.gone", { domain: gone }));
  }, [gone, t]);
  return (
    <div className="sc op-page cld-page">
      <Where each={(n) => t("cloud.where", { n, cloud: name })} />
      <p className="sub">{t("cloud.sub", { cloud: name })}</p>
      <section className={flash ? "card set-flash" : "card"} aria-label={t("cloud.domains")}>
        <div className="ch">{t("cloud.domains")}</div>
        <div className="cb">
          {shown.map((d) => (
            <DomainRow
              key={d.uid}
              domain={d}
              busy={busy.has(d.uid)}
              onConnect={() => setConnect(d)}
              onDisconnect={() => setAsk(d)}
              onCancel={() => void unbind(d, false)}
            />
          ))}
        </div>
      </section>
      {connecting && <ConnectWindow key={connecting.uid} domain={connecting} onClose={() => setConnect(null)} />}
      {asked && (
        <DisconnectQuestion domain={asked} onClose={() => setAsk(null)} onConfirm={() => void unbind(asked, true)} />
      )}
    </div>
  );
}

interface RowProps {
  domain: Unit;
  busy: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onCancel: () => void;
}
function DomainRow({ domain, busy, onConnect, onDisconnect, onCancel }: RowProps) {
  const t = useT();
  const intl = useIntl();
  const denialText = useDenialText();
  const fieldText = useFieldText();
  const { can, kinds } = useSystem();
  const name = cloudName(kinds) ?? t("opt.page.cloud");
  const cloud = cloudOf(domain);
  const offline = isOffline(domain);
  const state = known(STATES, cloud?.state);
  const stateText = !cloud
    ? t("cloud.state.none")
    : state
      ? t(`cloud.state.${state}`, { cloud: name })
      : t("cloud.state.unknown");
  const address = cloud?.cloudUrl ?? defaultUrl(kinds);
  const code = state === "disconnected" && cloud?.errorCode;
  const denial =
    denialOf(domain, state === "disconnected" ? "action:cloud.bind" : "action:cloud.unbind") ??
    denialOf(domain, "edit");
  const why = offline ? t("cloud.offline.why") : denial ? denialText(denial) : undefined;
  const button = (label: string, onClick: () => void, wait = false) => (
    <Button small busy={busy || wait} disabled={why !== undefined} title={why} onClick={onClick}>
      {label}
    </Button>
  );
  const commands = can("runUnitAction") && bindAction(kinds);
  const action =
    commands && state
      ? state === "disconnected"
        ? button(t("cloud.connect"), onConnect)
        : !unbindAction(kinds)
          ? null
          : state === "connecting"
            ? button(t("cloud.cancelConnect"), onCancel)
            : button(t("cloud.disconnect"), onDisconnect, state === "disconnecting")
      : null;
  // Не подключён и отказа не было — время ни о чём не говорит
  const since =
    cloud?.since && (state !== "disconnected" || code)
      ? t(code ? "cloud.tried" : "cloud.since", {
          time: `${intl.formatDate(cloud.since, { day: "2-digit", month: "2-digit", year: "numeric" })} ${intl.formatTime(
            cloud.since,
            { hour: "2-digit", minute: "2-digit" },
          )}`,
        })
      : null;
  return (
    <div className="cld-row" role="group" aria-label={domain.name}>
      <div className="cld-main">
        <div className="cld-head">
          <b>{domain.name}</b>
          <span className="cld-state">
            <span
              className={`st-dot ${offline || !state ? "st-off" : code ? "st-nosignal" : DOTS[state]}`}
              aria-hidden="true"
            />
            {offline ? t("cloud.offline") : stateText}
          </span>
        </div>
        {offline && <p className="sub">{cloud ? t("cloud.lastKnown", { state: stateText }) : stateText}</p>}
        {cloud && (state !== "disconnected" || since) && (
          <p className="sub cld-details">
            {state !== "disconnected" && <Details cloud={cloud} address={address} fieldText={fieldText} />}
            {since && <span>{since}</span>}
          </p>
        )}
        {state === "connectionLost" && <p className="sub cld-note">{t("cloud.lost.note")}</p>}
        {code && (
          <p className="cld-note cld-bad">
            {t(`cloud.error.${known(ERRORS, code) ?? "other"}`, { cloud: name, host: shortHost(hostOf(address)) })}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

/** Адрес облака и прокси подключённого домена. */
function Details({
  cloud,
  address,
  fieldText,
}: {
  cloud: Cloud;
  address: string;
  fieldText: ReturnType<typeof useFieldText>;
}) {
  const t = useT();
  const { kinds } = useSystem();
  const link = webLink(address);
  const typeSchema = asFields(bindAction(kinds)?.params).properties?.["proxy"]?.properties?.["type"] ?? {};
  const proxy = cloud.proxy;
  const values = proxy && {
    type: fieldText.value(typeSchema, proxy.type),
    address: proxy.address ?? "",
    user: proxy.user ?? "",
  };
  return (
    <>
      {link ? (
        <a className="lk cld-link" href={link.href} title={link.host} target="_blank" rel="noopener noreferrer">
          {shortHost(link.host)} <Icon name="external-link" size={12} />
        </a>
      ) : (
        <span>{address}</span>
      )}
      <span>
        {!values || proxy.type === "none"
          ? t("cloud.proxy.off")
          : t(values.user ? "cloud.proxy.lineUser" : "cloud.proxy.line", values)}
      </span>
    </>
  );
}
