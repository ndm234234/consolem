import { useQueries } from "@tanstack/react-query";
import { useT } from "../../core/i18n/I18n";
import { unitQuery } from "../../core/units/queries";
import type { FieldSchema } from "../schema";
import { useFieldText } from "../useFieldText";
import { kindOk } from "./passField";
import { factsOf } from "./useFieldChecks";

/** «Декодер видео»: устройства, которых нет ни на одном из этих серверов, — код и подпись с причиной. Такой выбор сервер
 * отклонил бы. Сервер не назвал свои устройства или ещё читается — судить не по чему. */
export function useNoDecoder(
  servers: readonly string[],
  schema: FieldSchema | undefined,
): Readonly<Record<string, string>> | undefined {
  const t = useT();
  const fieldText = useFieldText();
  const read = useQueries({ queries: servers.map((id) => unitQuery(id)) });
  const facts = read.flatMap(({ data }) => factsOf(data) ?? []).filter((f) => f.devices.length > 0);
  if (!schema?.enum || !facts.length || facts.length < servers.length) return undefined;
  return Object.fromEntries(
    schema.enum
      .filter((kind) => !facts.some((server) => kindOk(server, kind)))
      .map((kind) => [String(kind), t("det.k.nn.absent", { name: fieldText.value(schema, kind) })]),
  );
}
