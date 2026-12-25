import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import { NumberRow, RangeRow, Section, SwitchRow } from "./rows";
import { type Props } from "./sections";

const EXAMPLES = ["det.meta.exampleEn1", "det.meta.exampleEn2", "det.meta.exampleEn3"] as const;
/** Запрос не латиницей: нейросеть понимает только английский (модель Florence-2). */
const notLatin = (q: string) => /[^ -~]/.test(q);
/** Мета-детектор: ищет на кадре то, что описали словами. mode — «Режим» между условиями и поиском. */
export function MetaSections({ settings: { values, set, open, label }, mode }: Props & { mode?: ReactNode }) {
  const t = useT();
  const saved = Array.isArray(values["metaQueries"]) ? values["metaQueries"].map(String) : [];
  const count = saved.filter((q) => q.trim()).length;
  const num = (name: string, byDefault: number) => (typeof values[name] === "number" ? values[name] : byDefault);
  const search = values["metaSearch"] === true;
  const skip = values["metaSkipSimilar"] !== false;
  return (
    <>
      <Section title={t("det.meta.what")}>
        <p className="sub">{t("det.meta.lead")}</p>
        {EXAMPLES.map((example, i) => [
          <div className="mq-row" key={example}>
            <span className="mq-n">{i + 1}</span>
            <input
              type="text"
              maxLength={200}
              value={saved[i] ?? ""}
              placeholder={t(example)}
              aria-label={t("det.meta.query", { n: i + 1 })}
              disabled={!open("metaQueries")}
              onChange={(e) => {
                const next = EXAMPLES.map((_, j) => (j === i ? e.target.value : (saved[j] ?? "")));
                // Пустые в конце не храним; пустая в середине держит место, пока её не заполнят
                set("metaQueries", next.slice(0, next.findLastIndex((q) => q !== "") + 1));
              }}
            />
          </div>,
          notLatin(saved[i] ?? "") && (
            <p className="sub mq-ru" role="status" key={`${example}-ru`}>
              {t("det.meta.notEnglish")}
            </p>
          ),
        ])}
        <p className="sub mq-cnt">
          <FormattedMessage id="det.meta.count" values={{ n: count, b: (p) => <b>{p}</b> }} />
        </p>
        <p className="sub mq-ex">{t("det.meta.examplesRu")}</p>
        {!count && <div className="nt">{t("det.meta.none")}</div>}
        <details className="mq-tip">
          <summary>{t("det.meta.how")}</summary>
          <ol className="sub">
            <li>{t("det.meta.how1")}</li>
            <li>{t("det.meta.how2")}</li>
            <li>{t("det.meta.how3")}</li>
            <li>{t("det.meta.how4")}</li>
          </ol>
          <p className="sub">
            <FormattedMessage id="det.meta.howExample" values={{ i: (p) => <i>{p}</i> }} />
          </p>
          <p className="sub">
            <FormattedMessage
              id="det.meta.model"
              values={{
                a: (p) => (
                  <a
                    className="lk"
                    href="https://huggingface.co/microsoft/Florence-2-large"
                    target="_blank"
                    rel="noopener"
                  >
                    {p}
                  </a>
                ),
              }}
            />
          </p>
        </details>
      </Section>
      <Section title={t("det.conditions")}>
        <RangeRow
          label={label("metaThreshold")}
          help={t("det.meta.threshold")}
          unit="%"
          min={1}
          max={100}
          disabled={!open("metaThreshold")}
          value={num("metaThreshold", 20)}
          onChange={(v) => set("metaThreshold", v, 20)}
        />
        <NumberRow
          label={label("metaFrames")}
          help={t("det.meta.frames")}
          unit={t("det.frames")}
          min={10}
          max={100}
          disabled={!open("metaFrames")}
          value={num("metaFrames", 15)}
          onChange={(v) => set("metaFrames", v, 15)}
        />
        <NumberRow
          label={t("det.meta.checks")}
          help={t("det.meta.fps")}
          unit={t("det.meta.fpsUnit")}
          min={0.016}
          max={100}
          step={0.001}
          disabled={!open("metaFps")}
          value={num("metaFps", 1)}
          onChange={(v) => set("metaFps", v, 1)}
        />
      </Section>
      {mode}
      <Section title={t("det.meta.search")}>
        <SwitchRow
          label={label("metaSearch")}
          help={t("det.meta.searchHelp")}
          on={search}
          disabled={!open("metaSearch")}
          onChange={(v) => set("metaSearch", v, false)}
        />
        <div className={search ? "mq-sub" : "mq-sub off"}>
          <SwitchRow
            label={label("metaSkipSimilar")}
            help={t("det.meta.skipHelp")}
            on={skip}
            disabled={!open("metaSkipSimilar") || !search}
            onChange={(v) => set("metaSkipSimilar", v, true)}
          />
          {search && skip && (
            <RangeRow
              label={label("metaDiff")}
              help={t("det.meta.diff")}
              unit="%"
              min={0}
              max={100}
              disabled={!open("metaDiff")}
              value={num("metaDiff", 25)}
              onChange={(v) => set("metaDiff", v, 25)}
            />
          )}
        </div>
      </Section>
    </>
  );
}
