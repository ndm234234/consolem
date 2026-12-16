import { useMutation } from "@tanstack/react-query";
import { testCatalog } from "../../core/api/gen/contract";
import type { CatalogTestRequest } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { useAccess } from "./AccessProvider";
import { equal, type Catalog } from "./model";
import "./catalog.css";

type Form = Pick<Catalog, "host" | "port" | "ssl" | "bindDn" | "baseDn" | "password">;
/** Что проверить: данные формы. saved — каталог на сервере, чей пароль ещё подходит. */
export function testOf(form: Form, saved?: Catalog): CatalogTestRequest {
  const { host, port, ssl, bindDn, baseDn, password } = form;
  return {
    ...(saved && { catalogId: saved.id }),
    host: host.trim(),
    port,
    ssl,
    bindDn: bindDn.trim(),
    baseDn: baseDn.trim(),
    ...(password && { password }),
  };
}

const REASONS = ["host", "tls", "credentials", "baseDn"] as const;
/** Проверка подключения. Итог виден, пока данные те же: правка любого поля его стирает. */
export function useCatalogTest() {
  const t = useT();
  const problemText = useProblemText();
  const { can } = useSystem();
  const { admin } = useAccess();
  // Пароль в памяти не задерживается
  const run = useMutation({ mutationFn: (asked: CatalogTestRequest) => testCatalog(asked), gcTime: 0 });
  /** Почему проверить нельзя. Сохранённый пароль сервер шлёт только туда, куда его задали. */
  const off = (asked: CatalogTestRequest, saved?: Catalog) => {
    if (!admin) return t("ldap.test.adminOnly");
    if (!asked.host || !asked.bindDn || !asked.baseDn) return t("ldap.test.fill");
    const keys = ["host", "port", "ssl", "bindDn"] as const;
    const known = !!saved?.hasPassword && keys.every((key) => saved[key] === asked[key]);
    return asked.password || known ? null : t("ldap.test.password");
  };
  const answer = (asked: CatalogTestRequest): { tone: "ok" | "bad" | "sub"; text: string } | null => {
    if (!run.variables || !equal(run.variables, asked)) return null;
    if (run.isPending) return { tone: "sub", text: t("ldap.test.busy") };
    if (run.error) return { tone: "bad", text: problemText(run.error) };
    if (run.data.ok) return { tone: "ok", text: t("ldap.test.ok") };
    const reason = REASONS.find((x) => x === run.data.reason) ?? "other";
    return { tone: "bad", text: t("ldap.test.fail", { why: t(`ldap.test.${reason}`) }) };
  };
  return { can: can("testCatalog"), busy: run.isPending, start: run.mutate, off, answer };
}
export type CatalogTest = ReturnType<typeof useCatalogTest>;

export function TestAnswer({ test, asked }: { test: CatalogTest; asked: CatalogTestRequest }) {
  const answer = test.answer(asked);
  return (
    <span role="status" className={answer?.tone}>
      {answer?.text}
    </span>
  );
}
/** Кнопка «Проверить подключение» и итог рядом с ней. */
export function TestLine({ form, saved }: { form: Form; saved?: Catalog | undefined }) {
  const t = useT();
  const test = useCatalogTest();
  if (!test.can) return null;
  const asked = testOf(form, saved);
  const off = test.off(asked, saved);
  return (
    <div className="ldap-test">
      <Button small busy={test.busy} disabled={off !== null} onClick={() => test.start(asked)}>
        {t("ldap.test")}
      </Button>
      {off ? <span className="sub">{off}</span> : <TestAnswer test={test} asked={asked} />}
    </div>
  );
}
