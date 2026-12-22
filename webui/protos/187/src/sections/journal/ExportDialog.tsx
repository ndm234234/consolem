import { useId, useRef, useState } from "react";
import { useIntl } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { MAX } from "./csv";
import { useFilterLabel, useFilters } from "./fields";
import { useHiddenService, useParams, useTotal, useTyped } from "./queries";
import { useJournal } from "./state";
import { useCsv, type ExportFormat } from "./useCsv";
import { useTime } from "./useTime";

const FORMATS: readonly ExportFormat[] = ["csv", "txt"];
const SIZES = [0, 1_000, 10_000, 50_000];
/** Windows не примет имя с такими знаками */
const BAD = /[\\/:*?"<>|]/;

/** «Экспорт журнала»: что попадёт в файл, формат, имя и части. */
export function ExportDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const id = useId();
  const intl = useIntl();
  const time = useTime();
  const label = useFilterLabel();
  const filters = useFilters();
  const { can, feature } = useSystem();
  const { from } = useParams();
  const { conditions, now, category } = useJournal((s) => s);
  const total = useTotal();
  const typed = useTyped();
  const services = useHiddenService();
  const save = useCsv();
  const running = useRef<AbortController>(null);
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [size, setSize] = useState(0);
  const [name, setName] = useState(
    () => `journal-${time.iso(Date.now()).slice(0, 16).replace(/[-:]/g, "").replace("T", "-")}`,
  );
  const file = name.trim();
  const wrong = !file ? t("log.x.noName") : BAD.test(file) ? t("log.x.badName") : "";
  const saved = Math.min(total ?? 0, can("exportJournal") ? Infinity : MAX);
  const files = size ? Math.max(1, Math.ceil(saved / size)) : 1;
  const start = () => {
    const run = new AbortController();
    running.current = run;
    save.mutate({ format, name: file, size, signal: run.signal }, { onSuccess: onClose });
  };
  const stop = () => running.current?.abort();
  const filter = [
    ...filters.map(label).flatMap((f) => (f.on ? [f.text] : [])),
    ...(feature("journalSearch")
      ? [...conditions.texts, typed].filter(Boolean).map((x) => t("log.quoted", { x }))
      : category
        ? [t(`log.category.${category}`)]
        : []),
    ...(services > 0 ? [t("log.x.noService", { n: services })] : []),
  ];
  return (
    <Dialog
      title={t("log.x.title")}
      className="jr-x"
      firm
      onClose={() => {
        stop();
        onClose();
      }}
      onEnter={() => {
        if (!wrong && !save.isPending) start();
      }}
      foot={
        <>
          <Button onClick={save.isPending ? stop : onClose}>
            {t(save.isPending ? "log.x.stop" : "common.cancel")}
          </Button>
          <Button primary busy={save.isPending} disabled={!!wrong} onClick={start}>
            {t(save.isPending ? "log.x.running" : files > 1 ? "log.x.saveMany" : "log.x.save")}
          </Button>
        </>
      }
    >
      <dl className="pj-kv">
        {total !== null && (
          <>
            <dt>{t("log.events")}</dt>
            <dd>{intl.formatNumber(total)}</dd>
          </>
        )}
        <dt>{t("log.period")}</dt>
        <dd>{time.span(conditions.span?.from ?? Date.parse(from ?? ""), conditions.span?.to ?? now)}</dd>
        {filter.length > 0 && (
          <>
            <dt>{t("log.conditions")}</dt>
            <dd>
              {filter.map((x) => (
                <div key={x}>{x}</div>
              ))}
            </dd>
          </>
        )}
      </dl>
      <fieldset className="jr-fmt">
        <legend>{t("log.x.format")}</legend>
        {FORMATS.map((f) => (
          <label key={f}>
            <input type="radio" name={`${id}f`} checked={f === format} onChange={() => setFormat(f)} />
            <span>
              {f.toUpperCase()} <small>{t(`log.x.${f}`)}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="jr-x-f">
        <label htmlFor={`${id}n`}>{t("log.x.name")}</label>
        <span className="jr-x-n">
          <input
            id={`${id}n`}
            type="text"
            value={name}
            aria-invalid={!!wrong}
            aria-describedby={wrong ? `${id}e` : undefined}
            onChange={(e) => setName(e.target.value)}
          />
          <span>.{format}</span>
        </span>
        {wrong && (
          <p className="jr-bad" id={`${id}e`} role="alert">
            {wrong}
          </p>
        )}
      </div>
      <div className="jr-x-f">
        <label htmlFor={`${id}s`}>{t("log.x.size")}</label>
        <select id={`${id}s`} value={size} onChange={(e) => setSize(Number(e.target.value))}>
          {SIZES.map((n) => (
            <option key={n} value={n}>
              {n ? t("log.x.by", { n }) : t("log.x.all")}
            </option>
          ))}
        </select>
        {size > 0 && total !== null && (
          <p className="pj-mu">{files > 1 ? t("log.x.files", { n: files }) : t("log.x.one", { n: size })}</p>
        )}
      </div>
      <div className="nt">{t(can("exportJournal") ? "log.x.warn" : "log.x.warnCut")}</div>
    </Dialog>
  );
}
