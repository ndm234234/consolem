import { describe, expect, it } from "vitest";
import { hostOf, mailTrouble, outcomeOf, proxyParams, textProblem, webLink } from "./model";

const saved = { type: "http", address: "10.0.0.1:3128", user: "cloud", hasPassword: true };
const form = { type: "http", address: "10.0.0.1:3128", user: "cloud", password: "", touched: false };

describe("пароль прокси", () => {
  it("не отправляется, пока прокси тот же и поле не трогали", () => {
    expect(proxyParams(form, saved)).toEqual({ type: "http", address: "10.0.0.1:3128", user: "cloud" });
  });
  it("отправляется набранным, когда сменили адрес, имя или тип", () => {
    expect(proxyParams({ ...form, address: "10.0.0.2:3128" }, saved)).toHaveProperty("password", "");
    expect(proxyParams({ ...form, user: "other", password: "x" }, saved)).toHaveProperty("password", "x");
    expect(proxyParams({ ...form, type: "socks5" }, saved)).toHaveProperty("password", "");
  });
  it("пустой после правки поля значит «без пароля»", () => {
    expect(proxyParams({ ...form, touched: true }, saved)).toHaveProperty("password", "");
  });
  it("без прокси не несёт ничего, кроме типа", () => {
    expect(proxyParams({ ...form, type: "none", password: "x", touched: true }, saved)).toEqual({ type: "none" });
  });
});

describe("итог подключения", () => {
  const since = "2026-12-23T10:00:00Z";
  it("прежнее «не подключён», прочитанное до команды, — не отказ", () => {
    expect(outcomeOf({ state: "disconnected", since: "2026-12-23T09:00:00Z" }, since)).toBeNull();
  });
  it("различает успех, отказ и отмену", () => {
    expect(outcomeOf({ state: "connecting", since }, since)).toBeNull();
    expect(outcomeOf({ state: "connectionLost", since }, since)).toBe("done");
    expect(outcomeOf({ state: "disconnected", errorCode: "unreachable", since }, since)).toBe("failed");
    expect(outcomeOf({ state: "disconnected", since }, since)).toBe("cancelled");
  });
});

describe("адрес и предупреждение", () => {
  it("ссылкой открывается только http и https", () => {
    expect(webLink("javascript:alert(1)")).toBeNull();
    expect(webLink("ftp://cloud.test")).toBeNull();
    expect(hostOf("https://cloud.test:8443/a")).toBe("cloud.test:8443");
  });
  it("проверяет набранное по схеме", () => {
    expect(textProblem("", { maxLength: 5 })).toBe("empty");
    expect(textProblem("abcdef", { maxLength: 5 })).toBe("long");
    expect(textProblem("a b", { pattern: "^\\S+$" })).toBe("bad");
    expect(textProblem("ab", { pattern: "^\\S+$", maxLength: 5 })).toBeNull();
  });
  it("о письмах предупреждает только без подключения и без связи", () => {
    expect(mailTrouble({ state: "connectionLost" })).toBe("connectionLost");
    expect(mailTrouble({ state: "connecting" })).toBeNull();
    expect(mailTrouble(undefined)).toBeNull();
  });
});
