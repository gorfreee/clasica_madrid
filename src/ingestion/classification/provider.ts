import { fileURLToPath } from 'node:url';
import type { AiClassifier } from './ai.ts';
import { AI_POOL_MAX_RETRIES, AiPoolClassifier } from './ai-pool.ts';
import { UTC_DAILY_RESET } from './ai-state.ts';
import { makeRoute, type AiRoute, type AiRouteLimits } from './ai-transport.ts';
import { createGeminiRoutes, GeminiClassifier, resolveGeminiConfig } from './gemini.ts';
import { GEMINI_ZERO_COST_MODELS, type GeminiConfigEnv } from './gemini-config.ts';
import { openaiCompatibleModelProfile } from './openai-compatible-profiles.ts';
import {
  OpenAiCompatibleTransport,
  type OpenAiCompatibleProfile,
} from './openai-compatible-transport.ts';
import { OpenAiClassifier } from './openai.ts';

export const AI_FREE_PROVIDERS = ['gemini', 'groq', 'mistral', 'cloudflare', 'zai', 'vercel', 'kilo', 'openrouter'] as const;
export const AI_PROVIDERS = [...AI_FREE_PROVIDERS, 'openai'] as const;
export type AiFreeProvider = (typeof AI_FREE_PROVIDERS)[number];

const DISABLED_FREE_PROVIDERS: Partial<Record<AiFreeProvider, string>> = {
  mistral: 'Mistral desactivado por política de coste cero: el modo Free no incluye la API',
};

/**
 * Construction order of the zero-cost pool. Distinct from `AI_FREE_PROVIDERS`
 * listing order.
 */
const FREE_ROUTE_BUILD_ORDER = [
  'gemini', 'groq', 'mistral', 'cloudflare', 'vercel', 'zai', 'kilo', 'openrouter',
] as const satisfies readonly AiFreeProvider[];

export type FreeProviderInspectionStatus = 'ready' | 'disabled' | 'unconfigured' | 'empty' | 'error';

export type FreeProviderInspection = {
  provider: AiFreeProvider;
  status: FreeProviderInspectionStatus;
  reason?: string;
  routes: AiRoute[];
};

export type FreePoolInspection = {
  routes: AiRoute[];
  providers: FreeProviderInspection[];
};

export const GROQ_DEFAULT_BASE_URL = 'https://api.groq.com/openai/v1';
export const MISTRAL_DEFAULT_BASE_URL = 'https://api.mistral.ai/v1';
export const ZAI_DEFAULT_BASE_URL = 'https://api.z.ai/api/paas/v4';
export const CLOUDFLARE_API_BASE_URL = 'https://api.cloudflare.com/client/v4/accounts';
export const VERCEL_DEFAULT_BASE_URL = 'https://ai-gateway.vercel.sh/v1';
export const KILO_DEFAULT_BASE_URL = 'https://api.kilo.ai/api/gateway';
export const OPENROUTER_DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';

export const GROQ_DEFAULT_MODELS = [
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-20b',
] as const;
/** Free API access reconfirmed by the account owner on 2026-11-11. */
export const MISTRAL_DEFAULT_MODELS = [
  'ministral-14b-2512',
  'ministral-8b-2512',
  'ministral-3b-2512',
] as const;
export const MISTRAL_OPTIONAL_MODELS = [] as const;
export const ZAI_ZERO_COST_MODELS = ['glm-4.7-flash', 'glm-4.6v-flash', 'glm-4.5-flash'] as const;
export const CLOUDFLARE_ZERO_COST_MODELS = [
  '@cf/zai-org/glm-4.7-flash',
  '@cf/google/gemma-4-26b-a4b-it',
  '@cf/openai/gpt-oss-20b',
  '@cf/qwen/qwen3.8-27b',
] as const;
/**
 * Re-checked 2026-09-29 after the live smoke:
 * `inclusionai/ling-3.0-flash-vl-free` now returns 404 with an explicit
 * "free tier has ended" message. No paid sibling is ever substituted.
 * Vercel therefore has no default route until a non-promotional $0 model is
 * documented and verified.
 */
export const VERCEL_ZERO_COST_MODELS = [] as const;
export const VERCEL_QUARANTINED_MODELS = [] as const;
/** Laguna returned model-not-found in run 42885832706; no approved replacement. */
export const KILO_ZERO_COST_MODELS = [] as const;
export const KILO_QUARANTINED_MODELS = [] as const;
/**
 * Re-checked 2026-09-29 against GET https://openrouter.ai/api/v1/models.
 * New defaults are only explicit `:free` IDs with $0 pricing and no published
 * expiration date and no explicit trial terms. Nex N2.5 Mini has ended its
 * free availability and is removed. NVIDIA Nemotron 3 Super Free is omitted
 * because its free endpoint is governed by NVIDIA API Trial Terms. Ling 3.0
 * Flash VL returned an explicit free-unavailable 404 while
 * the public catalog still lagged, so it remains diagnostic-only.
 * `openrouter/free` is excluded because the resolved model is not guaranteed.
 */
export const OPENROUTER_ZERO_COST_MODELS = [
  'google/gemma-4-26b-a4b-it:free',
  'google/gemma-4-31b-it:free',
] as const;
export const OPENROUTER_QUARANTINED_MODELS = [
  'openai/gpt-oss-20b:free',
  'inclusionai/ling-3.0-flash-vl:free',
] as const;

const GROQ_FREE_LIMITS = { rpm: 10, tpm: 8_000, rpd: 100 } satisfies AiRouteLimits;
/**
 * Caps from the Clásica Madrid Mistral account (September 2026).
 * These are historical quotas, not a new quota measurement. Free API access
 * was reconfirmed by the account owner on 2026-11-11.
 * - ministral-14b-2512: 937_500 TPM / 0.50 RPS
 * - ministral-8b-2512: 625_000 TPM / 3.13 RPS
 * minIntervalMs is slightly above 1000/RPS so we do not sit on the request
 * frequency limit. Env `MISTRAL_MODEL_*` / `MISTRAL_*` still override these.
 */
export const MISTRAL_PRODUCTION_MODEL_LIMITS: Record<string, AiRouteLimits> = {
  'ministral-14b-2512': { tpm: 937_500, maxConcurrent: 1, minIntervalMs: 2_100 },
  'ministral-8b-2512': { tpm: 625_000, maxConcurrent: 1, minIntervalMs: 350 },
};
/**
 * Z.AI 1302 means high concurrency, not daily quota. Production therefore
 * starts at one in-flight request across the provider. `ZAI_MAX_CONCURRENT`
 * and `ZAI_MODEL_MAX_CONCURRENT` remain emergency overrides.
 */
export const ZAI_PRODUCTION_LIMITS: AiRouteLimits = { providerMaxConcurrent: 1 };
/**
 * No published RPM/RPD for Vercel free-model endpoints. Cap in-flight work
 * and rely on generic 429 / Retry-After rather than inventing a quota.
 */
export const VERCEL_PRODUCTION_LIMITS: AiRouteLimits = { providerMaxConcurrent: 1 };
/**
 * Kilo documents 200 free-model requests/hour/IP, shared across models.
 * providerMinIntervalMs=20_000 ≈ 180 requests/hour with a margin; do not
 * model this as 200/hour per route.
 */
export const KILO_PRODUCTION_LIMITS: AiRouteLimits = {
  providerMaxConcurrent: 1,
  providerMinIntervalMs: 20_000,
};
/** Shared free-model caps; $10 purchase confirmed by the owner on 2026-11-11. */
export const OPENROUTER_PRODUCTION_LIMITS: AiRouteLimits = {
  providerMinIntervalMs: 3_200,
  providerRpd: 1_000,
};
const DEFAULT_STATE_DIR = fileURLToPath(new URL('../../../.local/ai/', import.meta.url));

export type AiEnv = GeminiConfigEnv & {
  AI_PROVIDER?: string;
  AI_ROUTE?: string;
  AI_MAX_REQUESTS?: string;
  AI_STATE_DIR?: string;
  AI_CACHE?: string;
  AI_ZERO_COST_ONLY?: string;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  OPENAI_BASE_URL?: string;
  GEMINI_API_KEY?: string;
  GEMINI_STATE_DIR?: string;
  GEMINI_CACHE?: string;
  GROQ_API_KEY?: string;
  GROQ_MODELS?: string;
  GROQ_FREE_TIER_CONFIRMED?: string;
  GROQ_MODEL_RPM?: string;
  GROQ_MODEL_TPM?: string;
  GROQ_MODEL_RPD?: string;
  GROQ_MODEL_MAX_CONCURRENT?: string;
  GROQ_MODEL_MIN_INTERVAL_MS?: string;
  GROQ_MAX_CONCURRENT?: string;
  GROQ_MIN_INTERVAL_MS?: string;
  MISTRAL_API_KEY?: string;
  MISTRAL_MODELS?: string;
  MISTRAL_FREE_MODE_CONFIRMED?: string;
  MISTRAL_MODEL_RPM?: string;
  MISTRAL_MODEL_TPM?: string;
  MISTRAL_MODEL_RPD?: string;
  MISTRAL_MODEL_MAX_CONCURRENT?: string;
  MISTRAL_MODEL_MIN_INTERVAL_MS?: string;
  MISTRAL_MAX_CONCURRENT?: string;
  MISTRAL_MIN_INTERVAL_MS?: string;
  ZAI_API_KEY?: string;
  ZAI_MODELS?: string;
  ZAI_MODEL_RPM?: string;
  ZAI_MODEL_TPM?: string;
  ZAI_MODEL_RPD?: string;
  ZAI_MODEL_MAX_CONCURRENT?: string;
  ZAI_MODEL_MIN_INTERVAL_MS?: string;
  ZAI_MAX_CONCURRENT?: string;
  ZAI_MIN_INTERVAL_MS?: string;
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_MODELS?: string;
  CLOUDFLARE_WORKERS_FREE_CONFIRMED?: string;
  CLOUDFLARE_MODEL_RPM?: string;
  CLOUDFLARE_MODEL_TPM?: string;
  CLOUDFLARE_MODEL_RPD?: string;
  CLOUDFLARE_MODEL_MAX_CONCURRENT?: string;
  CLOUDFLARE_MODEL_MIN_INTERVAL_MS?: string;
  CLOUDFLARE_MAX_CONCURRENT?: string;
  CLOUDFLARE_MIN_INTERVAL_MS?: string;
  VERCEL_AI_GATEWAY_API_KEY?: string;
  VERCEL_MODELS?: string;
  VERCEL_FREE_TIER_CONFIRMED?: string;
  VERCEL_MODEL_RPM?: string;
  VERCEL_MODEL_TPM?: string;
  VERCEL_MODEL_RPD?: string;
  VERCEL_MODEL_MAX_CONCURRENT?: string;
  VERCEL_MODEL_MIN_INTERVAL_MS?: string;
  VERCEL_MAX_CONCURRENT?: string;
  VERCEL_MIN_INTERVAL_MS?: string;
  VERCEL_RPD?: string;
  KILO_API_KEY?: string;
  KILO_MODELS?: string;
  KILO_FREE_TIER_CONFIRMED?: string;
  KILO_MODEL_RPM?: string;
  KILO_MODEL_TPM?: string;
  KILO_MODEL_RPD?: string;
  KILO_MODEL_MAX_CONCURRENT?: string;
  KILO_MODEL_MIN_INTERVAL_MS?: string;
  KILO_MAX_CONCURRENT?: string;
  KILO_MIN_INTERVAL_MS?: string;
  KILO_RPD?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODELS?: string;
  OPENROUTER_FREE_TIER_CONFIRMED?: string;
  OPENROUTER_MODEL_RPM?: string;
  OPENROUTER_MODEL_TPM?: string;
  OPENROUTER_MODEL_RPD?: string;
  OPENROUTER_MODEL_MAX_CONCURRENT?: string;
  OPENROUTER_MODEL_MIN_INTERVAL_MS?: string;
  OPENROUTER_MAX_CONCURRENT?: string;
  OPENROUTER_MIN_INTERVAL_MS?: string;
  OPENROUTER_RPD?: string;
};

/** New production providers only participate in an explicit fail-closed zero-cost pool. */
export function createAiClassifierFromEnv(env: AiEnv = process.env): AiClassifier | undefined {
  const requested = env.AI_PROVIDER?.trim().toLowerCase();
  const pinned = parsePinnedRoute(env.AI_ROUTE);
  const zeroCost = isTrue(env.AI_ZERO_COST_ONLY);

  if (pinned?.provider === 'openai') {
    if (zeroCost) throw new Error('AI_ROUTE openai no está permitida con AI_ZERO_COST_ONLY=true');
    return openaiFromEnv(env, pinned.model);
  }
  if (pinned?.provider === 'gemini') return geminiFromEnv(env, pinned.model, zeroCost);
  if (pinned) {
    requireZeroCostPolicy(env, `AI_ROUTE ${env.AI_ROUTE}`);
    if (!(AI_FREE_PROVIDERS as readonly string[]).includes(pinned.provider)) {
      throw new Error(`AI_ROUTE ${env.AI_ROUTE}: route no configurada, no autorizada o no incluida en la lista de modelos`);
    }
    const disabledReason = DISABLED_FREE_PROVIDERS[pinned.provider as AiFreeProvider];
    if (disabledReason) throw new Error(disabledReason);
    const routes = routesForFreeProvider(pinned.provider as AiFreeProvider, envForPinnedModel(env, pinned), true)
      .filter((route) => route.routeId === `${pinned.provider}:${pinned.model}`);
    if (!routes.length) {
      throw new Error(`AI_ROUTE ${env.AI_ROUTE}: route no configurada, no autorizada o no incluida en la lista de modelos`);
    }
    return poolFromRoutes(routes, env);
  }

  if (requested === 'openai') {
    if (zeroCost) throw new Error('AI_PROVIDER=openai no está permitido con AI_ZERO_COST_ONLY=true');
    return openaiFromEnv(env);
  }
  if (requested === 'gemini') return geminiFromEnv(env, undefined, zeroCost);
  if (requested === 'pool') {
    requireZeroCostPolicy(env, 'AI_PROVIDER=pool');
    return poolFromRoutes(freeRoutes(env, true), env);
  }
  if (requested && (AI_FREE_PROVIDERS as readonly string[]).includes(requested)) {
    requireZeroCostPolicy(env, `AI_PROVIDER=${requested}`);
    if (DISABLED_FREE_PROVIDERS[requested as AiFreeProvider]) return undefined;
    return poolFromRoutes(freeRoutes(env, true).filter((route) => route.provider === requested), env);
  }
  if (requested) return undefined;

  if (zeroCost) return poolFromRoutes(freeRoutes(env, true), env);
  // Backwards compatibility for embedded/manual callers predating the pool.
  if (env.OPENAI_API_KEY?.trim()) return openaiFromEnv(env);
  if (env.GEMINI_API_KEY?.trim()) return geminiFromEnv(env);
  return undefined;
}

export function createFreeRoutesFromEnv(env: AiEnv): AiRoute[] {
  requireZeroCostPolicy(env, 'pool gratuito');
  return freeRoutes(env, true);
}

/**
 * Why a free-pool provider cannot currently produce routes.
 * Returns `undefined` when credentials/confirmations are present; route
 * construction may still fail later (invalid allowlist, empty model list).
 * Reasons name env vars only — never secret values.
 */
export function freeProviderUnconfiguredReason(
  provider: AiFreeProvider,
  env: AiEnv,
): string | undefined {
  switch (provider) {
    case 'gemini':
      return env.GEMINI_API_KEY?.trim() ? undefined : 'falta GEMINI_API_KEY';
    case 'groq':
      if (!env.GROQ_API_KEY?.trim()) return 'falta GROQ_API_KEY';
      if (!isTrue(env.GROQ_FREE_TIER_CONFIRMED)) return 'falta GROQ_FREE_TIER_CONFIRMED=true';
      return undefined;
    case 'mistral':
      if (!env.MISTRAL_API_KEY?.trim()) return 'falta MISTRAL_API_KEY';
      if (!isTrue(env.MISTRAL_FREE_MODE_CONFIRMED)) return 'falta MISTRAL_FREE_MODE_CONFIRMED=true';
      return undefined;
    case 'zai':
      return env.ZAI_API_KEY?.trim() ? undefined : 'falta ZAI_API_KEY';
    case 'cloudflare':
      if (!env.CLOUDFLARE_API_TOKEN?.trim()) return 'falta CLOUDFLARE_API_TOKEN';
      if (!env.CLOUDFLARE_ACCOUNT_ID?.trim()) return 'falta CLOUDFLARE_ACCOUNT_ID';
      if (!isTrue(env.CLOUDFLARE_WORKERS_FREE_CONFIRMED)) return 'falta CLOUDFLARE_WORKERS_FREE_CONFIRMED=true';
      return undefined;
    case 'vercel':
      if (
        !env.VERCEL_MODELS?.trim()
        && VERCEL_ZERO_COST_MODELS.length === 0
        && VERCEL_QUARANTINED_MODELS.length === 0
      ) return undefined;
      if (!env.VERCEL_AI_GATEWAY_API_KEY?.trim()) return 'falta VERCEL_AI_GATEWAY_API_KEY';
      if (!isTrue(env.VERCEL_FREE_TIER_CONFIRMED)) return 'falta VERCEL_FREE_TIER_CONFIRMED=true';
      return undefined;
    case 'kilo':
      if (!env.KILO_MODELS?.trim() && KILO_ZERO_COST_MODELS.length === 0) return undefined;
      if (!env.KILO_API_KEY?.trim()) return 'falta KILO_API_KEY';
      if (!isTrue(env.KILO_FREE_TIER_CONFIRMED)) return 'falta KILO_FREE_TIER_CONFIRMED=true';
      return undefined;
    case 'openrouter':
      if (!env.OPENROUTER_API_KEY?.trim()) return 'falta OPENROUTER_API_KEY';
      if (!isTrue(env.OPENROUTER_FREE_TIER_CONFIRMED)) return 'falta OPENROUTER_FREE_TIER_CONFIRMED=true';
      return undefined;
  }
}

/**
 * Inspect every expected free provider against the same gates and builders
 * used by the production pool. A missing key/confirmation is reported instead
 * of being silently omitted.
 */
export function inspectFreePoolFromEnv(env: AiEnv): FreePoolInspection {
  requireZeroCostPolicy(env, 'pool gratuito');
  const byProvider = new Map<AiFreeProvider, FreeProviderInspection>();
  for (const provider of AI_FREE_PROVIDERS) {
    byProvider.set(provider, inspectFreeProvider(provider, env, true));
  }
  const providers = AI_FREE_PROVIDERS.map((provider) => byProvider.get(provider)!);
  const routes = FREE_ROUTE_BUILD_ORDER.flatMap((provider) => byProvider.get(provider)?.routes ?? [])
    .map((route, priority) => ({ ...route, priority }));
  return { routes, providers };
}

function inspectFreeProvider(
  provider: AiFreeProvider,
  env: AiEnv,
  zeroCost: boolean,
): FreeProviderInspection {
  const disabledReason = DISABLED_FREE_PROVIDERS[provider];
  if (disabledReason) return { provider, status: 'disabled', reason: disabledReason, routes: [] };
  const unconfigured = freeProviderUnconfiguredReason(provider, env);
  if (unconfigured) {
    return { provider, status: 'unconfigured', reason: unconfigured, routes: [] };
  }
  try {
    const routes = routesForFreeProvider(provider, env, zeroCost);
    if (!routes.length) {
      if (
        (provider === 'vercel' && !env.VERCEL_MODELS?.trim()
          && VERCEL_ZERO_COST_MODELS.length === 0 && VERCEL_QUARANTINED_MODELS.length === 0)
        || (provider === 'kilo' && !env.KILO_MODELS?.trim()
          && KILO_ZERO_COST_MODELS.length === 0 && KILO_QUARANTINED_MODELS.length === 0)
      ) {
        return { provider, status: 'disabled', reason: 'provider sin routes activas por política zero-cost', routes: [] };
      }
      return {
        provider,
        status: 'empty',
        reason: `proveedor ${provider} configurado pero sin routes resultantes`,
        routes: [],
      };
    }
    return { provider, status: 'ready', routes };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { provider, status: 'error', reason, routes: [] };
  }
}

function freeRoutes(env: AiEnv, zeroCost: boolean): AiRoute[] {
  return FREE_ROUTE_BUILD_ORDER
    .flatMap((provider) => routesForFreeProvider(provider, env, zeroCost))
    .map((route, priority) => ({ ...route, priority }));
}

function routesForFreeProvider(provider: AiFreeProvider, env: AiEnv, zeroCost: boolean): AiRoute[] {
  if (DISABLED_FREE_PROVIDERS[provider]) return [];
  switch (provider) {
    case 'gemini':
      return geminiFreeRoutes(env, zeroCost);
    case 'groq':
      return compatibleProviderRoutes('groq', {
        key: env.GROQ_API_KEY,
        confirmed: env.GROQ_FREE_TIER_CONFIRMED,
        models: modelList(env.GROQ_MODELS, GROQ_DEFAULT_MODELS),
        baseUrl: GROQ_DEFAULT_BASE_URL,
        defaultLimits: GROQ_FREE_LIMITS,
        limits: groqLimitMaps(env),
      });
    case 'mistral':
      return compatibleProviderRoutes('mistral', {
        key: env.MISTRAL_API_KEY,
        confirmed: env.MISTRAL_FREE_MODE_CONFIRMED,
        models: modelList(env.MISTRAL_MODELS, MISTRAL_DEFAULT_MODELS),
        baseUrl: MISTRAL_DEFAULT_BASE_URL,
        limits: providerLimitMaps(env, 'MISTRAL'),
        modelDefaults: MISTRAL_PRODUCTION_MODEL_LIMITS,
      });
    case 'zai':
      return zaiFreeRoutes(env, zeroCost);
    case 'cloudflare':
      return cloudflareFreeRoutes(env, zeroCost);
    case 'vercel':
      return allowlistedCompatibleRoutes('vercel', {
        key: env.VERCEL_AI_GATEWAY_API_KEY,
        confirmed: env.VERCEL_FREE_TIER_CONFIRMED,
        modelsEnv: env.VERCEL_MODELS,
        modelsEnvName: 'VERCEL_MODELS',
        defaults: VERCEL_ZERO_COST_MODELS,
        allowed: [...VERCEL_ZERO_COST_MODELS, ...VERCEL_QUARANTINED_MODELS],
        baseUrl: VERCEL_DEFAULT_BASE_URL,
        defaultLimits: VERCEL_PRODUCTION_LIMITS,
        limits: providerLimitMaps(env, 'VERCEL'),
      });
    case 'kilo':
      return allowlistedCompatibleRoutes('kilo', {
        key: env.KILO_API_KEY,
        confirmed: env.KILO_FREE_TIER_CONFIRMED,
        modelsEnv: env.KILO_MODELS,
        modelsEnvName: 'KILO_MODELS',
        defaults: KILO_ZERO_COST_MODELS,
        allowed: [...KILO_ZERO_COST_MODELS, ...KILO_QUARANTINED_MODELS],
        baseUrl: KILO_DEFAULT_BASE_URL,
        defaultLimits: KILO_PRODUCTION_LIMITS,
        limits: providerLimitMaps(env, 'KILO'),
      });
    case 'openrouter':
      return allowlistedCompatibleRoutes('openrouter', {
        key: env.OPENROUTER_API_KEY,
        confirmed: env.OPENROUTER_FREE_TIER_CONFIRMED,
        modelsEnv: env.OPENROUTER_MODELS,
        modelsEnvName: 'OPENROUTER_MODELS',
        defaults: OPENROUTER_ZERO_COST_MODELS,
        allowed: [...OPENROUTER_ZERO_COST_MODELS, ...OPENROUTER_QUARANTINED_MODELS],
        baseUrl: OPENROUTER_DEFAULT_BASE_URL,
        defaultLimits: OPENROUTER_PRODUCTION_LIMITS,
        limits: openrouterLimitMaps(env),
      });
  }
}

function geminiFreeRoutes(env: AiEnv, zeroCost: boolean): AiRoute[] {
  const geminiKey = env.GEMINI_API_KEY?.trim();
  if (!geminiKey) return [];
  const config = resolveGeminiConfig(env);
  const selected = zeroCost
    ? validateAllowlist('GEMINI_MODELS', config.models, GEMINI_ZERO_COST_MODELS)
    : config.models;
  return createGeminiRoutes({ apiKey: geminiKey, ...config, models: selected });
}

function zaiFreeRoutes(env: AiEnv, _zeroCost: boolean): AiRoute[] {
  const zaiKey = env.ZAI_API_KEY?.trim();
  if (!zaiKey) return [];
  const selected = validateAllowlist('ZAI_MODELS', modelList(env.ZAI_MODELS, ZAI_ZERO_COST_MODELS), ZAI_ZERO_COST_MODELS);
  return routesForProfile({
    provider: 'zai', baseUrl: ZAI_DEFAULT_BASE_URL, apiKey: zaiKey,
  }, selected, providerLimitMaps(env, 'ZAI'), UTC_DAILY_RESET, ZAI_PRODUCTION_LIMITS);
}

function cloudflareFreeRoutes(env: AiEnv, _zeroCost: boolean): AiRoute[] {
  const cloudflareToken = env.CLOUDFLARE_API_TOKEN?.trim();
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (!cloudflareToken || !accountId || !isTrue(env.CLOUDFLARE_WORKERS_FREE_CONFIRMED)) return [];
  const selected = validateAllowlist(
    'CLOUDFLARE_MODELS',
    modelList(env.CLOUDFLARE_MODELS, CLOUDFLARE_ZERO_COST_MODELS),
    CLOUDFLARE_ZERO_COST_MODELS,
  );
  return routesForProfile({
    provider: 'cloudflare',
    baseUrl: `${CLOUDFLARE_API_BASE_URL}/${encodeURIComponent(accountId)}/ai/v1`,
    apiKey: cloudflareToken,
    quotaExhausted: (_status, body) => cloudflareDailyAllocationExhausted(body),
    unavailableError: (status, body) => status === 403 && /\b(?:5016|5018|5035|3041)\b/.test(body),
  }, selected, providerLimitMaps(env, 'CLOUDFLARE'), UTC_DAILY_RESET);
}

function compatibleProviderRoutes(
  provider: 'groq' | 'mistral',
  options: {
    key?: string;
    confirmed?: string;
    models: string[];
    baseUrl: string;
    defaultLimits?: AiRouteLimits;
    modelDefaults?: Record<string, AiRouteLimits>;
    limits: LimitMaps;
  },
): AiRoute[] {
  const key = options.key?.trim();
  if (!key || !isTrue(options.confirmed)) return [];
  return routesForProfile({
    provider,
    baseUrl: options.baseUrl,
    apiKey: key,
  }, options.models, options.limits, UTC_DAILY_RESET, options.defaultLimits, options.modelDefaults);
}

function allowlistedCompatibleRoutes(
  provider: 'vercel' | 'kilo' | 'openrouter',
  options: {
    key?: string;
    confirmed?: string;
    modelsEnv?: string;
    modelsEnvName: string;
    defaults: readonly string[];
    allowed?: readonly string[];
    baseUrl: string;
    defaultLimits?: AiRouteLimits;
    limits: LimitMaps;
  },
): AiRoute[] {
  const key = options.key?.trim();
  if (!key || !isTrue(options.confirmed)) return [];
  const selected = validateAllowlist(
    options.modelsEnvName,
    modelList(options.modelsEnv, options.defaults),
    options.allowed ?? options.defaults,
  );
  if (provider === 'kilo' || provider === 'openrouter') {
    assertExplicitFreeModelIds(options.modelsEnvName, selected);
  }
  return routesForProfile({
    provider,
    baseUrl: options.baseUrl,
    apiKey: key,
  }, selected, options.limits, UTC_DAILY_RESET, options.defaultLimits);
}

function routesForProfile(
  profile: OpenAiCompatibleProfile,
  routeModels: string[],
  maps: LimitMaps,
  reset = UTC_DAILY_RESET,
  defaultLimits: AiRouteLimits = {},
  modelDefaults: Record<string, AiRouteLimits> = {},
): AiRoute[] {
  const models: NonNullable<OpenAiCompatibleProfile['models']> = {};
  for (const model of routeModels) {
    models[model] = openaiCompatibleModelProfile(profile.provider, model);
  }
  const transport = new OpenAiCompatibleTransport({ ...profile, models });
  return routeModels.map((model) => {
    const limits = limitsFor(model, maps, { ...defaultLimits, ...modelDefaults[model] });
    return makeRoute({
      provider: profile.provider,
      model,
      transport,
      ...(Object.keys(limits).length ? { limits } : {}),
      ...(
        limits.rpd !== undefined
        || limits.providerRpd !== undefined
        || profile.provider === 'cloudflare'
          ? { reset }
          : {}
      ),
      capabilities: ['json'],
    });
  });
}

function poolFromRoutes(routes: AiRoute[], env: AiEnv): AiPoolClassifier | undefined {
  if (!routes.length) return undefined;
  const cache = (env.AI_CACHE ?? env.GEMINI_CACHE)?.trim();
  if (cache && !['on', 'off'].includes(cache)) throw new Error('AI_CACHE debe ser on u off');
  const gemini = resolveGeminiConfig(env);
  const maxRequests = parseNonnegativeInteger(env.AI_MAX_REQUESTS, 'AI_MAX_REQUESTS') ?? gemini.maxRequests;
  return new AiPoolClassifier({
    routes,
    // A provider failure must be able to reach every configured fallback route.
    maxRetries: Math.max(AI_POOL_MAX_RETRIES, routes.length - 1),
    concurrency: gemini.concurrency,
    maxRequests,
    stateDir: env.AI_STATE_DIR?.trim() || env.GEMINI_STATE_DIR?.trim() || DEFAULT_STATE_DIR,
    cacheEnabled: cache !== 'off',
  });
}

function openaiFromEnv(env: AiEnv, pinnedModel?: string): AiClassifier | undefined {
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) return undefined;
  return new OpenAiClassifier({ apiKey, model: pinnedModel ?? env.OPENAI_MODEL, baseUrl: env.OPENAI_BASE_URL });
}

function geminiFromEnv(env: AiEnv, pinnedModel?: string, zeroCost = false): AiClassifier | undefined {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) return undefined;
  const config = resolveGeminiConfig(env);
  const configured = pinnedModel ? [pinnedModel] : config.models;
  const selected = zeroCost
    ? validateAllowlist('GEMINI_MODELS', configured, GEMINI_ZERO_COST_MODELS)
    : configured;
  const cache = (env.AI_CACHE ?? env.GEMINI_CACHE)?.trim();
  if (cache && !['on', 'off'].includes(cache)) throw new Error('AI_CACHE debe ser on u off');
  const maxRequests = parseNonnegativeInteger(env.AI_MAX_REQUESTS, 'AI_MAX_REQUESTS') ?? config.maxRequests;
  return new GeminiClassifier({
    apiKey,
    ...config,
    models: selected,
    maxRequests,
    stateDir: env.AI_STATE_DIR?.trim() || env.GEMINI_STATE_DIR?.trim() || DEFAULT_STATE_DIR,
    cacheEnabled: cache !== 'off',
  });
}

type LimitMaps = {
  rpm?: Record<string, number>;
  tpm?: Record<string, number>;
  rpd?: Record<string, number>;
  maxConcurrent?: Record<string, number>;
  minIntervalMs?: Record<string, number>;
  providerMaxConcurrent?: number;
  providerMinIntervalMs?: number;
  providerRpd?: number;
};

type LimitPrefix = 'GROQ' | 'MISTRAL' | 'ZAI' | 'CLOUDFLARE' | 'VERCEL' | 'KILO' | 'OPENROUTER';

function providerLimitMaps(env: AiEnv, prefix: LimitPrefix): LimitMaps {
  return {
    rpm: parseLimitMap(envValue(env, `${prefix}_MODEL_RPM`), `${prefix}_MODEL_RPM`),
    tpm: parseLimitMap(envValue(env, `${prefix}_MODEL_TPM`), `${prefix}_MODEL_TPM`),
    rpd: parseLimitMap(envValue(env, `${prefix}_MODEL_RPD`), `${prefix}_MODEL_RPD`),
    maxConcurrent: parseLimitMap(envValue(env, `${prefix}_MODEL_MAX_CONCURRENT`), `${prefix}_MODEL_MAX_CONCURRENT`),
    minIntervalMs: parseLimitMap(envValue(env, `${prefix}_MODEL_MIN_INTERVAL_MS`), `${prefix}_MODEL_MIN_INTERVAL_MS`),
    providerMaxConcurrent: parseNonnegativeInteger(envValue(env, `${prefix}_MAX_CONCURRENT`), `${prefix}_MAX_CONCURRENT`),
    providerMinIntervalMs: parseNonnegativeInteger(envValue(env, `${prefix}_MIN_INTERVAL_MS`), `${prefix}_MIN_INTERVAL_MS`),
    providerRpd: parseNonnegativeInteger(envValue(env, `${prefix}_RPD`), `${prefix}_RPD`),
  };
}

function groqLimitMaps(env: AiEnv): LimitMaps {
  const maps = providerLimitMaps(env, 'GROQ');
  // Free-tier ceilings apply to each model. Overrides may only tighten them.
  for (const key of ['rpm', 'tpm', 'rpd'] as const) {
    const overrides = maps[key];
    if (!overrides) continue;
    for (const [model, limit] of Object.entries(overrides)) {
      overrides[model] = Math.min(limit, GROQ_FREE_LIMITS[key]);
    }
  }
  return maps;
}

function openrouterLimitMaps(env: AiEnv): LimitMaps {
  const maps = providerLimitMaps(env, 'OPENROUTER');
  const ceiling = OPENROUTER_PRODUCTION_LIMITS.providerRpd!;
  // The account owner confirmed the higher free allowance; overrides may lower it.
  return { ...maps, providerRpd: Math.min(maps.providerRpd ?? ceiling, ceiling) };
}

function envValue(env: AiEnv, name: string): string | undefined {
  return (env as Record<string, string | undefined>)[name];
}

function limitsFor(model: string, maps: LimitMaps, defaults: AiRouteLimits): AiRouteLimits {
  const limits: AiRouteLimits = {};
  for (const key of ['rpm', 'tpm', 'rpd', 'maxConcurrent', 'minIntervalMs'] as const) {
    const value = maps[key]?.[model] ?? defaults[key];
    if (value !== undefined) limits[key] = value;
  }
  for (const key of ['providerMaxConcurrent', 'providerMinIntervalMs', 'providerRpd'] as const) {
    const value = maps[key] ?? defaults[key];
    if (value !== undefined) limits[key] = value;
  }
  return limits;
}

function parseLimitMap(value: string | undefined, name: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of value?.split(',').filter((item) => item.trim()) ?? []) {
    const colon = part.lastIndexOf(':');
    const model = part.slice(0, colon).trim();
    const raw = part.slice(colon + 1).trim();
    const parsed = Number(raw);
    if (colon <= 0 || !model || !Number.isSafeInteger(parsed) || parsed < 0) {
      throw new Error(`${name}: se esperan pares modelo:entero`);
    }
    out[model] = parsed;
  }
  return out;
}

function modelList(value: string | undefined, defaults: readonly string[]): string[] {
  const configured = value?.split(',').map((item) => item.trim()).filter(Boolean) ?? [];
  return configured.length ? [...new Set(configured)] : [...defaults];
}

function validateAllowlist(name: string, configured: readonly string[], allowed: readonly string[]): string[] {
  const allowlist = new Set(allowed);
  const rejected = configured.filter((model) => !allowlist.has(model));
  if (rejected.length) throw new Error(`${name}: modelos no autorizados por AI_ZERO_COST_ONLY=true: ${rejected.join(', ')}`);
  return [...configured];
}

/**
 * Fail closed: Kilo/OpenRouter production IDs must be the explicit `:free`
 * suffix. `kilo-auto/free` and `openrouter/free` end in `/free`, not `:free`.
 * Never rewrite a missing `:free` ID to its paid twin.
 */
export function assertExplicitFreeModelIds(name: string, models: readonly string[]): void {
  const rejected = models.filter((model) => !model.endsWith(':free') || model.includes('kilo-auto/') || model === 'openrouter/free');
  if (rejected.length) {
    throw new Error(`${name}: modelos no autorizados por AI_ZERO_COST_ONLY=true: ${rejected.join(', ')}`);
  }
}

function parsePinnedRoute(value: string | undefined): { provider: string; model: string } | undefined {
  if (!value?.trim()) return undefined;
  const pinned = value.trim();
  const separator = pinned.indexOf(':');
  if (separator <= 0 || separator === pinned.length - 1) throw new Error('AI_ROUTE debe usar provider:model');
  return { provider: pinned.slice(0, separator).toLowerCase(), model: pinned.slice(separator + 1) };
}

/** Pin a single allowlisted model, including quarantined IDs kept for diagnosis. */
function envForPinnedModel(env: AiEnv, pinned: { provider: string; model: string }): AiEnv {
  if (pinned.provider === 'vercel') return { ...env, VERCEL_MODELS: pinned.model };
  if (pinned.provider === 'kilo') return { ...env, KILO_MODELS: pinned.model };
  if (pinned.provider === 'openrouter') return { ...env, OPENROUTER_MODELS: pinned.model };
  if (pinned.provider === 'groq') return { ...env, GROQ_MODELS: pinned.model };
  if (pinned.provider === 'mistral') return { ...env, MISTRAL_MODELS: pinned.model };
  if (pinned.provider === 'zai') return { ...env, ZAI_MODELS: pinned.model };
  if (pinned.provider === 'cloudflare') return { ...env, CLOUDFLARE_MODELS: pinned.model };
  if (pinned.provider === 'gemini') return { ...env, GEMINI_MODELS: pinned.model };
  return env;
}

function requireZeroCostPolicy(env: AiEnv, context: string): void {
  if (!isTrue(env.AI_ZERO_COST_ONLY)) throw new Error(`${context}: requiere AI_ZERO_COST_ONLY=true`);
}

function isTrue(value: string | undefined): boolean {
  return value?.trim().toLowerCase() === 'true';
}

function parseNonnegativeInteger(value: string | undefined, name: string): number | undefined {
  if (value === undefined || !value.trim()) return undefined;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new Error(`${name}: entero fuera de rango`);
  return parsed;
}

export function cloudflareDailyAllocationExhausted(body: string): boolean {
  return /\b3036\b/.test(body) || /used up your daily free allocation|daily free allocation.*(?:exhausted|used)/i.test(body);
}
