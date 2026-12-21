import { expect, test } from "vitest";
import { alarmChoices, staleAlarm } from "./alarmArchive";
import type { Row } from "./recording";

const row = (archiveId: string, more: Partial<Row> = {}): Row => ({
  archiveId,
  recordMode: "always",
  main: false,
  readOnly: false,
  now: {},
  ...more,
});

test("выбирают только из архивов камеры, без общих на весь сервер и без повторов", () => {
  const rows = [row("A", { main: true }), row("B"), row("S", { readOnly: true }), row("B"), row("")];
  expect(alarmChoices(rows)).toEqual(["A", "B"]);
});

test("выбор, чей архив убрали из строк, устарел; пустой выбор — «как основной» — не устаревает", () => {
  const rows = [row("A", { main: true }), row("B")];
  expect(staleAlarm("B", rows)).toBe(false);
  expect(staleAlarm("B", [row("A", { main: true })])).toBe(true);
  expect(staleAlarm("S", [row("S", { readOnly: true })])).toBe(true);
  expect(staleAlarm(undefined, rows)).toBe(false);
  expect(staleAlarm(null, rows)).toBe(false);
  expect(staleAlarm("", [])).toBe(false);
});
