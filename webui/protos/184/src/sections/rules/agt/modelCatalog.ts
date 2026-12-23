import type { AiAccountKind, AiEngine, AiVendor } from "./types";

const CLAUDE_MODELS: readonly string[] = [
  "claude-opus-5-5",
  "claude-opus-5-5@low",
  "claude-opus-5-5@medium",
  "claude-opus-5-5@high",
  "claude-opus-5-5@xhigh",
  "claude-opus-5-5@max",
  "claude-fable-5-2",
  "claude-fable-5-2@low",
  "claude-fable-5-2@medium",
  "claude-fable-5-2@high",
  "claude-fable-5-2@xhigh",
  "claude-fable-5-2@max",
  "claude-sonnet-5-5",
  "claude-sonnet-5-5@low",
  "claude-sonnet-5-5@medium",
  "claude-sonnet-5-5@high",
  "claude-sonnet-5-5@xhigh",
  "claude-sonnet-5-5@max",
  "claude-haiku-5-5",
  "claude-fable-5-1",
  "claude-sonnet-5",
  "claude-opus-5",
  "claude-opus-4-8",
  "claude-opus-4-7",
  "claude-opus-4-6",
  "claude-haiku-4-5-20251001",
];

const CODEX_MODELS: readonly string[] = [
  "gpt-6.3-astra",
  "gpt-6.3-astra@low",
  "gpt-6.3-astra@medium",
  "gpt-6.3-astra@high",
  "gpt-6.3-astra@xhigh",
  "gpt-6.3-astra@max",
  "gpt-6.2-astra",
  "gpt-6.2-astra@low",
  "gpt-6.2-astra@medium",
  "gpt-6.2-astra@high",
  "gpt-6.2-astra@xhigh",
  "gpt-6.2-astra@max",
  "gpt-6.2-sol",
  "gpt-6.1-terra",
  "gpt-6.1-sol",
  "gpt-6-astra",
  "gpt-6-sol",
  "gpt-6-luna",
  "gpt-5.6-luna",
];

const AGY_MODELS: readonly string[] = [
  "gemini-4-neon-high",
  "gemini-4-neon-xhigh",
  "gemini-4-neon-medium",
  "gemini-4-neon-low",
  "gemini-4-carbon-medium",
  "gemini-4-carbon-high",
  "gemini-4-carbon-low",
  "gemini-helium-high",
  "gemini-helium-xhigh",
  "gemini-helium-medium",
  "gemini-helium-low",
  "gemini-4-hydrogen-high",
  "gemini-4-hydrogen-xhigh",
  "gemini-4-hydrogen-medium",
  "gemini-4-hydrogen-low",
  "gemini-pro-orchestrator-neon",
  "gemini-pro-orchestrator",
  "claude-opus-5-5-low",
  "claude-opus-5-5-medium",
  "claude-opus-5-5-high",
  "claude-sonnet-5-5-low",
  "claude-sonnet-5-5-medium",
  "claude-sonnet-5-5-high",
];

const AGY_MODEL_LABELS: Readonly<Record<string, string>> = {
  "gemini-4-neon-high": "Gemini Neon (High)",
  "gemini-4-neon-xhigh": "Gemini Neon (XHigh)",
  "gemini-4-neon-medium": "Gemini Neon (Medium)",
  "gemini-4-neon-low": "Gemini Neon (Low)",
  "gemini-4-carbon-medium": "Gemini Carbon (Medium)",
  "gemini-4-carbon-high": "Gemini Carbon (High)",
  "gemini-4-carbon-low": "Gemini Carbon (Low)",
  "gemini-helium-high": "Gemini Helium (High)",
  "gemini-helium-xhigh": "Gemini Helium (XHigh)",
  "gemini-helium-medium": "Gemini Helium (Medium)",
  "gemini-helium-low": "Gemini Helium (Low)",
  "gemini-4-hydrogen-high": "Gemini Hydrogen (High)",
  "gemini-4-hydrogen-xhigh": "Gemini Hydrogen (XHigh)",
  "gemini-4-hydrogen-medium": "Gemini Hydrogen (Medium)",
  "gemini-4-hydrogen-low": "Gemini Hydrogen (Low)",
  "gemini-pro-orchestrator-neon": "Orchestrator (Neon)",
  "gemini-pro-orchestrator": "Orchestrator (Carbon)",
  "claude-opus-5-5-low": "Claude Opus 5.5 (Low)",
  "claude-opus-5-5-medium": "Claude Opus 5.5 (Medium)",
  "claude-opus-5-5-high": "Claude Opus 5.5 (High)",
  "claude-sonnet-5-5-low": "Claude Sonnet 5.5 (Low)",
  "claude-sonnet-5-5-medium": "Claude Sonnet 5.5 (Medium)",
  "claude-sonnet-5-5-high": "Claude Sonnet 5.5 (High)",
};

const EFFORT_LABELS: Readonly<Record<string, string>> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "XHigh",
  max: "Max",
  ultra: "Ultra",
  persistent: "Persistent",
};

const GEMINI_MODELS: readonly string[] = ["gemini-3.5-flash", "gemini-3.1-flash-lite", "gemini-2.5-pro", "auto"];

const MINIMAX_MODELS: readonly string[] = [
  "MiniMax-M2.5",
  "MiniMax-M2.5-highspeed",
  "MiniMax-M2.1",
  "MiniMax-M2",
  "MiniMax-Text-01",
];

const OPENROUTER_MODELS: readonly string[] = [
  "anthropic/claude-sonnet-5-5",
  "anthropic/claude-opus-5-5",
  "openai/gpt-6.3-astra",
  "google/gemini-3.5-flash",
  "minimax/minimax-m2.5",
  "deepseek/deepseek-r1",
];

const VENDOR_KINDS: Readonly<Record<AiVendor, readonly AiAccountKind[]>> = {
  anthropic: ["oauth_cli", "api_key"],
  openai: ["oauth_cli", "api_key"],
  google: ["oauth_cli", "api_key"],
  openrouter: ["api_key"],
  minimax: ["api_key"],
  infer: ["infer"],
  custom: ["api_key", "oauth_cli"],
};

const VENDOR_KIND_ENGINES: Readonly<Record<AiVendor, Readonly<Partial<Record<AiAccountKind, readonly AiEngine[]>>>>> = {
  anthropic: {
    oauth_cli: ["claude", "custom"],
    api_key: ["api", "claude", "custom"],
  },
  openai: {
    oauth_cli: ["codex", "custom"],
    api_key: ["api", "codex", "custom"],
  },
  google: {
    oauth_cli: ["agy", "gemini", "custom"],
    api_key: ["api", "agy", "gemini", "custom"],
  },
  openrouter: {
    api_key: ["api", "custom"],
  },
  minimax: {
    api_key: ["api", "custom"],
  },
  infer: {
    infer: ["infer"],
  },
  custom: {
    oauth_cli: ["custom", "claude", "codex", "agy", "gemini"],
    api_key: ["api", "custom", "claude", "codex", "agy", "gemini"],
  },
};

export const OTHER_MODEL_VALUE = "__other__";

export function modelDisplayLabel(id: string): string {
  const agyLabel = AGY_MODEL_LABELS[id];
  if (agyLabel) return `${agyLabel} — ${id}`;
  const at = id.lastIndexOf("@");
  if (at > 0 && at < id.length - 1) {
    const base = id.slice(0, at);
    const effort = id.slice(at + 1).toLowerCase();
    const effortLabel = EFFORT_LABELS[effort];
    if (effortLabel) return `${base} (${effortLabel})`;
  }
  return id;
}

export function allowedKindsFor(vendor: AiVendor): readonly AiAccountKind[] {
  return VENDOR_KINDS[vendor];
}

export function normalizeKindFor(vendor: AiVendor, kind: AiAccountKind): AiAccountKind {
  const allowed = allowedKindsFor(vendor);
  return allowed.includes(kind) ? kind : (allowed[0] ?? "api_key");
}

export function allowedEnginesFor(vendor: AiVendor, kind: AiAccountKind): readonly AiEngine[] {
  const validKind = normalizeKindFor(vendor, kind);
  return VENDOR_KIND_ENGINES[vendor][validKind] ?? ["api"];
}

export function defaultEngineFor(vendor: AiVendor, kind: AiAccountKind): AiEngine {
  return allowedEnginesFor(vendor, kind)[0] ?? "api";
}

export function normalizeEngineFor(vendor: AiVendor, kind: AiAccountKind, engine: AiEngine): AiEngine {
  const allowed = allowedEnginesFor(vendor, kind);
  return allowed.includes(engine) ? engine : (allowed[0] ?? "api");
}

export function catalogModelsFor(vendor: string, engine?: string): string[] {
  const v = (vendor || "").trim().toLowerCase();
  const e = (engine || "").trim().toLowerCase();

  if (v === "infer" || e === "infer") return [];
  if (v === "minimax") return [...MINIMAX_MODELS];
  if (v === "openrouter") return [...OPENROUTER_MODELS];

  if (e === "claude") return [...CLAUDE_MODELS];
  if (e === "codex") return [...CODEX_MODELS];
  if (e === "agy") return [...AGY_MODELS];
  if (e === "gemini") return [...GEMINI_MODELS];

  if (v === "anthropic") return [...CLAUDE_MODELS];
  if (v === "openai") return [...CODEX_MODELS];
  if (v === "google") return [...GEMINI_MODELS];

  return [];
}

export function mergeUniqueModels(...lists: readonly (readonly string[] | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    if (!list) continue;
    for (const raw of list) {
      const id = raw.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}
