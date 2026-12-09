import { GoogleGenAI, type Interactions } from "@google/genai";
import fsSync from "fs";
import path from "path";

export class GeminiUpstreamAuthError extends Error {
  statusCode: number;
  constructor(message: string) {
    super(message);
    this.name = "GeminiUpstreamAuthError";
    this.statusCode = 502;
  }
}

export class GeminiMalformedOutputError extends Error {
  statusCode: number;
  raw?: string;
  constructor(message: string, raw?: string) {
    super(message);
    this.name = "GeminiMalformedOutputError";
    this.statusCode = 502;
    this.raw = raw;
  }
}

function isFatalKeyAuthError(err: any): boolean {
  const status = Number(err?.status ?? err?.statusCode ?? 0);
  if (status === 401 || status === 403) return true;
  const msg = String(err?.message || err || "");
  return /(?:^(?:401|403)\b|\b(?:ACCOUNT_STATE_INVALID|API_KEY_INVALID|UNAUTHENTICATED|PERMISSION_DENIED)\b)/i.test(
    msg
  );
}

export type ModelCandidate = {
  model: string;
  thinkingLevel: "minimal" | "low" | "medium" | "high";
};

export type InteractionInput =
  | Interactions.Content
  | Array<Interactions.Content>
  | Array<Interactions.Step>
  | string;

const FAST_CANDIDATES: ModelCandidate[] = [
  { model: "gemini-3.5-flash-lite", thinkingLevel: "minimal" },
  { model: "gemini-3.6-flash", thinkingLevel: "minimal" },
  { model: "gemini-3.1-flash-lite", thinkingLevel: "minimal" },
  { model: "gemini-3.8-flash", thinkingLevel: "low" },
];

const REASONING_CANDIDATES: ModelCandidate[] = [
  { model: "gemini-3.5-flash-lite", thinkingLevel: "minimal" },
  { model: "gemini-3.6-flash", thinkingLevel: "minimal" },
  { model: "gemini-3.8-flash", thinkingLevel: "low" },
  { model: "gemini-4-hydrogen", thinkingLevel: "low" },
];

const STICKY_TTL_MS = 5 * 60 * 1000;
const DISCOVERY_CACHE_TTL_MS = 10 * 60 * 1000;
let stickyFast: { model: string; thinkingLevel: ModelCandidate["thinkingLevel"]; expiresAt: number } | null = null;
let stickyReasoning: { model: string; thinkingLevel: ModelCandidate["thinkingLevel"]; expiresAt: number } | null = null;
let cachedDiscovery: {
  fast: ModelCandidate[];
  reasoning: ModelCandidate[];
  expiresAt: number;
} | null = null;

export type GenAIClientLike = {
  interactions: {
    create: (
      params: any,
      options?: { timeout_ms?: number; signal?: AbortSignal; retries?: any }
    ) => Promise<Interactions.Interaction>;
  };
  models: {
    list: (params?: any) => AsyncIterable<any>;
  };
};

let customClientFactoryForTests: ((apiKey: string) => GenAIClientLike) | null = null;

export function __setGenAIClientFactoryForTests(
  factory: ((apiKey: string) => GenAIClientLike) | null
) {
  customClientFactoryForTests = factory;
  stickyFast = null;
  stickyReasoning = null;
  cachedDiscovery = null;
}

export function createGeminiClient(apiKey: string): GenAIClientLike {
  if (customClientFactoryForTests) {
    return customClientFactoryForTests(apiKey);
  }
  return new GoogleGenAI({ apiKey, apiVersion: "v1beta" }) as unknown as GenAIClientLike;
}

export function getApiKey(): string {
  const envKey =
    process.env.AI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.VITE_GEMINI_API_KEY;
  if (envKey) return envKey.trim().replace(/^["']|["']$/g, "");
  try {
    const envPath = path.resolve(process.cwd(), ".env");
    if (fsSync.existsSync(envPath)) {
      const raw = fsSync.readFileSync(envPath, "utf8");
      for (const envName of ["AI_API_KEY", "GEMINI_API_KEY", "VITE_GEMINI_API_KEY"]) {
        const m = raw.match(new RegExp(`^${envName}=(.+)$`, "m"));
        if (m && m[1]) return m[1].trim().replace(/^["']|["']$/g, "");
      }
    }
  } catch {
    // Ignore local .env fallback errors in serverless runtimes
  }
  return "";
}

function parseGeminiVersionScore(modelId: string): number {
  const m = modelId.match(/^gemini-(\d+)(?:\.(\d+))?/i);
  if (!m) return 0;
  const major = Number(m[1]) || 0;
  const minor = Number(m[2]) || 0;
  return major * 100 + minor;
}

function isEligibleTextGenModel(modelId: string, supportedActions?: string[]): boolean {
  const id = modelId.toLowerCase();
  if (!id.startsWith("gemini-")) return false;
  if (
    /(embed|tts|image|nano-banana|omni|genie|veo|lyria|robotics|transcribe|decision|aqa|customtools|-live\b|native-audio|dialog|bidi|-pro\b|carbon|neon)/.test(
      id
    )
  ) {
    return false;
  }
  if (Array.isArray(supportedActions) && supportedActions.length > 0) {
    return supportedActions.some(a => a === "generateContent" || a === "interactions");
  }
  return true;
}

async function discoverLiveCandidates(
  ai: GenAIClientLike,
  tier: "fast" | "reasoning",
  excludeModels: Set<string>
): Promise<ModelCandidate[]> {
  if (cachedDiscovery && cachedDiscovery.expiresAt > Date.now()) {
    const list = tier === "reasoning" ? cachedDiscovery.reasoning : cachedDiscovery.fast;
    return list.filter(c => !excludeModels.has(c.model));
  }
  try {
    const listTask = (async () => {
      const pager = await ai.models.list({ config: { pageSize: 100 } });
      const fastScored: { model: string; score: number }[] = [];
      const reasoningScored: { model: string; score: number }[] = [];

      for await (const entry of pager) {
        const rawName = entry?.name || "";
        const id = rawName.replace(/^models\//, "").trim();
        if (!id || !isEligibleTextGenModel(id, entry?.supportedActions)) continue;

        const lower = id.toLowerCase();
        const base = parseGeminiVersionScore(lower) * 10 - (/(preview|exp)/.test(lower) ? 40 : 0);

        let fastScore = base;
        if (lower.includes("flash-lite")) fastScore += 700;
        else if (lower.includes("flash")) fastScore += 450;
        else if (lower.includes("hydrogen")) fastScore += 300;
        fastScored.push({ model: id, score: fastScore });

        let reasonScore = base;
        if (lower.includes("flash-lite")) reasonScore += 620;
        else if (lower.includes("flash")) reasonScore += 600;
        else if (lower.includes("hydrogen")) reasonScore += 500;
        reasoningScored.push({ model: id, score: reasonScore });
      }

      fastScored.sort((a, b) => b.score - a.score);
      reasoningScored.sort((a, b) => b.score - a.score);
      cachedDiscovery = {
        fast: fastScored.slice(0, 4).map(item => ({ model: item.model, thinkingLevel: "minimal" as const })),
        reasoning: reasoningScored.slice(0, 4).map(item => ({ model: item.model, thinkingLevel: "minimal" as const })),
        expiresAt: Date.now() + DISCOVERY_CACHE_TTL_MS,
      };
      const picked = tier === "reasoning" ? cachedDiscovery.reasoning : cachedDiscovery.fast;
      return picked.filter(c => !excludeModels.has(c.model));
    })();

    const timeout = new Promise<ModelCandidate[]>(resolve => setTimeout(() => resolve([]), 4000));
    return await Promise.race([listTask, timeout]);
  } catch (err: any) {
    console.warn("[compass] Live model discovery failed:", err?.message || err);
    return [];
  }
}

export function extractInteractionText(interaction: Interactions.Interaction): string {
  if ((interaction as any)?.status === "failed") {
    throw new Error("Gemini interaction returned failed status");
  }
  if (typeof interaction.output_text === "string" && interaction.output_text.trim()) {
    return interaction.output_text;
  }
  const steps = interaction.steps || [];
  const textParts: string[] = [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step.type === "model_output" && Array.isArray(step.content)) {
      const chunk = step.content
        .filter((c): c is Interactions.TextContent => c.type === "text" && typeof c.text === "string")
        .map(c => c.text)
        .join("");
      if (chunk) textParts.unshift(chunk);
    } else if (textParts.length > 0 && step.type !== "thought") {
      break;
    }
  }
  return textParts.join("").trim();
}

export function parseJsonResponse(rawText: string): any {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  try {
    const direct = JSON.parse(cleaned);
    if (direct !== null && typeof direct === "object") return direct;
  } catch {
    // Fall through to balanced extractor
  }

  for (let start = 0; start < cleaned.length; start++) {
    const ch = cleaned[start];
    if (ch !== "{" && ch !== "[") continue;
    const stack: string[] = [ch === "{" ? "}" : "]"];
    let inString = false;
    let escape = false;
    for (let end = start + 1; end < cleaned.length; end++) {
      const cur = cleaned[end];
      if (inString) {
        if (escape) {
          escape = false;
        } else if (cur === "\\") {
          escape = true;
        } else if (cur === '"') {
          inString = false;
        }
        continue;
      }
      if (cur === '"') {
        inString = true;
      } else if (cur === "{") {
        stack.push("}");
      } else if (cur === "[") {
        stack.push("]");
      } else if (cur === "}" || cur === "]") {
        if (stack[stack.length - 1] === cur) {
          stack.pop();
          if (stack.length === 0) {
            const candidate = cleaned.slice(start, end + 1);
            try {
              const parsed = JSON.parse(candidate);
              if (parsed !== null && typeof parsed === "object") return parsed;
            } catch {
              break;
            }
          }
        } else {
          break;
        }
      }
    }
  }

  throw new GeminiMalformedOutputError("Gemini returned malformed JSON output", rawText);
}

async function invokeCandidate(
  ai: GenAIClientLike,
  candidate: ModelCandidate,
  params: {
    input: InteractionInput;
    systemInstruction?: string;
    schema?: { [k: string]: any };
    expectJson: boolean;
    maxOutputTokens?: number;
    timeoutMs?: number;
    maxSdkRetries?: number;
  },
  omitThinking = false
): Promise<{ outputText: string; usedThinking: ModelCandidate["thinkingLevel"] }> {
  const genConfig: Record<string, any> = {};
  if (!omitThinking) genConfig.thinking_level = candidate.thinkingLevel;
  if (params.maxOutputTokens) genConfig.max_output_tokens = params.maxOutputTokens;

  const controller = params.timeoutMs ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (controller && params.timeoutMs) {
    timer = setTimeout(() => controller.abort(new Error(`Model ${candidate.model} timed out after ${params.timeoutMs}ms`)), params.timeoutMs);
  }

  const options =
    params.timeoutMs || params.maxSdkRetries !== undefined
      ? {
          ...(params.timeoutMs ? { timeout_ms: params.timeoutMs } : {}),
          ...(controller ? { signal: controller.signal } : {}),
          ...(params.maxSdkRetries !== undefined
            ? { retries: { strategy: "none" as const } }
            : {}),
        }
      : undefined;

  const callPromise = ai.interactions.create(
    {
      model: candidate.model,
      input: params.input,
      store: false,
      ...(params.systemInstruction ? { system_instruction: params.systemInstruction } : {}),
      ...(Object.keys(genConfig).length > 0 ? { generation_config: genConfig } : {}),
      ...(params.expectJson
        ? {
            response_format: {
              type: "text",
              mime_type: "application/json",
              ...(params.schema ? { schema: params.schema } : {}),
            },
          }
        : {}),
    },
    options
  );

  try {
    const interaction = controller
      ? await Promise.race([
          callPromise,
          new Promise<never>((_, reject) => {
            controller.signal.addEventListener(
              "abort",
              () => reject(controller.signal.reason || new Error(`Model ${candidate.model} timed out`)),
              { once: true }
            );
          }),
        ])
      : await callPromise;

    return {
      outputText: extractInteractionText(interaction),
      usedThinking: candidate.thinkingLevel,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function runInteractionWithFallback(
  ai: GenAIClientLike,
  params: {
    input: InteractionInput;
    systemInstruction?: string;
    schema?: { [k: string]: any };
    expectJson: boolean;
    maxOutputTokens?: number;
    tier: "fast" | "reasoning";
  }
): Promise<string> {
  const now = Date.now();
  const baseChain = params.tier === "reasoning" ? REASONING_CANDIDATES : FAST_CANDIDATES;
  const envOverride = (
    params.tier === "reasoning" ? process.env.AI_REASONING_MODEL : process.env.AI_FAST_MODEL
  )?.trim();

  const stickyEntry = params.tier === "reasoning" ? stickyReasoning : stickyFast;
  const activeSticky = stickyEntry && stickyEntry.expiresAt > now ? stickyEntry : null;

  const ordered: ModelCandidate[] = [];
  const seen = new Set<string>();
  const pushUnique = (c: ModelCandidate) => {
    if (!c.model || seen.has(c.model)) return;
    seen.add(c.model);
    ordered.push(c);
  };

  if (envOverride) {
    pushUnique({
      model: envOverride,
      thinkingLevel: params.tier === "fast" ? "minimal" : "low",
    });
  }
  if (activeSticky) {
    pushUnique({ model: activeSticky.model, thinkingLevel: activeSticky.thinkingLevel });
  }
  for (const c of baseChain) pushUnique(c);

  const isLiveRequest = !customClientFactoryForTests;
  const attemptCapMs = params.tier === "reasoning" ? 18_000 : 12_000;
  const totalBudgetMs = isLiveRequest ? 42_000 : Number.POSITIVE_INFINITY;

  const tryCandidate = async (candidate: ModelCandidate): Promise<string> => {
    const remainingMs = isLiveRequest ? totalBudgetMs - (Date.now() - now) : Number.POSITIVE_INFINITY;
    if (isLiveRequest && remainingMs <= 1_000) {
      throw new Error("Total Gemini latency budget exceeded");
    }
    const invokeParams = isLiveRequest
      ? {
          ...params,
          timeoutMs: Math.min(attemptCapMs, Math.max(2_000, remainingMs)),
          maxSdkRetries: 0,
        }
      : params;

    const validateAndCache = (outputText: string, thinkingLevel: ModelCandidate["thinkingLevel"]) => {
      if (!outputText || !outputText.trim()) {
        throw new Error(`Model ${candidate.model} returned empty response`);
      }
      if (params.expectJson) {
        parseJsonResponse(outputText);
      }
      const nextSticky = {
        model: candidate.model,
        thinkingLevel,
        expiresAt: Date.now() + STICKY_TTL_MS,
      };
      if (params.tier === "reasoning") stickyReasoning = nextSticky;
      else stickyFast = nextSticky;
      return outputText;
    };

    try {
      const { outputText, usedThinking } = await invokeCandidate(ai, candidate, invokeParams);
      return validateAndCache(outputText, usedThinking);
    } catch (err: any) {
      const msg = String(err?.message || err || "");
      const isTransient503 =
        isLiveRequest &&
        candidate.model === "gemini-3.5-flash-lite" &&
        /\b(503|UNAVAILABLE|high demand)\b/i.test(msg);
      if (isTransient503 && totalBudgetMs - (Date.now() - now) > 4_000) {
        await new Promise(resolve => setTimeout(resolve, 300));
        const retryTimeout = Math.min(attemptCapMs, Math.max(2_000, totalBudgetMs - (Date.now() - now)));
        const { outputText, usedThinking } = await invokeCandidate(ai, candidate, {
          ...invokeParams,
          timeoutMs: retryTimeout,
        });
        return validateAndCache(outputText, usedThinking);
      }
      const isThinkingError = /(thinking_level|thinking level|thinking.*not supported|reasoning.*not supported)/i.test(
        msg
      );
      if (candidate.thinkingLevel === "minimal" && isThinkingError) {
        try {
          const { outputText } = await invokeCandidate(
            ai,
            { model: candidate.model, thinkingLevel: "low" },
            invokeParams
          );
          return validateAndCache(outputText, "low");
        } catch (lowErr: any) {
          if (
            /(thinking_level|thinking level|thinking.*not supported|reasoning.*not supported)/i.test(
              String(lowErr?.message || lowErr || "")
            )
          ) {
            const { outputText } = await invokeCandidate(ai, candidate, invokeParams, true);
            return validateAndCache(outputText, "low");
          }
          throw lowErr;
        }
      }
      if (isThinkingError) {
        const { outputText } = await invokeCandidate(ai, candidate, invokeParams, true);
        return validateAndCache(outputText, candidate.thinkingLevel);
      }
      throw err;
    }
  };

  let lastErr: any = null;
  for (const candidate of ordered) {
    if (Date.now() - now > totalBudgetMs) break;
    try {
      return await tryCandidate(candidate);
    } catch (err: any) {
      if (isFatalKeyAuthError(err)) {
        throw new GeminiUpstreamAuthError(
          "Gemini AI authentication failed: your AI_API_KEY is invalid or its bound Google Cloud service account is disabled/deleted. Generate a fresh API key in Google AI Studio and update AI_API_KEY."
        );
      }
      lastErr = err;
      console.warn(`[compass] Model ${candidate.model} (${candidate.thinkingLevel}) error:`, err?.message || err);
    }
  }

  if (Date.now() - now <= totalBudgetMs) {
    const discovered = await discoverLiveCandidates(ai, params.tier, seen);
    for (const candidate of discovered.slice(0, 2)) {
      if (Date.now() - now > totalBudgetMs) break;
      try {
        return await tryCandidate(candidate);
      } catch (err: any) {
        if (isFatalKeyAuthError(err)) {
          throw new GeminiUpstreamAuthError(
            "Gemini AI authentication failed: your AI_API_KEY is invalid or its bound Google Cloud service account is disabled/deleted. Generate a fresh API key in Google AI Studio and update AI_API_KEY."
          );
        }
        lastErr = err;
        console.warn(`[compass] Discovered model ${candidate.model} error:`, err?.message || err);
      }
    }
  }

  throw lastErr || new Error("All Gemini models unavailable");
}
