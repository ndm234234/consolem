import { isRecord, same } from "../../../core/draft/draft";
import { isSecretName } from "../../../core/secret";
import type { RuleChoice } from "./draft";

/** Ключ доступа бывает и в адресе веб-запроса, и в тексте */
const WEB: ReadonlySet<string> = new Set(["url", "headers", "body"]);
const isEmpty = (v: unknown) => v === undefined || v === null || v === "" || typeof v === "boolean";
function clean(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clean);
  if (!isRecord(value)) return value;
  const web = value["source"] === "net" && value["action"] === "http";
  return Object.fromEntries(
    Object.entries(value).flatMap(([name, v]) =>
      !isEmpty(v) && (isSecretName(name) || (web && WEB.has(name))) ? [] : [[name, clean(v)]],
    ),
  );
}
const noAddress = (value: unknown): boolean =>
  Array.isArray(value)
    ? value.some(noAddress)
    : isRecord(value) &&
      ((value["source"] === "net" && value["action"] === "http" && !value["url"]) ||
        Object.values(value).some(noAddress));
/** Адрес веб-запроса вводили, а после перезагрузки его нет: с таким правилом детектор не создаём. */
export const needsWeb = ({ lost, mode, own }: RuleChoice) => lost === true && mode === "custom" && noAddress(own);
/** Каким правило видит браузер: без ключей и без того, где они бывают. */
export function bareRule(rule: RuleChoice): RuleChoice {
  if (!rule.own) return rule;
  const own = clean(rule.own) as typeof rule.own;
  return same(own, rule.own) ? rule : { ...rule, own, lost: true };
}
