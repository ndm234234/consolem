import { useId, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { isScenario } from "../model";
import { useLists } from "../queries";
import { inputMs, todayIso } from "../../../core/zone";
import { useNow } from "../../../core/now";
import { useRuleActions } from "../useRuleActions";
import { clearMarks } from "../view";
import { nameItems } from "./NameList";
import { Option } from "./Options";

const WHEN = ["hour", "day", "until"] as const;
type When = (typeof WHEN)[number];

function endOf(when: When, until: string): Date {
  // До минуты, как в старой консоли: «до 14:07», а не «до 14:07:31.473»
  if (when === "hour") return new Date(Math.floor((Date.now() + 3_600_000) / 60_000) * 60_000);
  if (when === "until") return new Date(inputMs(until));
  return new Date(inputMs(`${todayIso()}T23:59`));
}

/** Приглушить правила на время. */
export function MuteDialog({ ids, onClose }: { ids: readonly string[]; onClose: () => void }) {
  const t = useT();
  const id = useId();
  const now = useNow(30_000);
  const { rules } = useLists();
  const list = rules.filter((r) => ids.includes(r.id));
  // Работу сценария приглушение не останавливает: в его меню этого пункта тоже нет
  const go = list.filter((r) => !isScenario(r));
  const goIds = go.map((r) => r.id);
  const skipped = list.filter(isScenario);
  const { mute } = useRuleActions();
  const [when, setWhen] = useState<When>("hour");
  const [until, setUntil] = useState("");
  const [reason, setReason] = useState("");
  const past = when === "until" && until !== "" && inputMs(until) <= now;
  const timed = when !== "until" || (until !== "" && !past);
  const ready = timed && go.length > 0;
  const apply = () => {
    if (!ready) return;
    onClose();
    clearMarks();
    void mute(
      goIds,
      endOf(when, until)
        .toISOString()
        .replace(/\.\d{3}Z$/, "Z"),
      reason.trim(),
    );
  };
  return (
    <Dialog
      title={t("rules.muteTitle", { n: go.length })}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.back")}</Button>
          <Button primary disabled={!ready} onClick={apply}>
            {t("rules.muteDo")}
          </Button>
        </>
      }
    >
      <p>{t("rules.muteText")}</p>
      <ul className="bk-del">{nameItems(go, t)}</ul>
      {skipped.length > 0 && (
        <>
          <p>{t("rules.mute.skipped")}</p>
          <ul className="bk-del">{nameItems(skipped, t)}</ul>
        </>
      )}
      <div className="rl-opts" role="radiogroup" aria-label={t("rules.muteDo")}>
        {WHEN.map((w) => (
          <Option
            key={w}
            name="when"
            on={w === when}
            title={t(`rules.mute.${w}`)}
            onPick={() => setWhen(w)}
            {...(w === "until" &&
              when === w && {
                sub: (
                  <input
                    type="datetime-local"
                    aria-label={t("rules.mute.date")}
                    value={until}
                    onChange={(e) => setUntil(e.target.value)}
                  />
                ),
              })}
          />
        ))}
      </div>
      <div className="g" style={{ marginTop: 10 }}>
        <div>
          <label htmlFor={id}>{t("rules.mute.reason")}</label>
          <input
            id={id}
            type="text"
            value={reason}
            placeholder={t("rules.mute.reasonHint")}
            onChange={(e) => setReason(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") apply();
            }}
          />
        </div>
      </div>
      {!timed && (
        <p className="sub" role="status">
          {t("rules.mute.past")}
        </p>
      )}
      <p className="sub">{t("rules.muteNote")}</p>
    </Dialog>
  );
}
