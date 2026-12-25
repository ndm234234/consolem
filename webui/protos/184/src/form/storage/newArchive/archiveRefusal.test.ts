import { createIntl } from "react-intl";
import { expect, test } from "vitest";
import ru from "../../../../lang/ru.json";
import messages from "../../../core/i18n/agt184.ru.json";
import type { useT } from "../../../core/i18n/I18n";
import { archiveRefusal } from "./archiveRefusal";

const intl = createIntl({ locale: "ru", messages: { ...ru, ...messages } });
const t: ReturnType<typeof useT> = (id, values) => intl.formatMessage({ id }, values);
const item = {
  kind: "rec.volume",
  name: "Архив 7",
  properties: { retentionDays: 0 },
  children: [{ kind: "rec.volume.disk", properties: { sizeBytes: 2147483648, password: "hidden" } }],
};
const code = "VALIDATION_FAILED";
const size = (n: unknown) => String(Number(n) / 1024 ** 3) + " ГБ";

test("the archive wizard explains the submitted value, including zero", () => {
  const unlimited = archiveRefusal(t, size, item, {
    code: "NOT_SUPPORTED",
    field: "/properties/retentionDays",
    params: { reason: "minimumRetention" },
  });
  expect(unlimited).toMatch(/Глубина.*0.*не меньше одного дня/);
  const days = archiveRefusal(t, size, item, {
    code,
    field: "/properties/retentionDays",
    params: { reason: "positiveInteger" },
  });
  expect(days).toMatch(/Глубина.*0.*больше нуля/);
  const bytes = archiveRefusal(t, size, item, {
    code,
    errors: [{ code, field: "/items/0/children/0/properties/sizeBytes", params: { reason: "positiveInteger" } }],
  });
  expect(bytes).toMatch(/Размер.*2 ГБ.*больше нуля/);
  expect(archiveRefusal(t, size, item, { code: "NAME_TAKEN", field: "/name" })).toMatch(/Архив 7.*занято/);
});

test("unknown fields, credentials and arbitrary server details are never echoed", () => {
  const params = { reason: "hidden" };
  expect(archiveRefusal(t, size, item, { code, field: "/children/0/properties/password", params })).toBeNull();
  expect(archiveRefusal(t, size, item, { code, field: "/name", params })).toBeNull();
  expect(archiveRefusal(t, size, item, { code: "UPSTREAM_UNAVAILABLE" })).toBeNull();
  const url = archiveRefusal(
    t,
    size,
    {
      ...item,
      children: [
        { kind: "rec.volume.disk", properties: { dir: "https://user:hidden@example.invalid/?secret=hidden" } },
      ],
    },
    { code, field: "/children/0/properties/dir", params: { reason: "diskLocation" } },
  );
  expect(url).toContain("Папка");
  expect(url).not.toContain("hidden");
});
