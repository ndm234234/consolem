import { useEffect, useState } from "react";
import { createTwoFactorSecret } from "../../core/api/gen/contract";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { matches } from "../../ui/pages";
import { SearchBox } from "../../ui/SearchBox";
import { CloseQuestion } from "./CloseQuestion";
import { afterAnswer, canSend, inForce, type KeyState } from "./keyState";
import { KeyView } from "./KeyView";
import { inGroups } from "./otpauth";
import type { Person } from "./queries";
import { isLost, useCopyKeys, useKeepPage, useTwoFactorCommands } from "./useCommands";

interface UserKey {
  secret?: string;
  /** Сервер не дал ключ */
  error?: unknown;
  state: KeyState;
}
// Сколько ключей просим сразу
const AT_ONCE = 5;
const LONG_LIST = 8;
const NEW: UserKey = { state: "ready" };

interface Props {
  people: readonly Person[];
  /** Нет — вернуться не к чему: окно открыли сразу с ключами */
  onBack?: () => void;
  onClose: () => void;
}
/**
 * Ключи отмеченных пользователей. Порядок безопасный: сначала все ключи на экране, потом 2FA включают.
 * Обрыв посреди включения ключей с экрана не убирает.
 */
export function KeysWindow({ people, onBack, onClose }: Props) {
  const t = useT();
  const problemText = useProblemText();
  const { enable } = useTwoFactorCommands();
  const copy = useCopyKeys();
  const [keys, setKeys] = useState<ReadonlyMap<string, UserKey>>(new Map());
  /** Кому просим ключ: сначала всем, затем тем, кому сервер его не дал */
  const [asked, setAsked] = useState(people);
  // QR-код первого виден сразу: понятно, что показывает щелчок по строке
  const [openId, setOpenId] = useState(people[0]?.id);
  /** Чьи ключи скопировали или показали QR-кодом */
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set(people.length === 1 ? people.map((p) => p.id) : []));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [asking, setAsking] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => {
    let gone = false;
    const put = (id: string, key: UserKey) => {
      if (!gone) setKeys((was) => new Map(was).set(id, key));
    };
    const read = async () => {
      for (let i = 0; i < asked.length && !gone; i += AT_ONCE)
        await Promise.all(
          asked.slice(i, i + AT_ONCE).map(async ({ id: userId }) => {
            try {
              put(userId, { ...NEW, secret: (await createTwoFactorSecret({ userId })).secret });
            } catch (error) {
              put(userId, { ...NEW, error });
            }
          }),
        );
    };
    void read();
    return () => {
      gone = true;
    };
  }, [asked]);

  const of = (id: string) => keys.get(id) ?? NEW;
  const withKey = people.filter((p) => of(p.id).secret !== undefined);
  const noKey = people.filter((p) => of(p.id).error !== undefined);
  const reading = withKey.length + noKey.length < people.length;
  const toSend = withKey.filter((p) => canSend(of(p.id).state));
  const useful = withKey.filter((p) => inForce(of(p.id).state));
  const turnedOn = people.filter((p) => ["on", "probably"].includes(of(p.id).state));
  const unsaved = useful.filter((p) => !saved.has(p.id));
  // До включения копируют все ключи, после — только те, что действуют
  const toCopy = sent ? useful : withKey;
  const open = people.find((p) => p.id === openId);
  const shown = people.filter((p) => matches(q, p.login, p.name));
  const held = useKeepPage(busy || unsaved.length > 0);

  const save = (list: readonly Person[]) => setSaved((was) => new Set([...was, ...list.map((p) => p.id)]));
  const close = () => {
    if (busy) return;
    if (unsaved.length) setAsking(true);
    else onClose();
  };
  const send = async () => {
    if (busy || reading || !toSend.length) return;
    setBusy(true);
    setNote(null);
    const settle = (next: (id: string, was: KeyState) => KeyState) => {
      setSent(true);
      setKeys((was) => {
        const now = new Map(was);
        for (const { id } of toSend) {
          const key = was.get(id);
          if (key) now.set(id, { ...key, state: next(id, key.state) });
        }
        return now;
      });
    };
    try {
      const results = await enable(
        toSend.flatMap(({ id: userId }) => {
          const { secret } = of(userId);
          return secret === undefined ? [] : [{ userId, secret }];
        }),
      );
      settle((id, was) => afterAnswer(was, results.get(id)));
    } catch (e) {
      if (isLost(e)) settle(() => "lost");
      else setNote(t("twoFactor.on.refused", { reason: problemText(e) }));
    } finally {
      setBusy(false);
    }
  };
  const why = reading
    ? t("twoFactor.keys.reading", { n: withKey.length + noKey.length, total: people.length })
    : toSend.length
      ? undefined
      : t("twoFactor.keys.none");
  const status = (p: Person) => {
    const { state, secret, error } = of(p.id);
    if (error !== undefined) return { text: t("twoFactor.noKey", { reason: problemText(error) }), bad: true };
    if (secret === undefined) return { text: t("common.loading"), bad: false };
    if (state === "ready") return { text: t("twoFactor.state.off"), bad: false };
    return {
      text: t(state === "missing" ? "twoFactor.row.noUser" : `twoFactor.row.${state}`),
      bad: !["on", "probably"].includes(state),
    };
  };
  const visible = (p: Person) => {
    const { state, secret } = of(p.id);
    return state === "already" || state === "missing" ? undefined : secret;
  };
  const openKey = open && visible(open);
  return (
    <>
      <Dialog
        firm
        className="tfa-users"
        title={t("twoFactor.keys.title", { n: people.length })}
        onClose={close}
        foot={
          <>
            {!sent && (
              <>
                <Button disabled={busy} title={busy ? t("twoFactor.on.wait") : undefined} onClick={close}>
                  {t("common.cancel")}
                </Button>
                {onBack && (
                  <Button disabled={busy} title={busy ? t("twoFactor.on.wait") : undefined} onClick={onBack}>
                    {t("common.back")}
                  </Button>
                )}
              </>
            )}
            <span className="tfoot-gap" />
            <Button
              disabled={!toCopy.length || reading}
              title={toCopy.length ? (why && reading ? why : undefined) : t("twoFactor.keys.noCopy")}
              onClick={() =>
                void copy(toCopy.map((p) => `${p.login}\t${of(p.id).secret ?? ""}`).join("\n"), toCopy.length).then(
                  (ok) => {
                    if (ok) save(toCopy);
                  },
                )
              }
            >
              {t("twoFactor.keys.copy", { n: reading ? people.length : toCopy.length })}
            </Button>
            {(!sent || toSend.length > 0) && (
              <Button
                primary
                busy={busy}
                disabled={why !== undefined}
                title={busy ? t("twoFactor.on.wait") : why}
                onClick={() => void send()}
              >
                {t("twoFactor.keys.on", { n: reading ? people.length : toSend.length })}
              </Button>
            )}
            {sent && (
              <Button primary={!toSend.length} disabled={busy} onClick={close}>
                {t("common.close")}
              </Button>
            )}
          </>
        }
      >
        {note !== null ? (
          <div className="nt err" role="alert">
            {note}
          </div>
        ) : sent ? (
          <div className={turnedOn.length === people.length ? "nt ok" : "nt err"} role="status">
            {t("twoFactor.keys.done", { n: turnedOn.length, total: people.length })}
            {useful.some((p) => of(p.id).state === "lost") && <> {t("twoFactor.keys.lostNote")}</>}
          </div>
        ) : (
          <div className="nt" role="status">
            {reading ? why : t("twoFactor.keys.once")}
            {!reading && noKey.length > 0 && (
              <>
                {" "}
                <Button
                  small
                  onClick={() => {
                    setKeys((was) => new Map([...was].filter(([, key]) => key.error === undefined)));
                    setAsked(noKey);
                  }}
                >
                  {t("twoFactor.keys.again", { n: noKey.length })}
                </Button>
              </>
            )}
          </div>
        )}
        <div className="tfa-two">
          <div className="tfa-col">
            {people.length >= LONG_LIST && (
              <SearchBox value={q} placeholder={t("twoFactor.users.find")} onChange={setQ} />
            )}
            <ul className="tfa-keys">
              {shown.map((p) => {
                const { text, bad } = status(p);
                const secret = visible(p);
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      className={p.id === openId ? "tfa-row on" : "tfa-row"}
                      aria-pressed={p.id === openId}
                      disabled={secret === undefined}
                      title={secret === undefined ? text : t("twoFactor.keys.showQr")}
                      onClick={() => {
                        setOpenId(p.id);
                        save([p]);
                      }}
                    >
                      <span className="tfa-who">
                        <b>{p.login}</b>
                        <span className={bad ? "tfa-bad" : of(p.id).state === "ready" ? "sub" : "tfa-on"}>{text}</span>
                      </span>
                      {secret !== undefined && <code dir="ltr">{inGroups(secret)}</code>}
                    </button>
                  </li>
                );
              })}
              {!shown.length && <li className="sub">{t("common.nothing")}</li>}
            </ul>
            <p className="sub">{t("twoFactor.keys.count", { n: shown.length, total: people.length })}</p>
          </div>
          <div className="tfa-col">
            {open && openKey !== undefined ? (
              <>
                <div className="tfa-name">{open.login}</div>
                <KeyView login={open.login} secret={openKey} onCopied={() => save([open])} />
              </>
            ) : (
              <p className="sub">{t("twoFactor.keys.choose")}</p>
            )}
          </div>
        </div>
      </Dialog>
      {(asking || held) && (
        <CloseQuestion
          n={unsaved.length || people.length}
          held={held}
          onStay={() => setAsking(false)}
          onLeave={onClose}
        />
      )}
    </>
  );
}
