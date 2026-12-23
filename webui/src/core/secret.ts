import { isRecord } from "./draft/draft";

// Те же имена скрывает журнал сервера (AUDIT_HIDE в api/server.js), и ключи томов
const SECRET =
  /pass|secret|token|api_?key|access_?key|encryption_?key|private|credential|authorization|cookie|headers/i;
/** Имя поля говорит, что в нём пароль или ключ. */
export const isSecretName = (name: string) => SECRET.test(name);

/** Поля, которые вид объявил секретными: значение только пишут. */
export function secretFields(schema: Readonly<Record<string, unknown>> | undefined): string[] {
  const fields = schema?.["properties"];
  return Object.entries(isRecord(fields) ? fields : {})
    .filter(([, p]) => isRecord(p) && (p["writeOnly"] === true || p["format"] === "password"))
    .map(([name]) => name);
}
