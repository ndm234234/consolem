import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitsQuery } from "../../../core/units/lists";
import { asFields } from "../../schema";
import { useNames } from "../../RefField";
import { PROVIDERS, useArchiveWords } from "../archive";
import { ColorField } from "../ColorField";
import { paletteName } from "../colors";
import { Choice, ChoiceCards, Fixed, Input } from "../inputs";
import { useSizeText } from "../size";
import { useModeOptions } from "../useModeOptions";
import { volumeName } from "../volume";
import { VolumeForm } from "../VolumeForm";
import type { ArchiveForm } from "./useArchiveForm";

interface Props {
  archive: ArchiveForm;
}

/** Шаг «Вид»: сервер и вид хранилища. */
export function KindStep({ archive: { form, set, kinds, spec, domainId, serverId } }: Props) {
  const t = useT();
  const words = useArchiveWords();
  const { data } = useQuery({
    ...unitsQuery({ implements: "vms.server/1", domainId: domainId ?? "" }),
    enabled: domainId !== null,
  });
  const servers = (data ?? []).filter((s) => s.properties["allocated"] !== false);
  const where = !serverId
    ? spec.serverRequired
      ? undefined
      : "anew.where.domain"
    : spec.address === "disk"
      ? undefined
      : spec.serverRequired
        ? "anew.where.only"
        : "anew.where.server";
  return (
    <div className="an-step">
      <div className="g an-srv">
        <Choice
          label="anew.server"
          value={form.serverId}
          options={[
            ...(!spec.serverRequired || !serverId
              ? [{ id: "", label: t(spec.serverRequired ? "anew.server.pick" : "anew.server.domain") }]
              : []),
            ...servers.map((s) => ({
              id: s.uid,
              label: s.status?.link === "offline" ? t("anew.server.offline", { name: s.name }) : s.name,
            })),
          ]}
          onChange={(id) => set({ serverId: id })}
        />
      </div>
      {where && <div className="an-srv bk-hint">{t(where)}</div>}
      <ChoiceCards
        name="archive-kind"
        value={form.kind}
        options={kinds.map((id) => ({ id, label: words.kind(id), about: words.about(id) }))}
        onChange={(kind) => set({ kind })}
      />
      {spec.address === "bucket" && (
        <div className="bk-chips an-provs">
          {Object.keys(PROVIDERS).map((p) => (
            <button
              key={p}
              type="button"
              className={p === form.provider ? "stchip on" : "stchip"}
              aria-pressed={p === form.provider}
              onClick={() => set({ provider: p })}
            >
              <span className="stchip-lab">{words.provider(p)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function usePositiveRetention(kind: string) {
  const { kinds } = useSystem();
  return asFields(kinds.get(kind)?.schema).properties?.["retentionDays"]?.minimum === 1;
}

/** Шаг «Настройка». */
export function SettingsStep({
  archive: { form, set, spec, placeholder, mode, encrypted, mayEncrypt, colored, color },
}: Props) {
  const t = useT();
  const { feature } = useSystem();
  const positiveRetention = usePositiveRetention(form.kind);
  const modes = useModeOptions(spec);
  return (
    <div className="g an-step">
      <Input label="card.name" placeholder={placeholder} value={form.name} onChange={(name) => set({ name })} />
      <Input
        label="arc.days"
        hint={positiveRetention ? "anew.retention.positive" : "rec.retentionHint"}
        type="number"
        value={form.days}
        onChange={(v) => set({ days: Math.max(0, Math.round(Number(v))) })}
      />
      {spec.archiveModes.length > 0 && (
        <Choice
          label="arc.mode"
          hint={mode ? undefined : "arc.mode.autoHint"}
          value={mode}
          options={modes}
          onChange={(id) => set({ mode: id })}
        />
      )}
      {spec.address === "bucket" ? (
        <Fixed label="arc.storage" value={t("arc.storage.bucket")} />
      ) : (
        !spec.serverWide && (
          <Choice
            label="arc.storage"
            hint={form.storage === "object" ? "anew.object.hint" : "anew.block.hint"}
            value={form.storage}
            options={[
              { id: "block", label: t("arc.storage.block") },
              { id: "object", label: t("arc.storage.object") },
            ]}
            onChange={(id) => set({ storage: id === "block" ? "block" : "object" })}
          />
        )
      )}
      {spec.encryption && feature("archiveEncryption") && (
        <Choice
          label="anew.encryption"
          hint={mayEncrypt ? undefined : "anew.encryption.object"}
          disabled={!mayEncrypt}
          value={encrypted ? "1" : "0"}
          options={[
            { id: "0", label: t("anew.encryption.none") },
            { id: "1", label: "AES-256-GCM" },
          ]}
          onChange={(id) => set({ encrypted: id === "1" })}
        />
      )}
      {colored && <ColorField value={color} onChange={(next) => set({ color: next })} />}
    </div>
  );
}

/** Шаг «Первый том». */
export function VolumeStep({ archive: { form, set, spec, volumePlace, volume, needServer } }: Props) {
  const t = useT();
  return (
    <div className="an-step">
      <p className="sub dc-note">{t("anew.volume.note")}</p>
      {spec.address === "nas" && <p className="sub dc-note">{t("arc.rules.nasProtocols")}</p>}
      {needServer ? (
        <div className="bk-hint">{t("anew.volume.server")}</div>
      ) : (
        <VolumeForm
          place={volumePlace}
          value={volume.value}
          draft={form.volume}
          onChange={(next) => set({ volume: next })}
        />
      )}
    </div>
  );
}

/** Шаг «Проверка»: всё, что произойдёт. */
export function CheckStep({ archive }: Props) {
  const t = useT();
  const sizeText = useSizeText();
  const { kindFull } = useArchiveWords();
  const { form, spec, provider, name, encrypted, volumePlace, volume, serverId, domainId, colored, color } = archive;
  const positiveRetention = usePositiveRetention(form.kind);
  const owner = serverId ?? domainId ?? "";
  const where = useNames([owner]).get(owner) ?? "—";
  const properties = volume.properties ?? {};
  const size = properties["sizeBytes"];
  const intl = useIntl();
  const day = (at: string) => intl.formatDate(at, { dateStyle: "short" });
  const found = form.volume.source === "found" ? form.volume.found : null;
  // Сервер сам говорит, будут ли записи видны; не говорит — сравниваем имена
  const foreign = found && (found.recordsVisible === undefined ? found.serverName !== where : !found.recordsVisible);
  const rows = [
    { id: "kind", label: t("anew.step.kind"), value: kindFull(form.kind, provider) },
    { id: "where", label: t("anew.where"), value: where },
    { id: "name", label: t("card.name"), value: name },
    { id: "days", label: t("arc.days"), value: positiveRetention ? form.days : form.days || t("rec.noLimit") },
    ...(spec.address === "bucket" || spec.serverWide
      ? []
      : [{ id: "storage", label: t("arc.storage"), value: t(`arc.storage.${form.storage}`) }]),
    ...(encrypted ? [{ id: "enc", label: t("anew.encryption"), value: "AES-256-GCM" }] : []),
    ...(colored
      ? [
          {
            id: "color",
            label: t("arc.color"),
            value: color === null ? t("arc.color.none") : t(paletteName(color) ?? "arc.color.none"),
          },
        ]
      : []),
    {
      id: "volume",
      label: t("anew.step.volume"),
      value: [volumeName(volumePlace, properties), typeof size === "number" && sizeText(size)]
        .filter(Boolean)
        .join(" · "),
    },
    ...(found
      ? [
          {
            id: "records",
            label: t("anew.records"),
            value: t("anew.records.attach", { from: day(found.recordsFrom), to: day(found.recordsTo) }),
          },
        ]
      : []),
    ...(foreign
      ? [{ id: "by", label: t("anew.records.by"), value: t("anew.records.foreign", { name: found.serverName }) }]
      : []),
  ];
  return (
    <dl className="wz-kv">
      {rows.map((r) => (
        <div key={r.id} style={{ display: "contents" }}>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}
