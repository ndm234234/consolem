import { describe, expect, it } from "vitest";
import {
  buildXtermOptions,
  classifyTerminalKeyEvent,
  normalizeTerminalChunk,
  ORCA_XTERM_FONT_FAMILY,
  ORCA_XTERM_THEME,
} from "./CliTerminal";
import { buildWsUrlFromBase, parsePtyWsMessage } from "./ptyWs";
import { FitAddon } from "./vendor/xterm/addon-fit.mjs";
import { WebLinksAddon } from "./vendor/xterm/addon-web-links.mjs";
import { Terminal } from "./vendor/xterm/xterm.mjs";

describe("CliTerminal xterm.js & WebSocket PTY", () => {
  it("exports official @xterm/xterm Terminal, FitAddon, and WebLinksAddon", () => {
    expect(typeof Terminal).toBe("function");
    expect(typeof FitAddon).toBe("function");
    expect(typeof WebLinksAddon).toBe("function");
  });

  it("configures Orca dark theme and typography options", () => {
    const liveOpts = buildXtermOptions({ readOnly: false, live: true });
    expect(liveOpts.theme?.background).toBe("#0d1117");
    expect(liveOpts.theme?.foreground).toBe(ORCA_XTERM_THEME.foreground);
    expect(liveOpts.fontFamily).toBe(ORCA_XTERM_FONT_FAMILY);
    expect(liveOpts.fontSize).toBe(13);
    expect(liveOpts.lineHeight).toBe(1.25);
    expect(liveOpts.cursorBlink).toBe(true);
    expect(liveOpts.cursorStyle).toBe("block");
    expect(liveOpts.scrollback).toBe(5000);
    expect(liveOpts.convertEol).toBe(false);
    expect(liveOpts.macOptionIsMeta).toBe(true);
    expect(liveOpts.disableStdin).toBe(false);

    const roOpts = buildXtermOptions({ readOnly: true, live: false });
    expect(roOpts.disableStdin).toBe(true);
    expect(roOpts.cursorBlink).toBe(false);
  });

  it("preserves raw PTY bytes and normalizes synthetic LF-only chunks", () => {
    expect(normalizeTerminalChunk("a\nb\n", true)).toBe("a\nb\n");
    expect(normalizeTerminalChunk("a\r\nb", false)).toBe("a\r\nb");
    expect(normalizeTerminalChunk("a\nb\nc", false)).toBe("a\r\nb\r\nc");
  });

  it("classifies copy/paste shortcuts while preserving Ctrl+C SIGINT without selection", () => {
    const base = { type: "keydown", ctrlKey: false, shiftKey: false, metaKey: false, altKey: false };
    expect(classifyTerminalKeyEvent({ ...base, key: "c", ctrlKey: true, shiftKey: true }, false, false)).toBe("copy");
    expect(classifyTerminalKeyEvent({ ...base, key: "c", ctrlKey: true }, true, false)).toBe("copy");
    expect(classifyTerminalKeyEvent({ ...base, key: "c", ctrlKey: true }, false, false)).toBe("passthrough");
    expect(classifyTerminalKeyEvent({ ...base, key: "c", metaKey: true }, true, false)).toBe("copy");
    expect(classifyTerminalKeyEvent({ ...base, key: "v", ctrlKey: true, shiftKey: true }, false, false)).toBe("paste");
    expect(classifyTerminalKeyEvent({ ...base, key: "v", metaKey: true }, false, false)).toBe("paste");
    expect(classifyTerminalKeyEvent({ ...base, key: "v", metaKey: true }, false, true)).toBe("passthrough");
  });

  it("builds ws:// and wss:// URLs from relative and absolute API bases", () => {
    expect(
      buildWsUrlFromBase("/operator/v1", "http://100.115.165.119:18080/", "/agt/cli-sessions/s1/pty/ws", {
        offset: 42,
      }),
    ).toBe("ws://100.115.165.119:18080/operator/v1/agt/cli-sessions/s1/pty/ws?offset=42");

    expect(
      buildWsUrlFromBase("/operator/v1/", "https://console.example.com/rules", "/assist/accounts/a1/cli-login/l1/ws"),
    ).toBe("wss://console.example.com/operator/v1/assist/accounts/a1/cli-login/l1/ws");
  });

  it("parses RFC 6455 PTY WebSocket JSON frames cleanly", () => {
    expect(
      parsePtyWsMessage(
        JSON.stringify({ type: "data", data_b64: "aGVsbG8=", offset: 5, live: true, state: "running" }),
      ),
    ).toEqual({
      type: "data",
      data_b64: "aGVsbG8=",
      offset: 5,
      live: true,
      state: "running",
    });

    expect(parsePtyWsMessage(JSON.stringify({ type: "exit", live: false, state: "done" }))).toEqual({
      type: "exit",
      live: false,
      state: "done",
    });

    expect(
      parsePtyWsMessage(
        JSON.stringify({
          type: "meta",
          live: true,
          urls: ["https://claude.ai/oauth"],
          device_code: "ABCD-1234",
        }),
      ),
    ).toEqual({
      type: "meta",
      live: true,
      urls: ["https://claude.ai/oauth"],
      device_code: "ABCD-1234",
    });

    expect(parsePtyWsMessage("not json")).toBeNull();
    expect(parsePtyWsMessage(JSON.stringify({ type: "unknown" }))).toBeNull();
  });
});
