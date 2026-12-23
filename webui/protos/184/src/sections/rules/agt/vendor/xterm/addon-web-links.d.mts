import type { ITerminalAddon, Terminal } from "./xterm.mjs";

export interface ILinkProviderOptions {
  urlRegex?: RegExp;
}

export class WebLinksAddon implements ITerminalAddon {
  constructor(handler?: (event: MouseEvent, uri: string) => void, options?: ILinkProviderOptions);
  activate(terminal: Terminal): void;
  dispose(): void;
}
