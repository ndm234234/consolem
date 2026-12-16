/** Порт каталога, когда его не задали: LDAPS — 636, LDAP — 389. */
export const usualPort = (ssl: boolean) => (ssl ? 636 : 389);
/** Порт из поля: пустое поле — обычный порт. */
export const portOf = (text: string, ssl: boolean) =>
  Math.min(65535, Math.max(1, Math.round(Number(text) || usualPort(ssl))));
/** Порт после смены SSL: обычный меняется на обычный, свой порт человека остаётся. */
export const portAfterSsl = (port: number, ssl: boolean) => (port === usualPort(!ssl) ? usualPort(ssl) : port);
