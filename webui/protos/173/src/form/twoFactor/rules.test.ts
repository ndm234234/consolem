import { expect, test } from "vitest";
import { holdsAdmin } from "./admins";
import { afterAnswer, canSend, inForce } from "./keyState";
import { commandsFor } from "./queries";

test("ответ не пришёл, а повтор говорит «уже включён»: ключ с экрана может действовать, терять его нельзя", () => {
  const again = afterAnswer("lost", "alreadyEnabled");
  expect(inForce(again)).toBe(true);
  expect(canSend(again)).toBe(false);
  // Без обрыва «уже включён» — чужой прежний ключ: новый не действует
  expect(inForce(afterAnswer("ready", "alreadyEnabled"))).toBe(false);
});

test("итоги сервера: включён, отказ можно повторить, незнакомый итог — отказ", () => {
  expect(inForce(afterAnswer("ready", "ok"))).toBe(true);
  for (const result of ["failed", "wrongCode", "newResult", undefined]) {
    const state = afterAnswer("ready", result);
    expect([inForce(state), canSend(state)]).toEqual([false, true]);
  }
  expect(canSend(afterAnswer("ready", "userNotFound"))).toBe(false);
});

test("состояние неизвестно — предлагаем обе команды", () => {
  expect([commandsFor(true), commandsFor(false), commandsFor(undefined)]).toEqual([["off"], ["on"], ["on", "off"]]);
});

test("администратор: роль лично или от группы, пока срок не прошёл", () => {
  const global = { unr: false, feat: [], ur: "NO", map: "", alert: "", bm: "", depth: 0, restr: {} } as const;
  const roles = [
    { id: "adm", global: { ...global, feat: [], unr: true } },
    { id: "grd", global: { ...global, feat: [] } },
  ];
  const group = { memberIds: ["ivan"], roleIds: ["adm"], rolesUntil: "2026-12-17" };
  const who = (id: string, roleIds: string[], roleUntil = {}) => ({ id, roleIds, roleUntil });
  const admin = (user: ReturnType<typeof who>, today = "2026-12-17") =>
    holdsAdmin({ roles, groups: [group] }, user, today);
  expect(admin(who("root", ["adm"]))).toBe(true);
  expect(admin(who("olga", ["grd"]))).toBe(false);
  expect(admin(who("petr", ["adm"], { adm: "2026-12-16" }))).toBe(false);
  expect(admin(who("ivan", []))).toBe(true);
  expect(admin(who("ivan", []), "2026-12-18")).toBe(false);
});
