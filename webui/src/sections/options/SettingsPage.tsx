import { useQuery } from "@tanstack/react-query";
import { referenceQuery } from "../../core/kinds/queries";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useT } from "../../core/i18n/I18n";
import { setQuery, useTreeFilter } from "../../tree/filter";
import { Icon } from "../../ui/Icon";
import { Categories } from "./bookmarks/Categories";
import { hitsOf, isPageHit } from "./find";
import type { Page } from "./pages";
import { PlaceRow } from "./PlaceRow";
import { ServerZones } from "./ServerZones";
import { SettingRow } from "./SettingRow";
import { SETTINGS } from "./settings";
import { presetsOf } from "./watermark";
import { useDomainSchema, usePolicy, useShownDomains } from "./useSettings";
import { declared } from "./values";
import { Where } from "./Where";

/** Страница опций домена или рабочего места. target — опция, к которой пришли. */
export function SettingsPage({ page, target }: { page: Page; target: string | undefined }) {
  const t = useT();
  const policy = usePolicy();
  const policyFields = useQuery(referenceQuery).data?.access.policyFields;
  const { feature } = useSystem();
  const schema = useDomainSchema();
  const domains = useShownDomains();
  const q = useTreeFilter((s) => s.q);
  const place = page.group === "place";
  if (!place && !domains.length) return null;
  const hasPresets = domains.some((d) => presetsOf(d).length > 0);
  const all = SETTINGS.filter((s) => s.page === page.id && (!s.feature || feature(s.feature))).flatMap((s) => {
    if (place) return s;
    // Нет поля у политики — это «предупредить администраторов»; показываем, если система исполняет поле
    if (s.policy === "integrityAction" && policy && policyFields?.includes(s.policy)) return s;
    // Нет списка наборов у домена — выбора знака нет
    if (s.control.type === "watermark" && !hasPresets) return [];
    // Без требования у ролей и пользователей (0.99.0) у 2FA прежние подпись и значение «Не требуется»
    if (s.id === "sec.2fa" && s.control.type === "select" && !feature("accessTwoFactorRule")) {
      const options = s.control.options.map(([v, l]) => [v, v === "off" ? "opt.notRequired" : l] as const);
      const plain = { ...s, control: { ...s.control, options } };
      delete plain.help;
      return declared(plain, schema, policy, policyFields) ?? [];
    }
    return declared(s, schema, policy, policyFields) ?? [];
  });
  const settings = hitsOf(page, all, q, t);
  const Row = place ? PlaceRow : SettingRow;
  const cards = [...new Set(settings.map((s) => s.card))];
  return (
    <>
      <Where place={place} />
      {page.id === "audio" && (
        <div className="op-where op-note-audio">
          <Icon name="volume-2" />
          <span>{t("opt.audioNote")}</span>
        </div>
      )}
      {q && (
        <p className="sub op-found">
          {t("opt.found", { n: settings.length, total: all.length })} ·{" "}
          <button type="button" className="lk lk-act" onClick={() => setQuery("")}>
            {t("opt.showAll")}
          </button>
        </p>
      )}
      {cards.map((card) => (
        <div key={card} className="card">
          <div className="ch">{t(card)}</div>
          <div className="cb">
            <div className="op-list">
              {settings
                .filter((s) => s.card === card)
                .map((s) => (
                  <Row key={s.id} setting={s} flash={s.id === target} />
                ))}
            </div>
            {card === "opt.card.sync" && !q && <p className="sub op-card-note">{t("opt.time.interop")}</p>}
          </div>
        </div>
      ))}
      {page.id === "ntp" && isPageHit(page, q, t) && <ServerZones />}
      {page.id === "marks" && isPageHit(page, q, t) && <Categories />}
      {page.id === "sec" && policy && <p className="sub">{t("opt.policyNote")}</p>}
      {page.id === "mail" && (
        <>
          <p className="sub">{t("opt.mailNote")}</p>
          <p className="sub">{t("opt.mailSmtp")}</p>
        </>
      )}
    </>
  );
}
