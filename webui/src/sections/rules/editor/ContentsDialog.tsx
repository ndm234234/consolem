import type { RuleTarget } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useNav } from "../../../core/nav/nav";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { useDevices, useDeviceWords } from "../deviceMap";
import type { TargetUse } from "../targetWords";
import type { RuleWords } from "../words";
import { LinkDot } from "./LinkDot";

interface Props {
  target: RuleTarget;
  kinds: readonly string[];
  words: RuleWords;
  use: TargetUse;
  onEdit: () => void;
  onClose: () => void;
}
/** Что сейчас входит в цель: области раскрыты в устройства. */
export function ContentsDialog({ target, kinds, words, use, onEdit, onClose }: Props) {
  const t = useT();
  const go = useNav((s) => s.go);
  const map = useDevices(kinds);
  const { where, down, anyOff } = useDeviceWords(map);
  const found = words.devices(target, kinds);
  const list = found.flatMap((u) => map?.byId.get(u.uid) ?? []);
  const areas = target.include.filter((i) => i.area !== undefined);
  return (
    <Dialog
      wide
      title={t("rules.target.compN", { n: found.length })}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.close")}</Button>
          <Button primary onClick={onEdit}>
            {t("rules.edit")}
          </Button>
        </>
      }
    >
      <p>
        {words.target(target, kinds, use)}
        {down(list) && ` · ${down(list)}`}
      </p>
      {anyOff(list) && <p className="sub rl-dis-nt">{t("rules.down.offNote")}</p>}
      {areas.length > 0 && (
        <ul className="rl-notes">
          {areas.map((a) => (
            <li key={a.uid}>
              {t("rules.target.areaNote", {
                area: words.area(a.area ?? "", a.uid),
                what: words.count(words.inside(a.area ?? "", a.uid, kinds)?.length ?? 0, kinds),
              })}
            </li>
          ))}
        </ul>
      )}
      <ul className="rl-complist">
        {map &&
          list.map((u) => (
            <li className="rl-comp" key={u.uid}>
              <LinkDot state={map.state(u)} />
              <button
                type="button"
                className="lk"
                onClick={() => {
                  onClose();
                  go({ app: "hw", node: u.uid, tab: "gen" }, { link: true });
                }}
              >
                {u.name}
              </button>
              <small>{where(u)}</small>
            </li>
          ))}
        {map && !list.length && <li className="sub">{t("rules.target.empty")}</li>}
      </ul>
      {target.exclude.length > 0 && (
        <p className="sub">{t("rules.target.excluded", { names: target.exclude.map(words.unit).join(", ") })}</p>
      )}
    </Dialog>
  );
}
