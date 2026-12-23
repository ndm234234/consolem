import { useQuery } from "@tanstack/react-query";
import { useT } from "../core/i18n/I18n";
import { meQuery } from "../core/kinds/queries";
import { Button } from "../ui/Button";
import { Toasts } from "../ui/ToastList";
import { ActAs } from "./ActAs";
import { useExit } from "./login/useExit";

/** Роли не дают входа в консоль: вместо неё — причина и выход. */
export function NoAccess() {
  const t = useT();
  const login = useQuery(meQuery).data?.login ?? "";
  const exit = useExit();
  return (
    <>
      <main className="card" style={{ maxWidth: 560, margin: "20vh auto", padding: "20px 24px" }}>
        <h1>{t("rights.closed.title")}</h1>
        <p>{t("rights.closed.text", { login })}</p>
        <ActAs />
        {exit && <Button onClick={exit.leave}>{t("rail.exit")}</Button>}
      </main>
      {exit?.question}
      <Toasts count={0}>{null}</Toasts>
    </>
  );
}
