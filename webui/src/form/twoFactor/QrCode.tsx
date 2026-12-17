import { useMemo } from "react";
import { useT } from "../../core/i18n/I18n";
import { otpauth } from "./otpauth";
import { qrCode } from "./qr";

// Светлое поле вокруг кода, клеток: без него телефон код не находит
const QUIET = 4;

/** QR-код ключа для Google Authenticator. Имя системы в приложении — адрес сервера консоли. */
export function QrCode({ secret, login }: { secret: string; login: string }) {
  const t = useT();
  const code = useMemo(() => qrCode(otpauth({ secret, login, issuer: location.hostname })), [secret, login]);
  if (!code) return <p className="tfa-noqr">{t("twoFactor.noQr")}</p>;
  const size = code.length + 2 * QUIET;
  const path = code.flatMap((row, y) => row.map((on, x) => (on ? `M${x + QUIET} ${y + QUIET}h1v1h-1z` : ""))).join("");
  return (
    <svg
      className="tfa-qr"
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={t("twoFactor.qr", { login })}
    >
      <rect className="tfa-qr-bg" width={size} height={size} />
      <path d={path} />
    </svg>
  );
}
