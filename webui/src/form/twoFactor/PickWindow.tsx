import { useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { Dialog } from "../../ui/Dialog";
import { Pager } from "../../ui/Pager";
import { matches } from "../../ui/pages";
import { SearchBox } from "../../ui/SearchBox";
import { usePages } from "../../ui/usePages";
import { ProblemNote } from "./ProblemNote";
import { peopleQuery, useTwoFactorRights, type Person } from "./queries";
import { useDisableMany } from "./useDisableMany";

const FILTERS = ["all", "on", "off"] as const;
type Filter = (typeof FILTERS)[number];
const fits = (filter: Filter, { on }: Person) => filter === "all" || on === (filter === "on");

interface Props {
  picked: ReadonlySet<string>;
  onPick: (ids: ReadonlySet<string>) => void;
  /** Этим пользователям включают 2FA: дальше — их ключи */
  onEnable: (people: readonly Person[]) => void;
  onClose: () => void;
}
/** Пользователи и их 2FA: поиск, отбор, отметки, «Включить» и «Выключить». */
export function PickWindow({ picked, onPick, onEnable, onClose }: Props) {
  const t = useT();
  const problemText = useProblemText();
  const system = useSystem();
  const { selectMax } = system.limits;
  const { myId, admin } = useTwoFactorRights();
  const { data, error, refetch, isFetching } = useQuery(peopleQuery(system));
  const { busy, problems, run } = useDisableMany();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [asking, setAsking] = useState(false);
  // Фокус уже у окна с ключами
  const moved = useRef(false);

  const people = data ?? [];
  // Сервер состояния не называет — отбирать не по чему
  const known = people.some((p) => p.on !== undefined);
  const named = people.filter((p) => matches(q, p.login, p.name));
  const found = named.filter((p) => fits(filter, p));
  const pages = usePages(found);
  const offReason = (p: Person) =>
    p.id === myId ? t("twoFactor.users.notMe") : p.admin && !admin ? t("twoFactor.adminOnly") : undefined;
  const free = (list: readonly Person[]) => list.filter((p) => offReason(p) === undefined);
  const chosen = free(people).filter((p) => picked.has(p.id));
  const shown = new Set(found);
  const hidden = chosen.filter((p) => !shown.has(p)).length;
  const toEnable = chosen.filter((p) => p.on !== true);
  const toDisable = chosen.filter((p) => p.on !== false);
  const turn = (list: readonly Person[], on: boolean) => {
    const next = new Set(chosen.map((p) => p.id));
    for (const { id } of list)
      if (on) next.add(id);
      else next.delete(id);
    onPick(next);
  };
  const narrow = (set: () => void) => {
    set();
    pages.setPage(1);
  };
  /** Почему кнопка не нажимается; none — причина, когда таких среди отмеченных нет */
  const whyNot = (list: readonly Person[], none: string) =>
    list.length === 0 ? none : list.length > selectMax ? t("twoFactor.users.tooMany", { n: selectMax }) : undefined;
  const noEnable = whyNot(toEnable, t("twoFactor.users.pickOff"));
  const noDisable = whyNot(toDisable, t("twoFactor.users.pickOn"));

  const turnOff = async () => {
    const left = await run(toDisable);
    if (left)
      turn(
        toDisable.filter((p) => !left.includes(p)),
        false,
      );
  };
  const selectable = free(found);
  const onPage = free(pages.rows);
  const pagePicked = onPage.filter((p) => picked.has(p.id)).length;
  return (
    <>
      <Dialog
        firm
        className="tfa-users"
        title={t("twoFactor.users.title")}
        onClose={() => {
          if (!busy) onClose();
        }}
        back={() => !moved.current}
        foot={
          <>
            <Button disabled={busy} title={busy ? t("twoFactor.off.wait") : undefined} onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <span className="tfoot-gap" />
            <Button
              busy={busy}
              disabled={noDisable !== undefined}
              title={busy ? t("twoFactor.off.wait") : noDisable}
              onClick={() => setAsking(true)}
            >
              {t("twoFactor.users.off", { n: toDisable.length })}
            </Button>
            <Button
              primary
              disabled={busy || noEnable !== undefined}
              title={busy ? t("twoFactor.off.wait") : noEnable}
              onClick={() => {
                moved.current = true;
                onEnable(toEnable);
              }}
            >
              {t("twoFactor.users.on", { n: toEnable.length })}
            </Button>
          </>
        }
      >
        {problems && <ProblemNote {...problems} />}
        {error && !data ? (
          <div className="nt err" role="alert">
            {t("twoFactor.users.unread", { reason: problemText(error) })}{" "}
            <Button small busy={isFetching} onClick={() => void refetch()}>
              {t("common.retry")}
            </Button>
          </div>
        ) : (
          <>
            <SearchBox
              value={q}
              placeholder={t("twoFactor.users.find")}
              onChange={(next) => narrow(() => setQ(next))}
            />
            <div className="acc-filts">
              {(known ? FILTERS : []).map((id) => (
                <button
                  key={id}
                  type="button"
                  className={id === filter ? "acc-filt on" : "acc-filt"}
                  aria-pressed={id === filter}
                  onClick={() => narrow(() => setFilter(id))}
                >
                  {t(id === "all" ? "access.all" : `twoFactor.state.${id}`)}{" "}
                  <b>{named.filter((p) => fits(id, p)).length}</b>
                </button>
              ))}
            </div>
            <div className="tfa-bar">
              <b>{chosen.length ? t("access.picked", { n: chosen.length }) : t("access.pickedNone")}</b>
              {hidden > 0 && <span className="sub">{t("access.pickedHidden", { n: hidden })}</span>}
              <span className="tfoot-gap" />
              <Button
                small
                disabled={selectable.every((p) => picked.has(p.id))}
                title={selectable.length ? undefined : t("common.nothing")}
                onClick={() => turn(selectable, true)}
              >
                {t("access.pickFound", { n: selectable.length })}
              </Button>
              <Button
                small
                disabled={!chosen.length}
                title={chosen.length ? undefined : t("access.pickedNone")}
                onClick={() => onPick(new Set())}
              >
                {t("access.pickNone")}
              </Button>
            </div>
            <div className="tfa-rows" aria-busy={!data}>
              {!data ? (
                <p className="sub">{t("common.loading")}</p>
              ) : !found.length ? (
                <p className="sub">{t("common.nothing")}</p>
              ) : (
                <table className="acc-tbl">
                  <thead>
                    <tr>
                      <th className="acc-ck">
                        <input
                          type="checkbox"
                          aria-label={t("access.pickPage")}
                          title={t("access.pickPage")}
                          checked={pagePicked > 0 && pagePicked === onPage.length}
                          ref={(el) => {
                            if (el) el.indeterminate = pagePicked > 0 && pagePicked < onPage.length;
                          }}
                          onChange={(e) => turn(onPage, e.target.checked)}
                        />
                      </th>
                      <th>{t("access.login")}</th>
                      <th>{t("access.name")}</th>
                      <th>{t("twoFactor.label")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pages.rows.map((p) => (
                      <Row
                        key={p.id}
                        person={p}
                        mine={p.id === myId}
                        off={offReason(p)}
                        checked={picked.has(p.id)}
                        onTurn={(on) => turn([p], on)}
                      />
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <Pager {...pages} flat emptied={people.length > 0} noun={t("access.unit.users", { n: found.length })} />
          </>
        )}
      </Dialog>
      {asking && (
        <Confirm
          title={t("twoFactor.users.offAsk", { n: toDisable.length })}
          action={t("twoFactor.users.offGo", { n: toDisable.length })}
          cancel={t("common.cancel")}
          onClose={() => setAsking(false)}
          onConfirm={() => void turnOff()}
        >
          <p>{t("twoFactor.users.offText", { n: toDisable.length })}</p>
          <p>{t(toDisable.length === 1 ? "twoFactor.off.key" : "twoFactor.off.keys")}</p>
        </Confirm>
      )}
    </>
  );
}

interface RowProps {
  person: Person;
  mine: boolean;
  /** Почему пользователя не отметить */
  off: string | undefined;
  checked: boolean;
  onTurn: (on: boolean) => void;
}
function Row({ person: { login, name, on }, mine, off, checked, onTurn }: RowProps) {
  const t = useT();
  const id = useId();
  return (
    <tr className={checked && off === undefined ? "sel" : undefined}>
      <td className="acc-ck" title={off}>
        <input
          id={id}
          type="checkbox"
          aria-label={
            off === undefined
              ? t("access.pickUser", { login })
              : t("twoFactor.users.cannotPick", { login, reason: off })
          }
          disabled={off !== undefined}
          checked={checked && off === undefined}
          onChange={(e) => onTurn(e.target.checked)}
        />
      </td>
      <td title={login}>
        <label htmlFor={id}>{login}</label>
        {mine && <span className="sub tfa-you">{t("twoFactor.users.you")}</span>}
      </td>
      <td title={name}>{name}</td>
      <td>
        {on !== undefined && (
          <span className={on ? "tfa-on" : "sub"}>{t(on ? "twoFactor.state.on" : "twoFactor.state.off")}</span>
        )}
      </td>
    </tr>
  );
}
