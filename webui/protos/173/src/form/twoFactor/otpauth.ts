/**
 * Адрес для QR-кода: его читает Google Authenticator. Алгоритм SHA-1, 6 цифр и 30 секунд — значения по умолчанию,
 * в адрес они не идут. issuer — имя системы в приложении: двоеточие отделяет его от логина, поэтому внутри его нет.
 */
export function otpauth({ secret, login, issuer }: { secret: string; login: string; issuer: string }): string {
  const system = encodeURIComponent(issuer.replace(/[:[\]]+/g, " ").trim());
  const who = encodeURIComponent(login);
  return system
    ? `otpauth://totp/${system}:${who}?secret=${secret}&issuer=${system}`
    : `otpauth://totp/${who}?secret=${secret}`;
}

/** Ключ группами по 4 знака: так его легче набрать. */
export const inGroups = (secret: string) => secret.replace(/.{4}(?=.)/g, "$& ");
