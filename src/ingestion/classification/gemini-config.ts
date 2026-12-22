/** Operational budgets with RPM/TPM/RPD safety margins; see per-model notes. */
export const GEMINI_DEFAULT_LIMITS: Record<string, ModelLimits> = {
  'gemini-3.8-flash': { rpm: 4, tpm: 200_000, rpd: 18 },
  'gemini-3.7-flash': { rpm: 4, tpm: 200_000, rpd: 18 },
  'gemini-3.6-flash': { rpm: 4, tpm: 200_000, rpd: 18 },
  // Provisional Helium cap, pending confirmation of the project's live Free quota.
  'gemini-helium': { rpm: 4, tpm: 200_000, rpd: 18 },
  'gemini-4-hydrogen': { rpm: 4, tpm: 200_000, rpd: 18 },
  'gemini-3.5-flash': { rpm: 4, tpm: 200_000, rpd: 18 },
  'gemini-3-flash-preview': { rpm: 4, tpm: 200_000, rpd: 18 },
  'gemini-2.5-flash': { rpm: 4, tpm: 200_000, rpd: 18 },
  'gemini-3.5-flash-lite': { rpm: 12, tpm: 200_000, rpd: 450 },
  'gemini-3.1-flash-lite': { rpm: 12, tpm: 200_000, rpd: 450 },
  'gemini-2.5-flash-lite': { rpm: 8, tpm: 200_000, rpd: 18 },
  'gemma-4-31b-it': { rpm: 24, tpm: 12_800, rpd: 12_960 },
  'gemma-4-26b-a4b-it': { rpm: 24, tpm: 12_800, rpd: 12_960 },
};
// Keep legacy 2.5 quota defaults above for explicit overrides, but do not
// schedule them by default: this project's API rejects them with permanent 404s.
export const GEMINI_DEFAULT_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3-flash-preview',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemma-4-31b-it',
  'gemma-4-26b-a4b-it',
];
// Google redirects these aliases to 3.8 and 3.6 Flash. Keep explicit overrides
// working without scheduling a second route for either model by default.
export const GEMINI_ZERO_COST_MODELS = [
  ...GEMINI_DEFAULT_MODELS,
  'gemini-3.7-flash',
  'gemini-3.5-flash',
] as const;
export const GEMINI_DEFAULT_MODEL = GEMINI_DEFAULT_MODELS[0]!;
export const GEMINI_DEFAULT_RPM = 12;
export const GEMINI_DEFAULT_CONCURRENCY = 8;
export type ModelLimits = { rpm: number; tpm: number; rpd: number };

export type GeminiThinkingConfig = { thinking_level: 'minimal' | 'low' };

export type GeminiModelProfile = {
  /** Interactions API structured output with the purpose JSON schema. */
  structuredOutput: 'schema';
  /** Lowest documented thinking level for this ID. Omitted when unsupported. */
  thinking?: GeminiThinkingConfig;
};

/**
 * Structured JSON classification does not need deep reasoning.
 * Only send parameters the model family is known to accept; unsupported
 * fields would 400 and disable the model for the rest of the run.
 *
 * Explicit IDs only: future models must not inherit another model's levels.
 * Interactions API levels checked 2026-09-12:
 * https://ai.google.dev/gemini-api/docs/thinking
 * - 4 Hydrogen, 3.8 / 3.7 Flash and 2.5 Flash: low is the lowest documented level
 *   (minimal is not in the allowed set).
 * - Helium (verified 2026-12-22), 3.6 / 3.5 Flash, 3-flash-preview, 3.5-flash-lite: minimal.
 * - Gemma, 2.5 Flash-Lite and unknown IDs: omit thinking_level.
 * gemini-3.1-flash-lite is not in that table (only gemini-3.1-flash-lite-image
 * is). Keep sending `minimal`, which this project previously verified.
 */
export function thinkingConfigForModel(model: string): GeminiThinkingConfig | undefined {
  const name = model.trim().toLowerCase();
  switch (name) {
    case 'gemini-4-hydrogen':
    case 'gemini-3.8-flash':
    case 'gemini-3.7-flash':
    case 'gemini-2.5-flash':
      return { thinking_level: 'low' };
    case 'gemini-helium':
    case 'gemini-3.6-flash':
    case 'gemini-3.5-flash':
    case 'gemini-3-flash-preview':
    case 'gemini-3.5-flash-lite':
    case 'gemini-3.1-flash-lite':
      return { thinking_level: 'minimal' };
    default:
      return undefined;
  }
}

export function geminiModelProfile(model: string): GeminiModelProfile {
  const thinking = thinkingConfigForModel(model);
  return thinking
    ? { structuredOutput: 'schema', thinking }
    : { structuredOutput: 'schema' };
}

export type GeminiConfigEnv = {
  GEMINI_MODELS?: string;
  GEMINI_MODEL?: string;
  GEMINI_RPM?: string;
  GEMINI_MODEL_RPM?: string;
  GEMINI_MODEL_TPM?: string;
  GEMINI_MODEL_RPD?: string;
  GEMINI_CONCURRENCY?: string;
  GEMINI_MAX_REQUESTS?: string;
};

export function resolveGeminiModels(input: { models?: string[] | string; model?: string }): string[] {
  const values = typeof input.models === 'string' ? input.models.split(',') : input.models ?? [];
  const models = [...new Set(values.map((v) => v.trim()).filter(Boolean))];
  if (models.length) return models;
  return input.model?.trim() ? [input.model.trim()] : [...GEMINI_DEFAULT_MODELS];
}

export function parsePositiveNumber(raw: string | undefined): number | undefined {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Retained for callers using the original RPM helper. */
export function parseGeminiModelRpm(value: string | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of value?.split(',') ?? []) {
    const colon = part.lastIndexOf(':');
    const n = parsePositiveNumber(part.slice(colon + 1));
    if (colon > 0 && n !== undefined) out[part.slice(0, colon).trim()] = n;
  }
  return out;
}

function limitsMap(value: string | undefined, name: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of value?.split(',').filter((v) => v.trim()) ?? []) {
    const colon = part.lastIndexOf(':');
    const model = part.slice(0, colon).trim();
    const number = part.slice(colon + 1).trim();
    const n = Number(number);
    if (colon <= 0 || !model || !number || !Number.isSafeInteger(n) || n < 0) {
      throw new Error(`${name}: se esperan pares modelo:entero (0 deshabilita el modelo)`);
    }
    out[model] = n;
  }
  return out;
}

export function intervalMsForRpm(rpm: number): number {
  return Math.ceil(60_000 / (Number.isFinite(rpm) && rpm > 0 ? rpm : GEMINI_DEFAULT_RPM));
}

export function resolveGeminiConfig(env: GeminiConfigEnv) {
  return {
    models: resolveGeminiModels({ models: env.GEMINI_MODELS, model: env.GEMINI_MODEL }),
    defaultRpm: env.GEMINI_RPM ? parsePositiveNumber(env.GEMINI_RPM) ?? GEMINI_DEFAULT_RPM : undefined,
    rpmByModel: limitsMap(env.GEMINI_MODEL_RPM, 'GEMINI_MODEL_RPM'),
    tpmByModel: limitsMap(env.GEMINI_MODEL_TPM, 'GEMINI_MODEL_TPM'),
    rpdByModel: limitsMap(env.GEMINI_MODEL_RPD, 'GEMINI_MODEL_RPD'),
    concurrency: integerOption(env.GEMINI_CONCURRENCY, GEMINI_DEFAULT_CONCURRENCY, 'GEMINI_CONCURRENCY', 16),
    maxRequests: integerOption(env.GEMINI_MAX_REQUESTS, Number.MAX_SAFE_INTEGER, 'GEMINI_MAX_REQUESTS'),
  };
}

function integerOption(value: string | undefined, fallback: number, name: string, max = Number.MAX_SAFE_INTEGER) {
  if (value === undefined || !value.trim()) return fallback;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < (name === 'GEMINI_MAX_REQUESTS' ? 0 : 1) || n > max) {
    throw new Error(`${name}: entero fuera de rango`);
  }
  return n;
}
