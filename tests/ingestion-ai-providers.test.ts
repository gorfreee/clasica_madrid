import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  AI_ACCESS_JSON_SCHEMA,
  AI_COMPOSER_EXTRACTION_JSON_SCHEMA,
  AI_ELIGIBILITY_JSON_SCHEMA,
  AI_TAXONOMY_JSON_SCHEMA,
  AiRateLimitedError,
  failureKindForTransport,
} from '../src/ingestion/classification/ai.ts';
import { AiPoolClassifier } from '../src/ingestion/classification/ai-pool.ts';
import { AI_MAX_OUTPUT_TOKENS_BY_PURPOSE, buildAiRequest, type AiRequest } from '../src/ingestion/classification/ai-request.ts';
import { AiTransportError, makeRoute } from '../src/ingestion/classification/ai-transport.ts';
import {
  compactJsonSchemaContract,
  OUTPUT_CONTRACT_INSTRUCTION,
  systemWithOutputContract,
} from '../src/ingestion/classification/ai-output-contract.ts';
import {
  effectiveMaxOutputTokens,
  openaiCompatibleBusinessPressure,
  openaiCompatibleErrorCode,
  openaiCompatibleModelProfile,
  openaiCompatibleRateLimitSignal,
} from '../src/ingestion/classification/openai-compatible-profiles.ts';
import { isTransientDirectFailure } from '../src/ingestion/classification/ai-direct.ts';
import {
  OpenAiCompatibleTransport,
  buildOpenAiCompatibleRequestBody,
  durationHeaderMs,
  rateLimitSnapshot,
} from '../src/ingestion/classification/openai-compatible-transport.ts';
import {
  CLOUDFLARE_ZERO_COST_MODELS,
  GROQ_DEFAULT_BASE_URL,
  GROQ_DEFAULT_MODELS,
  KILO_PRODUCTION_LIMITS,
  KILO_QUARANTINED_MODELS,
  KILO_ZERO_COST_MODELS,
  MISTRAL_DEFAULT_BASE_URL,
  MISTRAL_PRODUCTION_MODEL_LIMITS,
  MISTRAL_DEFAULT_MODELS,
  MISTRAL_OPTIONAL_MODELS,
  OPENROUTER_DEFAULT_BASE_URL,
  OPENROUTER_PRODUCTION_LIMITS,
  OPENROUTER_QUARANTINED_MODELS,
  OPENROUTER_ZERO_COST_MODELS,
  VERCEL_ZERO_COST_MODELS,
  ZAI_DEFAULT_BASE_URL,
  ZAI_PRODUCTION_LIMITS,
  ZAI_ZERO_COST_MODELS,
  cloudflareDailyAllocationExhausted,
  createAiClassifierFromEnv,
  createFreeRoutesFromEnv,
  inspectFreePoolFromEnv,
} from '../src/ingestion/classification/provider.ts';

const request: AiRequest = {
  purpose: 'eligibility',
  system: 'Return JSON',
  user: 'Concierto de Bach',
  schema: { type: 'object' },
  generation: { maxOutputTokens: 100 },
};
const signal = new AbortController().signal;

describe('factory multi-provider zero cost', () => {
  it('mantiene Gemini y habilita cada provider sólo con sus credenciales/guardias', () => {
    const base = { AI_ZERO_COST_ONLY: 'true' } as const;
    expect(routeProviders(createFreeRoutesFromEnv({ ...base, GEMINI_API_KEY: 'gemini-key' }))).toEqual(['gemini']);
    expect(routeProviders(createFreeRoutesFromEnv({
      ...base, GROQ_API_KEY: 'groq-key', GROQ_FREE_TIER_CONFIRMED: 'true',
    }))).toEqual(['groq']);
    expect(routeProviders(createFreeRoutesFromEnv({
      ...base, MISTRAL_API_KEY: 'mistral-key', MISTRAL_FREE_MODE_CONFIRMED: 'TRUE',
    }))).toEqual(['mistral']);
    expect(routeProviders(createFreeRoutesFromEnv({ ...base, ZAI_API_KEY: 'zai-key' }))).toEqual(['zai']);
    expect(routeProviders(createFreeRoutesFromEnv({
      ...base,
      CLOUDFLARE_API_TOKEN: 'cloudflare-token',
      CLOUDFLARE_ACCOUNT_ID: 'account-id',
      CLOUDFLARE_WORKERS_FREE_CONFIRMED: 'true',
    }))).toEqual(['cloudflare']);
    expect(routeProviders(createFreeRoutesFromEnv({
      ...base, VERCEL_AI_GATEWAY_API_KEY: 'vercel-key', VERCEL_FREE_TIER_CONFIRMED: 'true',
    }))).toEqual([]);
    expect(routeProviders(createFreeRoutesFromEnv({
      ...base, KILO_API_KEY: 'kilo-key', KILO_FREE_TIER_CONFIRMED: 'true',
    }))).toEqual([]);
    expect(routeProviders(createFreeRoutesFromEnv({
      ...base, OPENROUTER_API_KEY: 'openrouter-key', OPENROUTER_FREE_TIER_CONFIRMED: 'true',
    }))).toEqual(['openrouter']);
  });

  it('omite key ausente o providers que no tienen confirmación gratuita', () => {
    const routes = createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      GROQ_API_KEY: 'groq-key',
      MISTRAL_API_KEY: 'mistral-key',
      CLOUDFLARE_API_TOKEN: 'cloudflare-token',
      CLOUDFLARE_ACCOUNT_ID: 'account-id',
    });
    expect(routes).toEqual([]);
    expect(createAiClassifierFromEnv({
      AI_PROVIDER: 'groq', AI_ZERO_COST_ONLY: 'true', GROQ_API_KEY: 'groq-key',
    })).toBeUndefined();
  });

  it('inspectFreePoolFromEnv reporta providers ausentes y aísla allowlists inválidas', () => {
    const env = {
      AI_ZERO_COST_ONLY: 'true',
      GEMINI_API_KEY: 'gemini-key',
      GROQ_API_KEY: 'groq-key',
      ZAI_API_KEY: 'zai-key',
      ZAI_MODELS: 'glm-5.x',
    } as const;
    expect(() => createFreeRoutesFromEnv(env)).toThrow(/ZAI_MODELS.*no autorizados/);
    const inspection = inspectFreePoolFromEnv(env);
    expect(inspection.providers.map((item) => [item.provider, item.status])).toEqual([
      ['gemini', 'ready'],
      ['groq', 'unconfigured'],
      ['mistral', 'unconfigured'],
      ['cloudflare', 'unconfigured'],
      ['zai', 'error'],
      ['vercel', 'disabled'],
      ['kilo', 'disabled'],
      ['openrouter', 'unconfigured'],
    ]);
    expect(inspection.providers.find((item) => item.provider === 'groq')?.reason).toMatch(/GROQ_FREE_TIER_CONFIRMED/);
    expect(inspection.providers.find((item) => item.provider === 'mistral')?.reason).toMatch(/MISTRAL_API_KEY/);
    expect(inspection.providers.find((item) => item.provider === 'zai')?.reason).toMatch(/ZAI_MODELS/);
    expect(inspection.routes.every((route) => route.provider === 'gemini')).toBe(true);
    expect(inspection.routes.map((route) => route.routeId)).toEqual(
      createFreeRoutesFromEnv({ AI_ZERO_COST_ONLY: 'true', GEMINI_API_KEY: 'gemini-key' }).map((route) => route.routeId),
    );
  });

  it('bloquea OpenAI y modelos no allowlisted antes de cualquier HTTP', () => {
    expect(() => createAiClassifierFromEnv({
      AI_PROVIDER: 'openai', AI_ZERO_COST_ONLY: 'true', OPENAI_API_KEY: 'openai-key',
    })).toThrow(/no está permitido/);
    expect(() => createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true', ZAI_API_KEY: 'zai-key', ZAI_MODELS: 'glm-5.x',
    })).toThrow(/ZAI_MODELS.*no autorizados/);
    expect(() => createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      CLOUDFLARE_API_TOKEN: 'cloudflare-token',
      CLOUDFLARE_ACCOUNT_ID: 'account-id',
      CLOUDFLARE_WORKERS_FREE_CONFIRMED: 'true',
      CLOUDFLARE_MODELS: '@cf/zai-org/glm-5.3',
    })).toThrow(/CLOUDFLARE_MODELS.*no autorizados/);
    expect(() => createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      VERCEL_AI_GATEWAY_API_KEY: 'vercel-key',
      VERCEL_FREE_TIER_CONFIRMED: 'true',
      VERCEL_MODELS: 'minimax/minimax-m3',
    })).toThrow(/VERCEL_MODELS.*no autorizados/);
    expect(() => createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      KILO_API_KEY: 'kilo-key',
      KILO_FREE_TIER_CONFIRMED: 'true',
      KILO_MODELS: 'minimax/minimax-m2.7',
    })).toThrow(/KILO_MODELS.*no autorizados/);
    expect(() => createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      OPENROUTER_API_KEY: 'openrouter-key',
      OPENROUTER_FREE_TIER_CONFIRMED: 'true',
      OPENROUTER_MODELS: 'openai/gpt-oss-20b',
    })).toThrow(/OPENROUTER_MODELS.*no autorizados/);
  });

  it('limita Groq por modelo y permite overrides más restrictivos también en una route fijada', () => {
    const env = {
      AI_ZERO_COST_ONLY: 'true',
      GROQ_API_KEY: 'groq-key',
      GROQ_FREE_TIER_CONFIRMED: 'true',
      GROQ_MODEL_RPM: 'openai/gpt-oss-120b:30,qwen/qwen3.8-27b:6',
      GROQ_MODEL_RPD: 'openai/gpt-oss-120b:1000,qwen/qwen3.8-27b:80',
      GROQ_MODEL_TPM: 'openai/gpt-oss-120b:16000,qwen/qwen3.8-27b:6000',
    };
    const limits = [
      { rpm: 10, tpm: 8_000, rpd: 100 },
      { rpm: 6, tpm: 6_000, rpd: 80 },
      { rpm: 10, tpm: 8_000, rpd: 100 },
    ];
    expect(createFreeRoutesFromEnv(env).map((route) => route.limits)).toEqual(limits);
    const pinned = createAiClassifierFromEnv({ ...env, AI_ROUTE: 'groq:openai/gpt-oss-120b' }) as AiPoolClassifier;
    expect(pinned.routes.map((route) => route.limits)).toEqual([limits[0]]);
  });

  it('admite los alias Gemini únicamente cuando se configuran', () => {
    const env = { AI_ZERO_COST_ONLY: 'true', GEMINI_API_KEY: 'gemini-key' };
    const aliases = ['gemini-3.7-flash', 'gemini-3.5-flash'];
    expect(createFreeRoutesFromEnv(env).map((route) => route.model)).toContain('gemini-4-hydrogen');
    expect(createFreeRoutesFromEnv({ ...env, GEMINI_MODELS: aliases.join(',') }).map((route) => route.model))
      .toEqual(aliases);
  });

  it('construye routes ordenadas y endpoints oficiales sin mezclar providers', () => {
    const routes = createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      GROQ_API_KEY: 'groq-key', GROQ_FREE_TIER_CONFIRMED: 'true',
      MISTRAL_API_KEY: 'mistral-key', MISTRAL_FREE_MODE_CONFIRMED: 'true',
      ZAI_API_KEY: 'zai-key',
      CLOUDFLARE_API_TOKEN: 'cloudflare-token', CLOUDFLARE_ACCOUNT_ID: 'account-id',
      CLOUDFLARE_WORKERS_FREE_CONFIRMED: 'true',
      VERCEL_AI_GATEWAY_API_KEY: 'vercel-key', VERCEL_FREE_TIER_CONFIRMED: 'true',
      KILO_API_KEY: 'kilo-key', KILO_FREE_TIER_CONFIRMED: 'true',
      OPENROUTER_API_KEY: 'openrouter-key', OPENROUTER_FREE_TIER_CONFIRMED: 'true',
    });
    expect(routes.map((route) => route.routeId)).toEqual([
      ...GROQ_DEFAULT_MODELS.map((model) => `groq:${model}`),
      ...MISTRAL_DEFAULT_MODELS.map((model) => `mistral:${model}`),
      ...CLOUDFLARE_ZERO_COST_MODELS.map((model) => `cloudflare:${model}`),
      ...VERCEL_ZERO_COST_MODELS.map((model) => `vercel:${model}`),
      ...ZAI_ZERO_COST_MODELS.map((model) => `zai:${model}`),
      ...KILO_ZERO_COST_MODELS.map((model) => `kilo:${model}`),
      ...OPENROUTER_ZERO_COST_MODELS.map((model) => `openrouter:${model}`),
    ]);
    expect(identity(routes, 'groq').baseUrl).toBe(GROQ_DEFAULT_BASE_URL);
    expect(identity(routes, 'mistral').baseUrl).toBe(MISTRAL_DEFAULT_BASE_URL);
    expect(identity(routes, 'zai').baseUrl).toBe(ZAI_DEFAULT_BASE_URL);
    expect(identity(routes, 'cloudflare').baseUrl).toBe(
      'https://api.cloudflare.com/client/v4/accounts/account-id/ai/v1',
    );
    expect(routes.find((route) => route.routeId === 'cloudflare:@cf/qwen/qwen3.8-27b')).toBeDefined();
    expect(routes.some((route) => route.provider === 'kilo')).toBe(false);
    expect(identity(routes, 'openrouter').baseUrl).toBe(OPENROUTER_DEFAULT_BASE_URL);
  });

  it('prioriza Cloudflare por delante de Z.AI y conserva el resto del orden', () => {
    const routes = createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      GEMINI_API_KEY: 'gemini-key',
      GROQ_API_KEY: 'groq-key', GROQ_FREE_TIER_CONFIRMED: 'true',
      MISTRAL_API_KEY: 'mistral-key', MISTRAL_FREE_MODE_CONFIRMED: 'true',
      ZAI_API_KEY: 'zai-key',
      CLOUDFLARE_API_TOKEN: 'cloudflare-token', CLOUDFLARE_ACCOUNT_ID: 'account-id',
      CLOUDFLARE_WORKERS_FREE_CONFIRMED: 'true',
      VERCEL_AI_GATEWAY_API_KEY: 'vercel-key', VERCEL_FREE_TIER_CONFIRMED: 'true',
      KILO_API_KEY: 'kilo-key', KILO_FREE_TIER_CONFIRMED: 'true',
      OPENROUTER_API_KEY: 'openrouter-key', OPENROUTER_FREE_TIER_CONFIRMED: 'true',
    });
    expect(routeProviders(routes)).toEqual([
      'gemini', 'groq', 'mistral', 'cloudflare', 'zai', 'openrouter',
    ]);
  });

  it('AI_ROUTE fija exactamente una route compatible', () => {
    const classifier = createAiClassifierFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      AI_ROUTE: 'groq:openai/gpt-oss-120b',
      GROQ_API_KEY: 'groq-key',
      GROQ_FREE_TIER_CONFIRMED: 'true',
    });
    expect(classifier).toBeInstanceOf(AiPoolClassifier);
    expect((classifier as AiPoolClassifier).routes.map((route) => route.routeId)).toEqual([
      'groq:openai/gpt-oss-120b',
    ]);
  });

  it('AI_ROUTE no construye el resto del pool: un allowlist ajeno no oculta la route pinneada', () => {
    const classifier = createAiClassifierFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      AI_ROUTE: 'groq:openai/gpt-oss-120b',
      GROQ_API_KEY: 'groq-key',
      GROQ_FREE_TIER_CONFIRMED: 'true',
      ZAI_API_KEY: 'zai-key',
      ZAI_MODELS: 'glm-5.x',
    });
    expect(classifier).toBeInstanceOf(AiPoolClassifier);
    expect((classifier as AiPoolClassifier).routes.map((route) => route.routeId)).toEqual([
      'groq:openai/gpt-oss-120b',
    ]);
  });

  it('aplica defaults versionados de Mistral/Z.AI y deja que el env los sobrescriba', () => {
    const routes = createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      GROQ_API_KEY: 'groq-key', GROQ_FREE_TIER_CONFIRMED: 'true',
      GROQ_MODEL_RPM: 'openai/gpt-oss-120b:12',
      MISTRAL_API_KEY: 'mistral-key', MISTRAL_FREE_MODE_CONFIRMED: 'true',
      MISTRAL_MODEL_RPM: 'ministral-14b-2512:1',
      ZAI_API_KEY: 'zai-key',
      ZAI_MODEL_RPM: 'glm-4.7-flash:2,glm-4.5-flash:3',
    });
    expect(routes.find((route) => route.routeId === 'groq:openai/gpt-oss-120b')?.limits).toMatchObject({
      rpm: 10, tpm: 8_000, rpd: 100,
    });
    expect(routes.find((route) => route.routeId === 'mistral:ministral-14b-2512')?.limits).toMatchObject({
      rpm: 1,
      tpm: MISTRAL_PRODUCTION_MODEL_LIMITS['ministral-14b-2512']!.tpm,
      maxConcurrent: 1,
      minIntervalMs: 2_100,
    });
    expect(routes.find((route) => route.routeId === 'zai:glm-4.7-flash')?.limits).toMatchObject({
      rpm: 2, providerMaxConcurrent: ZAI_PRODUCTION_LIMITS.providerMaxConcurrent,
    });
    expect(routes.find((route) => route.routeId === 'zai:glm-4.5-flash')?.limits).toMatchObject({
      rpm: 3, providerMaxConcurrent: 1,
    });
    const plain = createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      MISTRAL_API_KEY: 'mistral-key', MISTRAL_FREE_MODE_CONFIRMED: 'true',
      ZAI_API_KEY: 'zai-key',
    });
    expect(plain.map((route) => route.routeId)).toEqual([
      'mistral:ministral-14b-2512',
      'mistral:ministral-8b-2512',
      'mistral:ministral-3b-2512',
      'zai:glm-4.7-flash',
      'zai:glm-4.6v-flash',
      'zai:glm-4.5-flash',
    ]);
    expect(plain.find((route) => route.routeId === 'mistral:ministral-14b-2512')?.limits).toEqual(
      MISTRAL_PRODUCTION_MODEL_LIMITS['ministral-14b-2512'],
    );
    expect(plain.find((route) => route.routeId === 'mistral:ministral-8b-2512')?.limits).toEqual(
      MISTRAL_PRODUCTION_MODEL_LIMITS['ministral-8b-2512'],
    );
    expect(plain.find((route) => route.routeId === 'zai:glm-4.7-flash')?.limits).toEqual(ZAI_PRODUCTION_LIMITS);
  });

  it('MISTRAL_MODELS / límites env tienen precedencia y 3B entra por defecto', () => {
    expect([...MISTRAL_DEFAULT_MODELS]).toEqual([
      'ministral-14b-2512', 'ministral-8b-2512', 'ministral-3b-2512',
    ]);
    expect([...MISTRAL_OPTIONAL_MODELS]).toEqual([]);
    expect(MISTRAL_DEFAULT_MODELS).not.toContain('mistral-small-latest');

    const overridden = createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      MISTRAL_API_KEY: 'mistral-key',
      MISTRAL_FREE_MODE_CONFIRMED: 'true',
      MISTRAL_MODELS: 'ministral-8b-2512,mistral-small-latest',
      MISTRAL_MODEL_TPM: 'ministral-8b-2512:100',
      MISTRAL_MODEL_MAX_CONCURRENT: 'ministral-8b-2512:3',
      MISTRAL_MODEL_MIN_INTERVAL_MS: 'ministral-8b-2512:10',
    });
    expect(overridden.map((route) => route.routeId)).toEqual([
      'mistral:ministral-8b-2512',
      'mistral:mistral-small-latest',
    ]);
    expect(overridden[0]?.limits).toMatchObject({ tpm: 100, maxConcurrent: 3, minIntervalMs: 10 });
    expect(overridden[1]?.limits?.tpm).toBeUndefined();
    expect(overridden[1]?.limits?.minIntervalMs).toBeUndefined();
  });

  it('Vercel/Kilo/OpenRouter exigen confirmación, allowlist y límites provider-wide', () => {
    expect([...VERCEL_ZERO_COST_MODELS]).toEqual([]);
    expect([...KILO_ZERO_COST_MODELS]).toEqual([]);
    expect([...KILO_QUARANTINED_MODELS]).toEqual([]);
    expect(KILO_ZERO_COST_MODELS).not.toContain('nex-agi/nex-n2.5-mini:free');
    expect(KILO_ZERO_COST_MODELS).not.toContain('nex-agi/nex-n2.5-pro:free');
    expect(KILO_ZERO_COST_MODELS).not.toContain('inclusionai/ling-3.0-flash-vl:free');
    expect(KILO_ZERO_COST_MODELS).not.toContain('dots-studio/dots-3-note-preview:free');
    expect(KILO_ZERO_COST_MODELS.every((model) => model.endsWith(':free'))).toBe(true);

    expect([...OPENROUTER_ZERO_COST_MODELS]).toEqual([
      'google/gemma-4-26b-a4b-it:free',
      'google/gemma-4-31b-it:free',
    ]);
    expect([...OPENROUTER_QUARANTINED_MODELS]).toEqual([
      'openai/gpt-oss-20b:free',
      'inclusionai/ling-3.0-flash-vl:free',
    ]);
    expect(OPENROUTER_ZERO_COST_MODELS).not.toContain('nex-agi/nex-n2.5-mini:free');
    expect(OPENROUTER_ZERO_COST_MODELS).not.toContain('inclusionai/ling-3.0-flash-vl:free');
    expect(OPENROUTER_ZERO_COST_MODELS).not.toContain('openrouter/free');
    expect(OPENROUTER_ZERO_COST_MODELS.every((model) => model.endsWith(':free'))).toBe(true);

    expect(createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true', VERCEL_AI_GATEWAY_API_KEY: 'vercel-key',
    })).toEqual([]);
    expect(createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true', KILO_API_KEY: 'kilo-key',
    })).toEqual([]);
    expect(createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true', OPENROUTER_API_KEY: 'openrouter-key',
    })).toEqual([]);

    const vercelInspection = inspectFreePoolFromEnv({
      AI_ZERO_COST_ONLY: 'true',
    }).providers.find((item) => item.provider === 'vercel');
    expect(vercelInspection).toMatchObject({
      status: 'disabled',
      routes: [],
      reason: 'provider sin routes activas por política zero-cost',
    });

    const explicitVercelWithoutCredentials = inspectFreePoolFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      VERCEL_MODELS: 'inclusionai/ling-3.0-flash-vl-free',
    }).providers.find((item) => item.provider === 'vercel');
    expect(explicitVercelWithoutCredentials).toMatchObject({
      status: 'unconfigured',
      reason: 'falta VERCEL_AI_GATEWAY_API_KEY',
      routes: [],
    });

    const routes = createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      VERCEL_AI_GATEWAY_API_KEY: 'vercel-key', VERCEL_FREE_TIER_CONFIRMED: 'true',
      KILO_API_KEY: 'kilo-key', KILO_FREE_TIER_CONFIRMED: 'true',
      OPENROUTER_API_KEY: 'openrouter-key', OPENROUTER_FREE_TIER_CONFIRMED: 'true',
    });
    expect(routes.some((route) => route.provider === 'vercel')).toBe(false);
    const kilo = routes.filter((route) => route.provider === 'kilo');
    expect(kilo.map((route) => route.model)).toEqual([...KILO_ZERO_COST_MODELS]);
    for (const route of kilo) expect(route.limits).toEqual(KILO_PRODUCTION_LIMITS);
    expect(KILO_PRODUCTION_LIMITS.providerMinIntervalMs).toBe(20_000);

    const openrouter = routes.filter((route) => route.provider === 'openrouter');
    expect(openrouter).toHaveLength(OPENROUTER_ZERO_COST_MODELS.length);
    for (const route of openrouter) {
      expect(route.limits).toEqual(OPENROUTER_PRODUCTION_LIMITS);
      expect(route.reset).toBeDefined();
    }
    expect(OPENROUTER_PRODUCTION_LIMITS.providerRpd).toBe(1_000);
    expect(OPENROUTER_PRODUCTION_LIMITS.providerMinIntervalMs).toBe(3_200);
    expect(openrouter.every((route) => route.limits?.rpd === undefined)).toBe(true);

    expect(() => createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      KILO_API_KEY: 'kilo-key', KILO_FREE_TIER_CONFIRMED: 'true',
      KILO_MODELS: 'dots-studio/dots-3-note-preview:free',
    })).toThrow(/KILO_MODELS.*no autorizados/);
    expect(() => createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      OPENROUTER_API_KEY: 'openrouter-key', OPENROUTER_FREE_TIER_CONFIRMED: 'true',
      OPENROUTER_MODELS: 'openrouter/free',
    })).toThrow(/OPENROUTER_MODELS.*no autorizados/);
    expect(() => createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      VERCEL_AI_GATEWAY_API_KEY: 'vercel-key', VERCEL_FREE_TIER_CONFIRMED: 'true',
      VERCEL_MODELS: 'inclusionai/ling-3.0-flash-vl-free',
    })).toThrow(/VERCEL_MODELS.*no autorizados/);
  });

  it('permite diagnosticar modelos OpenRouter quarantined sin activarlos por defecto', () => {
    for (const model of OPENROUTER_QUARANTINED_MODELS) {
      const routes = createFreeRoutesFromEnv({
        AI_ZERO_COST_ONLY: 'true',
        OPENROUTER_API_KEY: 'openrouter-key',
        OPENROUTER_FREE_TIER_CONFIRMED: 'true',
        OPENROUTER_MODELS: model,
      });
      expect(routes.map((route) => route.routeId)).toEqual([`openrouter:${model}`]);
    }
    expect(() => createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      OPENROUTER_API_KEY: 'openrouter-key', OPENROUTER_FREE_TIER_CONFIRMED: 'true',
      OPENROUTER_MODELS: 'openai/gpt-oss-20b',
    })).toThrow(/OPENROUTER_MODELS.*no autorizados/);
  });

  it('AI_ROUTE acepta OpenRouter :free y rechaza la variante pagada', () => {
    const classifier = createAiClassifierFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      AI_ROUTE: 'openrouter:openai/gpt-oss-20b:free',
      OPENROUTER_API_KEY: 'openrouter-key',
      OPENROUTER_FREE_TIER_CONFIRMED: 'true',
    });
    expect(classifier).toBeInstanceOf(AiPoolClassifier);
    expect((classifier as AiPoolClassifier).routes.map((route) => route.routeId)).toEqual([
      'openrouter:openai/gpt-oss-20b:free',
    ]);
    expect(() => createAiClassifierFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      AI_ROUTE: 'openrouter:openai/gpt-oss-20b',
      OPENROUTER_API_KEY: 'openrouter-key',
      OPENROUTER_FREE_TIER_CONFIRMED: 'true',
    })).toThrow(/OPENROUTER_MODELS.*no autorizados|route no configurada/);
  });
});

describe('payload HTTP por provider/modelo', () => {
  it('Z.AI desactiva thinking y pide json_object en todos los Flash estables', async () => {
    for (const model of ['glm-4.7-flash', 'glm-4.6v-flash', 'glm-4.5-flash'] as const) {
      const body = await captureBody('zai', model);
      expect(body).toMatchObject({
        model,
        temperature: 0,
        stream: false,
        response_format: { type: 'json_object' },
        thinking: { type: 'disabled' },
      });
      expect(body).not.toHaveProperty('chat_template_kwargs');
      expect(body).not.toHaveProperty('reasoning_effort');
      expect(body).not.toHaveProperty('service_tier');
    }
  });

  it('Cloudflare GLM/Gemma apaga thinking y no envía JSON mode no allowlisted', async () => {
    for (const model of ['@cf/zai-org/glm-4.7-flash', '@cf/google/gemma-4-26b-a4b-it'] as const) {
      const body = await captureBody('cloudflare', model);
      expect(body.model).toBe(model);
      expect(body.reasoning_effort).toBeNull();
      expect(body.chat_template_kwargs).toEqual({ enable_thinking: false });
      expect(body).not.toHaveProperty('response_format');
    }
  });

  it('Cloudflare GPT-OSS 20B usa max_tokens sin flags de thinking no documentados', async () => {
    const body = await captureBody('cloudflare', '@cf/openai/gpt-oss-20b');
    expect(body).toMatchObject({ model: '@cf/openai/gpt-oss-20b', max_tokens: 100 });
    expect(body).not.toHaveProperty('max_completion_tokens');
    expect(body).not.toHaveProperty('response_format');
    expect(body).not.toHaveProperty('reasoning_effort');
    expect(body).not.toHaveProperty('chat_template_kwargs');
    expect(body).not.toHaveProperty('thinking');
  });

  it('Cloudflare Qwen pide JSON con el contrato en el prompt y usa el esfuerzo bajo documentado', async () => {
    const model = '@cf/qwen/qwen3.8-27b';
    const body = await captureBody('cloudflare', model);
    expect(body).toMatchObject({
      model,
      max_completion_tokens: 2_048,
      reasoning_effort: 'low',
      messages: expect.arrayContaining([
        { role: 'system', content: expect.stringContaining(OUTPUT_CONTRACT_INSTRUCTION) },
      ]),
    });
    expect(body).not.toHaveProperty('max_tokens');
    expect(body).not.toHaveProperty('response_format');
    expect(body).not.toHaveProperty('chat_template_kwargs');
  });

  it('Mistral Ministral usa JSON Schema estricto y service_tier=standard_only', async () => {
    for (const model of ['ministral-14b-2512', 'ministral-8b-2512', 'ministral-3b-2512'] as const) {
      const body = await captureBody('mistral', model);
      expect(body).toMatchObject({
        model,
        service_tier: 'standard_only',
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'clasica_eligibility',
            strict: true,
            schema: request.schema,
          },
        },
      });
      expect(body).not.toHaveProperty('thinking');
      expect(body).not.toHaveProperty('chat_template_kwargs');
      expect(body).not.toHaveProperty('reasoning_effort');
    }
  });

  it('un ID Mistral fuera de Ministral 3 conserva JSON object mode', async () => {
    const body = await captureBody('mistral', 'mistral-small-latest');
    expect(body).toMatchObject({
      model: 'mistral-small-latest',
      response_format: { type: 'json_object' },
      service_tier: 'standard_only',
    });
    expect(body.response_format).not.toMatchObject({ type: 'json_schema' });
  });

  it('Groq GPT-OSS usa JSON Schema strict y reasoning_effort=low', async () => {
    for (const model of ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'] as const) {
      const body = await captureBody('groq', model);
      expect(body).toMatchObject({
        model,
        temperature: 0,
        stream: false,
        include_reasoning: false,
        reasoning_effort: 'low',
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'clasica_eligibility',
            strict: true,
            schema: request.schema,
          },
        },
      });
      expect(body).not.toHaveProperty('thinking');
      expect(body).not.toHaveProperty('chat_template_kwargs');
      expect(body).not.toHaveProperty('reasoning_format');
      expect(body).not.toHaveProperty('service_tier');
    }
  });

  it('Groq Qwen 3.8 usa JSON Schema best-effort y reasoning_effort=none', async () => {
    const body = await captureBody('groq', 'qwen/qwen3.8-27b');
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: {
        name: 'clasica_eligibility',
        strict: false,
        schema: request.schema,
      },
    });
    expect(body.reasoning_effort).toBe('none');
    expect(body).not.toHaveProperty('include_reasoning');
    expect(body).not.toHaveProperty('reasoning_format');
    expect(body).not.toHaveProperty('thinking');
  });

  it('un modelo Groq sin Structured Outputs documentado no recibe json_schema ni include_reasoning', async () => {
    const body = await captureBody('groq', 'llama-3.1-8b-instant');
    expect(body).toMatchObject({
      model: 'llama-3.1-8b-instant',
      response_format: { type: 'json_object' },
    });
    expect(body).not.toHaveProperty('include_reasoning');
    expect(body.response_format).not.toMatchObject({ type: 'json_schema' });
  });

  it('Vercel Ling Free no envía response_format y apaga reasoning', async () => {
    const body = await captureBody('vercel', 'inclusionai/ling-3.0-flash-vl-free');
    expect(body).toMatchObject({
      model: 'inclusionai/ling-3.0-flash-vl-free',
      temperature: 0,
      max_tokens: 100,
      reasoning: { effort: 'none' },
    });
    expect(body).not.toHaveProperty('response_format');
    expect(body).not.toHaveProperty('include_reasoning');
    expect(body).not.toHaveProperty('provider');
  });

  it('Kilo Dots3 Free usa json_schema, apaga reasoning y sube el suelo de max_tokens', async () => {
    const body = await captureBody('kilo', 'dots-studio/dots-3-note-preview:free');
    expect(body).toMatchObject({
      model: 'dots-studio/dots-3-note-preview:free',
      max_tokens: 2_048,
      reasoning: { effort: 'none' },
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'clasica_eligibility',
          strict: false,
          schema: request.schema,
        },
      },
    });
    expect(body).not.toHaveProperty('provider');
    expect(body).not.toHaveProperty('include_reasoning');
    expect(body.max_tokens).toBeGreaterThan(request.generation.maxOutputTokens);
    expect(body.max_tokens).not.toBe(AI_MAX_OUTPUT_TOKENS_BY_PURPOSE.eligibility);
  });

  it('OpenRouter Gemma Free usa json_object y require_parameters, sin json_schema', async () => {
    for (const model of ['google/gemma-4-26b-a4b-it:free', 'google/gemma-4-31b-it:free'] as const) {
      const body = await captureBody('openrouter', model);
      expect(body).toMatchObject({
        model,
        max_tokens: 100,
        provider: { require_parameters: true, max_price: { prompt: 0, completion: 0, request: 0 } },
        reasoning: { effort: 'none' },
        response_format: { type: 'json_object' },
      });
      expect(body.response_format).not.toMatchObject({ type: 'json_schema' });
      expect(body.response_format).not.toHaveProperty('json_schema');
    }
  });

  it('OpenRouter GPT-OSS Free (quarantined) conserva json_schema y require_parameters', async () => {
    const body = await captureBody('openrouter', 'openai/gpt-oss-20b:free');
    expect(body).toMatchObject({
      model: 'openai/gpt-oss-20b:free',
      max_tokens: 100,
      provider: { require_parameters: true, max_price: { prompt: 0, completion: 0, request: 0 } },
      reasoning: { effort: 'none' },
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'clasica_eligibility',
          strict: false,
          schema: request.schema,
        },
      },
    });
    expect(body).not.toHaveProperty('models');
    expect(body).not.toHaveProperty('route');
    expect(body.provider).not.toMatchObject({ allow_fallbacks: true });
  });

  it('reutiliza el schema editorial existente en el payload Groq GPT-OSS', () => {
    const editorial = buildAiRequest({
      title: 'Concierto de Bach', performers: [], composers: [], works: [],
    }, 'eligibility');
    const body = buildOpenAiCompatibleRequestBody('openai/gpt-oss-20b', editorial, {
      provider: 'groq', baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
    });
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: {
        name: 'clasica_eligibility',
        strict: true,
        schema: AI_ELIGIBILITY_JSON_SCHEMA,
      },
    });
    expect((body.response_format as { json_schema: { schema: unknown } }).json_schema.schema)
      .toBe(editorial.schema);
    expect(body.max_tokens).toBe(editorial.generation.maxOutputTokens);
    expect(body.max_tokens).toBe(AI_MAX_OUTPUT_TOKENS_BY_PURPOSE.eligibility);
    expect(body.reasoning_effort).toBe('low');
    expect(body.include_reasoning).toBe(false);
  });

  it('envía el schema específico del purpose en Groq GPT-OSS y Mistral Ministral', () => {
    const observed = { title: 'Concierto de Bach', performers: [], composers: [], works: [] };
    const cases = [
      ['eligibility', AI_ELIGIBILITY_JSON_SCHEMA, 'clasica_eligibility'],
      ['taxonomy', AI_TAXONOMY_JSON_SCHEMA, 'clasica_taxonomy'],
      ['access-classification', AI_ACCESS_JSON_SCHEMA, 'clasica_access_classification'],
      ['composer-extraction', AI_COMPOSER_EXTRACTION_JSON_SCHEMA, 'clasica_composer_extraction'],
    ] as const;
    for (const [purpose, schema, name] of cases) {
      const editorial = buildAiRequest(observed, purpose);
      const groq = buildOpenAiCompatibleRequestBody('openai/gpt-oss-120b', editorial, {
        provider: 'groq', baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
      });
      const mistral = buildOpenAiCompatibleRequestBody('ministral-14b-2512', editorial, {
        provider: 'mistral', baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
      });
      for (const body of [groq, mistral]) {
        expect(body.response_format).toEqual({
          type: 'json_schema',
          json_schema: { name, strict: true, schema },
        });
        expect((body.response_format as { json_schema: { schema: unknown } }).json_schema.schema)
          .toBe(editorial.schema);
      }
    }
  });

  it('propaga maxOutputTokens al parámetro oficial de cada provider', async () => {
    const maxTokenRoutes = [
      ['groq', GROQ_DEFAULT_MODELS[0]!],
      ['mistral', MISTRAL_DEFAULT_MODELS[0]!],
      ['zai', ZAI_ZERO_COST_MODELS[0]!],
    ] as const;
    for (const [provider, model] of maxTokenRoutes) {
      const body = await captureBody(provider, model);
      expect(body.max_tokens).toBe(request.generation.maxOutputTokens);
      expect(body.max_tokens).toBe(100);
      expect(body).not.toHaveProperty('max_completion_tokens');
    }
    for (const model of ['@cf/zai-org/glm-4.7-flash', '@cf/google/gemma-4-26b-a4b-it'] as const) {
      const body = await captureBody('cloudflare', model);
      expect(body.max_completion_tokens).toBe(request.generation.maxOutputTokens);
      expect(body.max_completion_tokens).toBe(100);
      expect(body).not.toHaveProperty('max_tokens');
    }
    const cloudflareGptOss = await captureBody('cloudflare', '@cf/openai/gpt-oss-20b');
    expect(cloudflareGptOss.max_tokens).toBe(100);
    expect(cloudflareGptOss).not.toHaveProperty('max_completion_tokens');
    const eligibility = buildAiRequest({ title: 'Bach', performers: [], composers: [], works: [] }, 'eligibility');
    expect(eligibility.generation.maxOutputTokens).toBe(AI_MAX_OUTPUT_TOKENS_BY_PURPOSE.eligibility);
    expect(eligibility.generation.maxOutputTokens).not.toBe(600);
  });

  it('el factory expone la misma identidad de caché que el payload por route', () => {
    const routes = createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true',
      GROQ_API_KEY: 'groq-key', GROQ_FREE_TIER_CONFIRMED: 'true',
      MISTRAL_API_KEY: 'mistral-key', MISTRAL_FREE_MODE_CONFIRMED: 'true',
      ZAI_API_KEY: 'zai-key',
      CLOUDFLARE_API_TOKEN: 'cloudflare-token', CLOUDFLARE_ACCOUNT_ID: 'account-id',
      CLOUDFLARE_WORKERS_FREE_CONFIRMED: 'true',
      KILO_API_KEY: 'kilo-key', KILO_FREE_TIER_CONFIRMED: 'true',
      OPENROUTER_API_KEY: 'openrouter-key', OPENROUTER_FREE_TIER_CONFIRMED: 'true',
    });
    expect(identityByRoute(routes, 'groq:openai/gpt-oss-120b')).toMatchObject({
      responseFormat: 'json-schema',
      jsonSchemaStrict: true,
      tokenParameter: 'max_tokens',
      extraBody: { include_reasoning: false, reasoning_effort: 'low' },
      promptOutputContract: false,
    });
    expect(identityByRoute(routes, 'groq:openai/gpt-oss-20b')).toMatchObject({
      responseFormat: 'json-schema',
      jsonSchemaStrict: true,
      extraBody: { include_reasoning: false, reasoning_effort: 'low' },
    });
    expect(identityByRoute(routes, 'groq:qwen/qwen3.8-27b')).toMatchObject({
      responseFormat: 'json-schema',
      jsonSchemaStrict: false,
      extraBody: { reasoning_effort: 'none' },
    });
    for (const model of ['ministral-14b-2512', 'ministral-8b-2512', 'ministral-3b-2512'] as const) {
      expect(identityByRoute(routes, `mistral:${model}`)).toMatchObject({
        responseFormat: 'json-schema',
        jsonSchemaStrict: true,
        extraBody: { service_tier: 'standard_only' },
      });
    }
    expect(identityByRoute(routes, 'zai:glm-4.7-flash')).toMatchObject({
      responseFormat: 'json-object',
      extraBody: { thinking: { type: 'disabled' } },
      promptOutputContract: true,
    });
    expect(identityByRoute(routes, 'zai:glm-4.6v-flash')).toMatchObject({
      responseFormat: 'json-object',
      extraBody: { thinking: { type: 'disabled' } },
      promptOutputContract: true,
    });
    expect(identityByRoute(routes, 'cloudflare:@cf/zai-org/glm-4.7-flash')).toMatchObject({
      responseFormat: 'none',
      tokenParameter: 'max_completion_tokens',
      promptOutputContract: true,
      extraBody: {
        reasoning_effort: null,
        chat_template_kwargs: { enable_thinking: false },
      },
    });
    expect(identityByRoute(routes, 'cloudflare:@cf/openai/gpt-oss-20b')).toMatchObject({
      responseFormat: 'none',
      tokenParameter: 'max_tokens',
      extraBody: {},
      promptOutputContract: true,
    });
    for (const model of ['google/gemma-4-26b-a4b-it:free', 'google/gemma-4-31b-it:free'] as const) {
      expect(identityByRoute(routes, `openrouter:${model}`)).toMatchObject({
        responseFormat: 'json-object',
        jsonSchemaStrict: false,
        tokenParameter: 'max_tokens',
        extraBody: { provider: { require_parameters: true, max_price: { prompt: 0, completion: 0, request: 0 } }, reasoning: { effort: 'none' } },
        promptOutputContract: true,
      });
    }
  });
});

describe('schema-in-prompt para routes sin json_schema', () => {
  const observed = { title: 'Concierto de Bach', performers: [], composers: [], works: [] };

  it('json-schema no duplica el contrato en el prompt', () => {
    const editorial = buildAiRequest(observed, 'eligibility');
    for (const [model, provider] of [
      ['openai/gpt-oss-20b', 'groq'],
      ['openai/gpt-oss-120b', 'groq'],
      ['qwen/qwen3.8-27b', 'groq'],
      ['ministral-14b-2512', 'mistral'],
      ['ministral-3b-2512', 'mistral'],
      ['openai/gpt-oss-20b:free', 'openrouter'],
    ] as const) {
      const body = buildOpenAiCompatibleRequestBody(model, editorial, {
        provider, baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
      });
      const messages = body.messages as Array<{ role: string; content: string }>;
      expect(messages[0]?.content).toBe(editorial.system);
      expect(messages[1]?.content).toBe(editorial.user);
      expect(messages[0]?.content).not.toContain(OUTPUT_CONTRACT_INSTRUCTION);
      expect(messages[1]?.content).not.toContain(OUTPUT_CONTRACT_INSTRUCTION);
      expect(body.response_format).toMatchObject({ type: 'json_schema' });
    }
  });

  it('json-object recibe un contrato compacto derivado de request.schema', () => {
    const editorial = buildAiRequest(observed, 'eligibility');
    const routes = [
      ['glm-4.7-flash', 'zai'],
      ['llama-3.1-8b-instant', 'groq'],
      ['mistral-small-latest', 'mistral'],
      ['google/gemma-4-26b-a4b-it:free', 'openrouter'],
    ] as const;
    for (const [model, provider] of routes) {
      const body = buildOpenAiCompatibleRequestBody(model, editorial, {
        provider, baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
      });
      const messages = body.messages as Array<{ role: string; content: string }>;
      expect(body.response_format).toEqual({ type: 'json_object' });
      expect(body.response_format).not.toMatchObject({ type: 'json_schema' });
      expect(messages[0]?.content).toBe(systemWithOutputContract(
        editorial.system, editorial.schema, 'json-object',
      ));
      expect(messages[0]?.content.startsWith(editorial.system)).toBe(true);
      expect(messages[0]?.content).toContain(OUTPUT_CONTRACT_INSTRUCTION);
      expect(messages[0]?.content).toContain(compactJsonSchemaContract(editorial.schema));
      expect(messages[0]?.content).toContain('"include"|"exclude"|"uncertain"');
      expect(messages[1]?.content).toBe(editorial.user);
      if (provider === 'openrouter') {
        expect(body.provider).toEqual({ require_parameters: true, max_price: { prompt: 0, completion: 0, request: 0 } });
      }
    }
  });

  it('none también recibe el contrato compacto y no envía response_format', () => {
    const editorial = buildAiRequest(observed, 'eligibility');
    for (const [model, provider] of [
      ['@cf/zai-org/glm-4.7-flash', 'cloudflare'],
      ['@cf/openai/gpt-oss-20b', 'cloudflare'],
      ['poolside/laguna-xs-2.1:free', 'kilo'],
      ['poolside/laguna-xs-2.1:free', 'openrouter'],
      ['inclusionai/ling-3.0-flash-vl:free', 'openrouter'],
    ] as const) {
      const body = buildOpenAiCompatibleRequestBody(model, editorial, {
        provider, baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
      });
      const messages = body.messages as Array<{ role: string; content: string }>;
      expect(body).not.toHaveProperty('response_format');
      expect(messages[0]?.content).toContain(OUTPUT_CONTRACT_INSTRUCTION);
      expect(messages[0]?.content).toContain('"include"|"exclude"|"uncertain"');
      expect(messages[1]?.content).toBe(editorial.user);
    }
  });

  it('el contrato genérico cubre eligibility, composer, access y taxonomy', () => {
    const cases = [
      ['eligibility', '"include"|"exclude"|"uncertain"'],
      ['composer-extraction', 'name:string'],
      ['access-classification', '"free"|"paid"|"unknown"'],
      ['taxonomy', '"early"|"renaissance"|"baroque"'],
    ] as const;
    for (const [purpose, expected] of cases) {
      const editorial = buildAiRequest(observed, purpose);
      const zai = buildOpenAiCompatibleRequestBody('glm-4.5-flash', editorial, {
        provider: 'zai', baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
      });
      const cloudflare = buildOpenAiCompatibleRequestBody('@cf/google/gemma-4-26b-a4b-it', editorial, {
        provider: 'cloudflare', baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
      });
      for (const body of [zai, cloudflare]) {
        const system = (body.messages as Array<{ content: string }>)[0]?.content ?? '';
        expect(system).toContain(OUTPUT_CONTRACT_INSTRUCTION);
        expect(system).toContain(compactJsonSchemaContract(editorial.schema));
        expect(system).toContain(expected);
      }
    }
  });

  it('deriva enums del schema editorial y no mantiene una copia manual', () => {
    const helperPath = path.join(import.meta.dirname, '../src/ingestion/classification/ai-output-contract.ts');
    const helperSource = readFileSync(helperPath, 'utf8');
    expect(helperSource).not.toMatch(/include.*exclude.*uncertain/);
    expect(helperSource).not.toContain('symphonic');
    expect(helperSource).not.toContain('AI_ELIGIBILITY_JSON_SCHEMA');

    const mutated = structuredClone(AI_ELIGIBILITY_JSON_SCHEMA) as {
      properties: { eligibility: { enum: string[] } };
    };
    mutated.properties.eligibility.enum = ['alpha', 'beta'];
    const compact = compactJsonSchemaContract(mutated);
    expect(compact).toContain('"alpha"|"beta"');
    expect(compact).not.toContain('"include"');
    expect(compactJsonSchemaContract(AI_ELIGIBILITY_JSON_SCHEMA)).toContain('"include"|"exclude"|"uncertain"');
    expect(compactJsonSchemaContract(AI_ACCESS_JSON_SCHEMA)).toContain('"free"|"paid"|"unknown"');
    expect(compactJsonSchemaContract(AI_COMPOSER_EXTRACTION_JSON_SCHEMA)).toContain('candidates:');
    expect(compactJsonSchemaContract(AI_TAXONOMY_JSON_SCHEMA)).toContain('"baroque"');
  });
});

describe('perfiles HTTP declarativos', () => {
  it('distingue JSON mode y thinking por modelo sin heredar parámetros ajenos', () => {
    expect(openaiCompatibleModelProfile('groq', 'openai/gpt-oss-120b')).toEqual({
      responseFormat: 'json-schema',
      jsonSchemaStrict: true,
      tokenParameter: 'max_tokens',
      extraBody: { include_reasoning: false, reasoning_effort: 'low' },
    });
    expect(openaiCompatibleModelProfile('groq', 'openai/gpt-oss-20b')).toEqual({
      responseFormat: 'json-schema',
      jsonSchemaStrict: true,
      tokenParameter: 'max_tokens',
      extraBody: { include_reasoning: false, reasoning_effort: 'low' },
    });
    expect(openaiCompatibleModelProfile('groq', 'qwen/qwen3.8-27b')).toEqual({
      responseFormat: 'json-schema',
      jsonSchemaStrict: false,
      tokenParameter: 'max_tokens',
      extraBody: { reasoning_effort: 'none' },
    });
    expect(openaiCompatibleModelProfile('groq', 'llama-3.1-8b-instant')).toEqual({
      responseFormat: 'json-object',
      jsonSchemaStrict: false,
      tokenParameter: 'max_tokens',
      extraBody: {},
    });
    expect(openaiCompatibleModelProfile('mistral', 'ministral-14b-2512')).toEqual({
      responseFormat: 'json-schema',
      jsonSchemaStrict: true,
      tokenParameter: 'max_tokens',
      extraBody: { service_tier: 'standard_only' },
    });
    expect(openaiCompatibleModelProfile('mistral', 'ministral-8b-2512')).toEqual({
      responseFormat: 'json-schema',
      jsonSchemaStrict: true,
      tokenParameter: 'max_tokens',
      extraBody: { service_tier: 'standard_only' },
    });
    expect(openaiCompatibleModelProfile('mistral', 'mistral-small-latest').responseFormat).toBe('json-object');
    expect(openaiCompatibleModelProfile('zai', 'glm-4.7-flash')).toEqual({
      responseFormat: 'json-object',
      jsonSchemaStrict: false,
      tokenParameter: 'max_tokens',
      extraBody: { thinking: { type: 'disabled' } },
    });
    expect(openaiCompatibleModelProfile('zai', 'glm-4.5-flash').extraBody).toEqual({
      thinking: { type: 'disabled' },
    });
    expect(openaiCompatibleModelProfile('cloudflare', '@cf/zai-org/glm-4.7-flash')).toEqual({
      responseFormat: 'none',
      jsonSchemaStrict: false,
      tokenParameter: 'max_completion_tokens',
      extraBody: { reasoning_effort: null, chat_template_kwargs: { enable_thinking: false } },
    });
    expect(openaiCompatibleModelProfile('cloudflare', '@cf/meta/llama-3.1-8b-instruct')).toEqual({
      responseFormat: 'none',
      jsonSchemaStrict: false,
      tokenParameter: 'max_completion_tokens',
      extraBody: {},
    });
    expect(openaiCompatibleModelProfile('vercel', 'inclusionai/ling-3.0-flash-vl-free')).toEqual({
      responseFormat: 'none',
      jsonSchemaStrict: false,
      tokenParameter: 'max_tokens',
      extraBody: { reasoning: { effort: 'none' } },
    });
    expect(openaiCompatibleModelProfile('kilo', 'dots-studio/dots-3-note-preview:free')).toEqual({
      responseFormat: 'json-schema',
      jsonSchemaStrict: false,
      tokenParameter: 'max_tokens',
      extraBody: { reasoning: { effort: 'none' } },
      minMaxOutputTokens: 2_048,
    });
    expect(openaiCompatibleModelProfile('kilo', 'nex-agi/nex-n2.5-mini:free')).toEqual({
      responseFormat: 'json-schema',
      jsonSchemaStrict: false,
      tokenParameter: 'max_tokens',
      extraBody: { reasoning: { effort: 'none' } },
    });
    expect(openaiCompatibleModelProfile('kilo', 'nex-agi/nex-n2.5-pro:free')).toEqual({
      responseFormat: 'json-schema',
      jsonSchemaStrict: false,
      tokenParameter: 'max_tokens',
      extraBody: { reasoning: { effort: 'none' } },
    });
    expect(openaiCompatibleModelProfile('kilo', 'poolside/laguna-xs-2.1:free')).toEqual({
      responseFormat: 'none',
      jsonSchemaStrict: false,
      tokenParameter: 'max_tokens',
      extraBody: { reasoning: { effort: 'none' } },
    });
    expect(openaiCompatibleModelProfile('openrouter', 'inclusionai/ling-3.0-flash-vl:free')).toEqual({
      responseFormat: 'none',
      jsonSchemaStrict: false,
      tokenParameter: 'max_tokens',
      extraBody: { provider: { require_parameters: true, max_price: { prompt: 0, completion: 0, request: 0 } }, reasoning: { effort: 'none' } },
    });
    expect(openaiCompatibleModelProfile('openrouter', 'openai/gpt-oss-20b:free')).toEqual({
      responseFormat: 'json-schema',
      jsonSchemaStrict: false,
      tokenParameter: 'max_tokens',
      extraBody: { provider: { require_parameters: true, max_price: { prompt: 0, completion: 0, request: 0 } }, reasoning: { effort: 'none' } },
    });
    expect(openaiCompatibleModelProfile('openrouter', 'google/gemma-4-26b-a4b-it:free')).toEqual({
      responseFormat: 'json-object',
      jsonSchemaStrict: false,
      tokenParameter: 'max_tokens',
      extraBody: { provider: { require_parameters: true, max_price: { prompt: 0, completion: 0, request: 0 } }, reasoning: { effort: 'none' } },
    });
  });

  it('el suelo de max_tokens es por modelo y no cambia el presupuesto global', () => {
    expect(AI_MAX_OUTPUT_TOKENS_BY_PURPOSE.eligibility).toBe(768);
    const dots = openaiCompatibleModelProfile('kilo', 'dots-studio/dots-3-note-preview:free');
    expect(effectiveMaxOutputTokens(192, dots)).toBe(2_048);
    expect(effectiveMaxOutputTokens(4_096, dots)).toBe(4_096);
    expect(effectiveMaxOutputTokens(768, openaiCompatibleModelProfile('kilo', 'nex-agi/nex-n2.5-mini:free'))).toBe(768);
    expect(effectiveMaxOutputTokens(768, openaiCompatibleModelProfile('groq', 'openai/gpt-oss-20b'))).toBe(768);
  });

  it('clasifica errores transitorios frente a fallos deterministas de integración', () => {
    expect(isTransientDirectFailure(new AiTransportError('timeout', { kind: 'timeout' }))).toBe(true);
    expect(isTransientDirectFailure(new AiTransportError('429', { kind: 'rate-limit', status: 429 }))).toBe(true);
    expect(isTransientDirectFailure(new AiTransportError('busy', {
      kind: 'rate-limit', status: 429, pressure: 'capacity',
    }))).toBe(true);
    expect(isTransientDirectFailure(new AiTransportError('5xx', {
      kind: 'transport', status: 503, retryable: true,
    }))).toBe(true);
    expect(isTransientDirectFailure(new AiTransportError('auth', { kind: 'auth', status: 401 }))).toBe(false);
    expect(isTransientDirectFailure(new AiTransportError('404', { kind: 'unavailable', status: 404 }))).toBe(false);
    expect(isTransientDirectFailure(new AiTransportError('400', { kind: 'bad-request', status: 400 }))).toBe(false);
    expect(isTransientDirectFailure(new AiTransportError('daily', {
      kind: 'rate-limit', status: 429, quotaExhausted: true, pressure: 'daily',
    }))).toBe(false);
    expect([...KILO_QUARANTINED_MODELS]).toEqual([]);
    expect([...OPENROUTER_QUARANTINED_MODELS]).toEqual([
      'openai/gpt-oss-20b:free',
      'inclusionai/ling-3.0-flash-vl:free',
    ]);
  });

  it('reconoce rate-limit de Mistral/Z.AI sin tratar 400/401 como cuota', () => {
    expect(openaiCompatibleRateLimitSignal('mistral', 429, '{"code":"1300"}')).toBe(true);
    expect(openaiCompatibleRateLimitSignal('zai', 503, '{"error":{"code":"1305"}}')).toBe(true);
    expect(openaiCompatibleRateLimitSignal('zai', 429, '{"error":{"code":"1302"}}')).toBe(true);
    expect(openaiCompatibleBusinessPressure('zai', '{"error":{"code":"1302","message":"High concurrency usage of this API"}}')).toBe('concurrency');
    expect(openaiCompatibleBusinessPressure('zai', '{"error":{"code":"1303","message":"Rate limit reached"}}')).toBe('request-frequency');
    expect(openaiCompatibleBusinessPressure('zai', '{"error":{"code":"1304","message":"Daily limit reached"}}')).toBe('daily');
    expect(openaiCompatibleBusinessPressure(
      'zai',
      '{"error":{"code":"1305","message":"The service may be temporarily overloaded, please try again later"}}',
    )).toBe('capacity');
    expect(openaiCompatibleBusinessPressure('zai', '{"error":{"code":"1305","message":"Rate limit reached"}}')).toBe('capacity');
    expect(openaiCompatibleBusinessPressure('zai', '{"error":{"code":"1305"}}')).toBe('capacity');
    expect(openaiCompatibleErrorCode('{"object":"error","type":"rate_limited","code":"1300"}')).toBe('1300');
    expect(openaiCompatibleBusinessPressure('mistral', '{"code":"1300"}')).toBeUndefined();
    expect(openaiCompatibleRateLimitSignal('groq', 400, 'invalid')).toBe(false);
    expect(openaiCompatibleRateLimitSignal('mistral', 401, 'rate_limited')).toBe(false);
  });
});

describe('OpenAiCompatibleTransport', () => {
  it('envía auth y JSON mode, y parsea JSON/tokens/rate-limit headers', async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('authorization')).toBe('Bearer provider-secret');
      const body = JSON.parse(String(init?.body));
      expect(body).toMatchObject({ model: 'model', response_format: { type: 'json_object' } });
      return new Response(JSON.stringify({
        choices: [{ message: { content: '{"eligibility":"include"}' }, finish_reason: 'stop' }],
        usage: {
          prompt_tokens: 12,
          completion_tokens: 4,
          completion_tokens_details: { reasoning_tokens: 2 },
        },
      }), {
        status: 200,
        headers: { 'x-ratelimit-remaining-requests': '0', 'x-ratelimit-reset-requests': '2m1.5s' },
      });
    });
    const transport = compatible(fetchMock);
    await expect(transport.request({ model: 'model', request, signal, timeoutMs: 1_000 })).resolves.toMatchObject({
      value: { eligibility: 'include' },
      tokens: { input: 12, output: 4, thought: 2 },
      rateLimit: { remainingRequests: 0, resetAfterMs: 121_500 },
    });
  });

  it('también lee reasoning_tokens en usage de primer nivel', async () => {
    const transport = compatible(async () => response({
      choices: [{ message: { content: '{"eligibility":"include"}' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 8, completion_tokens: 6, reasoning_tokens: 3 },
    }));
    await expect(transport.request({ model: 'model', request, signal, timeoutMs: 1_000 })).resolves.toMatchObject({
      tokens: { input: 8, output: 6, thought: 3 },
    });
  });

  it('no inventa headers de rate limit cuando el provider no los envía', async () => {
    const transport = compatible(async () => response({
      choices: [{ message: { content: '{"eligibility":"include"}' }, finish_reason: 'stop' }],
    }));
    const result = await transport.request({ model: 'model', request, signal, timeoutMs: 1_000 });
    expect(result.rateLimit).toBeUndefined();
  });

  it('conserva json_validate_failed como bad-request con código y sin filtrar el secret', async () => {
    const body = JSON.stringify({
      error: {
        message: 'Failed to validate JSON provider-secret',
        type: 'invalid_request_error',
        code: 'json_validate_failed',
      },
    });
    const transport = compatible(async () => new Response(body, { status: 400 }));
    await expect(transport.request({
      model: 'openai/gpt-oss-20b', request, signal, timeoutMs: 1_000,
    })).rejects.toMatchObject({
      kind: 'bad-request',
      status: 400,
      code: 'json_validate_failed',
      retryable: true,
      provider: 'groq',
      model: 'openai/gpt-oss-20b',
    });
    try {
      await compatible(async () => new Response(body, { status: 400 }))
        .request({ model: 'openai/gpt-oss-20b', request, signal, timeoutMs: 1_000 });
    } catch (error) {
      expect(error).toBeInstanceOf(AiTransportError);
      expect((error as Error).message).toContain('json_validate_failed');
      expect((error as Error).message).toContain('HTTP 400');
      expect((error as Error).message).toContain('Failed to validate JSON');
      expect((error as Error).message).not.toContain('provider-secret');
    }
  });

  it('distingue 404 de modelo, 401/403 auth, 429 transitorio y cuota diaria explícita', async () => {
    const missing = compatible(async () => new Response('{"error":{"message":"model not found"}}', { status: 404 }));
    await expect(missing.request({ model: 'openai/gpt-oss-20b', request, signal, timeoutMs: 1_000 }))
      .rejects.toMatchObject({ kind: 'unavailable', status: 404, retryable: false });

    const transient = compatible(async () => new Response(
      '{"error":{"message":"Rate limit reached for model","type":"tokens"}}',
      { status: 429, headers: { 'retry-after': '2' } },
    ));
    await expect(transient.request({ model: 'openai/gpt-oss-20b', request, signal, timeoutMs: 1_000 }))
      .rejects.toMatchObject({ kind: 'rate-limit', status: 429, quotaExhausted: false, retryAfterMs: 2_000 });

    const quota = new OpenAiCompatibleTransport({
      provider: 'cloudflare', baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
      fetch: async () => new Response('{"errors":[{"code":3036}]}', { status: 429 }),
      quotaExhausted: (_status, body) => cloudflareDailyAllocationExhausted(body),
    });
    await expect(quota.request({ model: 'free', request, signal, timeoutMs: 1_000 }))
      .rejects.toMatchObject({ kind: 'rate-limit', status: 429, quotaExhausted: true });

    expect(failureKindForTransport('bad-request')).toBe('bad-request');
    expect(failureKindForTransport('unavailable')).toBe('unavailable');
    expect(failureKindForTransport('auth')).toBe('auth');
    expect(failureKindForTransport('timeout')).toBe('timeout');
    expect(failureKindForTransport('rate-limit')).toBe('rate-limit');
    expect(failureKindForTransport('rate-limit', 'concurrency')).toBe('concurrency-pressure');
    expect(failureKindForTransport('transport')).toBe('transport-error');
  });

  it('normaliza JSON inválido, 429/Retry-After, 401/403 y nunca filtra el secret', async () => {
    const invalid = compatible(async () => response({ choices: [{ message: { content: 'not-json' } }] }));
    await expect(invalid.request({ model: 'model', request, signal, timeoutMs: 1_000 })).rejects.toThrow(/JSON inválido/);

    const limited = compatible(async () => new Response('rate', { status: 429, headers: { 'retry-after': '3' } }));
    await expect(limited.request({ model: 'model', request, signal, timeoutMs: 1_000 })).rejects.toMatchObject({
      kind: 'rate-limit', status: 429, retryAfterMs: 3_000,
    });

    for (const status of [401, 403]) {
      const auth = compatible(async () => new Response(`bad provider-secret`, { status }));
      try { await auth.request({ model: 'model', request, signal, timeoutMs: 1_000 }); }
      catch (error) {
        expect(error).toBeInstanceOf(AiTransportError);
        expect((error as Error).message).not.toContain('provider-secret');
        expect(error).toMatchObject({ kind: 'auth', status });
      }
    }

    const payment = compatible(async () => new Response('insufficient credits provider-secret', { status: 402 }));
    await expect(payment.request({ model: 'model', request, signal, timeoutMs: 1_000 }))
      .rejects.toMatchObject({ kind: 'unavailable', status: 402, retryable: false });
  });

  it('interpreta 429/503 de Mistral y Z.AI, headers X-RateLimit y envuelve Cloudflare', async () => {
    const mistral = new OpenAiCompatibleTransport({
      provider: 'mistral', baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
      fetch: async () => new Response(
        '{"object":"error","message":"Rate limit exceeded","type":"rate_limited","code":"1300"}',
        { status: 429, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '3' } },
      ),
    });
    await expect(mistral.request({ model: 'ministral-14b-2512', request, signal, timeoutMs: 1_000 }))
      .rejects.toMatchObject({
        kind: 'rate-limit', status: 429, retryAfterMs: 3_000, quotaExhausted: false, pressure: 'request-frequency',
      });

    const zaiOverload = new OpenAiCompatibleTransport({
      provider: 'zai', baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
      fetch: async () => new Response(
        '{"error":{"code":"1305","message":"The service may be temporarily overloaded, please try again later"}}',
        { status: 503 },
      ),
    });
    await expect(zaiOverload.request({ model: 'glm-4.7-flash', request, signal, timeoutMs: 1_000 }))
      .rejects.toMatchObject({ kind: 'rate-limit', status: 503, pressure: 'capacity', quotaExhausted: false, code: '1305' });

    const zaiOverload429 = new OpenAiCompatibleTransport({
      provider: 'zai', baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
      fetch: async () => new Response(
        '{"error":{"code":"1305","message":"The service may be temporarily overloaded, please try again later"}}',
        { status: 429 },
      ),
    });
    await expect(zaiOverload429.request({ model: 'glm-4.5-flash', request, signal, timeoutMs: 1_000 }))
      .rejects.toMatchObject({ kind: 'rate-limit', status: 429, pressure: 'capacity', quotaExhausted: false, code: '1305' });

    const zaiRate = new OpenAiCompatibleTransport({
      provider: 'zai', baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
      fetch: async () => new Response(
        '{"error":{"code":"1302","message":"High concurrency usage of this API, please reduce concurrency or contact customer service to increase limits"}}',
        { status: 429 },
      ),
    });
    await expect(zaiRate.request({ model: 'glm-4.5-flash', request, signal, timeoutMs: 1_000 }))
      .rejects.toMatchObject({
        kind: 'rate-limit', status: 429, quotaExhausted: false, pressure: 'concurrency',
      });

    const wrapped = new OpenAiCompatibleTransport({
      provider: 'cloudflare', baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
      fetch: async () => response({
        result: { choices: [{ message: { content: '{"eligibility":"include"}' }, finish_reason: 'stop' }] },
      }),
    });
    await expect(wrapped.request({
      model: '@cf/google/gemma-4-26b-a4b-it', request, signal, timeoutMs: 1_000,
    })).resolves.toMatchObject({ value: { eligibility: 'include' } });

    const groqOk = compatible(async () => new Response(
      JSON.stringify({ choices: [{ message: { content: '{"eligibility":"include"}' }, finish_reason: 'stop' }] }),
      { headers: { 'x-ratelimit-remaining-requests': '4', 'x-ratelimit-reset-requests': '1s' } },
    ));
    await expect(groqOk.request({ model: 'openai/gpt-oss-120b', request, signal, timeoutMs: 1_000 }))
      .resolves.toMatchObject({ value: { eligibility: 'include' }, rateLimit: { remainingRequests: 4, resetAfterMs: 1_000 } });
  });

  it('reconoce exactamente la asignación gratuita diaria de Cloudflare', () => {
    expect(cloudflareDailyAllocationExhausted('{"errors":[{"code":3036}]}')).toBe(true);
    expect(cloudflareDailyAllocationExhausted('used up your daily free allocation of 10,000 neurons')).toBe(true);
    expect(cloudflareDailyAllocationExhausted('{"errors":[{"code":3040}]}')).toBe(false);
    expect(durationHeaderMs('Wed, 10 Sep 2026 12:00:03 GMT', Date.parse('2026-09-10T12:00:00Z'))).toBe(3_000);
    expect(durationHeaderMs('3', 0)).toBe(3_000);
    expect(durationHeaderMs('1750000003', 1_750_000_000_000)).toBe(3_000);
  });

  it('un 429 de Mistral sin headers extra es rate-limit indeterminado, no cuota', async () => {
    const mistral = new OpenAiCompatibleTransport({
      provider: 'mistral', baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
      fetch: async () => new Response(
        '{"object":"error","message":"Rate limit exceeded","type":"rate_limited","code":"1300"}',
        { status: 429 },
      ),
    });
    await expect(mistral.request({ model: 'ministral-8b-2512', request, signal, timeoutMs: 1_000 }))
      .rejects.toMatchObject({
        kind: 'rate-limit', status: 429, quotaExhausted: false, pressure: 'indeterminate',
      });
  });

  it('conserva headers Mistral de request/TPM/monthly y Retry-After sin secrets', () => {
    const headers = new Headers({
      'x-ratelimit-limit-tokens-minute': '937500',
      'x-ratelimit-remaining-tokens-minute': '0',
      'x-ratelimit-limit-tokens-month': '1000000000',
      'x-ratelimit-remaining-tokens-month': '12',
      'x-ratelimit-limit-req-minute': '30',
      'x-ratelimit-remaining-req-minute': '0',
      'retry-after': '2',
      authorization: 'Bearer provider-secret',
      'set-cookie': 'session=secret-cookie',
    });
    const snapshot = rateLimitSnapshot(
      'mistral',
      '{"object":"error","type":"rate_limited","code":"1300"}',
      headers,
      Date.parse('2026-09-11T12:00:00Z'),
    );
    expect(snapshot).toMatchObject({
      remainingRequests: 0,
      remainingTokensMinute: 0,
      remainingTokensMonth: 12,
      limitTokensMinute: 937_500,
      limitRequests: 30,
      retryAfterMs: 2_000,
    });
    expect(snapshot.dimensions).toEqual(expect.arrayContaining(['request-frequency', 'tpm']));
    expect(JSON.stringify(snapshot)).not.toContain('provider-secret');
    expect(JSON.stringify(snapshot)).not.toContain('secret-cookie');

    const fiveMinute = rateLimitSnapshot('mistral', '{"code":"1300"}', new Headers({
      'x-ratelimit-remaining-tokens-5-minute': '0',
      'x-ratelimit-limit-tokens-5-minute': '8000',
      'x-ratelimit-reset-req-minute': '1',
    }), 0);
    expect(fiveMinute).toMatchObject({
      remainingTokensMinute: 0, limitTokensMinute: 8_000, resetAfterMs: 1_000, dimensions: ['tpm'],
    });

    const monthly = rateLimitSnapshot('mistral', '{"code":"1300"}', new Headers({
      'x-ratelimit-remaining-tokens-month': '0',
      'x-ratelimit-remaining-tokens-minute': '8000',
      'x-ratelimit-remaining-req-minute': '4',
    }), 0);
    expect(monthly.dimensions).toEqual(['monthly']);
  });

  it('Z.AI 1302 de la run #194 es concurrency-pressure y no cuota', async () => {
    const official = '{"error":{"code":"1302","message":"Rate limit reached for requests"}}';
    const production = '{"error":{"code":"1302","message":"High concurrency usage of this API, please reduce concurrency or contact customer service to increase limits"}}';
    for (const body of [official, production]) {
      const transport = new OpenAiCompatibleTransport({
        provider: 'zai', baseUrl: 'https://example.test/v1', apiKey: 'zai-secret-key',
        fetch: async () => new Response(body, { status: 429 }),
      });
      await expect(transport.request({ model: 'glm-4.7-flash', request, signal, timeoutMs: 1_000 }))
        .rejects.toMatchObject({ kind: 'rate-limit', pressure: 'concurrency', quotaExhausted: false, status: 429 });
    }
  });

  it('Z.AI 1303/1304/1305 y OTPM/request-id quedan en el snapshot sanitizado', async () => {
    const frequency = new OpenAiCompatibleTransport({
      provider: 'zai', baseUrl: 'https://example.test/v1', apiKey: 'zai-secret-key',
      fetch: async () => new Response(
        '{"error":{"code":"1303","message":"Rate limit reached for requests"}}',
        { status: 429, headers: { 'x-request-id': 'zai-req-1303' } },
      ),
    });
    await expect(frequency.request({ model: 'glm-4.7-flash', request, signal, timeoutMs: 1_000 }))
      .rejects.toMatchObject({
        kind: 'rate-limit', pressure: 'request-frequency', quotaExhausted: false, code: '1303', requestId: 'zai-req-1303',
      });

    const daily = new OpenAiCompatibleTransport({
      provider: 'zai', baseUrl: 'https://example.test/v1', apiKey: 'zai-secret-key',
      fetch: async () => new Response('{"error":{"code":"1304","message":"Daily limit reached"}}', { status: 429 }),
    });
    await expect(daily.request({ model: 'glm-4.7-flash', request, signal, timeoutMs: 1_000 }))
      .rejects.toMatchObject({ kind: 'rate-limit', pressure: 'daily', quotaExhausted: true, code: '1304' });

    const otpm = rateLimitSnapshot('groq', '{"error":{"message":"rate"}}', new Headers({
      'x-ratelimit-remaining-output-tokens': '0',
      'x-ratelimit-limit-output-tokens': '8000',
      'x-request-id': 'groq-req-1',
    }), 0);
    expect(otpm).toMatchObject({
      remainingOutputTokensMinute: 0, limitOutputTokensMinute: 8_000, requestId: 'groq-req-1', dimensions: ['otpm'],
    });
  });

  it('finish_reason=length es incomplete por tope de output', async () => {
    const transport = compatible(async () => response({
      choices: [{ message: { content: '{"eligibility":' }, finish_reason: 'length' }],
      usage: { prompt_tokens: 10, completion_tokens: 100 },
    }));
    await expect(transport.request({ model: 'model', request, signal, timeoutMs: 1_000 })).rejects.toMatchObject({
      kind: 'incomplete', finishReason: 'length', tokens: { output: 100, input: 10 },
    });
  });

  it('el pool conserva json_validate_failed de Groq y no filtra la key', async () => {
    let now = Date.parse('2026-09-11T12:00:00Z');
    const transport = new OpenAiCompatibleTransport({
      provider: 'groq',
      baseUrl: 'https://example.test/v1',
      apiKey: 'groq-secret-key',
      fetch: async () => new Response(JSON.stringify({
        error: {
          message: 'Failed to validate JSON',
          type: 'invalid_request_error',
          code: 'json_validate_failed',
        },
      }), { status: 400 }),
    });
    const classifier = new AiPoolClassifier({
      routes: [makeRoute({ provider: 'groq', model: 'openai/gpt-oss-20b', transport })],
      maxRetries: 2,
      random: () => 0,
      clock: { now: () => now, sleep: async (ms) => { now += ms; } },
    });
    const error = await classifier.classify({ title: 'Concierto', performers: [], composers: [], works: [] })
      .catch((thrown: Error) => thrown);
    expect(error).toMatchObject({
      kind: 'bad-request', status: 400, code: 'json_validate_failed', model: 'openai/gpt-oss-20b',
    });
    expect(error.message).toContain('json_validate_failed');
    expect(error.message).toContain('Failed to validate JSON');
    expect(error.message).not.toContain('groq-secret-key');
    expect(error.message).not.toMatch(/^IA: ninguna route tiene cuota/);
    expect(JSON.stringify(classifier.lastDiagnostics())).not.toContain('groq-secret-key');
  });

  it('un 402 deshabilita la route y deja que el pool pruebe otra route gratuita', async () => {
    const paid = new OpenAiCompatibleTransport({
      provider: 'openrouter', baseUrl: 'https://example.test/v1', apiKey: 'openrouter-secret',
      fetch: async () => new Response('{"error":{"message":"Payment required","code":402}}', { status: 402 }),
    });
    const free = new OpenAiCompatibleTransport({
      provider: 'openrouter', baseUrl: 'https://example.test/v1', apiKey: 'openrouter-secret',
      fetch: async () => response({
        choices: [{ message: { content: '{"eligibility":"include"}' }, finish_reason: 'stop' }],
      }),
    });
    const classifier = new AiPoolClassifier({
      routes: [
        makeRoute({ provider: 'openrouter', model: 'openai/gpt-oss-20b:free', transport: paid }),
        makeRoute({ provider: 'openrouter', model: 'google/gemma-4-26b-a4b-it:free', transport: free }),
      ],
      maxRetries: 1,
      cacheEnabled: false,
    });
    await expect(classifier.classify({ title: 'Concierto', performers: [], composers: [], works: [] }))
      .resolves.toEqual({ eligibility: 'include' });
    expect(classifier.lastDiagnostics()).toMatchObject({
      provider: 'openrouter',
      model: 'google/gemma-4-26b-a4b-it:free',
      fallbackUsed: true,
    });
    expect(JSON.stringify(classifier.lastDiagnostics())).not.toContain('openrouter-secret');
  });

  it('propaga quotaExhausted para que el pool degrade limpiamente', async () => {
    const transport = new OpenAiCompatibleTransport({
      provider: 'cloudflare', baseUrl: 'https://example.test/v1', apiKey: 'provider-secret',
      fetch: async () => new Response('{"errors":[{"code":3036}]}', { status: 429 }),
      quotaExhausted: (_status, body) => cloudflareDailyAllocationExhausted(body),
    });
    const classifier = new AiPoolClassifier({
      routes: [makeRoute({ provider: 'cloudflare', model: 'free', transport })],
      maxRetries: 0,
    });
    await expect(classifier.classify({ title: 'Concierto', performers: [], composers: [], works: [] }))
      .rejects.toBeInstanceOf(AiRateLimitedError);
    expect(classifier.snapshotStats()).toMatchObject({ rateLimits: 1, quotaExhausted: 1 });
  });
});

function compatible(fetchImpl: typeof fetch): OpenAiCompatibleTransport {
  return new OpenAiCompatibleTransport({
    provider: 'groq', baseUrl: 'https://example.test/v1', apiKey: 'provider-secret', fetch: fetchImpl,
  });
}

async function captureBody(provider: string, model: string): Promise<Record<string, unknown>> {
  let captured: Record<string, unknown> | undefined;
  const transport = new OpenAiCompatibleTransport({
    provider,
    baseUrl: 'https://example.test/v1',
    apiKey: 'provider-secret',
    fetch: async (_input, init) => {
      captured = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return response({
        choices: [{ message: { content: '{"eligibility":"include"}' }, finish_reason: 'stop' }],
      });
    },
  });
  await transport.request({ model, request, signal, timeoutMs: 1_000 });
  expect(captured).toBeDefined();
  return captured!;
}

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function routeProviders(routes: ReturnType<typeof createFreeRoutesFromEnv>): string[] {
  return [...new Set(routes.map((route) => route.provider))];
}

function identity(routes: ReturnType<typeof createFreeRoutesFromEnv>, provider: string): Record<string, unknown> {
  const route = routes.find((item) => item.provider === provider)!;
  return route.transport.cacheIdentity(route.model) as Record<string, unknown>;
}

function identityByRoute(routes: ReturnType<typeof createFreeRoutesFromEnv>, routeId: string): Record<string, unknown> {
  const route = routes.find((item) => item.routeId === routeId)!;
  return route.transport.cacheIdentity(route.model) as Record<string, unknown>;
}

describe('regresiones auditoría zero-cost 2026-11-11', () => {
  it('reactiva Mistral confirmado en el pool, selección explícita y ruta fijada', () => {
    const env = {
      AI_ZERO_COST_ONLY: 'true', MISTRAL_API_KEY: 'mistral-key',
      MISTRAL_FREE_MODE_CONFIRMED: 'true',
    };
    expect(createFreeRoutesFromEnv(env).map((route) => route.model)).toEqual([...MISTRAL_DEFAULT_MODELS]);
    for (const selection of [{ AI_PROVIDER: 'mistral' }, { AI_ROUTE: 'mistral:ministral-14b-2512' }]) {
      const classifier = createAiClassifierFromEnv({ ...env, ...selection }) as AiPoolClassifier;
      try {
        expect(classifier.routes.length).toBeGreaterThan(0);
        expect(classifier.routes.every((route) => route.provider === 'mistral')).toBe(true);
      } finally {
        classifier.close();
      }
    }
    expect(inspectFreePoolFromEnv(env).providers.find((p) => p.provider === 'mistral'))
      .toMatchObject({ status: 'ready' });
    const unconfirmed = { ...env, MISTRAL_FREE_MODE_CONFIRMED: 'false' };
    expect(createFreeRoutesFromEnv(unconfirmed)).toEqual([]);
    expect(createAiClassifierFromEnv({ ...unconfirmed, AI_PROVIDER: 'mistral' })).toBeUndefined();
    expect(() => createAiClassifierFromEnv({ ...unconfirmed, AI_ROUTE: 'mistral:ministral-14b-2512' }))
      .toThrow(/no configurada/);
  });

  it('todos los modelos OpenRouter aprobados conservan el techo $0 en el payload HTTP final', async () => {
    for (const model of [...OPENROUTER_ZERO_COST_MODELS, ...OPENROUTER_QUARANTINED_MODELS]) {
      const body = await captureBody('openrouter', model);
      expect(body.model).toBe(model);
      expect(model.endsWith(':free')).toBe(true);
      expect(body.provider).toEqual({
        require_parameters: true,
        max_price: { prompt: 0, completion: 0, request: 0 },
      });
      expect(body).not.toHaveProperty('models');
      expect(body).not.toHaveProperty('plugins');
    }
  });

  it('rechaza Laguna retirado por env y por ruta fijada, en ambos gateways', () => {
    for (const provider of ['kilo', 'openrouter'] as const) {
      const prefix = provider.toUpperCase();
      const env = {
        AI_ZERO_COST_ONLY: 'true', [`${prefix}_API_KEY`]: 'gateway-key',
        [`${prefix}_FREE_TIER_CONFIRMED`]: 'true',
      };
      const model = 'poolside/laguna-xs-2.1:free';
      expect(() => createFreeRoutesFromEnv({ ...env, [`${prefix}_MODELS`]: model }))
        .toThrow(/no autorizados/);
      expect(() => createAiClassifierFromEnv({ ...env, AI_ROUTE: `${provider}:${model}` }))
        .toThrow(/no autorizados/);
    }
  });

  it('Kilo vacío es disabled sin credenciales; una selección explícita conserva los errores', () => {
    const base = { AI_ZERO_COST_ONLY: 'true' };
    expect(inspectFreePoolFromEnv(base).providers.find((p) => p.provider === 'kilo'))
      .toMatchObject({ status: 'disabled', routes: [] });
    expect(inspectFreePoolFromEnv({ ...base, KILO_MODELS: 'poolside/laguna-xs-2.1:free' })
      .providers.find((p) => p.provider === 'kilo')).toMatchObject({ status: 'unconfigured' });
    expect(inspectFreePoolFromEnv({ ...base, KILO_API_KEY: 'key', KILO_FREE_TIER_CONFIRMED: 'true',
      KILO_MODELS: 'poolside/laguna-xs-2.1:free' }).providers.find((p) => p.provider === 'kilo'))
      .toMatchObject({ status: 'error' });
  });

  it.each([
    [undefined, 1000], ['1000', 1000], ['2000', 1000], ['50', 50], ['20', 20], ['0', 0],
  ])('limita la cuota compartida confirmada RPD=%s a %s', (rpd, expected) => {
    const routes = createFreeRoutesFromEnv({
      AI_ZERO_COST_ONLY: 'true', OPENROUTER_API_KEY: 'key', OPENROUTER_FREE_TIER_CONFIRMED: 'true',
      OPENROUTER_RPD: rpd,
    });
    expect(routes).toHaveLength(2);
    expect(routes.every((route) => route.limits?.providerRpd === expected)).toBe(true);
    expect(routes.every((route) => route.limits?.providerMinIntervalMs === 3200)).toBe(true);
  });
});

describe('Retry-After en errores compatibles recuperables', () => {
  it.each(['30', 'Wed, 11 Nov 2026 12:00:30 GMT'])('conserva Retry-After=%s en un HTTP 503 real', async (retryAfter) => {
    const transport = new OpenAiCompatibleTransport({
      provider: 'groq', baseUrl: GROQ_DEFAULT_BASE_URL, apiKey: 'provider-key',
      now: () => Date.parse('2026-11-11T12:00:00Z'),
      fetch: async () => new Response('overloaded', { status: 503, headers: { 'Retry-After': retryAfter } }),
    });
    await expect(transport.request({ model: 'openai/gpt-oss-20b', request, signal, timeoutMs: 1000 }))
      .rejects.toMatchObject({ kind: 'transport', status: 503, retryable: true,
        retryAfterMs: 30_000, rateLimit: { retryAfterMs: 30_000 } });
  });
});
