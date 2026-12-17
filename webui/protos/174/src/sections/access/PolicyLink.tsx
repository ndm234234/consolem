import { useT } from "../../core/i18n/I18n";
import { useNav } from "../../core/nav/nav";

/** К опции «Двухфакторная аутентификация» в «Безопасности». */
export function PolicyLink() {
  const t = useT();
  const go = useNav((s) => s.go);
  return (
    <button type="button" className="lk" onClick={() => go({ app: "sys", option: "sec.2fa" }, { link: true })}>
      {t("tfaRule.role.openPolicy")}
    </button>
  );
}
