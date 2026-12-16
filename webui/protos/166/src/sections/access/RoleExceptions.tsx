import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Popover } from "../../ui/Popover";
import { useAccess } from "./AccessProvider";
import { LevelSelect } from "./Controls";
import { dropException, setObjectLevel } from "./edits";
import { reveal, useFlashKey } from "./flash";
import { notStopped, stopped } from "./issues";
import { TargetIcon } from "./Ici";
import { effective, matters, rank, roleLevel, type Effective, type Target } from "./levels";
import { List } from "./List";
import { equal, roleOf, type AccessRole, type User } from "./model";
import { Card } from "./Page";
import { useDomainTargets } from "./targets";
import { useDomainName } from "./useDomainName";
import { useObjectKind } from "./useObjectKind";
import { useOneClass, useWords } from "./useWords";
import { SourceText } from "./Why";

interface Props {
  role: AccessRole;
  locked: boolean;
}
/** Роль, «Исключения»: значение для одного объекта вместо значения его папок. */
export function RoleExceptions({ role, locked }: Props) {
  const t = useT();
  const kind = useObjectKind();
  const domain = useDomainName();
  const targets = useDomainTargets();
  const [added, setAdded] = useState<readonly string[]>([]);
  const { change } = useAccess();
  if (role.global.unr) return <div className="nt">{t("access.adminExceptions")}</div>;
  const has = (x: Target) => role.objectAccess[x.id] !== undefined || added.includes(x.id);
  const items = targets?.filter(has) ?? [];
  const add = !locked && targets && (
    <Popover
      gap={4}
      className="acc-menu"
      button={
        <Button small primary>
          {t("access.addException")}
        </Button>
      }
    >
      <Finder targets={targets.filter((x) => !has(x))} onPick={(id) => setAdded([...added, id])} />
    </Popover>
  );
  return (
    <>
      <p className="acc-hint">{t("access.exceptionsHint")}</p>
      {!targets ? (
        <p className="sub">{t("common.loading")}</p>
      ) : !items.length ? (
        <div className="card">
          <div className="cb acc-empty">
            <p>{t("access.noExceptions")}</p>
            {add}
          </div>
        </div>
      ) : (
        <Card title={t("access.titleIn", { title: t("access.exceptions"), domain })} head={add}>
          <List
            name="acc:exceptions"
            items={items}
            unit="access.unit.exceptions"
            text={(x) => [x.short, x.name, kind(x).name]}
            placeholder={t("access.searchObject")}
            empty={t("common.nothing")}
            head={() => (
              <tr>
                <th>№</th>
                <th>{t("access.object")}</th>
                <th>{t("access.exceptionHead")}</th>
                <th />
              </tr>
            )}
            row={(x) => (
              <ExceptionRow
                key={x.id}
                role={role}
                target={x}
                locked={locked}
                onDrop={() => {
                  setAdded(added.filter((id) => id !== x.id));
                  change(dropException(role.id, x.id));
                }}
              />
            )}
          />
        </Card>
      )}
    </>
  );
}

const FOUND = 40;
function Finder({ targets, onPick }: { targets: readonly Target[]; onPick: (id: string) => void }) {
  const t = useT();
  const words = useWords();
  const kind = useObjectKind();
  const [q, setQ] = useState("");
  const word = q.trim().toLowerCase();
  const found = targets.filter(
    (x) => !word || `${x.name}\n${x.short ?? ""}\n${kind(x).name}`.toLowerCase().includes(word),
  );
  return (
    <div className="acc-expick">
      <input
        type="search"
        value={q}
        placeholder={t("access.findObject")}
        aria-label={t("access.findObject")}
        onChange={(e) => setQ(e.target.value)}
      />
      <div>
        {found.slice(0, FOUND).map((x) => (
          <button key={x.id} type="button" className="mi" onClick={() => onPick(x.id)}>
            {x.short ? `${x.short}. ${x.name}` : x.name}
            <small>
              {kind(x).name}
              {x.folders.length > 0 && ` · ${x.folders.map(words.place).join(", ")}`}
            </small>
          </button>
        ))}
        {found.length > FOUND && <div className="acc-mi-h">{t("access.refine", { n: found.length - FOUND })}</div>}
        {!found.length && <div className="acc-mi-h">{t("common.nothing")}</div>}
      </div>
    </div>
  );
}

function ExceptionRow({ role, target, locked, onDrop }: Props & { target: Target; onDrop: () => void }) {
  const t = useT();
  const { name } = useObjectKind()(target);
  const { server, world, state } = useAccess();
  const key = useFlashKey();
  const isWeak = () =>
    target.classes.some((c) => role.objectAccess[target.id]?.[c] && notStopped(world, state, role, target, c).length);
  const flash = key === `obj|${role.id}|${target.id}` || (key === `weak|${role.id}` && isWeak());
  const edited = !equal(roleOf(server, role.id)?.objectAccess[target.id], role.objectAccess[target.id]);
  return (
    <tr className={[edited && "chg", flash && "acc-flash"].filter(Boolean).join(" ")} ref={flash ? reveal : undefined}>
      <td className="acc-num">{target.short}</td>
      <td className="acc-cam">
        <TargetIcon target={target} />
        {` ${target.name}`}
        <small className="acc-cmt">{name}</small>
      </td>
      <td className="acc-ex">
        {target.classes.map((cls) => (
          <ExceptionCell key={cls} role={role} target={target} cls={cls} locked={locked} />
        ))}
      </td>
      <td style={{ textAlign: "end" }}>
        {!locked && (
          <Button small title={t("access.dropExceptionHint")} onClick={onDrop}>
            {t("access.drop")}
          </Button>
        )}
      </td>
    </tr>
  );
}

function ExceptionCell({ role, target, cls, locked }: Props & { target: Target; cls: string }) {
  const t = useT();
  const one = useOneClass();
  const words = useWords();
  const { world, state, change } = useAccess();
  const { rules, folders } = world;
  const own = role.objectAccess[target.id]?.[cls] ?? "";
  const plain = roleLevel(rules, folders, role, target, cls, true);
  const way = own && Math.sign(rank(rules, cls, own) - rank(rules, cls, plain.level));
  const weak = own ? notStopped(world, state, role, target, cls) : [];
  const cut = own ? stopped(world, state, role, target, cls) : [];
  const level = (u: User, plainRole?: string) =>
    words.level(cls, effective(world, state, u, target, cls, plainRole).level);
  const over = (u: User, e: Effective) => {
    const best = e.parts.find((p) => matters(rules, cls, e, p))?.role.name ?? "";
    return t("access.overBy", { login: u.login, level: words.level(cls, e.level), role: best });
  };
  const lines = (list: readonly User[], line: (u: User) => string) => list.slice(0, 8).map(line).join("\n");
  return (
    <>
      <div className="acc-exrow">
        <span className="acc-exf">{one(cls)}</span>
        <span
          className="sub acc-exwo"
          title={t("access.withoutHint", {
            place:
              plain.from === "folder"
                ? t("access.folderNamed", { name: words.place(plain.folders[0] ?? "") })
                : t("access.fromDefault"),
          })}
        >
          {words.level(cls, plain.level)}{" "}
          <small>
            · <SourceText role={role} cls={cls} object={target.id} at={plain} short />
          </small>
        </span>
        <span className="acc-exarr">→</span>
        <LevelSelect
          cls={cls}
          value={own}
          label={t("access.exceptionFor", { name: target.name, cls: words.cls(cls) })}
          disabled={locked}
          unset={t("access.withoutException", { level: words.level(cls, plain.level) })}
          onChange={(level) => change(setObjectLevel(role.id, target.id, cls, level))}
        />
        {way === 1 && (
          <span className="acc-exdir up" title={t("access.higher")}>
            ↑
          </span>
        )}
        {way === -1 && (
          <span className="acc-exdir dn" title={t("access.lower")}>
            ↓
          </span>
        )}
        {way === 0 && (
          <span className="acc-exdir eq" title={t("access.useless")}>
            =
          </span>
        )}
      </div>
      {weak.length > 0 && (
        <div className="acc-exov" title={lines(weak, (u) => over(u, effective(world, state, u, target, cls)))}>
          {t("access.notStopped", { n: weak.length })}
        </div>
      )}
      {cut.length > 0 && (
        <div className="acc-excut" title={lines(cut, (u) => `${u.login}: ${level(u, role.id)} → ${level(u)}`)}>
          {t("access.stopped", { n: cut.length })}
        </div>
      )}
    </>
  );
}
