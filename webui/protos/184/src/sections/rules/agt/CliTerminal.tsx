import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { useT } from "../../../core/i18n/I18n";

export interface CellStyle {
  readonly fg?: string | undefined;
  readonly bg?: string | undefined;
  readonly bold?: boolean | undefined;
  readonly dim?: boolean | undefined;
  readonly italic?: boolean | undefined;
  readonly underline?: boolean | undefined;
  readonly inverse?: boolean | undefined;
}

export interface TermCell {
  readonly ch: string;
  readonly style: CellStyle;
}

export type TermLine = TermCell[];

export interface TerminalSnapshot {
  readonly lines: readonly TermLine[];
  readonly cursorRow: number;
  readonly cursorCol: number;
  readonly cursorVisible: boolean;
  readonly altScreen: boolean;
  readonly cols: number;
  readonly rows: number;
}

export interface UrlSpan {
  readonly start: number;
  readonly end: number;
  readonly url: string;
}

const DEFAULT_COLS = 100;
const DEFAULT_ROWS = 28;
const MAX_SCROLLBACK = 2000;
const DEFAULT_FG = "#e2e8f0";
const DEFAULT_BG = "#0f1117";

const ANSI_16: readonly string[] = [
  "#1c1f26", // 0 black
  "#f87171", // 1 red
  "#4ade80", // 2 green
  "#facc15", // 3 yellow
  "#60a5fa", // 4 blue
  "#c084fc", // 5 magenta
  "#22d3ee", // 6 cyan
  "#e2e8f0", // 7 white
  "#64748b", // 8 bright black
  "#fca5a5", // 9 bright red
  "#86efac", // 10 bright green
  "#fde047", // 11 bright yellow
  "#93c5fd", // 12 bright blue
  "#d8b4fe", // 13 bright magenta
  "#67e8f9", // 14 bright cyan
  "#f8fafc", // 15 bright white
];

const EMPTY_STYLE: CellStyle = Object.freeze({});
const EMPTY_CELL: TermCell = Object.freeze({ ch: " ", style: EMPTY_STYLE });

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function ansi256Color(n: number): string {
  const idx = clamp(Math.floor(n), 0, 255);
  if (idx < 16) return ANSI_16[idx] ?? DEFAULT_FG;
  if (idx < 232) {
    const c = idx - 16;
    const r = Math.floor(c / 36);
    const g = Math.floor((c % 36) / 6);
    const b = c % 6;
    const toVal = (x: number) => (x === 0 ? 0 : 55 + x * 40);
    return `rgb(${toVal(r)}, ${toVal(g)}, ${toVal(b)})`;
  }
  const gray = 8 + (idx - 232) * 10;
  return `rgb(${gray}, ${gray}, ${gray})`;
}

function makeBlankRow(cols: number): TermLine {
  return new Array<TermCell>(cols).fill(EMPTY_CELL);
}

function cloneGrid(grid: readonly TermLine[]): TermLine[] {
  return grid.map((row) => row.slice());
}

function stylesEqual(a: CellStyle, b: CellStyle): boolean {
  if (a === b) return true;
  return (
    a.fg === b.fg &&
    a.bg === b.bg &&
    Boolean(a.bold) === Boolean(b.bold) &&
    Boolean(a.dim) === Boolean(b.dim) &&
    Boolean(a.italic) === Boolean(b.italic) &&
    Boolean(a.underline) === Boolean(b.underline) &&
    Boolean(a.inverse) === Boolean(b.inverse)
  );
}

function styleToCss(s: CellStyle): CSSProperties | undefined {
  if (s === EMPTY_STYLE) return undefined;
  const fg = s.inverse ? (s.bg ?? DEFAULT_BG) : s.fg;
  const bg = s.inverse ? (s.fg ?? DEFAULT_FG) : s.bg;
  const css: CSSProperties = {};
  let hasAny = false;
  if (fg !== undefined) {
    css.color = fg;
    hasAny = true;
  }
  if (bg !== undefined) {
    css.backgroundColor = bg;
    hasAny = true;
  }
  if (s.bold) {
    css.fontWeight = 700;
    hasAny = true;
  }
  if (s.dim) {
    css.opacity = 0.62;
    hasAny = true;
  }
  if (s.italic) {
    css.fontStyle = "italic";
    hasAny = true;
  }
  if (s.underline) {
    css.textDecoration = "underline";
    hasAny = true;
  }
  return hasAny ? css : undefined;
}

const URL_RE = /https?:\/\/[^\s<>"'`]+/g;
const TRAILING_PUNCT_RE = /[.,;:!?]+$/;

export function findUrls(text: string): UrlSpan[] {
  const out: UrlSpan[] = [];
  URL_RE.lastIndex = 0;
  let m: RegExpExecArray | null = URL_RE.exec(text);
  while (m !== null) {
    let raw = m[0];
    const start = m.index;
    while (raw.length > 0) {
      const last = raw[raw.length - 1];
      if (last === ")" && countChar(raw, "(") < countChar(raw, ")")) {
        raw = raw.slice(0, -1);
      } else if (last === "]" && countChar(raw, "[") < countChar(raw, "]")) {
        raw = raw.slice(0, -1);
      } else if (last === "}" && countChar(raw, "{") < countChar(raw, "}")) {
        raw = raw.slice(0, -1);
      } else if (TRAILING_PUNCT_RE.test(raw)) {
        raw = raw.replace(TRAILING_PUNCT_RE, "");
      } else {
        break;
      }
    }
    if (raw.length > "https://".length) {
      out.push({ start, end: start + raw.length, url: raw });
    }
    m = URL_RE.exec(text);
  }
  return out;
}

function countChar(s: string, ch: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === ch) n += 1;
  }
  return n;
}

function isCellVisible(cell: TermCell): boolean {
  return cell.ch !== " " || cell.style.bg !== undefined || Boolean(cell.style.inverse) || Boolean(cell.style.underline);
}

function lineToPlainText(line: TermLine): string {
  let end = line.length;
  while (end > 0) {
    const cell = line[end - 1];
    if (cell && cell.ch !== " ") break;
    end -= 1;
  }
  let out = "";
  for (let i = 0; i < end; i++) {
    out += line[i]?.ch ?? " ";
  }
  return out;
}

type ParserMode = "normal" | "esc" | "csi" | "osc" | "charset" | "dcs";

interface SavedScreenState {
  grid: TermLine[];
  cursorRow: number;
  cursorCol: number;
  wrapPending: boolean;
}

export class AnsiTerminalBuffer {
  cols: number;
  rows: number;
  readonly maxScrollback: number;
  grid: TermLine[];
  scrollback: TermLine[];
  cursorRow = 0;
  cursorCol = 0;
  cursorVisible = true;
  altScreen = false;
  private wrapPending = false;
  private savedCursor: { row: number; col: number } | null = null;
  private savedMain: SavedScreenState | null = null;
  private style: CellStyle = EMPTY_STYLE;
  private mode: ParserMode = "normal";
  private csiBuf = "";
  private strEsc = false;

  constructor(cols = DEFAULT_COLS, rows = DEFAULT_ROWS, maxScrollback = MAX_SCROLLBACK) {
    this.cols = clamp(Math.floor(cols), 20, 300);
    this.rows = clamp(Math.floor(rows), 4, 120);
    this.maxScrollback = Math.max(0, maxScrollback);
    this.grid = Array.from({ length: this.rows }, () => makeBlankRow(this.cols));
    this.scrollback = [];
  }

  reset(): void {
    this.grid = Array.from({ length: this.rows }, () => makeBlankRow(this.cols));
    this.scrollback = [];
    this.cursorRow = 0;
    this.cursorCol = 0;
    this.cursorVisible = true;
    this.altScreen = false;
    this.wrapPending = false;
    this.savedCursor = null;
    this.savedMain = null;
    this.style = EMPTY_STYLE;
    this.mode = "normal";
    this.csiBuf = "";
    this.strEsc = false;
  }

  resize(nextCols: number, nextRows: number): void {
    const c = clamp(Math.floor(nextCols), 20, 300);
    const r = clamp(Math.floor(nextRows), 4, 120);
    if (c === this.cols && r === this.rows) return;
    const resizedGrid: TermLine[] = [];
    for (let y = 0; y < r; y++) {
      const oldRow = this.grid[y];
      if (!oldRow) {
        resizedGrid.push(makeBlankRow(c));
      } else if (oldRow.length === c) {
        resizedGrid.push(oldRow);
      } else if (oldRow.length > c) {
        resizedGrid.push(oldRow.slice(0, c));
      } else {
        resizedGrid.push([...oldRow, ...makeBlankRow(c - oldRow.length)]);
      }
    }
    this.cols = c;
    this.rows = r;
    this.grid = resizedGrid;
    this.cursorRow = clamp(this.cursorRow, 0, r - 1);
    this.cursorCol = clamp(this.cursorCol, 0, c - 1);
    this.wrapPending = false;
  }

  write(data: string): void {
    const len = data.length;
    for (let i = 0; i < len; i++) {
      const code = data.charCodeAt(i);
      if (this.mode === "normal") {
        if (code === 0x1b) {
          this.mode = "esc";
        } else if (code === 0x0d) {
          this.cursorCol = 0;
          this.wrapPending = false;
        } else if (code === 0x0a || code === 0x0b || code === 0x0c) {
          this.lineFeed();
        } else if (code === 0x08) {
          this.wrapPending = false;
          if (this.cursorCol > 0) this.cursorCol -= 1;
        } else if (code === 0x09) {
          this.wrapPending = false;
          this.cursorCol = Math.min(this.cols - 1, (Math.floor(this.cursorCol / 8) + 1) * 8);
        } else if (code >= 0x20 && code !== 0x7f) {
          let ch = data[i] ?? " ";
          if (code >= 0xd800 && code <= 0xdbff && i + 1 < len) {
            const next = data.charCodeAt(i + 1);
            if (next >= 0xdc00 && next <= 0xdfff) {
              ch = data.slice(i, i + 2);
              i += 1;
            }
          }
          this.putChar(ch);
        }
      } else if (this.mode === "esc") {
        if (code === 0x5b) {
          this.mode = "csi";
          this.csiBuf = "";
        } else if (code === 0x5d) {
          this.mode = "osc";
          this.strEsc = false;
        } else if (code === 0x50) {
          this.mode = "dcs";
          this.strEsc = false;
        } else if (code === 0x28 || code === 0x29 || code === 0x2a || code === 0x2b) {
          this.mode = "charset";
        } else if (code === 0x37) {
          this.savedCursor = { row: this.cursorRow, col: this.cursorCol };
          this.mode = "normal";
        } else if (code === 0x38) {
          if (this.savedCursor) {
            this.cursorRow = clamp(this.savedCursor.row, 0, this.rows - 1);
            this.cursorCol = clamp(this.savedCursor.col, 0, this.cols - 1);
            this.wrapPending = false;
          }
          this.mode = "normal";
        } else if (code === 0x44) {
          this.lineFeed();
          this.mode = "normal";
        } else if (code === 0x45) {
          this.cursorCol = 0;
          this.lineFeed();
          this.mode = "normal";
        } else if (code === 0x4d) {
          this.reverseIndex();
          this.mode = "normal";
        } else if (code === 0x63) {
          this.reset();
        } else {
          this.mode = "normal";
        }
      } else if (this.mode === "csi") {
        if (code >= 0x40 && code <= 0x7e) {
          this.handleCsi(this.csiBuf, String.fromCharCode(code));
          this.csiBuf = "";
          this.mode = "normal";
        } else if (code === 0x1b) {
          this.csiBuf = "";
          this.mode = "esc";
        } else if (code >= 0x20 && code <= 0x3f) {
          if (this.csiBuf.length < 256) {
            this.csiBuf += String.fromCharCode(code);
          }
        }
      } else if (this.mode === "osc" || this.mode === "dcs") {
        if (code === 0x07 && this.mode === "osc") {
          this.mode = "normal";
          this.strEsc = false;
        } else if (this.strEsc) {
          if (code === 0x5c) {
            this.mode = "normal";
            this.strEsc = false;
          } else {
            this.strEsc = code === 0x1b;
          }
        } else if (code === 0x1b) {
          this.strEsc = true;
        }
      } else {
        // charset single-byte designator
        this.mode = "normal";
      }
    }
  }

  private putChar(ch: string): void {
    if (this.wrapPending) {
      this.cursorCol = 0;
      this.wrapPending = false;
      this.lineFeed();
    }
    const row = this.grid[this.cursorRow];
    if (row) {
      row[this.cursorCol] = ch === " " && this.style === EMPTY_STYLE ? EMPTY_CELL : { ch, style: this.style };
    }
    if (this.cursorCol + 1 < this.cols) {
      this.cursorCol += 1;
    } else {
      this.wrapPending = true;
    }
  }

  private lineFeed(): void {
    this.wrapPending = false;
    if (this.cursorRow + 1 < this.rows) {
      this.cursorRow += 1;
      return;
    }
    const top = this.grid.shift();
    if (top && !this.altScreen && this.maxScrollback > 0) {
      this.scrollback.push(top);
      if (this.scrollback.length > this.maxScrollback) {
        this.scrollback.shift();
      }
    }
    this.grid.push(makeBlankRow(this.cols));
  }

  private reverseIndex(): void {
    this.wrapPending = false;
    if (this.cursorRow > 0) {
      this.cursorRow -= 1;
      return;
    }
    this.grid.pop();
    this.grid.unshift(makeBlankRow(this.cols));
  }

  private enterAltScreen(): void {
    if (this.altScreen) return;
    this.savedMain = {
      grid: cloneGrid(this.grid),
      cursorRow: this.cursorRow,
      cursorCol: this.cursorCol,
      wrapPending: this.wrapPending,
    };
    this.altScreen = true;
    this.grid = Array.from({ length: this.rows }, () => makeBlankRow(this.cols));
    this.cursorRow = 0;
    this.cursorCol = 0;
    this.wrapPending = false;
  }

  private leaveAltScreen(): void {
    if (!this.altScreen) return;
    this.altScreen = false;
    if (this.savedMain) {
      this.grid = this.savedMain.grid;
      this.cursorRow = clamp(this.savedMain.cursorRow, 0, this.rows - 1);
      this.cursorCol = clamp(this.savedMain.cursorCol, 0, this.cols - 1);
      this.wrapPending = this.savedMain.wrapPending;
      this.savedMain = null;
      // Ensure grid matches current dimensions if resized during alt screen
      if (this.grid.length !== this.rows || (this.grid[0]?.length ?? 0) !== this.cols) {
        const curCols = this.cols;
        const curRows = this.rows;
        this.cols = this.grid[0]?.length ?? curCols;
        this.rows = this.grid.length || curRows;
        this.resize(curCols, curRows);
      }
    } else {
      this.grid = Array.from({ length: this.rows }, () => makeBlankRow(this.cols));
      this.cursorRow = 0;
      this.cursorCol = 0;
      this.wrapPending = false;
    }
  }

  private handleCsi(rawParams: string, cmd: string): void {
    if (rawParams.startsWith("?")) {
      const codes = rawParams
        .slice(1)
        .split(";")
        .map((s) => Number.parseInt(s, 10))
        .filter((n) => !Number.isNaN(n));
      if (cmd === "h" || cmd === "l") {
        const enable = cmd === "h";
        for (const c of codes) {
          if (c === 1049 || c === 1047 || c === 47) {
            if (enable) this.enterAltScreen();
            else this.leaveAltScreen();
          } else if (c === 25) {
            this.cursorVisible = enable;
          }
        }
      }
      return;
    }

    if (cmd === "m") {
      this.applySgr(rawParams);
      return;
    }

    const nums = rawParams
      .replace(/[^0-9;]/g, "")
      .split(";")
      .map((s) => (s === "" ? 0 : Number.parseInt(s, 10)));
    const p1 = (def: number) => {
      const v = nums[0];
      return v === undefined || Number.isNaN(v) || v === 0 ? def : v;
    };
    const p2 = (def: number) => {
      const v = nums[1];
      return v === undefined || Number.isNaN(v) || v === 0 ? def : v;
    };

    switch (cmd) {
      case "A":
        this.cursorRow = Math.max(0, this.cursorRow - p1(1));
        this.wrapPending = false;
        break;
      case "B":
        this.cursorRow = Math.min(this.rows - 1, this.cursorRow + p1(1));
        this.wrapPending = false;
        break;
      case "C":
        this.cursorCol = Math.min(this.cols - 1, this.cursorCol + p1(1));
        this.wrapPending = false;
        break;
      case "D":
        this.cursorCol = Math.max(0, this.cursorCol - p1(1));
        this.wrapPending = false;
        break;
      case "E":
        this.cursorRow = Math.min(this.rows - 1, this.cursorRow + p1(1));
        this.cursorCol = 0;
        this.wrapPending = false;
        break;
      case "F":
        this.cursorRow = Math.max(0, this.cursorRow - p1(1));
        this.cursorCol = 0;
        this.wrapPending = false;
        break;
      case "G":
      case "`":
        this.cursorCol = clamp(p1(1) - 1, 0, this.cols - 1);
        this.wrapPending = false;
        break;
      case "d":
        this.cursorRow = clamp(p1(1) - 1, 0, this.rows - 1);
        this.wrapPending = false;
        break;
      case "H":
      case "f":
        this.cursorRow = clamp(p1(1) - 1, 0, this.rows - 1);
        this.cursorCol = clamp(p2(1) - 1, 0, this.cols - 1);
        this.wrapPending = false;
        break;
      case "J": {
        const mode = nums[0] ?? 0;
        this.eraseDisplay(mode);
        break;
      }
      case "K": {
        const mode = nums[0] ?? 0;
        this.eraseLine(mode);
        break;
      }
      case "X": {
        const count = p1(1);
        const row = this.grid[this.cursorRow];
        if (row) {
          const end = Math.min(this.cols, this.cursorCol + count);
          for (let x = this.cursorCol; x < end; x++) row[x] = EMPTY_CELL;
        }
        break;
      }
      case "P": {
        const count = p1(1);
        const row = this.grid[this.cursorRow];
        if (row) {
          row.splice(this.cursorCol, count);
          while (row.length < this.cols) row.push(EMPTY_CELL);
        }
        break;
      }
      case "@": {
        const count = Math.min(this.cols - this.cursorCol, p1(1));
        const row = this.grid[this.cursorRow];
        if (row && count > 0) {
          row.splice(this.cursorCol, 0, ...makeBlankRow(count));
          row.length = this.cols;
        }
        break;
      }
      case "L": {
        const count = Math.min(this.rows - this.cursorRow, p1(1));
        for (let k = 0; k < count; k++) {
          this.grid.splice(this.cursorRow, 0, makeBlankRow(this.cols));
          this.grid.pop();
        }
        break;
      }
      case "M": {
        const count = Math.min(this.rows - this.cursorRow, p1(1));
        this.grid.splice(this.cursorRow, count);
        for (let k = 0; k < count; k++) {
          this.grid.push(makeBlankRow(this.cols));
        }
        break;
      }
      case "S": {
        const count = Math.min(this.rows, p1(1));
        for (let k = 0; k < count; k++) {
          const top = this.grid.shift();
          if (top && !this.altScreen && this.maxScrollback > 0) {
            this.scrollback.push(top);
            if (this.scrollback.length > this.maxScrollback) this.scrollback.shift();
          }
          this.grid.push(makeBlankRow(this.cols));
        }
        break;
      }
      case "T": {
        const count = Math.min(this.rows, p1(1));
        for (let k = 0; k < count; k++) {
          this.grid.pop();
          this.grid.unshift(makeBlankRow(this.cols));
        }
        break;
      }
      case "s":
        this.savedCursor = { row: this.cursorRow, col: this.cursorCol };
        break;
      case "u":
        if (this.savedCursor) {
          this.cursorRow = clamp(this.savedCursor.row, 0, this.rows - 1);
          this.cursorCol = clamp(this.savedCursor.col, 0, this.cols - 1);
          this.wrapPending = false;
        }
        break;
      default:
        break;
    }
  }

  private eraseDisplay(mode: number): void {
    if (mode === 0) {
      this.eraseLine(0);
      for (let y = this.cursorRow + 1; y < this.rows; y++) {
        this.grid[y] = makeBlankRow(this.cols);
      }
    } else if (mode === 1) {
      for (let y = 0; y < this.cursorRow; y++) {
        this.grid[y] = makeBlankRow(this.cols);
      }
      this.eraseLine(1);
    } else if (mode === 2 || mode === 3) {
      this.grid = Array.from({ length: this.rows }, () => makeBlankRow(this.cols));
      if (mode === 3) {
        this.scrollback = [];
      }
    }
  }

  private eraseLine(mode: number): void {
    const row = this.grid[this.cursorRow];
    if (!row) return;
    if (mode === 0) {
      for (let x = this.cursorCol; x < this.cols; x++) row[x] = EMPTY_CELL;
    } else if (mode === 1) {
      const end = Math.min(this.cols - 1, this.cursorCol);
      for (let x = 0; x <= end; x++) row[x] = EMPTY_CELL;
    } else if (mode === 2) {
      this.grid[this.cursorRow] = makeBlankRow(this.cols);
    }
  }

  private applySgr(rawParams: string): void {
    const tokens = rawParams === "" ? ["0"] : rawParams.split(";");
    const params: number[] = [];
    for (const tok of tokens) {
      if (tok.includes(":")) {
        for (const sub of tok.split(":")) {
          params.push(sub === "" ? 0 : Number.parseInt(sub, 10) || 0);
        }
      } else {
        params.push(tok === "" ? 0 : Number.parseInt(tok, 10) || 0);
      }
    }

    let next: {
      fg?: string | undefined;
      bg?: string | undefined;
      bold?: boolean | undefined;
      dim?: boolean | undefined;
      italic?: boolean | undefined;
      underline?: boolean | undefined;
      inverse?: boolean | undefined;
    } = { ...this.style };

    for (let i = 0; i < params.length; i++) {
      const code = params[i] ?? 0;
      if (code === 0) {
        next = {};
      } else if (code === 1) {
        next.bold = true;
      } else if (code === 2) {
        next.dim = true;
      } else if (code === 3) {
        next.italic = true;
      } else if (code === 4) {
        next.underline = true;
      } else if (code === 7) {
        next.inverse = true;
      } else if (code === 22) {
        next.bold = undefined;
        next.dim = undefined;
      } else if (code === 23) {
        next.italic = undefined;
      } else if (code === 24) {
        next.underline = undefined;
      } else if (code === 27) {
        next.inverse = undefined;
      } else if (code >= 30 && code <= 37) {
        next.fg = ANSI_16[code - 30];
      } else if (code >= 90 && code <= 97) {
        next.fg = ANSI_16[code - 90 + 8];
      } else if (code === 39) {
        next.fg = undefined;
      } else if (code >= 40 && code <= 47) {
        next.bg = ANSI_16[code - 40];
      } else if (code >= 100 && code <= 107) {
        next.bg = ANSI_16[code - 100 + 8];
      } else if (code === 49) {
        next.bg = undefined;
      } else if (code === 38 || code === 48) {
        const isFg = code === 38;
        const kind = params[i + 1];
        if (kind === 5 && params[i + 2] !== undefined) {
          const color = ansi256Color(params[i + 2] ?? 0);
          if (isFg) next.fg = color;
          else next.bg = color;
          i += 2;
        } else if (kind === 2 && params[i + 4] !== undefined) {
          const r = clamp(params[i + 2] ?? 0, 0, 255);
          const g = clamp(params[i + 3] ?? 0, 0, 255);
          const b = clamp(params[i + 4] ?? 0, 0, 255);
          const color = `rgb(${r}, ${g}, ${b})`;
          if (isFg) next.fg = color;
          else next.bg = color;
          i += 4;
        }
      }
    }

    const isClean =
      next.fg === undefined &&
      next.bg === undefined &&
      !next.bold &&
      !next.dim &&
      !next.italic &&
      !next.underline &&
      !next.inverse;
    this.style = isClean ? EMPTY_STYLE : Object.freeze(next);
  }

  getLines(includeTrailingCursorRow = true): TermLine[] {
    if (this.altScreen) {
      return this.grid;
    }
    let lastNonEmpty = -1;
    for (let y = this.grid.length - 1; y >= 0; y--) {
      const row = this.grid[y];
      if (row?.some(isCellVisible)) {
        lastNonEmpty = y;
        break;
      }
    }
    const gridEnd = includeTrailingCursorRow ? Math.max(lastNonEmpty, this.cursorRow) : lastNonEmpty;
    if (gridEnd < 0 && this.scrollback.length === 0) {
      return [];
    }
    const visibleGrid = gridEnd >= 0 ? this.grid.slice(0, gridEnd + 1) : [];
    return [...this.scrollback, ...visibleGrid];
  }

  getPlainText(): string {
    const lines = this.getLines(false).map(lineToPlainText);
    while (lines.length > 0 && lines[lines.length - 1] === "") {
      lines.pop();
    }
    return lines.join("\n");
  }

  snapshot(): TerminalSnapshot {
    const lines = this.getLines(true);
    return {
      lines,
      cursorRow: this.altScreen ? this.cursorRow : this.scrollback.length + this.cursorRow,
      cursorCol: this.cursorCol,
      cursorVisible: this.cursorVisible,
      altScreen: this.altScreen,
      cols: this.cols,
      rows: this.rows,
    };
  }
}

export interface RenderedRun {
  readonly text: string;
  readonly style: CellStyle;
  readonly url: string | null;
  readonly cursor: boolean;
}

export function buildLineRuns(line: TermLine, cursorCol: number): RenderedRun[] {
  let trimmedLen = line.length;
  while (trimmedLen > 0) {
    const cell = line[trimmedLen - 1];
    if (cell && isCellVisible(cell)) break;
    trimmedLen -= 1;
  }
  const renderLen = cursorCol >= 0 ? Math.min(line.length, Math.max(trimmedLen, cursorCol + 1)) : trimmedLen;
  if (renderLen <= 0) return [];

  // Map UTF-16 string offsets of the line back to cell indices for accurate URL linkification
  let plain = "";
  const cellStartOffsets: number[] = [];
  for (let x = 0; x < renderLen; x++) {
    cellStartOffsets.push(plain.length);
    plain += line[x]?.ch ?? " ";
  }

  const urls = findUrls(plain);
  const cellUrls: (string | null)[] = new Array<string | null>(renderLen).fill(null);
  for (const span of urls) {
    for (let x = 0; x < renderLen; x++) {
      const startOff = cellStartOffsets[x] ?? 0;
      const chLen = (line[x]?.ch ?? " ").length;
      const endOff = startOff + chLen;
      if (startOff >= span.start && endOff <= span.end) {
        cellUrls[x] = span.url;
      }
    }
  }

  const runs: RenderedRun[] = [];
  let curText = "";
  let curStyle: CellStyle = EMPTY_STYLE;
  let curUrl: string | null = null;
  let curCursor = false;

  for (let x = 0; x < renderLen; x++) {
    const cell = line[x] ?? EMPTY_CELL;
    const url = cellUrls[x] ?? null;
    const isCur = x === cursorCol;
    if (x > 0 && (!stylesEqual(cell.style, curStyle) || url !== curUrl || isCur !== curCursor)) {
      runs.push({ text: curText, style: curStyle, url: curUrl, cursor: curCursor });
      curText = cell.ch;
      curStyle = cell.style;
      curUrl = url;
      curCursor = isCur;
    } else if (x === 0) {
      curText = cell.ch;
      curStyle = cell.style;
      curUrl = url;
      curCursor = isCur;
    } else {
      curText += cell.ch;
    }
  }
  if (curText.length > 0) {
    runs.push({ text: curText, style: curStyle, url: curUrl, cursor: curCursor });
  }
  return runs;
}

export function keyEventToTerminalBytes(e: {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}): string | null {
  if (e.metaKey || e.altKey) return null;

  if (e.ctrlKey) {
    const lower = e.key.toLowerCase();
    if (lower === "v") return null; // handled by paste event
    if (lower.length === 1 && lower >= "a" && lower <= "z") {
      return String.fromCharCode(lower.charCodeAt(0) - 96);
    }
    return null;
  }

  switch (e.key) {
    case "Enter":
      return "\r";
    case "Backspace":
      return "\x7f";
    case "Tab":
      return "\t";
    case "Escape":
      return "\x1b";
    case "ArrowUp":
      return "\x1b[A";
    case "ArrowDown":
      return "\x1b[B";
    case "ArrowRight":
      return "\x1b[C";
    case "ArrowLeft":
      return "\x1b[D";
    case "Home":
      return "\x1b[H";
    case "End":
      return "\x1b[F";
    case "Delete":
      return "\x1b[3~";
    case "PageUp":
      return "\x1b[5~";
    case "PageDown":
      return "\x1b[6~";
    default:
      if (e.key.length === 1) return e.key;
      return null;
  }
}

export interface CliTerminalProps {
  data: string;
  readOnly?: boolean | undefined;
  live?: boolean | undefined;
  title?: string | undefined;
  onInput?: ((raw: string) => void) | undefined;
  onResize?: ((cols: number, rows: number) => void) | undefined;
  height?: number | undefined;
  className?: string | undefined;
}

export function CliTerminal({
  data,
  readOnly = false,
  live,
  title,
  onInput,
  onResize,
  height = 420,
  className,
}: CliTerminalProps) {
  const t = useT();
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const probeRef = useRef<HTMLSpanElement | null>(null);
  const onResizeRef = useRef(onResize);
  const stickBottomRef = useRef(true);
  const [dims, setDims] = useState<{ cols: number; rows: number }>({ cols: DEFAULT_COLS, rows: DEFAULT_ROWS });
  const [focused, setFocused] = useState(false);
  const [copied, setCopied] = useState(false);

  const isLive = live ?? !readOnly;

  useEffect(() => {
    onResizeRef.current = onResize;
  }, [onResize]);

  useEffect(() => {
    const body = bodyRef.current;
    const probe = probeRef.current;
    if (!body || !probe || typeof globalThis.ResizeObserver === "undefined") return;

    let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
    let lastCols = DEFAULT_COLS;
    let lastRows = DEFAULT_ROWS;

    const measure = () => {
      const rect = body.getBoundingClientRect();
      const probeRect = probe.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0 || probeRect.width <= 0 || probeRect.height <= 0) return;
      const charW = probeRect.width / 10;
      const lineH = probeRect.height;
      const innerW = Math.max(0, rect.width - 24);
      const innerH = Math.max(0, rect.height - 20);
      const nextCols = clamp(Math.floor(innerW / charW), 40, 240);
      const nextRows = clamp(Math.floor(innerH / lineH), 6, 80);
      if (nextCols !== lastCols || nextRows !== lastRows) {
        lastCols = nextCols;
        lastRows = nextRows;
        setDims({ cols: nextCols, rows: nextRows });
        onResizeRef.current?.(nextCols, nextRows);
      }
    };

    const schedule = () => {
      if (timer !== undefined) globalThis.clearTimeout(timer);
      timer = globalThis.setTimeout(measure, 200);
    };

    const ro = new globalThis.ResizeObserver(schedule);
    ro.observe(body);
    schedule();

    return () => {
      ro.disconnect();
      if (timer !== undefined) globalThis.clearTimeout(timer);
    };
  }, []);

  const { snap, plainText } = useMemo(() => {
    const buf = new AnsiTerminalBuffer(dims.cols, dims.rows, MAX_SCROLLBACK);
    if (data) buf.write(data);
    return { snap: buf.snapshot(), plainText: buf.getPlainText() };
  }, [data, dims.cols, dims.rows]);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body || !stickBottomRef.current) return;
    body.scrollTop = body.scrollHeight;
  }, [snap.lines.length, data]);

  const handleScroll = () => {
    const body = bodyRef.current;
    if (!body) return;
    const dist = body.scrollHeight - body.scrollTop - body.clientHeight;
    stickBottomRef.current = dist < 48;
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (readOnly || !onInput) return;
    // Allow browser native Copy when user has selected text
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
      const sel = globalThis.getSelection()?.toString() ?? "";
      if (sel.length > 0) return;
      if (e.metaKey) return;
    }
    const bytes = keyEventToTerminalBytes(e);
    if (bytes === null) return;
    e.preventDefault();
    stickBottomRef.current = true;
    onInput(bytes);
  };

  const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
    if (readOnly || !onInput) return;
    const text = e.clipboardData.getData("text");
    if (!text) return;
    e.preventDefault();
    stickBottomRef.current = true;
    onInput(text.replace(/\r\n/g, "\r").replace(/\n/g, "\r"));
  };

  const handleCopyAll = async () => {
    try {
      await globalThis.navigator.clipboard.writeText(plainText);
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
      if (text) {
        stickBottomRef.current = true;
        onInput(text.replace(/\r\n/g, "\r").replace(/\n/g, "\r"));
      }
      bodyRef.current?.focus();
    } catch {
      bodyRef.current?.focus();
    }
  };

  const handleCtrlC = () => {
    if (readOnly || !onInput) return;
    stickBottomRef.current = true;
    onInput("\x03");
    bodyRef.current?.focus();
  };

  const showCursor = !readOnly && snap.cursorVisible;

  return (
    <div
      className={`agt-term${focused && !readOnly ? " focused" : ""}${className ? ` ${className}` : ""}`}
      data-testid="agt-cli-terminal"
    >
      <div className="agt-term-bar">
        <div className="agt-term-bar-start">
          <span
            className={`agt-term-dot ${isLive ? "live" : "idle"}`}
            title={isLive ? t("agt.term.live") : t("agt.term.finished")}
          />
          {title && <span className="agt-term-title">{title}</span>}
          <span className="agt-term-dims">{`${dims.cols}×${dims.rows}`}</span>
        </div>
        <div className="agt-term-bar-end">
          <button type="button" className="agt-term-btn" onClick={() => void handleCopyAll()}>
            {copied ? t("agt.term.copied") : t("agt.term.copy")}
          </button>
          {!readOnly && (
            <>
              <button type="button" className="agt-term-btn" onClick={() => void handlePasteBtn()}>
                {t("agt.term.paste")}
              </button>
              <button type="button" className="agt-term-btn danger" onClick={handleCtrlC}>
                {t("agt.term.ctrlC")}
              </button>
            </>
          )}
        </div>
      </div>

      <div
        ref={bodyRef}
        className="agt-term-body"
        style={{ height }}
        tabIndex={readOnly ? -1 : 0}
        role="region"
        aria-label={title || t("agt.term.ariaLabel")}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onScroll={handleScroll}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      >
        <span ref={probeRef} className="agt-term-probe" aria-hidden="true">
          {"MMMMMMMMMM"}
        </span>
        {snap.lines.length === 0 ? (
          <div className="agt-term-empty">{t("agt.term.empty")}</div>
        ) : (
          snap.lines.map((line, lineIdx) => {
            const cursorCol = showCursor && lineIdx === snap.cursorRow ? snap.cursorCol : -1;
            const runs = buildLineRuns(line, cursorCol);
            return (
              <div key={lineIdx} className="agt-term-line">
                {runs.length === 0
                  ? "\u00A0"
                  : runs.map((run, rIdx) => {
                      const css = styleToCss(run.style);
                      if (run.url) {
                        return (
                          <a
                            key={rIdx}
                            href={run.url}
                            target="_blank"
                            rel="noreferrer"
                            className="agt-term-link"
                            style={css}
                            onClick={(e) => e.stopPropagation()}
                          >
                            {run.text}
                          </a>
                        );
                      }
                      if (run.cursor) {
                        return (
                          <span key={rIdx} className={`agt-term-cursor${focused ? " active" : ""}`} style={css}>
                            {run.text}
                          </span>
                        );
                      }
                      if (css) {
                        return (
                          <span key={rIdx} style={css}>
                            {run.text}
                          </span>
                        );
                      }
                      return run.text;
                    })}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
