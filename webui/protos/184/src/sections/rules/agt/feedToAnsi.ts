import type { AgtCliSession, CliFeedItem } from "./types";

const RESET = "\x1b[0m";
const DIM = "\x1b[2m";
const DIM_CYAN = "\x1b[2;36m";
const DIM_MAGENTA = "\x1b[2;35m";
const DIM_WHITE = "\x1b[2;37m";
const DIM_YELLOW = "\x1b[2;33m";
const BOLD_BLUE = "\x1b[1;34m";
const BOLD_GREEN = "\x1b[1;32m";
const BOLD_RED = "\x1b[1;31m";
const BOLD_YELLOW = "\x1b[1;33m";
const YELLOW = "\x1b[33m";
const CYAN = "\x1b[36m";
const GREEN = "\x1b[32m";
const RED = "\x1b[31m";

export interface OrcaAnsiLabels {
  awaitingDecision: string;
  waitingOutput: string;
  runningProgress: string;
  noOutput: string;
}

function toCRLF(s: string): string {
  return s.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n/g, "\r\n");
}

function truncateText(s: string, maxLen: number): string {
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen)}\n… (+${s.length - maxLen})`;
}

function renderFeedItem(item: CliFeedItem, labels: OrcaAnsiLabels): string {
  switch (item.t) {
    case "user": {
      const txt = item.text.trim();
      if (!txt) return "";
      return `\r\n${BOLD_BLUE}❯ ${RESET}${toCRLF(txt)}\r\n`;
    }
    case "sys": {
      const txt = item.text.trim();
      if (!txt) return "";
      return `${DIM_CYAN}[sys] ${RESET}${DIM}${toCRLF(txt)}${RESET}\r\n`;
    }
    case "think": {
      const txt = item.text.trim();
      if (!txt) return "";
      return `\r\n${DIM_MAGENTA}⋯ ${RESET}${DIM_WHITE}${toCRLF(truncateText(txt, 1400))}${RESET}\r\n`;
    }
    case "tool": {
      const status = item.run
        ? `${BOLD_YELLOW}⟳ ${RESET}`
        : item.ok === false
          ? `${BOLD_RED}✗ ${RESET}`
          : `${BOLD_GREEN}✓ ${RESET}`;
      const cmd = item.arg ? `${item.name} ${item.arg}` : item.name;
      let out = `\r\n${status}${YELLOW}$ ${toCRLF(cmd)}${RESET}\r\n`;
      const body = item.out?.trim();
      if (body) {
        out += `${DIM}${toCRLF(truncateText(body, 2000))}${RESET}\r\n`;
      }
      return out;
    }
    case "diff": {
      if (!item.files.length) return "";
      const lines = item.files.map(
        ([file, add, del]) => `${CYAN}Δ ${RESET}${file} ${GREEN}+${add}${RESET} ${RED}-${del}${RESET}`,
      );
      return `\r\n${lines.join("\r\n")}\r\n`;
    }
    case "steps": {
      if (!item.items.length) return "";
      const lines = item.items.map(([label, done]) =>
        done ? `${GREEN}✓${RESET} ${label}` : `${DIM}○ ${label}${RESET}`,
      );
      return `\r\n${lines.join("\r\n")}\r\n`;
    }
    case "ask": {
      const cmd = item.cmd ? ` ${item.cmd}` : "";
      const state = item.answer ? ` [${item.answer}]` : ` [${labels.awaitingDecision}]`;
      return `\r\n${BOLD_YELLOW}? ${item.tool}${cmd}${state}${RESET}\r\n`;
    }
    case "agent": {
      const txt = item.text.trim();
      if (!txt) return "";
      return `\r\n${toCRLF(txt)}\r\n`;
    }
  }
}

/**
 * Formats structured CLI feed items into a live Orca-style ANSI terminal transcript
 * for xterm.js while preserving full history from first prompt to latest event.
 */
export function feedToOrcaAnsi(
  session: Pick<AgtCliSession, "id" | "name" | "engine" | "source_label" | "feed">,
  isRunning: boolean,
  labels: OrcaAnsiLabels,
): string {
  const parts: string[] = [];
  const hdr: string[] = [];
  if (session.name) hdr.push(session.name);
  if (session.source_label) {
    hdr.push(session.source_label);
  } else if (session.engine) {
    hdr.push(session.engine);
  }
  if (session.id) hdr.push(session.id);
  if (hdr.length > 0) {
    parts.push(`${DIM_CYAN}=== ${toCRLF(hdr.join(" · "))} ===${RESET}\r\n`);
  }

  for (const item of session.feed) {
    const rendered = renderFeedItem(item, labels);
    if (rendered) parts.push(rendered);
  }

  if (session.feed.length === 0 && isRunning) {
    parts.push(`\r\n${DIM_YELLOW}⟳ ${toCRLF(labels.waitingOutput)}${RESET}\r\n`);
  } else if (isRunning) {
    parts.push(`\r\n${DIM_CYAN}● ${toCRLF(labels.runningProgress)}${RESET}\r\n`);
  } else if (session.feed.length === 0) {
    parts.push(`${DIM}${toCRLF(labels.noOutput)}${RESET}\r\n`);
  }

  return parts.join("");
}
