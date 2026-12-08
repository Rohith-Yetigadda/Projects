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

function isFatalKeyAuthError(err: any): boolean {
  const status = Number(err?.status ?? err?.statusCode ?? 0);
  if (status === 401 || status === 403) return true;
  const msg = String(err?.message || err || "");
  return /\b(401|403|ACCOUNT_STATE_INVALID|API_KEY_INVALID|UNAUTHENTICATED|PERMISSION_DENIED)\b/i.test(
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

const STICKY_TTL_MS = 6 * 60 * 60 * 1000;
let stickyFast: { model: string; thinkingLevel: ModelCandidate["thinkingLevel"]; expiresAt: number } | null = null;
let stickyReasoning: { model: string; thinkingLevel: ModelCandidate["thinkingLevel"]; expiresAt: number } | null = null;

export type GenAIClientLike = {
  interactions: {
    create: (params: any, options?: { timeout_ms?: number }) => Promise<Interactions.Interaction>;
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
  if (envKey) return envKey.trim();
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
    /(embed|tts|image|nano-banana|omni|genie|veo|lyria|robotics|transcribe|decision|aqa|customtools|-live\b|native-audio|dialog|bidi)/.test(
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
  try {
    const pager = await ai.models.list({ config: { pageSize: 100 } });
    const scored: { model: string; score: number }[] = [];

    for await (const entry of pager) {
      const rawName = entry?.name || "";
      const id = rawName.replace(/^models\//, "").trim();
      if (!id || excludeModels.has(id)) continue;
      if (!isEligibleTextGenModel(id, entry?.supportedActions)) continue;

      const lower = id.toLowerCase();
      let score = parseGeminiVersionScore(lower) * 10;

      if (tier === "fast") {
        if (lower.includes("flash-lite-latest")) score += 800;
        else if (lower.includes("flash-lite")) score += 600;
        else if (lower.includes("flash")) score += 400;
        else if (lower.includes("hydrogen")) score += 350;
        else if (lower.includes("argon")) score += 250;
      } else {
        if (lower.includes("hydrogen")) score += 650;
        else if (lower.includes("flash-latest") && !lower.includes("lite")) score += 620;
        else if (lower.includes("flash") && !lower.includes("lite")) score += 600;
        else if (lower.includes("argon") || lower.includes("neon")) score += 500;
        else if (lower.includes("flash-lite")) score += 300;
      }

      if (/(preview|exp)/.test(lower)) score -= 40;
      scored.push({ model: id, score });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 6).map(item => ({
      model: item.model,
      thinkingLevel: "low" as const,
    }));
  } catch (err: any) {
    console.warn("[compass] Live model discovery failed:", err?.message || err);
    return [];
  }
}

export function extractInteractionText(interaction: Interactions.Interaction): string {
  if (interaction.output_text) return interaction.output_text;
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
    } else if (textParts.length > 0 && step.type === "user_input") {
      break;
    }
  }
  return textParts.join("");
}

export function parseJsonResponse(rawText: string): any {
  const firstCurly = rawText.indexOf("{");
  const lastCurly = rawText.lastIndexOf("}");
  const firstSquare = rawText.indexOf("[");
  const lastSquare = rawText.lastIndexOf("]");

  let jsonStr = rawText.trim();
  if (firstCurly !== -1 && lastCurly !== -1 && (firstSquare === -1 || firstCurly < firstSquare)) {
    jsonStr = rawText.substring(firstCurly, lastCurly + 1);
  } else if (firstSquare !== -1 && lastSquare !== -1) {
    jsonStr = rawText.substring(firstSquare, lastSquare + 1);
  }

  return JSON.parse(jsonStr);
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
  },
  omitThinking = false
): Promise<{ outputText: string; usedThinking: ModelCandidate["thinkingLevel"] }> {
  const genConfig: Record<string, any> = {};
  if (!omitThinking) genConfig.thinking_level = candidate.thinkingLevel;
  if (params.maxOutputTokens) genConfig.max_output_tokens = params.maxOutputTokens;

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
    params.timeoutMs ? { timeout_ms: params.timeoutMs } : undefined
  );

  let timer: ReturnType<typeof setTimeout> | undefined;
  const interaction = params.timeoutMs
    ? await Promise.race([
        callPromise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Model ${candidate.model} timed out after ${params.timeoutMs}ms`)),
            params.timeoutMs
          );
        }),
      ]).finally(() => {
        if (timer) clearTimeout(timer);
      })
    : await callPromise;

  return {
    outputText: extractInteractionText(interaction),
    usedThinking: candidate.thinkingLevel,
  };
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
  const attemptTimeoutMs = isLiveRequest
    ? params.tier === "reasoning"
      ? 22000
      : 14000
    : undefined;
  const totalBudgetMs = isLiveRequest ? 45000 : Number.POSITIVE_INFINITY;
  const invokeParams = attemptTimeoutMs ? { ...params, timeoutMs: attemptTimeoutMs } : params;

  const tryCandidate = async (candidate: ModelCandidate): Promise<string> => {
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
      if (isTransient503) {
        await new Promise(resolve => setTimeout(resolve, 350));
        const { outputText, usedThinking } = await invokeCandidate(ai, candidate, invokeParams);
        return validateAndCache(outputText, usedThinking);
      }
      const isThinkingError = /thinking|reasoning|invalid_argument|unsupported/i.test(msg);
      if (candidate.thinkingLevel === "minimal" && isThinkingError) {
        try {
          const { outputText } = await invokeCandidate(ai, { model: candidate.model, thinkingLevel: "low" }, invokeParams);
          return validateAndCache(outputText, "low");
        } catch (lowErr: any) {
          if (/thinking|reasoning|invalid_argument|unsupported/i.test(String(lowErr?.message || lowErr || ""))) {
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
