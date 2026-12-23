export interface IDisposable {
  dispose(): void;
}

export interface ITerminalAddon extends IDisposable {
  activate(terminal: Terminal): void;
}

export interface ITheme {
  foreground?: string;
  background?: string;
  cursor?: string;
  cursorAccent?: string;
  selectionBackground?: string;
  selectionForeground?: string;
  selectionInactiveBackground?: string;
  black?: string;
  red?: string;
  green?: string;
  yellow?: string;
  blue?: string;
  magenta?: string;
  cyan?: string;
  white?: string;
  brightBlack?: string;
  brightRed?: string;
  brightGreen?: string;
  brightYellow?: string;
  brightBlue?: string;
  brightMagenta?: string;
  brightCyan?: string;
  brightWhite?: string;
}

export interface ITerminalOptions {
  allowProposedApi?: boolean;
  cols?: number;
  rows?: number;
  convertEol?: boolean;
  cursorBlink?: boolean;
  cursorStyle?: "block" | "underline" | "bar";
  disableStdin?: boolean;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: string | number;
  fontWeightBold?: string | number;
  lineHeight?: number;
  macOptionIsMeta?: boolean;
  scrollback?: number;
  theme?: ITheme;
}

export interface IBufferLine {
  readonly isWrapped: boolean;
  translateToString(trimRight?: boolean, startColumn?: number, endColumn?: number): string;
}

export interface IBuffer {
  readonly length: number;
  getLine(y: number): IBufferLine | undefined;
}

export interface IBufferNamespace {
  readonly active: IBuffer;
}

export class Terminal implements IDisposable {
  readonly cols: number;
  readonly rows: number;
  readonly element: HTMLElement | undefined;
  readonly textarea: HTMLTextAreaElement | undefined;
  readonly buffer: IBufferNamespace;
  options: ITerminalOptions;
  constructor(options?: ITerminalOptions);
  open(parent: HTMLElement): void;
  write(data: string | Uint8Array, callback?: () => void): void;
  reset(): void;
  clear(): void;
  focus(): void;
  blur(): void;
  resize(columns: number, rows: number): void;
  scrollToBottom(): void;
  selectAll(): void;
  hasSelection(): boolean;
  getSelection(): string;
  clearSelection(): void;
  loadAddon(addon: ITerminalAddon): void;
  attachCustomKeyEventHandler(customKeyEventHandler: (event: KeyboardEvent) => boolean): void;
  onData(listener: (data: string) => void): IDisposable;
  onResize(listener: (size: { cols: number; rows: number }) => void): IDisposable;
  dispose(): void;
}
