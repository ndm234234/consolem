import { useId, useState, type ReactNode } from "react";
import { scheduleDelete } from "../../core/deletion/deletion";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { ButtonChevron } from "../../ui/Chevron";
import { Confirm } from "../../ui/Confirm";
import { Dialog } from "../../ui/Dialog";
import { Menu, type MenuEntry } from "../../ui/Menu";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { catalogUsers, deleteCatalog, entryLoss, withoutPassword } from "./catalogDelete";
import { TestAnswer, testOf, useCatalogTest } from "./CatalogTest";
import { startCopy } from "./CatalogWizard";
import { lockout } from "./guard";
import { lossOf } from "./loss";
import { catalogOf, roleOf, type Catalog } from "./model";
import { useSync } from "./SyncState";
import { useRich } from "./useRich";
import "./catalog.css";

/** Что делают с каталогом: пункты меню и их окна. */
export function useCatalogActions(catalog: Catalog): { items: MenuEntry[]; windows: ReactNode } {
  const t = useT();
  const { can } = useSystem();
  const { server, state, admin } = useAccess();
  const [open, setOpen] = useState<"test" | "delete" | null>(null);
  const close = () => setOpen(null);
  const test = useCatalogTest();
  const sync = useSync(catalog.id);
  const saved = catalogOf(server, catalog.id);
  const asked = testOf(catalog, saved);
  const off = test.off(asked, saved);
  const write = can("applyAccess");
  const items: MenuEntry[] = [
    ...(test.can
      ? [
          {
            id: "test",
            label: t("ldap.test"),
            disabled: off !== null || test.busy,
            title: off ?? undefined,
            onPick: () => {
              setOpen("test");
              test.start(asked);
            },
          },
        ]
      : []),
    ...(sync.can
      ? [
          catalog.status === "run" && sync.canStop
            ? {
                id: "stop",
                label: t("ldap.stop"),
                disabled: sync.busy || !!sync.stopOff,
                title: sync.stopOff,
                onPick: sync.stop,
              }
            : {
                id: "sync",
                label: t("ldap.sync"),
                disabled: sync.busy || catalog.status === "run" || !!sync.off,
                title: sync.off,
                onPick: sync.run,
              },
        ]
      : []),
    ...(write
      ? [
          {
            id: "copy",
            label: t("ldap.copy"),
            disabled: !admin,
            title: admin ? undefined : t("ldap.guarded"),
            onPick: () => startCopy(catalog, state, admin, t),
          },
          { id: "gap", gap: true as const },
          {
            id: "delete",
            label: t("ldap.delete"),
            danger: true,
            disabled: !admin,
            title: !admin ? t("ldap.guarded") : undefined,
            onPick: () => setOpen("delete"),
          },
        ]
      : []),
  ];
  const windows = (
    <>
      {open === "test" && (
        <Dialog
          title={t("access.catalogTitle", { name: catalog.name })}
          onClose={close}
          foot={
            <Button primary onClick={close}>
              {t("common.close")}
            </Button>
          }
        >
          <p className="sub">{`${asked.host}:${String(asked.port)}${asked.ssl ? " · SSL" : ""}`}</p>
          <div className="ldap-test">
            <TestAnswer test={test} asked={asked} />
          </div>
        </Dialog>
      )}
      {open === "delete" && <DeleteCatalog catalog={catalog} onClose={close} />}
    </>
  );
  return { items, windows };
}
export function CatalogActions({ catalog }: { catalog: Catalog }) {
  const t = useT();
  const { items, windows } = useCatalogActions(catalog);
  if (!items.length) return null;
  return (
    <>
      <Menu
        look="wide"
        button={
          <Button small>
            {t("access.actions")}
            <ButtonChevron />
          </Button>
        }
        items={items}
      />
      {windows}
    </>
  );
}

/** Удалить каталог: его пользователи и группы по умолчанию уходят с ним. Потом — отсчёт, после него — черновик. */
function DeleteCatalog({ catalog, onClose }: { catalog: Catalog; onClose: () => void }) {
  const t = useT();
  const rich = useRich();
  const { state, myId, today, change } = useAccess();
  const group = useId();
  const [withPeople, setWithPeople] = useState(true);
  const { id, name } = catalog;
  const users = state.users.filter((u) => u.catalogId === id);
  const groups = state.groups.filter((g) => g.source?.catalogId === id);
  const doomed = withPeople ? catalogUsers(state, id, myId).map((u) => u.id) : [];
  const edit = deleteCatalog(id, withPeople ? doomed : null);
  const after = edit(state);
  const locked = lockout(state, after, myId, today);
  const loss = lossOf(state, after, today);
  const entry = entryLoss(state, after, id, today);
  const why = locked ? t(`access.lockout.${locked}`) : entry.noAdmin ? t("ldap.delete.noAdmin") : undefined;
  const mine = users.find((u) => u.id === myId);
  const lostRoles = loss.roles
    .map(([r, n]) => t("access.lossRole", { name: roleOf(state, r)?.name ?? r, n }))
    .join(", ");
  const choice = (on: boolean, text: string) => (
    <label className="acc-chk">
      <input type="radio" name={group} checked={withPeople === on} onChange={() => setWithPeople(on)} /> {text}
    </label>
  );
  return (
    <Confirm
      title={t("ldap.delete.ask", { name })}
      action={t("delete.action")}
      danger
      off={why}
      warn={why ?? (mine && withoutPassword(mine) ? t("ldap.delete.mePassword") : undefined)}
      count={1 + doomed.length}
      {...(doomed.length > 0 && { countText: t("ldap.delete.count", { n: doomed.length }) })}
      onClose={onClose}
      onConfirm={() =>
        scheduleDelete([id, ...doomed], t("ldap.delete.label", { name }), () => {
          if (change(edit)) toast(t("ldap.deleted", { name }));
        })
      }
    >
      <div className="ldap-del">
        {users.length + groups.length > 0 && (
          <>
            <p>{t("ldap.delete.has", { users: users.length, groups: groups.length })}</p>
            <div role="radiogroup" aria-label={t("ldap.delete.what")}>
              {choice(true, t("ldap.delete.with"))}
              {choice(false, t("ldap.delete.keep"))}
            </div>
            {withPeople && mine && <p className="sub">{t("ldap.delete.me")}</p>}
            {loss.users > 0 && <p>{t("access.lossRoles", { n: loss.users, list: lostRoles })}</p>}
            {entry.lost > 0 && (
              <p>
                {rich("ldap.delete.login", { n: entry.lost, all: users.length })}
                {entry.already > 0 && (
                  <small className="acc-cmt">{t("ldap.delete.noLogin", { n: entry.already })}</small>
                )}
              </p>
            )}
          </>
        )}
        <p className="sub">{t("ldap.delete.draft")}</p>
      </div>
    </Confirm>
  );
}
