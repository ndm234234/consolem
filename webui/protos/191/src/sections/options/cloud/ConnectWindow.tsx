import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createAction } from "../../../core/api/action";
import { runUnitAction } from "../../../core/api/gen/contract";
import type { Operation, Unit, UnitActionRequest, UnitActionResult } from "../../../core/api/gen/contract.schemas";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import {
  bindAction,
  cloudName,
  cloudOf,
  defaultUrl,
  hostOf,
  outcomeOf,
  proxyParams,
  sameProxy,
  shortHost,
  textProblem,
  webLink,
  type Cloud,
  type TextSchema,
} from "../../../form/cloud/model";
import { PasswordInput } from "../../../form/PasswordInput";
import { asFields } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { isOffline } from "../useSettings";
import { usePutDomain } from "./usePutDomain";
import { useRefusal } from "./useRefusal";

type Place = "url" | "token" | "address" | "user" | "password" | "form";
const PLACES: Record<string, Place> = {
  "/params/token": "token",
  "/params/cloudUrl": "url",
  "/params/proxy/address": "address",
  "/params/proxy/user": "user",
  "/params/proxy/password": "password",
};

/** У поля пароля нет ref: берём его по подписи. */
function useControl() {
  const label = useRef<HTMLLabelElement>(null);
  const control = useMemo(
    () => ({
      get current() {
        return label.current?.control ?? null;
      },
    }),
    [],
  );
  return [label, control] as const;
}

/**
 * «Подключить домен»: адрес облака, токен и прокси. Токен и пароль прокси — секреты: они живут только здесь, пока окно
 * открыто. Команда идёт сразу, не через план, а итог окно берёт из состояния домена.
 */
export function ConnectWindow({ domain, onClose }: { domain: Unit; onClose: () => void }) {
  const t = useT();
  const refusals = useRefusal();
  const fieldText = useFieldText();
  const put = usePutDomain();
  const { kinds } = useSystem();
  const name = cloudName(kinds) ?? t("opt.page.cloud");
  const cloud = cloudOf(domain);
  const params = asFields(bindAction(kinds)?.params).properties ?? {};
  const proxySchema = params["proxy"]?.properties ?? {};
  const typeSchema = proxySchema["type"] ?? {};

  const [url, setUrl] = useState(() => cloud?.cloudUrl ?? defaultUrl(kinds));
  const [token, setToken] = useState("");
  const [type, setType] = useState(() => cloud?.proxy?.type ?? "none");
  const [address, setAddress] = useState(() => cloud?.proxy?.address ?? "");
  const [user, setUser] = useState(() => cloud?.proxy?.user ?? "");
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  /** Поля, из которых уже ушли, и «Подключить»: тогда показываем, что в них не так */
  const [left, setLeft] = useState<ReadonlySet<Place>>(new Set());
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  /** Каким было состояние до команды; null — итога не ждём */
  const [awaited, setAwaited] = useState<{ before: Cloud | undefined } | null>(null);
  const [refusal, setRefusal] = useState<{ at: Place; text: string } | null>(null);
  const [call] = useState(() =>
    createAction<UnitActionRequest, UnitActionResult | Operation>((body) =>
      runUnitAction(domain.uid, "cloud.bind", body),
    ),
  );

  const urlInput = useRef<HTMLInputElement>(null);
  const addressInput = useRef<HTMLInputElement>(null);
  const userInput = useRef<HTMLInputElement>(null);
  const connectButton = useRef<HTMLButtonElement>(null);
  const [tokenLabel, tokenInput] = useControl();
  const [passwordLabel, passwordInput] = useControl();
  const focusAt = useCallback(
    (at: Place) => {
      const places = {
        url: urlInput,
        token: tokenInput,
        address: addressInput,
        user: userInput,
        password: passwordInput,
        form: connectButton,
      };
      places[at].current?.focus();
    },
    [tokenInput, passwordInput],
  );
  const ids = useId();
  /** Окно ещё открыто: ответ команды может прийти и после закрытия */
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const outcome = awaited && outcomeOf(cloud, awaited.before);
  const locked = sending || (awaited !== null && outcome === null);
  const code = outcome === "failed" ? cloud?.errorCode : undefined;

  useEffect(() => {
    if (outcome !== "done") return;
    toast(t("cloud.done.connected", { domain: domain.name, cloud: name }));
    onClose();
  }, [outcome, t, domain.name, name, onClose]);
  // Отказ о поле — фокус в поле; отказ обо всём — фокус так и стоит на «Подключить» (send)
  useEffect(() => {
    if (code === "tokenRejected") focusAt("token");
    if (code === "unreachable") focusAt("url");
  }, [code, awaited, focusAt]);
  useEffect(() => {
    if (refusal) focusAt(refusal.at);
  }, [refusal, focusAt]);

  const urlSchema: TextSchema | undefined = params["cloudUrl"];
  const urlProblem = textProblem(url.trim(), urlSchema);
  const proxied = type !== "none";
  const addressProblem = proxied ? textProblem(address.trim(), proxySchema["address"]) : null;
  // Имя пользователя прокси не обязательно
  const userProblem = proxied && user.trim() ? textProblem(user.trim(), proxySchema["user"]) : null;
  const passwordProblem = proxied && password ? textProblem(password, proxySchema["password"]) : null;
  const tokenProblem = textProblem(token.trim(), params["token"]);
  const form = { type, address, user, password, touched };
  const saved = cloud?.proxy;
  const kept = !touched && !!saved?.hasPassword && sameProxy(saved, form);
  const reenter = proxied && !!saved?.hasPassword && !sameProxy(saved, form);
  const link = urlProblem ? null : webLink(url.trim());
  const host = shortHost(hostOf(url.trim()));

  // Правка снимает отказ: он был о прежних значениях
  const edit = (set: (v: string) => void) => (v: string) => {
    set(v);
    setRefusal(null);
    if (!locked) setAwaited(null);
  };
  const leave = (at: Place) => () => setLeft((was) => new Set(was).add(at));
  const shows = (at: Place) => tried || left.has(at);

  const refusedText = (at: Place, e: unknown) => {
    if (at === "token") return t("cloud.win.tokenBad");
    if (at === "url") return t("cloud.win.urlBad");
    if (at === "address") return t("cloud.win.proxyBad");
    if (at === "user") return t("cloud.win.proxyUserBad");
    if (at === "password") return t("cloud.win.reenter");
    return refusals.known(e) ?? refusals.failed("cloud.failed.bind", domain, e);
  };
  const send = async () => {
    if (locked || tokenProblem === "empty") return;
    setTried(true);
    const wrong = (
      [
        ["url", urlProblem],
        ["token", tokenProblem],
        ["address", addressProblem],
        ["user", userProblem],
        ["password", passwordProblem],
      ] as const
    ).find(([, problem]) => problem);
    // Поля на время ожидания закрыты, и фокус в них пропал бы. Кнопка ждёт вместе с окном: Enter повторит команду
    focusAt(wrong ? wrong[0] : "form");
    if (wrong) return;
    setSending(true);
    setRefusal(null);
    setAwaited(null);
    try {
      const answer = await call({
        params: { token: token.trim(), cloudUrl: url.trim(), proxy: proxyParams(form, saved) },
      });
      await put(domain.uid, answer);
      setAwaited({ before: cloud });
    } catch (e) {
      if (!open.current) {
        refusals.say("cloud.failed.bind", domain, e);
        return;
      }
      const problem = e instanceof ApiError ? e.problem : null;
      const field = problem?.errors?.[0]?.field ?? problem?.field ?? "";
      const at = PLACES[field] ?? "form";
      setRefusal({ at, text: refusedText(at, e) });
    } finally {
      setSending(false);
    }
  };

  const refused = (at: Place) => (refusal?.at === at ? refusal.text : null);
  const urlError =
    refused("url") ??
    (code === "unreachable" ? t("cloud.win.unreachable", { host }) : null) ??
    (shows("url") && urlProblem
      ? urlProblem === "long"
        ? t("cloud.win.long", { n: urlSchema?.maxLength ?? 0 })
        : t(urlProblem === "empty" ? "cloud.win.urlEmpty" : "cloud.win.urlBad")
      : null);
  const tokenError =
    refused("token") ??
    (code === "tokenRejected" ? t("cloud.win.tokenRejected", { cloud: name, host }) : null) ??
    (tried && tokenProblem === "long" ? t("cloud.win.long", { n: params["token"]?.maxLength ?? 0 }) : null);
  const addressError =
    refused("address") ??
    (shows("address") && addressProblem
      ? addressProblem === "long"
        ? t("cloud.win.long", { n: proxySchema["address"]?.maxLength ?? 0 })
        : t(addressProblem === "empty" ? "cloud.win.proxyEmpty" : "cloud.win.proxyBad")
      : null);
  const userError =
    refused("user") ??
    (shows("user") && userProblem
      ? userProblem === "long"
        ? t("cloud.win.long", { n: proxySchema["user"]?.maxLength ?? 0 })
        : t("cloud.win.proxyUserBad")
      : null);
  const passwordError =
    refused("password") ??
    (tried && passwordProblem === "long" ? t("cloud.win.long", { n: proxySchema["password"]?.maxLength ?? 0 }) : null);
  const formError =
    refused("form") ??
    (outcome === "cancelled"
      ? t("cloud.win.cancelled")
      : code === "configError"
        ? t("cloud.win.configError")
        : code && code !== "tokenRejected" && code !== "unreachable"
          ? t("cloud.win.other")
          : null);
  const off = proxied ? undefined : "cld-off";

  return (
    <Dialog
      firm
      className="cld-box"
      title={t("cloud.win.title", { domain: domain.name, cloud: name })}
      focus={tokenInput}
      onClose={onClose}
      onEnter={() => void send()}
      foot={
        <>
          <Button onClick={onClose}>{t(locked ? "common.close" : "common.cancel")}</Button>
          <Button
            ref={connectButton}
            primary
            busy={locked}
            disabled={!locked && !token.trim()}
            title={!locked && !token.trim() ? t("cloud.win.needToken") : undefined}
            onClick={() => void send()}
          >
            {t("cloud.win.connect")}
          </Button>
        </>
      }
    >
      <div className="g cld-form">
        <div className="sf-wide">
          <label htmlFor={`${ids}url`}>{t("cloud.win.url")}</label>
          <input
            ref={urlInput}
            id={`${ids}url`}
            type="text"
            autoComplete="off"
            spellCheck={false}
            className={urlError ? "bad" : undefined}
            aria-invalid={!!urlError}
            aria-describedby={`${ids}urlError`}
            value={url}
            disabled={locked}
            onChange={(e) => edit(setUrl)(e.target.value)}
            onBlur={leave("url")}
          />
          <div className="fld-err cld-err" id={`${ids}urlError`} role="alert">
            {urlError}
          </div>
        </div>
        <div className="sf-wide">
          <label ref={tokenLabel} htmlFor={`${ids}token`}>
            {t("cloud.win.token")}
          </label>
          <PasswordInput
            id={`${ids}token`}
            placeholder=""
            value={token}
            disabled={locked}
            invalid={!!tokenError}
            describedBy={`${ids}tokenHint ${ids}tokenError`}
            onChange={edit(setToken)}
          />
          <div className="cld-hint sub" id={`${ids}tokenHint`}>
            {link ? t("cloud.win.tokenHint", { host }) : t("cloud.win.tokenHintPlain")}{" "}
            {link && (
              <a className="lk cld-link" href={link.href} title={link.host} target="_blank" rel="noopener noreferrer">
                {t("cloud.win.open", { host })} <Icon name="external-link" size={12} />
              </a>
            )}
          </div>
          <div className="fld-err cld-err" id={`${ids}tokenError`} role="alert">
            {tokenError}
          </div>
        </div>
        <div>
          <label htmlFor={`${ids}type`}>{t("cloud.win.proxy")}</label>
          <select id={`${ids}type`} value={type} disabled={locked} onChange={(e) => edit(setType)(e.target.value)}>
            {(typeSchema.enum ?? [type]).map((v) => (
              <option key={v} value={v}>
                {fieldText.value(typeSchema, v)}
              </option>
            ))}
          </select>
        </div>
        {/* Место под поля прокси занято и без прокси: окно не меняет размер */}
        <div className={off}>
          <label htmlFor={`${ids}address`}>{t("cloud.win.proxyAddress")}</label>
          <input
            ref={addressInput}
            id={`${ids}address`}
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder={t("cloud.win.proxyExample")}
            className={addressError ? "bad" : undefined}
            aria-invalid={!!addressError}
            aria-describedby={`${ids}addressError`}
            value={address}
            disabled={locked}
            onChange={(e) => edit(setAddress)(e.target.value)}
            onBlur={leave("address")}
          />
          <div className="fld-err cld-err" id={`${ids}addressError`} role="alert">
            {addressError}
          </div>
        </div>
        <div className={off}>
          <label htmlFor={`${ids}user`}>{t("cloud.win.proxyUser")}</label>
          <input
            ref={userInput}
            id={`${ids}user`}
            type="text"
            autoComplete="off"
            spellCheck={false}
            className={userError ? "bad" : undefined}
            aria-invalid={!!userError}
            aria-describedby={`${ids}userError`}
            value={user}
            disabled={locked}
            onChange={(e) => edit(setUser)(e.target.value)}
            onBlur={leave("user")}
          />
          <div className="fld-err cld-err" id={`${ids}userError`} role="alert">
            {userError}
          </div>
        </div>
        <div className={off}>
          <label ref={passwordLabel} htmlFor={`${ids}password`}>
            {t("cloud.win.proxyPassword")}
          </label>
          <PasswordInput
            id={`${ids}password`}
            placeholder={kept ? "****" : ""}
            value={password}
            disabled={locked}
            invalid={!!passwordError}
            describedBy={`${ids}passwordHint`}
            onChange={(v) => {
              setTouched(true);
              edit(setPassword)(v);
            }}
          />
          <div className={passwordError ? "fld-err cld-err" : "cld-err sub"} id={`${ids}passwordHint`} role="status">
            {passwordError ?? (reenter ? t("cloud.win.reenter") : null)}
          </div>
        </div>
      </div>
      <div className="cld-status">
        {locked ? (
          <span role="status">
            {sending
              ? t("cloud.win.sending")
              : t(isOffline(domain) ? "cloud.win.waitingOffline" : "cloud.win.waiting", { cloud: name })}
          </span>
        ) : (
          formError && (
            <span className="cld-bad" role="alert">
              {formError}
            </span>
          )
        )}
      </div>
    </Dialog>
  );
}
