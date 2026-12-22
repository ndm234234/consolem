import { useEffect, useId, useRef, useState } from "react";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { pollMicrosoftDeviceLogin, startMicrosoftDeviceLogin } from "./api";
import type { MailAccount, MailAccountInput, MailAuthMode, MailProvider } from "./types";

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
  microsoft: { imapHost: "outlook.office365.com:993", authMode: "xoauth2" },
  yandex: { imapHost: "imap.yandex.ru:993", authMode: "login" },
  gmail: { imapHost: "imap.gmail.com:993", authMode: "login" },
  imap: { imapHost: "", authMode: "login" },
};

const KNOWN_PRESET_HOSTS = new Set(
  Object.values(PROVIDER_PRESETS)
    .map((p) => p.imapHost)
    .filter(Boolean),
);

interface ActiveDeviceFlow {
  device_code: string;
  user_code: string;
  verification_uri: string;
  message: string;
  interval: number;
  client_id: string;
  tenant: string;
  account_id: string;
}

type DeviceStatus = "idle" | "starting" | "pending" | "authorized_saved" | "authorized_unsaved" | "error";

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
    editing !== null && editing.imap_host.trim() !== "" && editing.imap_host.trim() !== initialPreset.imapHost,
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

  const [deviceFlow, setDeviceFlow] = useState<ActiveDeviceFlow | null>(null);
  const [deviceStatus, setDeviceStatus] = useState<DeviceStatus>("idle");
  const [deviceError, setDeviceError] = useState("");
  const [deviceSavedToken, setDeviceSavedToken] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const onDeviceSavedRef = useRef(onDeviceSaved);
  useEffect(() => {
    onDeviceSavedRef.current = onDeviceSaved;
  }, [onDeviceSaved]);

  useEffect(() => {
    if (!deviceFlow) return;
    let cancelled = false;
    let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
    const delayMs = Math.max(2, deviceFlow.interval) * 1000;

    const tick = async () => {
      try {
        const res = await pollMicrosoftDeviceLogin({
          client_id: deviceFlow.client_id,
          tenant: deviceFlow.tenant,
          device_code: deviceFlow.device_code,
          account_id: deviceFlow.account_id,
        });
        if (cancelled) return;
        if (res.status === "pending") {
          timer = globalThis.setTimeout(() => {
            void tick();
          }, delayMs);
          return;
        }
        setDeviceFlow(null);
        if (res.status === "authorized") {
          setClearRefreshToken(false);
          if (res.saved) {
            setDeviceSavedToken(true);
            setDeviceStatus("authorized_saved");
            onDeviceSavedRef.current?.();
          } else {
            if (res.refresh_token) setOauthRefreshToken(res.refresh_token);
            setDeviceStatus("authorized_unsaved");
          }
          return;
        }
        setDeviceStatus("error");
        if (res.status === "expired") setDeviceError(t("agt.mail.msDeviceExpired"));
        else if (res.status === "denied") setDeviceError(t("agt.mail.msDeviceDenied"));
        else setDeviceError(t("agt.mail.msDeviceError", { error: res.error || res.status }));
      } catch (e) {
        if (cancelled) return;
        setDeviceFlow(null);
        setDeviceStatus("error");
        setDeviceError(t("agt.mail.msDeviceError", { error: formatError(e) }));
      }
    };

    timer = globalThis.setTimeout(() => {
      void tick();
    }, delayMs);

    return () => {
      cancelled = true;
      if (timer !== undefined) globalThis.clearTimeout(timer);
    };
  }, [deviceFlow, t]);

  const handleProviderChange = (next: MailProvider) => {
    setProvider(next);
    const preset = PROVIDER_PRESETS[next];
    if (!hostCustom || !imapHost.trim() || KNOWN_PRESET_HOSTS.has(imapHost.trim())) {
      setImapHost(preset.imapHost);
      setHostCustom(false);
    }
    if (!authCustom) {
      setAuthMode(preset.authMode);
    }
    if (next === "microsoft" && !oauthTenant.trim()) {
      setOauthTenant("common");
    }
  };

  const handleStartDeviceLogin = async () => {
    setDeviceError("");
    const clientId = oauthClientId.trim();
    if (!clientId) {
      setDeviceStatus("error");
      setDeviceError(t("agt.mail.errClientIdRequired"));
      return;
    }
    setDeviceStatus("starting");
    const tenant = oauthTenant.trim() || "common";
    try {
      const res = await startMicrosoftDeviceLogin({ client_id: clientId, tenant });
      setDeviceStatus("pending");
      setDeviceFlow({
        device_code: res.device_code,
        user_code: res.user_code,
        verification_uri: res.verification_uri || "https://microsoft.com/devicelogin",
        message: res.message,
        interval: Math.max(2, res.interval || 5),
        client_id: clientId,
        tenant,
        account_id: editing?.id ?? "",
      });
    } catch (e) {
      setDeviceStatus("error");
      setDeviceError(t("agt.mail.msDeviceError", { error: formatError(e) }));
    }
  };

  const handleCancelDeviceLogin = () => {
    setDeviceFlow(null);
    setDeviceStatus("idle");
    setDeviceError("");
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

  const submit = async () => {
    if (!name.trim()) {
      setError(t("agt.mail.errName"));
      return;
    }
    if (!imapHost.trim()) {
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
        imap_host: imapHost.trim(),
        login: login.trim(),
        auth_mode: authMode,
        default_folder: defaultFolder.trim() || "INBOX",
        oauth_tenant: authMode === "xoauth2" ? oauthTenant.trim() || "common" : "",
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
  const hasSavedRefreshToken = (Boolean(editing?.has_refresh_token) || deviceSavedToken) && !clearRefreshToken;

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
              <option value="yandex">{t("agt.mail.providerOpt.yandex")}</option>
              <option value="gmail">{t("agt.mail.providerOpt.gmail")}</option>
              <option value="imap">{t("agt.mail.providerOpt.imap")}</option>
            </select>
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-host`}>{t("agt.mail.fieldImapHost")}</label>
            <input
              id={`${id}-host`}
              type="text"
              placeholder={t("agt.mail.fieldImapHostPlaceholder")}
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
              onChange={(e) => {
                setAuthMode(e.target.value as MailAuthMode);
                setAuthCustom(true);
              }}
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

              <div className="agt-field">
                <label htmlFor={`${id}-cid`}>{t("agt.mail.fieldOauthClientId")}</label>
                <input
                  id={`${id}-cid`}
                  type="text"
                  value={oauthClientId}
                  onChange={(e) => setOauthClientId(e.target.value)}
                />
              </div>

              <div className="agt-field wide">
                <label htmlFor={`${id}-csec`}>{t("agt.mail.fieldOauthClientSecret")}</label>
                <input
                  id={`${id}-csec`}
                  type="password"
                  autoComplete="new-password"
                  placeholder={
                    hasSavedClientSecret ? t("agt.mail.keepUnchanged") : t("agt.mail.fieldOauthClientSecretPlaceholder")
                  }
                  value={oauthClientSecret}
                  onChange={(e) => {
                    setOauthClientSecret(e.target.value);
                    if (e.target.value) setClearClientSecret(false);
                  }}
                />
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

              <div className="agt-field wide">
                <div className="agt-field-head">
                  <label htmlFor={`${id}-rt`}>{t("agt.mail.fieldOauthRefreshToken")}</label>
                  <Button
                    small
                    busy={deviceStatus === "starting"}
                    disabled={deviceFlow !== null}
                    onClick={() => void handleStartDeviceLogin()}
                  >
                    <Icon name="key-round" size={14} />{" "}
                    {deviceStatus === "starting" ? t("agt.mail.msLoginStarting") : t("agt.mail.msLoginBtn")}
                  </Button>
                </div>
                <div className="agt-meta">{t("agt.mail.msDeviceHint")}</div>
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
                {(editing?.has_refresh_token || deviceSavedToken) && (
                  <div className="agt-secret-clear">
                    <label className="agt-check">
                      <input
                        type="checkbox"
                        checked={clearRefreshToken}
                        onChange={(e) => {
                          setClearRefreshToken(e.target.checked);
                          if (e.target.checked) {
                            setOauthRefreshToken("");
                            setDeviceSavedToken(false);
                          }
                        }}
                      />
                      <span>{t("agt.mail.clearSecret")}</span>
                    </label>
                    {clearRefreshToken && <div className="agt-meta">{t("agt.mail.clearMarked")}</div>}
                  </div>
                )}
              </div>

              {deviceFlow && (
                <div className="agt-field wide">
                  <div className="agt-device-box" role="status">
                    <strong>{t("agt.mail.msDeviceTitle")}</strong>
                    <span>{t("agt.mail.msDeviceStep")}</span>
                    <div className="agt-device-code-row">
                      <code className="agt-device-code">{deviceFlow.user_code}</code>
                      <Button small onClick={() => void handleCopyCode(deviceFlow.user_code)}>
                        {copiedCode ? t("agt.mail.msDeviceCopied") : t("agt.mail.msDeviceCopy")}
                      </Button>
                      <a
                        className="agt-device-link"
                        href={deviceFlow.verification_uri}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {deviceFlow.verification_uri}
                      </a>
                    </div>
                    <div className="agt-row">
                      <span className="agt-meta">{t("agt.mail.msDeviceWaiting")}</span>
                      <Button small onClick={handleCancelDeviceLogin}>
                        {t("agt.mail.msDeviceCancel")}
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {deviceStatus === "authorized_saved" && (
                <div className="agt-field wide">
                  <div className="nt ok" role="status">
                    {t("agt.mail.msDeviceAuthorizedSaved")}
                  </div>
                </div>
              )}

              {deviceStatus === "authorized_unsaved" && (
                <div className="agt-field wide">
                  <div className="nt ok" role="status">
                    {t("agt.mail.msDeviceAuthorizedUnsaved")}
                  </div>
                </div>
              )}

              {deviceStatus === "error" && deviceError && (
                <div className="agt-field wide">
                  <div className="nt err" role="alert">
                    {deviceError}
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
