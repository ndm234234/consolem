import { useEffect, useImperativeHandle, useRef, useState, type RefObject } from "react";
import { useT } from "../../../core/i18n/I18n";
import { FitAddon } from "./vendor/xterm/addon-fit.mjs";
import { WebLinksAddon } from "./vendor/xterm/addon-web-links.mjs";
import { Terminal, type ITerminalOptions, type ITheme } from "./vendor/xterm/xterm.mjs";
import "./vendor/xterm/xterm.css";

const DEFAULT_COLS = 100;
const DEFAULT_ROWS = 28;

export const ORCA_XTERM_THEME: Readonly<ITheme> = Object.freeze({
  background: "#0d1117",
  foreground: "#e6edf3",
  cursor: "#58a6ff",
  cursorAccent: "#0d1117",
  selectionBackground: "rgba(56, 139, 253, 0.35)",
  selectionInactiveBackground: "rgba(56, 139, 253, 0.2)",
  black: "#484f58",
  red: "#ff7b72",
  green: "#3fb950",
  yellow: "#d29922",
  blue: "#58a6ff",
  magenta: "#bc8cff",
  cyan: "#39c5cf",
  white: "#b1bac4",
  brightBlack: "#6e7681",
  brightRed: "#ffa198",
  brightGreen: "#56d364",
  brightYellow: "#e3b341",
  brightBlue: "#79c0ff",
  brightMagenta: "#d2a8ff",
  brightCyan: "#56d4dd",
  brightWhite: "#f0f6fc",
});

export const ORCA_XTERM_FONT_FAMILY =
  "'JetBrains Mono', 'Fira Code', 'Cascadia Code', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

export function buildXtermOptions(opts: { readOnly: boolean; live: boolean }): ITerminalOptions {
  return {
    cols: DEFAULT_COLS,
    rows: DEFAULT_ROWS,
    fontFamily: ORCA_XTERM_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 1.25,
    cursorBlink: opts.live && !opts.readOnly,
    cursorStyle: "block",
    scrollback: 5000,
    convertEol: false,
    macOptionIsMeta: true,
    disableStdin: opts.readOnly,
    theme: { ...ORCA_XTERM_THEME },
  };
}

/** Normalize bare LF into CRLF only for synthetic (non-PTY) fallback buffers. */
export function normalizeTerminalChunk(chunk: string, rawPty = true): string {
  if (rawPty || !chunk || chunk.includes("\r")) return chunk;
  return chunk.replace(/\n/g, "\r\n");
}

export type KeyInterceptAction = "copy" | "paste" | "passthrough";

export function classifyTerminalKeyEvent(
  e: {
    type: string;
    key: string;
    ctrlKey: boolean;
    shiftKey: boolean;
    metaKey: boolean;
    altKey: boolean;
  },
  hasSelection: boolean,
  readOnly: boolean,
): KeyInterceptAction {
  if (e.type !== "keydown") return "passthrough";
  const lower = e.key.toLowerCase();
  // Copy: Ctrl+Shift+C, Cmd+C (with selection), or Ctrl+C when text is selected
  if (lower === "c" && !e.altKey) {
    if (e.ctrlKey && e.shiftKey) return "copy";
    if ((e.metaKey || e.ctrlKey) && hasSelection) return "copy";
  }
  // Paste: Ctrl+Shift+V or Cmd+V (when interactive)
  if (lower === "v" && !e.altKey && !readOnly) {
    if ((e.ctrlKey && e.shiftKey) || e.metaKey) return "paste";
  }
  return "passthrough";
}

function readTerminalBufferText(term: Terminal): string {
  const buf = term.buffer.active;
  const lines: string[] = [];
  for (let i = 0; i < buf.length; i += 1) {
    const line = buf.getLine(i);
    if (!line) continue;
    const text = line.translateToString(true);
    if (line.isWrapped && lines.length > 0) {
      lines[lines.length - 1] = `${lines[lines.length - 1] ?? ""}${text}`;
    } else {
      lines.push(text);
    }
  }
  while (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  return lines.join("\n");
}

export interface CliTerminalHandle {
  write: (chunk: string) => void;
  reset: () => void;
  focus: () => void;
  fit: () => void;
  getText: () => string;
}

export interface CliTerminalProps {
  data?: string | undefined;
  /** True when `data` contains real PTY output (keeps raw CR/LF semantics). */
  rawPty?: boolean | undefined;
  /** Change to reset xterm buffer cleanly when switching sessions. */
  sessionKey?: string | undefined;
  terminalRef?: RefObject<CliTerminalHandle | null> | undefined;
  readOnly?: boolean | undefined;
  live?: boolean | undefined;
  title?: string | undefined;
  onInput?: ((raw: string) => void) | undefined;
  onResize?: ((cols: number, rows: number) => void) | undefined;
  height?: number | undefined;
  expandable?: boolean | undefined;
  className?: string | undefined;
}

export function CliTerminal({
  data = "",
  rawPty = true,
  sessionKey = "",
  terminalRef,
  readOnly = false,
  live,
  title,
  onInput,
  onResize,
  height = 520,
  expandable = true,
  className,
}: CliTerminalProps) {
  const t = useT();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const termObjRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const onInputRef = useRef(onInput);
  const onResizeRef = useRef(onResize);
  const readOnlyRef = useRef(readOnly);
  const lastWrittenRef = useRef("");
  const lastSessionKeyRef = useRef(sessionKey);
  const pendingChunksRef = useRef<string[]>([]);

  const [dims, setDims] = useState<{ cols: number; rows: number }>({ cols: DEFAULT_COLS, rows: DEFAULT_ROWS });
  const [focused, setFocused] = useState(false);
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const isLive = live ?? !readOnly;

  useEffect(() => {
    onInputRef.current = onInput;
  }, [onInput]);

  useEffect(() => {
    onResizeRef.current = onResize;
  }, [onResize]);

  useEffect(() => {
    readOnlyRef.current = readOnly;
    const term = termObjRef.current;
    if (term) {
      term.options.disableStdin = readOnly;
      term.options.cursorBlink = isLive && !readOnly;
    }
  }, [readOnly, isLive]);

  const safeFit = () => {
    const fitAddon = fitAddonRef.current;
    const term = termObjRef.current;
    const host = hostRef.current;
    if (!fitAddon || !term || !host) return;
    if (host.clientWidth <= 0 || host.clientHeight <= 0) return;
    try {
      fitAddon.fit();
    } catch {
      // Ignore transient layout measurements while hidden
    }
  };

  useImperativeHandle(
    terminalRef,
    () => ({
      write(chunk: string) {
        if (!chunk) return;
        const term = termObjRef.current;
        if (term) {
          term.write(chunk);
        } else {
          pendingChunksRef.current.push(chunk);
        }
      },
      reset() {
        pendingChunksRef.current = [];
        lastWrittenRef.current = "";
        termObjRef.current?.reset();
      },
      focus() {
        termObjRef.current?.focus();
      },
      fit() {
        safeFit();
      },
      getText() {
        const term = termObjRef.current;
        return term ? readTerminalBufferText(term) : "";
      },
    }),
    [],
  );

  // Mount xterm.js Terminal + FitAddon + WebLinksAddon once
  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof globalThis.window === "undefined") return;

    const term = new Terminal(buildXtermOptions({ readOnly: readOnlyRef.current, live: isLive }));
    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon((_ev, uri) => {
      globalThis.open(uri, "_blank", "noopener,noreferrer");
    });

    term.loadAddon(fitAddon);
    term.loadAddon(webLinksAddon);
    term.open(host);

    termObjRef.current = term;
    fitAddonRef.current = fitAddon;

    term.attachCustomKeyEventHandler((ev) => {
      const action = classifyTerminalKeyEvent(ev, term.hasSelection(), readOnlyRef.current);
      if (action === "copy") {
        const sel = term.getSelection();
        if (sel) {
          void globalThis.navigator.clipboard.writeText(sel).catch(() => {
            // Ignore clipboard errors
          });
          term.clearSelection();
        }
        return false;
      }
      if (action === "paste") {
        void globalThis.navigator.clipboard
          .readText()
          .then((text) => {
            if (text && !readOnlyRef.current) {
              onInputRef.current?.(text);
            }
          })
          .catch(() => {
            // Ignore clipboard errors
          });
        return false;
      }
      return true;
    });

    const dataSub = term.onData((raw) => {
      if (!readOnlyRef.current) {
        onInputRef.current?.(raw);
      }
    });

    let lastCols = term.cols;
    let lastRows = term.rows;
    const resizeSub = term.onResize(({ cols, rows }) => {
      if (cols === lastCols && rows === lastRows) return;
      lastCols = cols;
      lastRows = rows;
      setDims({ cols, rows });
      onResizeRef.current?.(cols, rows);
    });

    const onFocusIn = () => setFocused(true);
    const onFocusOut = () => setFocused(false);
    host.addEventListener("focusin", onFocusIn);
    host.addEventListener("focusout", onFocusOut);

    if (pendingChunksRef.current.length > 0) {
      for (const chunk of pendingChunksRef.current) {
        term.write(chunk);
      }
      pendingChunksRef.current = [];
    }

    let rafId = 0;
    const triggerFit = () => {
      if (rafId) globalThis.cancelAnimationFrame(rafId);
      rafId = globalThis.requestAnimationFrame(() => {
        rafId = 0;
        if (host.clientWidth <= 0 || host.clientHeight <= 0) return;
        try {
          fitAddon.fit();
        } catch {
          // Ignore layout race
        }
        if (term.cols > 0 && term.rows > 0) {
          setDims({ cols: term.cols, rows: term.rows });
          onResizeRef.current?.(term.cols, term.rows);
        }
      });
    };

    const ro = typeof globalThis.ResizeObserver !== "undefined" ? new globalThis.ResizeObserver(triggerFit) : null;
    ro?.observe(host);
    triggerFit();

    return () => {
      if (rafId) globalThis.cancelAnimationFrame(rafId);
      ro?.disconnect();
      host.removeEventListener("focusin", onFocusIn);
      host.removeEventListener("focusout", onFocusOut);
      dataSub.dispose();
      resizeSub.dispose();
      webLinksAddon.dispose();
      fitAddon.dispose();
      term.dispose();
      termObjRef.current = null;
      fitAddonRef.current = null;
      lastWrittenRef.current = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-fit when height or expanded state changes
  useEffect(() => {
    const raf = globalThis.requestAnimationFrame(() => {
      safeFit();
    });
    return () => globalThis.cancelAnimationFrame(raf);
  }, [height, expanded]);

  // Reset buffer when sessionKey changes
  useEffect(() => {
    if (sessionKey === lastSessionKeyRef.current) return;
    lastSessionKeyRef.current = sessionKey;
    lastWrittenRef.current = "";
    pendingChunksRef.current = [];
    termObjRef.current?.reset();
  }, [sessionKey]);

  // Incremental writes for declarative `data` prop (HTTP polling / fallback ANSI)
  useEffect(() => {
    const term = termObjRef.current;
    if (!term) return;
    if (data === lastWrittenRef.current) return;
    if (!data) {
      if (lastWrittenRef.current) {
        term.reset();
        lastWrittenRef.current = "";
      }
      return;
    }
    const prev = lastWrittenRef.current;
    if (prev && data.startsWith(prev)) {
      const delta = data.slice(prev.length);
      if (delta) term.write(normalizeTerminalChunk(delta, rawPty));
    } else {
      if (prev) term.reset();
      term.write(normalizeTerminalChunk(data, rawPty));
    }
    lastWrittenRef.current = data;
  }, [data, rawPty]);

  const handleCopy = async () => {
    const term = termObjRef.current;
    const text = term ? (term.hasSelection() ? term.getSelection() : readTerminalBufferText(term)) : data;
    if (!text) return;
    try {
      await globalThis.navigator.clipboard.writeText(text);
      setCopied(true);
      globalThis.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handlePasteBtn = async () => {
    if (readOnly || !onInput) return;
    try {
      const text = await globalThis.navigator.clipboard.readText();
      if (text) onInput(text);
      termObjRef.current?.focus();
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleCtrlC = () => {
    if (readOnly || !onInput) return;
    onInput("\x03");
    termObjRef.current?.focus();
  };

  return (
    <div
      className={`agt-term${focused ? " focused" : ""}${expanded ? " expanded" : ""}${className ? ` ${className}` : ""}`}
    >
      <div className="agt-term-bar">
        <div className="agt-term-bar-start">
          <span
            className={`agt-term-dot ${isLive ? "live" : "idle"}`}
            title={isLive ? t("agt.term.live") : t("agt.term.finished")}
          />
          <span className="agt-term-title">{title || t("agt.term.ariaLabel")}</span>
          <span className="agt-term-dims">{`${dims.cols}×${dims.rows}`}</span>
        </div>
        <div className="agt-term-bar-end">
          <button type="button" className="agt-term-btn" onClick={() => void handleCopy()}>
            {copied ? t("agt.term.copied") : t("agt.term.copy")}
          </button>
          {!readOnly && onInput && (
            <>
              <button type="button" className="agt-term-btn" onClick={() => void handlePasteBtn()}>
                {t("agt.term.paste")}
              </button>
              <button type="button" className="agt-term-btn danger" onClick={handleCtrlC}>
                {t("agt.term.ctrlC")}
              </button>
            </>
          )}
          {expandable && (
            <button type="button" className="agt-term-btn" onClick={() => setExpanded((v) => !v)}>
              {expanded ? t("agt.term.collapse") : t("agt.term.expand")}
            </button>
          )}
        </div>
      </div>

      <div
        ref={hostRef}
        className="agt-term-xterm"
        role="region"
        aria-label={t("agt.term.ariaLabel")}
        style={expanded ? undefined : { height: `${height}px` }}
        onClick={() => termObjRef.current?.focus()}
      />
    </div>
  );
}
