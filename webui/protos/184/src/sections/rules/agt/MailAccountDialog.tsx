import { useEffect, useId, useRef, useState } from "react";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { exchangeMailOAuthCode, pollMailOAuth, startMailOAuth } from "./api";
import type { MailAccount, MailAccountInput, MailAuthMode, MailOAuthProvider, MailProvider } from "./types";

interface Props {
  editing: MailAccount | null;
  onClose: () => void;
  onSubmit: (input: MailAccountInput, isNew: boolean) => Promise<void>;
  onDeviceSaved?: () => void;
}

interface ProviderPreset {
  imapHost: string;
  authMode: MailAuthMode;
}

const PROVIDER_PRESETS: Readonly<Record<MailProvider, ProviderPreset>> = {
  microsoft: { imapHost: "graph.microsoft.com", authMode: "xoauth2" },
  gmail: { imapHost: "gmail.googleapis.com", authMode: "xoauth2" },
  yandex: { imapHost: "imap.yandex.ru:993", authMode: "login" },
  imap: { imapHost: "", authMode: "login" },
};

const KNOWN_PRESET_HOSTS = new Set<string>([
  "graph.microsoft.com",
  "outlook.office365.com:993",
  "gmail.googleapis.com",
  "imap.gmail.com:993",
  "imap.yandex.ru:993",
]);

function defaultHostFor(provider: MailProvider, authMode: MailAuthMode): string {
  if (provider === "microsoft") return authMode === "xoauth2" ? "graph.microsoft.com" : "outlook.office365.com:993";
  if (provider === "gmail") return authMode === "xoauth2" ? "gmail.googleapis.com" : "imap.gmail.com:993";
  if (provider === "yandex") return "imap.yandex.ru:993";
  return "";
}

function defaultGmailRedirectUri(): { uri: string; manualLoopback: boolean } {
  const loc = typeof globalThis.location !== "undefined" ? globalThis.location : undefined;
  if (loc?.origin) {
    const { protocol, hostname, origin } = loc;
    if (
      protocol === "https:" ||
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "[::1]" ||
      hostname === "::1"
    ) {
      return {
        uri: `${origin}/operator/v1/agt/mail-accounts/oauth/callback`,
        manualLoopback: false,
      };
    }
    return { uri: "http://localhost", manualLoopback: true };
  }
  return { uri: "http://localhost", manualLoopback: true };
}

type ActiveOAuthFlow =
  | {
      flow: "device_code";
      provider: MailOAuthProvider;
      device_code: string;
      user_code: string;
      verification_uri: string;
      message: string;
      interval: number;
      client_id: string;
      tenant: string;
      account_id: string;
    }
  | {
      flow: "auth_code";
      provider: MailOAuthProvider;
      state: string;
      auth_url: string;
      redirect_uri: string;
      interval: number;
      client_id: string;
      client_secret: string;
      account_id: string;
    };

type OAuthStatus = "idle" | "starting" | "pending" | "authorized_saved" | "authorized_unsaved" | "error";

function formatError(e: unknown): string {
  if (e instanceof ApiError) {
    const msg = typeof e.problem?.message === "string" ? e.problem.message.trim() : "";
    if (msg) return msg;
    if (e.problem?.code) return `${e.status} ${e.problem.code}`;
  }
  return e instanceof Error ? e.message : String(e);
}

export function MailAccountDialog({ editing, onClose, onSubmit, onDeviceSaved }: Props) {
  const t = useT();
  const id = useId();
  const isNew = editing === null;

  const initialProvider: MailProvider = editing?.provider ?? "microsoft";
  const initialPreset = PROVIDER_PRESETS[initialProvider];

  const [name, setName] = useState(editing?.name ?? "");
  const [provider, setProvider] = useState<MailProvider>(initialProvider);
  const [imapHost, setImapHost] = useState(editing?.imap_host ?? initialPreset.imapHost);
  const [login, setLogin] = useState(editing?.login ?? "");
  const [defaultFolder, setDefaultFolder] = useState(editing?.default_folder ?? "INBOX");
  const [authMode, setAuthMode] = useState<MailAuthMode>(editing?.auth_mode ?? initialPreset.authMode);
  const [enabled, setEnabled] = useState(editing?.enabled ?? true);

  const [hostCustom, setHostCustom] = useState(
    editing !== null && editing.imap_host.trim() !== "" && !KNOWN_PRESET_HOSTS.has(editing.imap_host.trim()),
  );
  const [authCustom, setAuthCustom] = useState(editing !== null && editing.auth_mode !== initialPreset.authMode);

  const [password, setPassword] = useState("");
  const [clearPassword, setClearPassword] = useState(false);

  const [oauthTenant, setOauthTenant] = useState(editing?.oauth_tenant || "common");
  const [oauthClientId, setOauthClientId] = useState(editing?.oauth_client_id ?? "");
  const [oauthClientSecret, setOauthClientSecret] = useState("");
  const [clearClientSecret, setClearClientSecret] = useState(false);
  const [oauthRefreshToken, setOauthRefreshToken] = useState("");
  const [clearRefreshToken, setClearRefreshToken] = useState(false);

  const [oauthFlow, setOauthFlow] = useState<ActiveOAuthFlow | null>(null);
  const [oauthStatus, setOauthStatus] = useState<OAuthStatus>("idle");
  const [oauthError, setOauthError] = useState("");
  const [oauthReconnecting, setOauthReconnecting] = useState(false);
  const [oauthSavedToken, setOauthSavedToken] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedRedirect, setCopiedRedirect] = useState(false);

  const [manualCode, setManualCode] = useState("");
  const [exchanging, setExchanging] = useState(false);
  const [exchangeError, setExchangeError] = useState("");

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const onDeviceSavedRef = useRef(onDeviceSaved);
  useEffect(() => {
    onDeviceSavedRef.current = onDeviceSaved;
  }, [onDeviceSaved]);

  const defaultRedirect = defaultGmailRedirectUri();
  const [gmailRedirectUri, setGmailRedirectUri] = useState(defaultRedirect.uri);
  const originCallbackUri =
    typeof globalThis.location !== "undefined" && globalThis.location.origin
      ? `${globalThis.location.origin}/operator/v1/agt/mail-accounts/oauth/callback`
      : "";
  const trimmedGmailRedirectUri = gmailRedirectUri.trim();
  const showLoopbackHint =
    defaultRedirect.manualLoopback ||
    trimmedGmailRedirectUri === "http://localhost" ||
    (originCallbackUri !== "" && trimmedGmailRedirectUri !== originCallbackUri);
  const supportsOAuthSignIn = authMode === "xoauth2" && (provider === "microsoft" || provider === "gmail");
  const apiModeBadge =
    authMode === "xoauth2" && provider === "microsoft"
      ? t("agt.mail.apiMode.microsoft")
      : authMode === "xoauth2" && provider === "gmail"
        ? t("agt.mail.apiMode.gmail")
        : null;

  useEffect(() => {
    if (!oauthFlow) return;
    const MAX_CONSECUTIVE_NET_ERRORS = 5;
    let cancelled = false;
    let consecutiveNetErrors = 0;
    let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
    const delayMs = Math.max(2, oauthFlow.interval) * 1000;

    const tick = async () => {
      try {
        const res =
          oauthFlow.flow === "device_code"
            ? await pollMailOAuth({
                provider: oauthFlow.provider,
                client_id: oauthFlow.client_id,
                tenant: oauthFlow.tenant,
                device_code: oauthFlow.device_code,
                account_id: oauthFlow.account_id,
              })
            : await pollMailOAuth({
                provider: oauthFlow.provider,
                client_id: oauthFlow.client_id,
                state: oauthFlow.state,
                account_id: oauthFlow.account_id,
              });
        if (cancelled) return;
        consecutiveNetErrors = 0;
        setOauthReconnecting(false);
        if (res.status === "pending") {
          timer = globalThis.setTimeout(() => {
            void tick();
          }, delayMs);
          return;
        }
        setOauthFlow(null);
        setManualCode("");
        setExchangeError("");
        if (res.status === "authorized") {
          setClearRefreshToken(false);
          if (res.saved) {
            setOauthSavedToken(true);
            setOauthStatus("authorized_saved");
            onDeviceSavedRef.current?.();
          } else {
            if (res.refresh_token) setOauthRefreshToken(res.refresh_token);
            setOauthStatus("authorized_unsaved");
          }
          return;
        }
        setOauthStatus("error");
        if (res.status === "expired") setOauthError(t("agt.mail.oauthExpired"));
        else if (res.status === "denied") setOauthError(t("agt.mail.oauthDenied"));
        else setOauthError(t("agt.mail.oauthError", { error: res.error || res.status }));
      } catch (e) {
        if (cancelled) return;
        const isNetError = e instanceof ApiError && e.status === 0;
        if (isNetError) {
          consecutiveNetErrors += 1;
          if (consecutiveNetErrors <= MAX_CONSECUTIVE_NET_ERRORS) {
            setOauthReconnecting(true);
            timer = globalThis.setTimeout(() => {
              void tick();
            }, delayMs);
            return;
          }
          setOauthReconnecting(false);
          setOauthFlow(null);
          setOauthStatus("error");
          setOauthError(t("agt.mail.oauthNetError"));
          return;
        }
        setOauthReconnecting(false);
        setOauthFlow(null);
        setOauthStatus("error");
        setOauthError(t("agt.mail.oauthError", { error: formatError(e) }));
      }
    };

    timer = globalThis.setTimeout(() => {
      void tick();
    }, delayMs);

    return () => {
      cancelled = true;
      if (timer !== undefined) globalThis.clearTimeout(timer);
    };
  }, [oauthFlow, t]);

  const resetOAuthState = () => {
    setOauthFlow(null);
    setOauthStatus("idle");
    setOauthError("");
    setOauthReconnecting(false);
    setManualCode("");
    setExchangeError("");
  };

  const handleProviderChange = (next: MailProvider) => {
    setProvider(next);
    resetOAuthState();
    const preset = PROVIDER_PRESETS[next];
    const nextAuth = authCustom ? authMode : preset.authMode;
    if (!authCustom) {
      setAuthMode(preset.authMode);
    }
    if (!hostCustom || !imapHost.trim() || KNOWN_PRESET_HOSTS.has(imapHost.trim())) {
      setImapHost(defaultHostFor(next, nextAuth));
      setHostCustom(false);
    }
    if (next === "microsoft" && !oauthTenant.trim()) {
      setOauthTenant("common");
    }
  };

  const handleAuthModeChange = (nextMode: MailAuthMode) => {
    setAuthMode(nextMode);
    setAuthCustom(true);
    if (nextMode !== "xoauth2") {
      resetOAuthState();
    }
    if (!hostCustom || !imapHost.trim() || KNOWN_PRESET_HOSTS.has(imapHost.trim())) {
      const nextHost = defaultHostFor(provider, nextMode);
      if (nextHost) {
        setImapHost(nextHost);
        setHostCustom(false);
      }
    }
  };

  const handleStartOAuth = async () => {
    if (provider !== "microsoft" && provider !== "gmail") return;
    setOauthError("");
    setOauthReconnecting(false);
    setExchangeError("");
    setManualCode("");
    const clientId = oauthClientId.trim();
    if (!clientId) {
      setOauthStatus("error");
      setOauthError(
        provider === "gmail" ? t("agt.mail.errClientIdRequiredGmail") : t("agt.mail.errClientIdRequiredMs"),
      );
      return;
    }
    setOauthStatus("starting");
    const tenant = oauthTenant.trim() || "common";
    const clientSecret = oauthClientSecret.trim();
    const redirectUri = gmailRedirectUri.trim() || defaultRedirect.uri;
    try {
      const res = await startMailOAuth({
        provider,
        client_id: clientId,
        ...(clientSecret ? { client_secret: clientSecret } : {}),
        ...(provider === "microsoft" ? { tenant } : { redirect_uri: redirectUri }),
        ...(editing?.id ? { account_id: editing.id } : {}),
      });
      setOauthStatus("pending");
      if (res.flow === "auth_code") {
        if (res.auth_url) {
          globalThis.open(res.auth_url, "_blank", "noopener");
        }
        setOauthFlow({
          flow: "auth_code",
          provider,
          state: res.state,
          auth_url: res.auth_url,
          redirect_uri: redirectUri || res.redirect_uri,
          interval: Math.max(2, res.interval || 3),
          client_id: clientId,
          client_secret: clientSecret,
          account_id: editing?.id ?? "",
        });
      } else {
        setOauthFlow({
          flow: "device_code",
          provider,
          device_code: res.device_code,
          user_code: res.user_code,
          verification_uri: res.verification_uri || "https://microsoft.com/devicelogin",
          message: res.message,
          interval: Math.max(2, res.interval || 5),
          client_id: clientId,
          tenant,
          account_id: editing?.id ?? "",
        });
      }
    } catch (e) {
      setOauthStatus("error");
      setOauthError(t("agt.mail.oauthError", { error: formatError(e) }));
    }
  };

  const handleExchangeCode = async () => {
    if (!oauthFlow || oauthFlow.flow !== "auth_code") return;
    const code = manualCode.trim();
    if (!code) return;
    setExchangeError("");
    setExchanging(true);
    try {
      const res = await exchangeMailOAuthCode({
        provider: "gmail",
        state: oauthFlow.state,
        code,
        client_id: oauthFlow.client_id,
        ...(oauthFlow.client_secret ? { client_secret: oauthFlow.client_secret } : {}),
        redirect_uri: oauthFlow.redirect_uri || gmailRedirectUri.trim(),
        ...(oauthFlow.account_id ? { account_id: oauthFlow.account_id } : {}),
      });
      if (res.status === "authorized") {
        setOauthFlow(null);
        setManualCode("");
        setClearRefreshToken(false);
        if (res.saved) {
          setOauthSavedToken(true);
          setOauthStatus("authorized_saved");
          onDeviceSavedRef.current?.();
        } else {
          if (res.refresh_token) setOauthRefreshToken(res.refresh_token);
          setOauthStatus("authorized_unsaved");
        }
      } else {
        setExchangeError(t("agt.mail.oauthError", { error: res.error || res.status }));
      }
    } catch (e) {
      setExchangeError(t("agt.mail.oauthError", { error: formatError(e) }));
    } finally {
      setExchanging(false);
    }
  };

  const handleCancelOAuth = () => {
    resetOAuthState();
  };

  const handleCopyCode = async (code: string) => {
    try {
      await globalThis.navigator.clipboard.writeText(code);
      setCopiedCode(true);
      globalThis.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleCopyRedirectUri = async () => {
    try {
      await globalThis.navigator.clipboard.writeText(gmailRedirectUri.trim());
      setCopiedRedirect(true);
      globalThis.setTimeout(() => setCopiedRedirect(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const submit = async () => {
    if (!name.trim()) {
      setError(t("agt.mail.errName"));
      return;
    }
    const effectiveHost = imapHost.trim() || (supportsOAuthSignIn ? defaultHostFor(provider, authMode) : "");
    if (!effectiveHost) {
      setError(t("agt.mail.errImapHost"));
      return;
    }
    if (!login.trim()) {
      setError(t("agt.mail.errLogin"));
      return;
    }

    setError("");
    setBusy(true);
    try {
      const payload: MailAccountInput = {
        ...(editing ? { id: editing.id } : {}),
        name: name.trim(),
        provider,
        imap_host: effectiveHost,
        login: login.trim(),
        auth_mode: authMode,
        default_folder: defaultFolder.trim() || "INBOX",
        oauth_tenant: authMode === "xoauth2" && provider === "microsoft" ? oauthTenant.trim() || "common" : "",
        oauth_client_id: authMode === "xoauth2" ? oauthClientId.trim() : "",
        ...(authMode === "login" && password.trim() ? { password_secret: password.trim() } : {}),
        ...(authMode === "login" && clearPassword && !password.trim() ? { clear_password: true } : {}),
        ...(authMode === "xoauth2" && oauthClientSecret.trim()
          ? { oauth_client_secret: oauthClientSecret.trim() }
          : {}),
        ...(authMode === "xoauth2" && clearClientSecret && !oauthClientSecret.trim()
          ? { clear_client_secret: true }
          : {}),
        ...(authMode === "xoauth2" && oauthRefreshToken.trim()
          ? { oauth_refresh_token: oauthRefreshToken.trim() }
          : {}),
        ...(authMode === "xoauth2" && clearRefreshToken && !oauthRefreshToken.trim()
          ? { clear_refresh_token: true }
          : {}),
        enabled,
      };
      await onSubmit(payload, isNew);
      onClose();
    } catch (e) {
      setError(formatError(e));
    } finally {
      setBusy(false);
    }
  };

  const hasSavedPassword = Boolean(editing?.has_password) && !clearPassword;
  const hasSavedClientSecret = Boolean(editing?.has_client_secret) && !clearClientSecret;
  const hasSavedRefreshToken = (Boolean(editing?.has_refresh_token) || oauthSavedToken) && !clearRefreshToken;

  const hostPlaceholder = defaultHostFor(provider, authMode) || t("agt.mail.fieldImapHostPlaceholder");

  return (
    <Dialog
      wide
      firm
      title={isNew ? t("agt.mail.dialogNew") : t("agt.mail.dialogEdit", { name: editing.name })}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("agt.common.cancel")}</Button>
          <Button primary busy={busy} onClick={() => void submit()}>
            {t("agt.common.save")}
          </Button>
        </>
      }
    >
      <div className="agt-stack">
        <div className="agt-security-banner" role="note">
          <Icon name="shield-check" size={18} />
          <span>{t("agt.mail.securityNote")}</span>
        </div>

        {error && (
          <div className="nt err" role="alert">
            {error}
          </div>
        )}

        <div className="agt-form-grid">
          <div className="agt-field">
            <label htmlFor={`${id}-name`}>{t("agt.mail.fieldName")}</label>
            <input
              id={`${id}-name`}
              type="text"
              placeholder={t("agt.mail.fieldNamePlaceholder")}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-provider`}>{t("agt.mail.fieldProvider")}</label>
            <select
              id={`${id}-provider`}
              value={provider}
              onChange={(e) => handleProviderChange(e.target.value as MailProvider)}
            >
              <option value="microsoft">{t("agt.mail.providerOpt.microsoft")}</option>
              <option value="gmail">{t("agt.mail.providerOpt.gmail")}</option>
              <option value="yandex">{t("agt.mail.providerOpt.yandex")}</option>
              <option value="imap">{t("agt.mail.providerOpt.imap")}</option>
            </select>
          </div>

          <div className="agt-field">
            <div className="agt-field-head">
              <label htmlFor={`${id}-host`}>
                {apiModeBadge ? t("agt.mail.fieldApiHost") : t("agt.mail.fieldImapHost")}
              </label>
              {apiModeBadge && <span className="agt-badge accent">{apiModeBadge}</span>}
            </div>
            <input
              id={`${id}-host`}
              type="text"
              placeholder={hostPlaceholder}
              value={imapHost}
              onChange={(e) => {
                setImapHost(e.target.value);
                setHostCustom(true);
              }}
            />
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-login`}>{t("agt.mail.fieldLogin")}</label>
            <input
              id={`${id}-login`}
              type="text"
              placeholder={t("agt.mail.fieldLoginPlaceholder")}
              value={login}
              onChange={(e) => setLogin(e.target.value)}
            />
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-folder`}>{t("agt.mail.fieldFolder")}</label>
            <input
              id={`${id}-folder`}
              type="text"
              placeholder="INBOX"
              value={defaultFolder}
              onChange={(e) => setDefaultFolder(e.target.value)}
            />
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-auth`}>{t("agt.mail.fieldAuthMode")}</label>
            <select
              id={`${id}-auth`}
              value={authMode}
              onChange={(e) => handleAuthModeChange(e.target.value as MailAuthMode)}
            >
              <option value="login">{t("agt.mail.authMode.login")}</option>
              <option value="xoauth2">{t("agt.mail.authMode.xoauth2")}</option>
            </select>
          </div>

          {authMode === "login" && (
            <div className="agt-field wide">
              <label htmlFor={`${id}-pass`}>{t("agt.mail.fieldPassword")}</label>
              <input
                id={`${id}-pass`}
                type="password"
                autoComplete="new-password"
                placeholder={hasSavedPassword ? t("agt.mail.keepUnchanged") : t("agt.mail.fieldPasswordPlaceholder")}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (e.target.value) setClearPassword(false);
                }}
              />
              {editing?.has_password && (
                <div className="agt-secret-clear">
                  <label className="agt-check">
                    <input
                      type="checkbox"
                      checked={clearPassword}
                      onChange={(e) => {
                        setClearPassword(e.target.checked);
                        if (e.target.checked) setPassword("");
                      }}
                    />
                    <span>{t("agt.mail.clearSecret")}</span>
                  </label>
                  {clearPassword && <div className="agt-meta">{t("agt.mail.clearMarked")}</div>}
                </div>
              )}
            </div>
          )}

          {authMode === "xoauth2" && (
            <>
              {provider === "microsoft" && (
                <div className="agt-field">
                  <label htmlFor={`${id}-tenant`}>{t("agt.mail.fieldOauthTenant")}</label>
                  <input
                    id={`${id}-tenant`}
                    type="text"
                    placeholder="common"
                    value={oauthTenant}
                    onChange={(e) => setOauthTenant(e.target.value)}
                  />
                </div>
              )}

              <div className={provider === "microsoft" ? "agt-field" : "agt-field wide"}>
                <label htmlFor={`${id}-cid`}>{t("agt.mail.fieldOauthClientId")}</label>
                <input
                  id={`${id}-cid`}
                  type="text"
                  value={oauthClientId}
                  onChange={(e) => setOauthClientId(e.target.value)}
                />
              </div>

              <div className="agt-field wide">
                <label htmlFor={`${id}-csec`}>
                  {provider === "gmail"
                    ? t("agt.mail.fieldOauthClientSecretGmail")
                    : t("agt.mail.fieldOauthClientSecret")}
                </label>
                <input
                  id={`${id}-csec`}
                  type="password"
                  autoComplete="new-password"
                  placeholder={
                    hasSavedClientSecret
                      ? t("agt.mail.keepUnchanged")
                      : provider === "gmail"
                        ? t("agt.mail.fieldOauthClientSecretPlaceholderGmail")
                        : t("agt.mail.fieldOauthClientSecretPlaceholder")
                  }
                  value={oauthClientSecret}
                  onChange={(e) => {
                    setOauthClientSecret(e.target.value);
                    if (e.target.value) setClearClientSecret(false);
                  }}
                />
                {provider === "gmail" && <div className="agt-meta">{t("agt.mail.clientSecretHintGmail")}</div>}
                {provider === "microsoft" && <div className="agt-meta">{t("agt.mail.clientSecretHintMs")}</div>}
                {editing?.has_client_secret && (
                  <div className="agt-secret-clear">
                    <label className="agt-check">
                      <input
                        type="checkbox"
                        checked={clearClientSecret}
                        onChange={(e) => {
                          setClearClientSecret(e.target.checked);
                          if (e.target.checked) setOauthClientSecret("");
                        }}
                      />
                      <span>{t("agt.mail.clearSecret")}</span>
                    </label>
                    {clearClientSecret && <div className="agt-meta">{t("agt.mail.clearMarked")}</div>}
                  </div>
                )}
              </div>

              {provider === "gmail" && (
                <div className="agt-field wide">
                  <label htmlFor={`${id}-ruri`}>{t("agt.mail.fieldRedirectUri")}</label>
                  <div className="agt-oauth-copy-row">
                    <input
                      id={`${id}-ruri`}
                      type="text"
                      value={gmailRedirectUri}
                      placeholder={defaultRedirect.uri}
                      onChange={(e) => setGmailRedirectUri(e.target.value)}
                    />
                    <Button small onClick={() => void handleCopyRedirectUri()}>
                      {copiedRedirect ? t("agt.mail.copied") : t("agt.mail.copy")}
                    </Button>
                  </div>
                  {showLoopbackHint && <div className="agt-meta">{t("agt.mail.gmailIpLoopbackHint")}</div>}
                </div>
              )}

              <div className="agt-field wide">
                <div className="agt-field-head">
                  <label htmlFor={`${id}-rt`}>{t("agt.mail.fieldOauthRefreshToken")}</label>
                  {supportsOAuthSignIn && (
                    <Button
                      small
                      busy={oauthStatus === "starting"}
                      disabled={oauthFlow !== null}
                      onClick={() => void handleStartOAuth()}
                    >
                      <Icon name="key-round" size={14} />{" "}
                      {oauthStatus === "starting" ? t("agt.mail.oauthLoginStarting") : t("agt.mail.oauthLoginBtn")}
                    </Button>
                  )}
                </div>
                {provider === "microsoft" && <div className="agt-meta">{t("agt.mail.oauthHintMs")}</div>}
                {provider === "gmail" && <div className="agt-meta">{t("agt.mail.oauthHintGmail")}</div>}
                <input
                  id={`${id}-rt`}
                  type="password"
                  autoComplete="new-password"
                  placeholder={
                    hasSavedRefreshToken
                      ? t("agt.mail.tokenSavedPlaceholder")
                      : t("agt.mail.fieldOauthRefreshTokenPlaceholder")
                  }
                  value={oauthRefreshToken}
                  onChange={(e) => {
                    setOauthRefreshToken(e.target.value);
                    if (e.target.value) setClearRefreshToken(false);
                  }}
                />
                {(editing?.has_refresh_token || oauthSavedToken) && (
                  <div className="agt-secret-clear">
                    <label className="agt-check">
                      <input
                        type="checkbox"
                        checked={clearRefreshToken}
                        onChange={(e) => {
                          setClearRefreshToken(e.target.checked);
                          if (e.target.checked) {
                            setOauthRefreshToken("");
                            setOauthSavedToken(false);
                          }
                        }}
                      />
                      <span>{t("agt.mail.clearSecret")}</span>
                    </label>
                    {clearRefreshToken && <div className="agt-meta">{t("agt.mail.clearMarked")}</div>}
                  </div>
                )}
              </div>

              {oauthFlow && oauthFlow.flow === "device_code" && (
                <div className="agt-field wide">
                  <div className="agt-device-box" role="status">
                    <strong>{t("agt.mail.msDeviceTitle")}</strong>
                    <span>{t("agt.mail.msDeviceStep")}</span>
                    <div className="agt-device-code-row">
                      <code className="agt-device-code">{oauthFlow.user_code}</code>
                      <Button small onClick={() => void handleCopyCode(oauthFlow.user_code)}>
                        {copiedCode ? t("agt.mail.msDeviceCopied") : t("agt.mail.msDeviceCopy")}
                      </Button>
                      <a
                        className="agt-device-link"
                        href={oauthFlow.verification_uri}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {oauthFlow.verification_uri}
                      </a>
                    </div>
                    <div className="agt-row">
                      <span className="agt-meta">
                        {oauthReconnecting ? t("agt.mail.oauthReconnecting") : t("agt.mail.oauthWaiting")}
                      </span>
                      <Button small onClick={handleCancelOAuth}>
                        {t("agt.mail.oauthCancel")}
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {oauthFlow && oauthFlow.flow === "auth_code" && (
                <div className="agt-field wide">
                  <div className="agt-device-box" role="status">
                    <strong>{t("agt.mail.gmailAuthTitle")}</strong>
                    <span>{t("agt.mail.gmailAuthStep")}</span>
                    <div className="agt-device-code-row">
                      <a
                        className="agt-device-link"
                        href={oauthFlow.auth_url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {t("agt.mail.gmailAuthOpenLink")}
                      </a>
                    </div>
                    <div className="agt-row">
                      <span className="agt-meta">
                        {oauthReconnecting ? t("agt.mail.oauthReconnecting") : t("agt.mail.gmailAuthWaiting")}
                      </span>
                      <Button small onClick={handleCancelOAuth}>
                        {t("agt.mail.oauthCancel")}
                      </Button>
                    </div>
                    <div className="agt-oauth-fallback">
                      <label htmlFor={`${id}-manual-code`}>{t("agt.mail.gmailManualLabel")}</label>
                      <div className="agt-oauth-copy-row">
                        <input
                          id={`${id}-manual-code`}
                          type="text"
                          placeholder={t("agt.mail.gmailManualPlaceholder")}
                          value={manualCode}
                          onChange={(e) => setManualCode(e.target.value)}
                        />
                        <Button
                          small
                          primary
                          busy={exchanging}
                          disabled={!manualCode.trim()}
                          onClick={() => void handleExchangeCode()}
                        >
                          {t("agt.mail.gmailManualSubmit")}
                        </Button>
                      </div>
                      {exchangeError && (
                        <div className="nt err" role="alert">
                          {exchangeError}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {oauthStatus === "authorized_saved" && (
                <div className="agt-field wide">
                  <div className="nt ok" role="status">
                    {t("agt.mail.oauthAuthorizedSaved")}
                  </div>
                </div>
              )}

              {oauthStatus === "authorized_unsaved" && (
                <div className="agt-field wide">
                  <div className="nt ok" role="status">
                    {t("agt.mail.oauthAuthorizedUnsaved")}
                  </div>
                </div>
              )}

              {oauthStatus === "error" && oauthError && (
                <div className="agt-field wide">
                  <div className="nt err" role="alert">
                    {oauthError}
                  </div>
                </div>
              )}
            </>
          )}

          <div className="agt-field wide">
            <label className="agt-check">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              <span>{t("agt.mail.fieldEnabled")}</span>
            </label>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
