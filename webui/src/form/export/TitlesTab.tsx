import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Card, Check, Errors, Labelled, Line, NumberInput, Select } from "./fields";
import { hasSoftTitles, NUMBERS, type Order } from "./order";
import type { Ordering } from "./useOrder";

const FIELDS: Record<string, MessageKey> = {
  dateTime: "exp.title.dateTime",
  shortName: "exp.title.shortName",
  cameraName: "exp.title.cameraName",
  coordinates: "exp.title.coordinates",
  user: "exp.title.user",
  bookmark: "exp.title.bookmark",
};
export function useTitleName() {
  const t = useT();
  return (id: string) => {
    const key = FIELDS[id];
    return key ? t(key) : id;
  };
}

export function TitlesTab({ ordering }: { ordering: Ordering }) {
  const t = useT();
  const titleName = useTitleName();
  const { feature } = useSystem();
  const { order, set, frame, reference, errorsAt } = ordering;
  const soft = hasSoftTitles(order, reference);
  const fonts = reference.fonts.flatMap(({ id, sizes }) => sizes.map((size) => ({ family: id, size })));
  const fontId = (font: Order["font"]) => (font ? `${font.family}, ${String(font.size)}` : "");
  const overlay = (value: Order["overlay"], change: (v: Order["overlay"]) => void) => (
    <Select
      label={t("exp.overlay")}
      value={soft ? value : "burned"}
      options={(soft ? (["soft", "burned"] as const) : (["burned"] as const)).map(
        (v) => [v, t(`exp.overlay.${v}`)] as const,
      )}
      disabled={!soft}
      onChange={(v) => {
        change(v === "soft" ? "soft" : "burned");
      }}
    />
  );
  return (
    <>
      <Card title={t("exp.mainTitles")}>
        <div className="exp-checks">
          {reference.titleFields.map((id) => (
            <Check
              key={id}
              label={titleName(id)}
              checked={order.titles.includes(id)}
              onChange={(on) => {
                set({ titles: on ? [...order.titles, id] : order.titles.filter((x) => x !== id) });
              }}
            />
          ))}
        </div>
        <div className="g" style={{ marginBlockStart: 10 }}>
          <Labelled label={t("tpl.font")}>
            {(id) => (
              <select
                id={id}
                value={fontId(order.font)}
                onChange={(e) => {
                  set({ font: fonts.find((f) => fontId(f) === e.target.value) ?? null });
                }}
              >
                {fonts.map((f) => (
                  <option key={fontId(f)}>{fontId(f)}</option>
                ))}
              </select>
            )}
          </Labelled>
          <div>
            <label>{t("exp.colors")}</label>
            <div className="live-row">
              {(["color", "background"] as const).map((field) => (
                <input
                  key={field}
                  type="color"
                  className="exp-swatch"
                  aria-label={t(`exp.${field}`)}
                  value={order[field].toLowerCase()}
                  onChange={(e) => {
                    set({ [field]: e.target.value });
                  }}
                />
              ))}
              <span className="sub">{t("exp.backgroundAlpha", { n: order.alpha })}</span>
            </div>
          </div>
        </div>
        <Line label={t("exp.alpha")} error={<Errors ordering={ordering} list={errorsAt(NUMBERS.alpha)} />}>
          <NumberInput
            label={t("exp.alpha")}
            value={order.alpha}
            onChange={(n) => {
              set({ alpha: n });
            }}
          />
        </Line>
        <Line label={t("exp.overlay")} help={soft ? "" : t(frame ? "exp.burnedFrame" : "exp.burnedFormat")} off={!soft}>
          {overlay(order.overlay, (v) => {
            set({ overlay: v });
          })}
        </Line>
        <Errors ordering={ordering} list={errorsAt("/titles").filter((e) => e.field !== NUMBERS.alpha)} />
      </Card>
      {feature("exportEventTitles") && (
        <Card title={t("exp.eventTitles")}>
          <div className="exp-ln">
            <Check
              label={t("exp.eventTitlesAdd")}
              checked={order.eventTitles}
              onChange={(eventTitles) => {
                set({ eventTitles });
              }}
            />
          </div>
          {order.eventTitles && (
            <Line label={t("exp.overlay")} off={!soft}>
              {overlay(order.eventOverlay, (v) => {
                set({ eventOverlay: v });
              })}
            </Line>
          )}
        </Card>
      )}
    </>
  );
}
