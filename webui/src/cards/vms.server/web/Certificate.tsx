import type { Unit, WebCertificate } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitActions } from "../../../form/Commands";
import { BrowseButton } from "../../../form/files/BrowseButton";
import { asFields } from "../../../form/schema";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { Held } from "../../../ui/Held";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { useBlock } from "../../../ui/useBlock";
import { CertificateInfo } from "./CertificateInfo";
import { PARTS, useCertificate, type Part, type Source } from "./useCertificate";
import { SET } from "./web";

const MAX = 65536;
const TYPES = {
  certificate: { label: "web.certFiles", extensions: [".pem", ".crt", ".cer"] },
  privateKey: { label: "web.keyFiles", extensions: [".pem", ".key"] },
} as const;

/** Сертификат HTTPS. */
export function Certificate({ unit }: { unit: Unit }) {
  const t = useT();
  const { kinds, can } = useSystem();
  const { undone } = useBlock(t("web.cert"));
  const cert = useCertificate(unit, undone);
  const { files, stored, info } = cert;
  const kind = kinds.get(unit.kind);
  const set = can("runUnitAction") && kind ? unitActions(kind).find((a) => a.id === SET) : undefined;
  const picked = files.certificate !== undefined || files.privateKey !== undefined;
  return (
    <Card
      title={t("web.cert")}
      mark={
        set &&
        (picked || stored) && (
          <Button small onClick={cert.clear}>
            {t("web.certRemove")}
          </Button>
        )
      }
    >
      {cert.held && <Held />}
      {!picked && !stored && <div className="nt">{t(cert.dropping ? "web.certDrop" : "web.certNone")}</div>}
      {set && (
        <>
          {asFields(set.params).properties?.["certificatePath"] && (
            <Where onServer={files.onServer} onChange={(onServer) => void cert.choose({ onServer })} />
          )}
          <div className="web-row">
            {PARTS.map((part) => (
              <div className="web-f web-f-wide" key={`${part}${files.onServer}`}>
                <Pick
                  serverId={unit.uid}
                  part={part}
                  onServer={files.onServer}
                  source={files[part]}
                  stored={stored}
                  onPick={(source) => void cert.choose({ ...files, [part]: source })}
                />
                <div className="fld-err">{cert.errors[part]}</div>
              </div>
            ))}
          </div>
          <p className="sub web-hint">
            {files.onServer ? t("web.certServerHint") : t("web.certHint", { name: unit.name })} {t("web.certKinds")}
          </p>
        </>
      )}
      {info ? <CertificateInfo info={info} /> : cert.checking && <p className="sub">{t("web.certChecking")}</p>}
    </Card>
  );
}

function Where({ onServer, onChange }: { onServer: boolean; onChange: (onServer: boolean) => void }) {
  const t = useT();
  return (
    <div className="web-src" role="radiogroup" aria-label={t("web.where")}>
      <span className="sub">{t("web.where")}</span>
      {[false, true].map((v) => (
        <label key={String(v)}>
          <input type="radio" checked={onServer === v} onChange={() => onChange(v)} />
          {t(v ? "web.whereServer" : "web.wherePc")}
        </label>
      ))}
    </div>
  );
}

interface PickProps {
  serverId: string;
  part: Part;
  onServer: boolean;
  source: Source | undefined;
  /** Сертификат на сервере, пока не выбран новый */
  stored: WebCertificate | null;
  onPick: (source: Source | undefined) => void;
}
function Pick(props: PickProps) {
  return props.onServer ? <PickPath {...props} /> : <PickFile {...props} />;
}

function PickPath({ serverId, part, source, onPick }: PickProps) {
  const t = useT();
  const path = source?.text ?? "";
  return (
    <>
      <label>{t(`web.${part}Path`)}</label>
      <div className="gb-in">
        <input
          key={path}
          type="text"
          aria-label={t(`web.${part}Path`)}
          placeholder={part === "privateKey" ? "D:\\Certs\\privkey.pem" : "D:\\Certs\\fullchain.pem"}
          defaultValue={source?.text}
          onBlur={(e) => {
            const text = e.target.value.trim();
            if (text !== path) onPick(text ? { name: text, text } : undefined);
          }}
        />
        <BrowseButton
          mode="file"
          source={{ serverId }}
          start={path}
          type={TYPES[part]}
          onPick={(picked) => onPick({ name: picked, text: picked })}
        />
      </div>
    </>
  );
}

function PickFile({ part, source, stored, onPick }: PickProps) {
  const t = useT();
  const key = part === "privateKey";
  const read = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX) toast(t("web.certBig"));
    else onPick({ name: file.name, text: await file.text() });
  };
  const name = source?.name ?? (stored && (key ? t("web.keyStored") : (stored.fileName ?? t("web.certStored"))));
  return (
    <>
      <label>{t(`web.${part}`)}</label>
      <div className="web-file">
        {name !== null ? (
          <span className="web-file-n">
            <Icon name={key && !source ? "lock" : "file-text"} /> {name}
          </span>
        ) : (
          <span className="sub">{t("web.noFile")}</span>
        )}
        <label className="btn s web-file-b">
          {t(name !== null ? "web.otherFile" : "web.pickFile")}
          <input
            type="file"
            hidden
            accept=".pem,.crt,.cer,.key"
            aria-label={t(`web.${part}`)}
            onChange={(e) => {
              void read(e.target.files?.[0]);
              // Тот же файл можно выбрать ещё раз
              e.target.value = "";
            }}
          />
        </label>
      </div>
    </>
  );
}
