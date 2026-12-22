import { useId, useState } from "react";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import type { GitAccessLevel, GitAccount, GitAccountInput, GitAuthKind, GitProtocol } from "./types";

interface Props {
  editing: GitAccount | null;
  onClose: () => void;
  onSubmit: (input: GitAccountInput, isNew: boolean, version?: string) => Promise<void>;
}

const NAME_RE = /^[a-z][a-z0-9-]{0,62}$/;

function splitLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function formatError(e: unknown): string {
  if (e instanceof ApiError) {
    const msg = typeof e.problem?.message === "string" ? e.problem.message.trim() : "";
    if (msg) return msg;
    if (e.problem?.code) return `${e.status} ${e.problem.code}`;
  }
  return e instanceof Error ? e.message : String(e);
}

export function GitAccountDialog({ editing, onClose, onSubmit }: Props) {
  const t = useT();
  const id = useId();
  const isNew = editing === null;

  const [name, setName] = useState(editing?.name ?? "");
  const [displayName, setDisplayName] = useState(editing?.display_name ?? "");
  const [host, setHost] = useState(editing?.host ?? "github.com");
  const [protocol, setProtocol] = useState<GitProtocol>(editing?.protocol ?? "ssh");
  const [authKind, setAuthKind] = useState<GitAuthKind>(editing?.auth_kind ?? "ssh_key");
  const [username, setUsername] = useState(editing?.username ?? "git");
  const [secret, setSecret] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [knownHosts, setKnownHosts] = useState(editing?.known_hosts ?? "");
  const [scopeRepos, setScopeRepos] = useState((editing?.scope_repos ?? []).join("\n"));
  const [accessLevel, setAccessLevel] = useState<GitAccessLevel>(editing?.access_level ?? "read");
  const [workspaceDir, setWorkspaceDir] = useState(editing?.workspace_dir ?? "");
  const [authorName, setAuthorName] = useState(editing?.author_name ?? "");
  const [authorEmail, setAuthorEmail] = useState(editing?.author_email ?? "");
  const [timeoutSec, setTimeoutSec] = useState(String(editing?.network_timeout_sec ?? 60));
  const [enabled, setEnabled] = useState(editing?.enabled ?? true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const handleProtocolChange = (next: GitProtocol) => {
    setProtocol(next);
    setAuthKind(next === "ssh" ? "ssh_key" : "pat_token");
    if (next === "ssh" && (username === "" || username === "oauth2")) setUsername("git");
    if (next === "https" && username === "git") setUsername("oauth2");
  };

  const submit = async () => {
    const cleanName = name.trim();
    if (!NAME_RE.test(cleanName)) {
      setError(t("agt.git.errName"));
      return;
    }
    if (!host.trim()) {
      setError(t("agt.git.errHost"));
      return;
    }
    const repos = splitLines(scopeRepos);
    if (repos.length === 0) {
      setError(t("agt.git.errScope"));
      return;
    }
    if (protocol === "ssh" && !knownHosts.trim()) {
      setError(t("agt.git.errKnownHosts"));
      return;
    }
    if (isNew && !secret.trim()) {
      setError(t("agt.git.errSecretRequired"));
      return;
    }

    setError("");
    setBusy(true);
    try {
      const payload: GitAccountInput = {
        name: cleanName,
        display_name: displayName.trim() || cleanName,
        host: host.trim(),
        protocol,
        auth_kind: authKind,
        username: username.trim() || (protocol === "ssh" ? "git" : "oauth2"),
        ...(secret.trim() ? { auth_secret: secret.trim() } : {}),
        ...(passphrase.trim() ? { ssh_passphrase_secret: passphrase.trim() } : {}),
        known_hosts: knownHosts.trim(),
        scope_repos: repos,
        access_level: accessLevel,
        author_name: authorName.trim(),
        author_email: authorEmail.trim(),
        workspace_dir: workspaceDir.trim(),
        network_timeout_sec: Math.max(10, Math.min(600, Number(timeoutSec) || 60)),
        enabled,
      };
      await onSubmit(payload, isNew, editing?.version);
      onClose();
    } catch (e) {
      setError(formatError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      wide
      firm
      title={isNew ? t("agt.git.dialogNew") : t("agt.git.dialogEdit", { name: editing.name })}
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
        <div className="agt-security-banner">{t("agt.git.securityNote")}</div>
        {error && (
          <div className="nt err" role="alert">
            {error}
          </div>
        )}
        <div className="agt-form-grid">
          <div className="agt-field">
            <label htmlFor={`${id}-name`}>{t("agt.git.fieldName")}</label>
            <input
              id={`${id}-name`}
              type="text"
              disabled={!isNew}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-disp`}>{t("agt.git.fieldDisplayName")}</label>
            <input id={`${id}-disp`} type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-host`}>{t("agt.git.fieldHost")}</label>
            <input id={`${id}-host`} type="text" value={host} onChange={(e) => setHost(e.target.value)} />
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-proto`}>{t("agt.git.fieldProtocol")}</label>
            <select
              id={`${id}-proto`}
              value={protocol}
              onChange={(e) => handleProtocolChange(e.target.value as GitProtocol)}
            >
              <option value="ssh">{"SSH"}</option>
              <option value="https">{"HTTPS"}</option>
            </select>
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-kind`}>{t("agt.git.fieldAuthKind")}</label>
            <select id={`${id}-kind`} value={authKind} onChange={(e) => setAuthKind(e.target.value as GitAuthKind)}>
              <option value="ssh_key" disabled={protocol !== "ssh"}>
                {t("agt.git.kind.ssh_key")}
              </option>
              <option value="pat_token" disabled={protocol !== "https"}>
                {t("agt.git.kind.pat_token")}
              </option>
            </select>
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-user`}>{t("agt.git.fieldUsername")}</label>
            <input id={`${id}-user`} type="text" value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>

          <div className="agt-field wide">
            <label htmlFor={`${id}-secret`}>{t("agt.git.fieldSecret")}</label>
            {authKind === "ssh_key" ? (
              <textarea
                id={`${id}-secret`}
                value={secret}
                placeholder={editing?.has_secret ? "••••••••" : ""}
                onChange={(e) => setSecret(e.target.value)}
              />
            ) : (
              <input
                id={`${id}-secret`}
                type="password"
                autoComplete="new-password"
                value={secret}
                placeholder={editing?.has_secret ? "••••••••" : ""}
                onChange={(e) => setSecret(e.target.value)}
              />
            )}
            <span className="agt-meta">
              {editing?.has_secret ? t("agt.git.fieldSecretSet") : t("agt.git.fieldSecretNew")}
            </span>
          </div>

          {authKind === "ssh_key" && (
            <div className="agt-field wide">
              <label htmlFor={`${id}-pass`}>{t("agt.git.fieldPassphrase")}</label>
              <input
                id={`${id}-pass`}
                type="password"
                autoComplete="new-password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
              />
            </div>
          )}

          {editing?.fingerprint && (
            <div className="agt-field">
              <label>{t("agt.git.fingerprint")}</label>
              <code className="agt-mono">{editing.fingerprint}</code>
            </div>
          )}

          {editing?.public_key && (
            <div className="agt-field wide">
              <label>{t("agt.git.publicKey")}</label>
              <code className="agt-mono">{editing.public_key}</code>
            </div>
          )}

          {protocol === "ssh" && (
            <div className="agt-field wide">
              <label htmlFor={`${id}-kh`}>{t("agt.git.fieldKnownHosts")}</label>
              <textarea id={`${id}-kh`} value={knownHosts} onChange={(e) => setKnownHosts(e.target.value)} />
            </div>
          )}

          <div className="agt-field wide">
            <label htmlFor={`${id}-scope`}>{t("agt.git.fieldScopeRepos")}</label>
            <textarea id={`${id}-scope`} value={scopeRepos} onChange={(e) => setScopeRepos(e.target.value)} />
          </div>

          <div className="agt-field wide">
            <label htmlFor={`${id}-wsdir`}>{t("agt.git.fieldWorkspaceDir")}</label>
            <input
              id={`${id}-wsdir`}
              type="text"
              placeholder={t("agt.git.fieldWorkspaceDirPlaceholder")}
              value={workspaceDir}
              onChange={(e) => setWorkspaceDir(e.target.value)}
            />
            <span className="agt-meta">{t("agt.git.fieldWorkspaceDirHint")}</span>
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-lvl`}>{t("agt.git.fieldAccessLevel")}</label>
            <select
              id={`${id}-lvl`}
              value={accessLevel}
              onChange={(e) => setAccessLevel(e.target.value as GitAccessLevel)}
            >
              <option value="read">{t("agt.git.access.read")}</option>
              <option value="write_branch">{t("agt.git.access.write_branch")}</option>
              <option value="push_main">{t("agt.git.access.push_main")}</option>
            </select>
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-tout`}>{t("agt.git.fieldTimeout")}</label>
            <input
              id={`${id}-tout`}
              type="number"
              min={10}
              max={600}
              value={timeoutSec}
              onChange={(e) => setTimeoutSec(e.target.value)}
            />
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-aname`}>{t("agt.git.fieldAuthorName")}</label>
            <input id={`${id}-aname`} type="text" value={authorName} onChange={(e) => setAuthorName(e.target.value)} />
          </div>

          <div className="agt-field">
            <label htmlFor={`${id}-amail`}>{t("agt.git.fieldAuthorEmail")}</label>
            <input
              id={`${id}-amail`}
              type="email"
              value={authorEmail}
              onChange={(e) => setAuthorEmail(e.target.value)}
            />
          </div>

          <div className="agt-field wide">
            <label className="agt-check">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              <span>{t("agt.git.fieldEnabled")}</span>
            </label>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
