import { describe, expect, it } from "vitest";
import { AnsiTerminalBuffer, ansi256Color, buildLineRuns, findUrls, keyEventToTerminalBytes } from "./CliTerminal";

describe("CliTerminal ANSI/VT100 emulator", () => {
  it("parses SGR colors (16-color, 256-color, truecolor) and text attributes", () => {
    const buf = new AnsiTerminalBuffer(80, 10);
    buf.write(
      "\x1b[1;32mOK\x1b[0m " + "\x1b[38;5;196;48;5;235mX\x1b[0m " + "\x1b[38;2;12;34;56;48;2;78;90;123;3;4;7mT\x1b[0m",
    );

    expect(buf.getPlainText()).toBe("OK X T");
    const row = buf.grid[0];
    expect(row).toBeDefined();
    expect(row?.[0]?.style.bold).toBe(true);
    expect(row?.[0]?.style.fg).toBe("#4ade80");
    expect(row?.[2]?.style.fg).toBeUndefined();

    // 256-color cell at index 3 ("X")
    expect(row?.[3]?.ch).toBe("X");
    expect(row?.[3]?.style.fg).toBe(ansi256Color(196));
    expect(row?.[3]?.style.bg).toBe(ansi256Color(235));

    // Truecolor cell at index 5 ("T")
    expect(row?.[5]?.ch).toBe("T");
    expect(row?.[5]?.style.fg).toBe("rgb(12, 34, 56)");
    expect(row?.[5]?.style.bg).toBe("rgb(78, 90, 123)");
    expect(row?.[5]?.style.italic).toBe(true);
    expect(row?.[5]?.style.underline).toBe(true);
    expect(row?.[5]?.style.inverse).toBe(true);
  });

  it("handles carriage return overwrite (\\r)", () => {
    const buf = new AnsiTerminalBuffer(80, 10);
    buf.write("Downloading 10%...\rDownloading 100%");
    expect(buf.getPlainText()).toBe("Downloading 100%..");

    buf.write("\r\x1b[2KDone!");
    expect(buf.getPlainText()).toBe("Done!");
  });

  it("handles CSI erase line K (0, 1, 2) and cursor positioning", () => {
    const buf = new AnsiTerminalBuffer(40, 6);
    buf.write("0123456789\r\nABCDEFGHIJ");
    // Move to row 1, col 5 (1-based: 1;5 -> 0-based col 4) and erase to EOL (0K)
    buf.write("\x1b[1;5H\x1b[K");
    // Move to row 2, col 4 (0-based col 3) and erase from BOL to cursor (1K)
    buf.write("\x1b[2;4H\x1b[1K");
    expect(buf.getPlainText()).toBe("0123\n    EFGHIJ");

    // Erase entire second line (2K)
    buf.write("\x1b[2K");
    expect(buf.getPlainText()).toBe("0123");
  });

  it("strips OSC sequences terminated by BEL or ST", () => {
    const buf = new AnsiTerminalBuffer(80, 6);
    buf.write("\x1b]0;Window Title\x07Hello \x1b]8;;https://example.com\x1b\\World\x1b]8;;\x1b\\");
    expect(buf.getPlainText()).toBe("Hello World");
  });

  it("linkifies https:// URLs in rendered line runs", () => {
    const urls = findUrls("Open https://auth.openai.com/codex/device?foo=1&bar=2. Then enter code!");
    expect(urls).toEqual([
      {
        start: 5,
        end: 53,
        url: "https://auth.openai.com/codex/device?foo=1&bar=2",
      },
    ]);

    const buf = new AnsiTerminalBuffer(100, 5);
    buf.write("Visit \x1b[36mhttps://claude.ai/oauth/authorize?state=abc\x1b[0m now");
    const row = buf.grid[0];
    expect(row).toBeDefined();
    const runs = buildLineRuns(row ?? [], -1);
    const linkRun = runs.find((r) => r.url !== null);
    expect(linkRun).toBeDefined();
    expect(linkRun?.url).toBe("https://claude.ai/oauth/authorize?state=abc");
    expect(linkRun?.text).toBe("https://claude.ai/oauth/authorize?state=abc");
    expect(linkRun?.style.fg).toBe("#22d3ee");
  });

  it("switches to and restores from alternate screen buffer (?1049h / ?1049l)", () => {
    const buf = new AnsiTerminalBuffer(40, 5);
    buf.write("main line 1\r\nmain line 2");
    expect(buf.altScreen).toBe(false);
    expect(buf.getPlainText()).toBe("main line 1\nmain line 2");

    buf.write("\x1b[?1049h\x1b[2;3HALT SCREEN");
    expect(buf.altScreen).toBe(true);
    expect(buf.getPlainText()).toBe("\n  ALT SCREEN");

    buf.write("\x1b[?1049l");
    expect(buf.altScreen).toBe(false);
    expect(buf.getPlainText()).toBe("main line 1\nmain line 2");
    expect(buf.cursorRow).toBe(1);
    expect(buf.cursorCol).toBe(11);
  });

  it("supports incremental writes split mid-escape sequence and caps scrollback", () => {
    const buf = new AnsiTerminalBuffer(20, 4, 3);
    buf.write("a\x1b[");
    buf.write("31mb\x1b[0m");
    expect(buf.getPlainText()).toBe("ab");
    expect(buf.grid[0]?.[1]?.style.fg).toBe("#f87171");

    for (let i = 0; i < 10; i++) {
      buf.write(`\r\nline-${i}`);
    }
    expect(buf.scrollback.length).toBeLessThanOrEqual(3);
  });

  it("maps terminal keyboard events to expected raw bytes", () => {
    expect(keyEventToTerminalBytes({ key: "Enter", ctrlKey: false, altKey: false, metaKey: false })).toBe("\r");
    expect(keyEventToTerminalBytes({ key: "Backspace", ctrlKey: false, altKey: false, metaKey: false })).toBe("\x7f");
    expect(keyEventToTerminalBytes({ key: "ArrowUp", ctrlKey: false, altKey: false, metaKey: false })).toBe("\x1b[A");
    expect(keyEventToTerminalBytes({ key: "c", ctrlKey: true, altKey: false, metaKey: false })).toBe("\x03");
    expect(keyEventToTerminalBytes({ key: "d", ctrlKey: true, altKey: false, metaKey: false })).toBe("\x04");
    expect(keyEventToTerminalBytes({ key: "l", ctrlKey: true, altKey: false, metaKey: false })).toBe("\x0c");
  });
});
