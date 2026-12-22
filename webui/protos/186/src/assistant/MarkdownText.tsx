import { Fragment, useMemo, type ReactNode } from "react";
import "./markdown.css";

export type Align = "start" | "center" | "end";

export type InlineNode =
  | { readonly type: "text"; readonly value: string }
  | { readonly type: "code"; readonly value: string }
  | { readonly type: "strong"; readonly children: readonly InlineNode[] }
  | { readonly type: "em"; readonly children: readonly InlineNode[] }
  | { readonly type: "del"; readonly children: readonly InlineNode[] }
  | {
      readonly type: "link";
      readonly href: string;
      readonly external: boolean;
      readonly children: readonly InlineNode[];
    };

export interface ListItemNode {
  readonly lines: readonly string[];
  readonly children: readonly BlockNode[];
}

export type BlockNode =
  | { readonly type: "heading"; readonly level: 1 | 2 | 3 | 4 | 5 | 6; readonly text: string }
  | { readonly type: "code"; readonly lang: string; readonly code: string }
  | { readonly type: "hr" }
  | { readonly type: "blockquote"; readonly blocks: readonly BlockNode[] }
  | {
      readonly type: "list";
      readonly ordered: boolean;
      readonly start: number;
      readonly items: readonly ListItemNode[];
    }
  | {
      readonly type: "table";
      readonly headers: readonly string[];
      readonly aligns: readonly Align[];
      readonly rows: readonly (readonly string[])[];
    }
  | { readonly type: "paragraph"; readonly lines: readonly string[] };

const MAX_DEPTH = 16;
const FENCE_OPEN = /^\s{0,3}(`{3,}|~{3,})([^\n]*)$/;
const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const HR_RE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE_RE = /^\s{0,3}>\s?(.*)$/;
const UL_RE = /^(\s*)[-*+]\s+(.*)$/;
const OL_RE = /^(\s*)(\d+)\.\s+(.*)$/;
const WORD_CHAR = /[\p{L}\p{N}_]/u;
const ESCAPABLE = new Set(["\\", "`", "*", "_", "{", "}", "[", "]", "(", ")", "#", "+", "-", ".", "!", "~", "|"]);

/** Разрешены только безопасные адреса: http://, https://, # и относительный / (без //). */
export function isSafeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed.charCodeAt(i) <= 0x1f) return false;
  }
  if (trimmed.startsWith("#")) return true;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  const lower = trimmed.toLowerCase();
  return lower.startsWith("http://") || lower.startsWith("https://");
}

function expandIndent(spaces: string): number {
  let width = 0;
  for (let i = 0; i < spaces.length; i += 1) {
    width += spaces[i] === "\t" ? 2 : 1;
  }
  return width;
}

function indentOf(line: string): number {
  let i = 0;
  let width = 0;
  while (i < line.length && (line[i] === " " || line[i] === "\t")) {
    width += line[i] === "\t" ? 2 : 1;
    i += 1;
  }
  return width;
}

function stripIndent(line: string, count: number): string {
  let i = 0;
  let width = 0;
  while (i < line.length && width < count && (line[i] === " " || line[i] === "\t")) {
    width += line[i] === "\t" ? 2 : 1;
    i += 1;
  }
  return line.slice(i);
}

interface ListMarker {
  readonly indent: number;
  readonly ordered: boolean;
  readonly start: number;
  readonly text: string;
}

function matchListMarker(line: string): ListMarker | null {
  if (HR_RE.test(line)) return null;
  const ul = UL_RE.exec(line);
  if (ul) {
    return {
      indent: expandIndent(ul[1] ?? ""),
      ordered: false,
      start: 1,
      text: ul[2] ?? "",
    };
  }
  const ol = OL_RE.exec(line);
  if (ol) {
    return {
      indent: expandIndent(ol[1] ?? ""),
      ordered: true,
      start: Number.parseInt(ol[2] ?? "1", 10) || 1,
      text: ol[3] ?? "",
    };
  }
  return null;
}

/** Разбивает строку GFM-таблицы на ячейки, сохраняя \| и `a|b`. */
function splitTableRow(line: string): string[] {
  const trimmed = line.trim();
  const start = trimmed.startsWith("|") ? 1 : 0;
  const end =
    trimmed.endsWith("|") && !(trimmed.length >= 2 && trimmed[trimmed.length - 2] === "\\")
      ? trimmed.length - 1
      : trimmed.length;
  const body = trimmed.slice(start, end);
  const cells: string[] = [];
  let cur = "";
  let inCode = false;
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i] ?? "";
    if (ch === "\\" && !inCode && body[i + 1] === "|") {
      cur += "|";
      i += 1;
      continue;
    }
    if (ch === "`") {
      inCode = !inCode;
      cur += ch;
      continue;
    }
    if (ch === "|" && !inCode) {
      cells.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function parseTableAligns(line: string): Align[] | null {
  if (!line.includes("|") || !line.includes("-")) return null;
  const cells = splitTableRow(line);
  if (cells.length === 0) return null;
  const aligns: Align[] = [];
  for (const cell of cells) {
    if (!/^:?-+:?$/.test(cell)) return null;
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    if (left && right) aligns.push("center");
    else if (right) aligns.push("end");
    else aligns.push("start");
  }
  return aligns;
}

function isTableStart(lines: readonly string[], index: number): { headers: string[]; aligns: Align[] } | null {
  const head = lines[index];
  const sep = lines[index + 1];
  if (head === undefined || sep === undefined) return null;
  if (!head.includes("|")) return null;
  const aligns = parseTableAligns(sep);
  if (!aligns) return null;
  const headers = splitTableRow(head);
  if (headers.length !== aligns.length) return null;
  return { headers, aligns };
}

function isBlockStart(lines: readonly string[], index: number): boolean {
  const line = lines[index];
  if (line === undefined || line.trim() === "") return true;
  if (FENCE_OPEN.test(line)) return true;
  if (HEADING_RE.test(line)) return true;
  if (HR_RE.test(line)) return true;
  if (QUOTE_RE.test(line)) return true;
  if (matchListMarker(line) !== null) return true;
  if (isTableStart(lines, index) !== null) return true;
  return false;
}

function parseFence(lines: readonly string[], startIndex: number): { block: BlockNode; next: number } | null {
  const openLine = lines[startIndex];
  if (openLine === undefined) return null;
  const m = FENCE_OPEN.exec(openLine);
  if (!m) return null;
  const marker = m[1] ?? "```";
  const fenceChar = marker[0] ?? "`";
  const fenceLen = marker.length;
  const info = (m[2] ?? "").trim();
  const lang = info.split(/\s+/)[0] ?? "";
  const closeRe = new RegExp(`^\\s{0,3}${fenceChar === "`" ? "`" : "~"}{${fenceLen},}\\s*$`);
  const body: string[] = [];
  let i = startIndex + 1;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (closeRe.test(line)) {
      i += 1;
      break;
    }
    body.push(line);
    i += 1;
  }
  return { block: { type: "code", lang, code: body.join("\n") }, next: i };
}

function parseList(lines: readonly string[], startIndex: number, depth: number): { block: BlockNode; next: number } {
  const first = matchListMarker(lines[startIndex] ?? "");
  const baseIndent = first?.indent ?? 0;
  const ordered = first?.ordered ?? false;
  const start = first?.start ?? 1;
  const items: ListItemNode[] = [];
  let i = startIndex;

  while (i < lines.length) {
    const line = lines[i];
    if (line === undefined) break;
    const marker = matchListMarker(line);
    if (!marker || marker.indent !== baseIndent || marker.ordered !== ordered) break;

    const itemLines: string[] = [marker.text];
    const children: BlockNode[] = [];
    i += 1;

    while (i < lines.length) {
      const nextLine = lines[i];
      if (nextLine === undefined) break;

      if (nextLine.trim() === "") {
        let peek = i + 1;
        while (peek < lines.length && (lines[peek] ?? "").trim() === "") peek += 1;
        const afterBlank = lines[peek];
        if (afterBlank === undefined) {
          i = peek;
          break;
        }
        const afterMarker = matchListMarker(afterBlank);
        if (afterMarker && afterMarker.indent === baseIndent && afterMarker.ordered === ordered) {
          i = peek;
          break;
        }
        if (indentOf(afterBlank) > baseIndent) {
          i = peek;
          continue;
        }
        i = peek;
        break;
      }

      const nextMarker = matchListMarker(nextLine);
      if (nextMarker) {
        if (nextMarker.indent > baseIndent && depth < MAX_DEPTH) {
          const nested = parseList(lines, i, depth + 1);
          children.push(nested.block);
          i = nested.next;
          continue;
        }
        break;
      }

      const nextIndent = indentOf(nextLine);
      if (nextIndent > baseIndent) {
        const stripped = stripIndent(nextLine, baseIndent + 2);
        if (FENCE_OPEN.test(stripped)) {
          const rest = lines.slice(i).map((l) => stripIndent(l, baseIndent + 2));
          const fenced = parseFence(rest, 0);
          if (fenced) {
            children.push(fenced.block);
            i += fenced.next;
            continue;
          }
        }
        itemLines.push(nextLine.trim());
        i += 1;
        continue;
      }

      if (isBlockStart(lines, i)) break;
      itemLines.push(nextLine.trim());
      i += 1;
    }

    items.push({ lines: itemLines, children });
  }

  return { block: { type: "list", ordered, start, items }, next: i };
}

function parseBlocks(lines: readonly string[], depth: number): BlockNode[] {
  const blocks: BlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (line === undefined || line.trim() === "") {
      i += 1;
      continue;
    }

    // 1. Блок кода (включая незакрытый при потоковом выводе)
    const fenced = parseFence(lines, i);
    if (fenced) {
      blocks.push(fenced.block);
      i = fenced.next;
      continue;
    }

    // 2. Заголовок
    const heading = HEADING_RE.exec(line);
    if (heading) {
      const level = Math.min(6, Math.max(1, (heading[1] ?? "#").length)) as 1 | 2 | 3 | 4 | 5 | 6;
      blocks.push({ type: "heading", level, text: heading[2] ?? "" });
      i += 1;
      continue;
    }

    // 3. Горизонтальная линия
    if (HR_RE.test(line)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    // 4. Цитата
    if (QUOTE_RE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length) {
        const qLine = lines[i];
        if (qLine === undefined) break;
        const qm = QUOTE_RE.exec(qLine);
        if (!qm) break;
        inner.push(qm[1] ?? "");
        i += 1;
      }
      blocks.push({
        type: "blockquote",
        blocks: depth < MAX_DEPTH ? parseBlocks(inner, depth + 1) : [{ type: "paragraph", lines: inner }],
      });
      continue;
    }

    // 5. GFM-таблица
    const tableHead = isTableStart(lines, i);
    if (tableHead) {
      const { headers, aligns } = tableHead;
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const rowLine = lines[i];
        if (rowLine === undefined || rowLine.trim() === "" || !rowLine.includes("|")) break;
        if (FENCE_OPEN.test(rowLine) || HEADING_RE.test(rowLine) || HR_RE.test(rowLine) || QUOTE_RE.test(rowLine)) {
          break;
        }
        const cells = splitTableRow(rowLine);
        const normalized: string[] = [];
        for (let c = 0; c < headers.length; c += 1) {
          normalized.push(cells[c] ?? "");
        }
        rows.push(normalized);
        i += 1;
      }
      blocks.push({ type: "table", headers, aligns, rows });
      continue;
    }

    // 6. Списки (маркированные и нумерованные, включая вложенные)
    if (matchListMarker(line) !== null) {
      const list = parseList(lines, i, depth);
      blocks.push(list.block);
      i = list.next;
      continue;
    }

    // 7. Абзац
    const paraLines: string[] = [line];
    i += 1;
    while (i < lines.length && !isBlockStart(lines, i)) {
      const next = lines[i];
      if (next !== undefined) paraLines.push(next);
      i += 1;
    }
    blocks.push({ type: "paragraph", lines: paraLines });
  }

  return blocks;
}

/** Разбор Markdown-текста в дерево блоков. */
export function parseMarkdown(text: string): BlockNode[] {
  if (!text) return [];
  const normalized = text.replace(/\r\n?/g, "\n");
  return parseBlocks(normalized.split("\n"), 0);
}

/** Пропуск фрагмента инлайн-кода при поиске закрывающего маркера. */
function skipCodeSpan(src: string, pos: number): number {
  let ticks = 0;
  while (pos + ticks < src.length && src[pos + ticks] === "`") ticks += 1;
  if (ticks === 0) return pos;
  const needle = "`".repeat(ticks);
  let search = pos + ticks;
  while (search < src.length) {
    const found = src.indexOf(needle, search);
    if (found < 0) return pos + ticks;
    const after = found + ticks;
    if (src[after] !== "`") return after;
    search = after;
    while (search < src.length && src[search] === "`") search += 1;
  }
  return pos + ticks;
}

/** Ищет закрывающий двойной маркер (** / __ / ~~) вне инлайн-кода. */
function findClosingDouble(src: string, from: number, marker: string): number {
  const ch = marker[0] ?? "*";
  let i = from;
  while (i < src.length - 1) {
    const cur = src[i];
    if (cur === "\\" && i + 1 < src.length) {
      i += 2;
      continue;
    }
    if (cur === "`") {
      i = skipCodeSpan(src, i);
      continue;
    }
    if (src[i] === ch && src[i + 1] === ch) {
      // В цепочке ***...*** закрывающий ** берём в конце, чтобы *...* остался внутри
      let end = i;
      while (end + 2 < src.length && src[end + 2] === ch) end += 1;
      if (end > from && !/\s/.test(src[end - 1] ?? "")) {
        if (ch === "_") {
          const after = src[end + 2] ?? "";
          if (after && WORD_CHAR.test(after)) {
            i = end + 2;
            continue;
          }
        }
        return end;
      }
      i = end + 2;
      continue;
    }
    i += 1;
  }
  return -1;
}

/** Ищет закрывающий одинарный маркер (* или _) вне инлайн-кода и двойных маркеров. */
function findClosingSingle(src: string, from: number, ch: "*" | "_"): number {
  let i = from;
  while (i < src.length) {
    const cur = src[i];
    if (cur === "\\" && i + 1 < src.length) {
      i += 2;
      continue;
    }
    if (cur === "`") {
      i = skipCodeSpan(src, i);
      continue;
    }
    if (cur === ch) {
      if (src[i + 1] === ch) {
        i += 2;
        continue;
      }
      if (i > from && !/\s/.test(src[i - 1] ?? "")) {
        if (ch === "_") {
          const after = src[i + 1] ?? "";
          if (after && WORD_CHAR.test(after)) {
            i += 1;
            continue;
          }
        }
        return i;
      }
    }
    i += 1;
  }
  return -1;
}

interface ParsedLink {
  readonly label: string;
  readonly url: string;
  readonly next: number;
}

function tryParseLink(src: string, start: number): ParsedLink | null {
  let i = start + 1;
  let bracketDepth = 1;
  while (i < src.length && bracketDepth > 0) {
    const ch = src[i];
    if (ch === "\\" && i + 1 < src.length) {
      i += 2;
      continue;
    }
    if (ch === "`") {
      i = skipCodeSpan(src, i);
      continue;
    }
    if (ch === "[") bracketDepth += 1;
    else if (ch === "]") bracketDepth -= 1;
    i += 1;
  }
  if (bracketDepth !== 0) return null;
  const labelEnd = i - 1;
  if (src[i] !== "(") return null;

  let j = i + 1;
  let parenDepth = 1;
  while (j < src.length && parenDepth > 0) {
    const ch = src[j];
    if (ch === "\\" && j + 1 < src.length) {
      j += 2;
      continue;
    }
    if (ch === "(") parenDepth += 1;
    else if (ch === ")") parenDepth -= 1;
    j += 1;
  }
  if (parenDepth !== 0) return null;

  const label = src.slice(start + 1, labelEnd);
  let url = src.slice(i + 1, j - 1).trim();
  if (url.startsWith("<") && url.endsWith(">")) {
    url = url.slice(1, -1).trim();
  }
  return { label, url, next: j };
}

function pushText(nodes: InlineNode[], text: string) {
  if (!text) return;
  const prev = nodes[nodes.length - 1];
  if (prev?.type === "text") {
    nodes[nodes.length - 1] = { type: "text", value: prev.value + text };
  } else {
    nodes.push({ type: "text", value: text });
  }
}

/** Разбор строчного форматирования (код, ссылки, жирный, курсив, зачёркнутый). */
export function parseInline(src: string, allowLinks = true, depth = 0): InlineNode[] {
  if (!src) return [];
  if (depth >= MAX_DEPTH) return [{ type: "text", value: src }];

  const nodes: InlineNode[] = [];
  let i = 0;

  while (i < src.length) {
    const ch = src[i] ?? "";

    // Экранирование ASCII-знаков
    if (ch === "\\" && i + 1 < src.length) {
      const next = src[i + 1] ?? "";
      if (ESCAPABLE.has(next)) {
        pushText(nodes, next);
        i += 2;
        continue;
      }
    }

    // Инлайн-код (`...` или ``...``): внутри форматирование не разбирается
    if (ch === "`") {
      let ticks = 0;
      while (i + ticks < src.length && src[i + ticks] === "`") ticks += 1;
      const needle = "`".repeat(ticks);
      let search = i + ticks;
      let closeAt = -1;
      while (search < src.length) {
        const found = src.indexOf(needle, search);
        if (found < 0) break;
        if (src[found + ticks] !== "`") {
          closeAt = found;
          break;
        }
        search = found + ticks;
        while (search < src.length && src[search] === "`") search += 1;
      }
      if (closeAt >= 0) {
        let content = src.slice(i + ticks, closeAt);
        if (content.length >= 2 && content.startsWith(" ") && content.endsWith(" ") && content.trim() !== "") {
          content = content.slice(1, -1);
        }
        nodes.push({ type: "code", value: content });
        i = closeAt + ticks;
        continue;
      }
      pushText(nodes, needle);
      i += ticks;
      continue;
    }

    // Ссылка [текст](url)
    if (ch === "[" && allowLinks) {
      const link = tryParseLink(src, i);
      if (link) {
        if (isSafeUrl(link.url)) {
          const href = link.url.trim();
          const external = /^https?:\/\//i.test(href);
          nodes.push({
            type: "link",
            href,
            external,
            children: parseInline(link.label, false, depth + 1),
          });
        } else {
          // Небезопасные схемы (javascript:, data: и др.) показываем обычным текстом
          const fallback = parseInline(link.label, false, depth + 1);
          if (fallback.length > 0) nodes.push(...fallback);
          else pushText(nodes, link.label);
        }
        i = link.next;
        continue;
      }
    }

    // Жирный (**...** или __...__)
    if ((ch === "*" && src[i + 1] === "*") || (ch === "_" && src[i + 1] === "_")) {
      const prev = i > 0 ? (src[i - 1] ?? "") : "";
      const afterOpen = src[i + 2] ?? "";
      const boundaryOk = ch === "*" || !WORD_CHAR.test(prev);
      if (boundaryOk && afterOpen !== "" && !/\s/.test(afterOpen)) {
        const close = findClosingDouble(src, i + 2, ch + ch);
        if (close > i + 2) {
          nodes.push({
            type: "strong",
            children: parseInline(src.slice(i + 2, close), allowLinks, depth + 1),
          });
          i = close + 2;
          continue;
        }
      }
    }

    // Зачёркнутый (~~...~~)
    if (ch === "~" && src[i + 1] === "~") {
      const afterOpen = src[i + 2] ?? "";
      if (afterOpen !== "" && !/\s/.test(afterOpen)) {
        const close = findClosingDouble(src, i + 2, "~~");
        if (close > i + 2) {
          nodes.push({
            type: "del",
            children: parseInline(src.slice(i + 2, close), allowLinks, depth + 1),
          });
          i = close + 2;
          continue;
        }
      }
    }

    // Курсив (*...* или _..._)
    if (ch === "*" || ch === "_") {
      const prev = i > 0 ? (src[i - 1] ?? "") : "";
      const afterOpen = src[i + 1] ?? "";
      const boundaryOk = ch === "*" || !WORD_CHAR.test(prev);
      if (boundaryOk && afterOpen !== "" && afterOpen !== ch && !/\s/.test(afterOpen)) {
        const close = findClosingSingle(src, i + 1, ch);
        if (close > i + 1) {
          nodes.push({
            type: "em",
            children: parseInline(src.slice(i + 1, close), allowLinks, depth + 1),
          });
          i = close + 1;
          continue;
        }
      }
    }

    pushText(nodes, ch);
    i += 1;
  }

  return nodes;
}

function renderInlineNodes(nodes: readonly InlineNode[], prefix: string): ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${prefix}-${idx}`;
    switch (node.type) {
      case "text":
        return <Fragment key={key}>{node.value}</Fragment>;
      case "code":
        return <code key={key}>{node.value}</code>;
      case "strong":
        return <strong key={key}>{renderInlineNodes(node.children, key)}</strong>;
      case "em":
        return <em key={key}>{renderInlineNodes(node.children, key)}</em>;
      case "del":
        return <del key={key}>{renderInlineNodes(node.children, key)}</del>;
      case "link":
        return (
          <a key={key} href={node.href} {...(node.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            {renderInlineNodes(node.children, key)}
          </a>
        );
    }
  });
}

function renderInlineText(text: string, prefix: string): ReactNode {
  return renderInlineNodes(parseInline(text), prefix);
}

function renderLines(lines: readonly string[], prefix: string): ReactNode {
  return lines.map((line, idx) => (
    <Fragment key={`${prefix}-l${idx}`}>
      {idx > 0 ? <br /> : null}
      {renderInlineText(line, `${prefix}-l${idx}`)}
    </Fragment>
  ));
}

function alignClass(align: Align | undefined): string | undefined {
  if (align === "center") return "asst-md-align-center";
  if (align === "end") return "asst-md-align-end";
  return undefined;
}

function renderHeading(level: 1 | 2 | 3 | 4 | 5 | 6, content: ReactNode, key: string): ReactNode {
  switch (level) {
    case 1:
      return <h1 key={key}>{content}</h1>;
    case 2:
      return <h2 key={key}>{content}</h2>;
    case 3:
      return <h3 key={key}>{content}</h3>;
    case 4:
      return <h4 key={key}>{content}</h4>;
    case 5:
      return <h5 key={key}>{content}</h5>;
    case 6:
      return <h6 key={key}>{content}</h6>;
  }
}

function renderBlocks(blocks: readonly BlockNode[], prefix: string): ReactNode[] {
  return blocks.map((block, idx) => {
    const key = `${prefix}-b${idx}`;
    switch (block.type) {
      case "heading":
        return renderHeading(block.level, renderInlineText(block.text, key), key);
      case "code":
        return (
          <div key={key} className="asst-md-code">
            {block.lang ? <div className="asst-md-lang">{block.lang}</div> : null}
            <pre>
              <code>{block.code}</code>
            </pre>
          </div>
        );
      case "hr":
        return <hr key={key} />;
      case "blockquote":
        return <blockquote key={key}>{renderBlocks(block.blocks, key)}</blockquote>;
      case "list": {
        const content = block.items.map((item, ii) => {
          const itemKey = `${key}-i${ii}`;
          return (
            <li key={itemKey}>
              {renderLines(item.lines, itemKey)}
              {item.children.length > 0 ? renderBlocks(item.children, `${itemKey}-c`) : null}
            </li>
          );
        });
        return block.ordered ? (
          <ol key={key} {...(block.start !== 1 ? { start: block.start } : {})}>
            {content}
          </ol>
        ) : (
          <ul key={key}>{content}</ul>
        );
      }
      case "table":
        return (
          <div key={key} className="asst-md-table-wrap">
            <table>
              <thead>
                <tr>
                  {block.headers.map((cell, ci) => {
                    const cls = alignClass(block.aligns[ci]);
                    return (
                      <th key={`${key}-h${ci}`} {...(cls ? { className: cls } : {})}>
                        {renderInlineText(cell, `${key}-h${ci}`)}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              {block.rows.length > 0 ? (
                <tbody>
                  {block.rows.map((row, ri) => (
                    <tr key={`${key}-r${ri}`}>
                      {row.map((cell, ci) => {
                        const cls = alignClass(block.aligns[ci]);
                        return (
                          <td key={`${key}-r${ri}-c${ci}`} {...(cls ? { className: cls } : {})}>
                            {renderInlineText(cell, `${key}-r${ri}-c${ci}`)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              ) : null}
            </table>
          </div>
        );
      case "paragraph":
        return <p key={key}>{renderLines(block.lines, key)}</p>;
    }
  });
}

export interface MarkdownTextProps {
  readonly text: string;
  readonly className?: string;
}

/** Безопасный рендеринг Markdown в чистый React JSX. */
export function MarkdownText({ text, className }: MarkdownTextProps) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  if (blocks.length === 0) return null;
  const cls = className ? `asst-md ${className}` : "asst-md";
  return <div className={cls}>{renderBlocks(blocks, "md")}</div>;
}
