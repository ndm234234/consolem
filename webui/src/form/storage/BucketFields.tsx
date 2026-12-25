import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { Choice, Input } from "./inputs";
import { REGIONS, str, type VolumeProps } from "./volume";

interface Props {
  provider: string;
  value: VolumeProps;
  /** Поле можно менять */
  open: (name: string) => boolean;
  onChange: (change: VolumeProps) => void;
}
/** Бакет или контейнер облака: у каждого провайдера свой набор полей. */
export function BucketFields({ provider, value, open, onChange }: Props) {
  const t = useT();
  const input = (key: string, label: MessageKey, hint?: MessageKey, placeholder?: string) => (
    <Input
      label={label}
      field={key}
      {...(hint && { hint })}
      {...(placeholder && { placeholder })}
      type={key === "secret" ? "password" : key === "port" ? "number" : "text"}
      value={value[key]}
      disabled={!open(key)}
      onChange={(v) =>
        onChange({ [key]: key === "port" ? Number(v) || undefined : key === "secret" ? v || undefined : v })
      }
    />
  );
  const choice = (key: string, label: MessageKey, ids: [id: string, label: string][], hint?: MessageKey) => (
    <Choice
      label={label}
      field={key}
      hint={hint}
      value={str(value[key])}
      disabled={!open(key)}
      options={ids.map(([id, text]) => ({ id, label: text }))}
      onChange={(v) => onChange({ [key]: v })}
    />
  );
  if (provider === "azure")
    return (
      <>
        {input("account", "stor.cloud.account")}
        {input("secret", "stor.cloud.accessKey")}
        {input("bucket", "stor.cloud.container", "stor.cloud.containerHint")}
        {input("path", "stor.cloud.containerPath")}
      </>
    );
  return (
    <>
      {provider === "minio" ? (
        <>
          {input("host", "stor.cloud.host")}
          {input("port", "stor.cloud.port")}
          {choice("proto", "stor.cloud.proto", [
            ["https", "https"],
            ["http", "http"],
          ])}
          {input("region", "stor.cloud.region")}
          {input("bucket", "stor.cloud.bucket", "stor.cloud.bucketMinio")}
          {input("endpoint", "stor.cloud.bucketEndpoint", "stor.cloud.bucketEndpointHint")}
        </>
      ) : provider === "s3c" ? (
        <>
          {input("endpoint", "stor.cloud.endpoint", "stor.cloud.endpointHint", "https://storage.example.com")}
          {input("region", "stor.cloud.region", "stor.cloud.regionMaybe", "us-east-1")}
          {input("bucket", "stor.cloud.bucket", "stor.cloud.bucketService")}
          {choice(
            "style",
            "stor.cloud.style",
            [
              ["path", t("stor.cloud.style.path")],
              ["vhost", t("stor.cloud.style.vhost")],
            ],
            "stor.cloud.styleHint",
          )}
        </>
      ) : (
        <>
          {choice(
            "region",
            "stor.cloud.region",
            (REGIONS[provider] ?? REGIONS["s3"] ?? []).map((r) => [r, r]),
            "stor.cloud.regionHint",
          )}
          {input("bucket", "stor.cloud.bucket", "stor.cloud.bucketHint")}
        </>
      )}
      {input("keyId", "stor.cloud.keyId")}
      {input("secret", "stor.cloud.secret")}
      {input("path", "stor.cloud.path")}
    </>
  );
}
