import { afterEach, beforeEach, describe, expect, it } from "vitest";
import handler from "../api/compass.js";
import { __setTokenVerifierForTests, type VerifiedUser } from "../api/_lib/auth.js";
import { __setServerDbAdapterForTests, type ServerDbAdapter } from "../api/_lib/firestoreServer.js";
import { __setGenAIClientFactoryForTests } from "../api/_lib/geminiClient.js";
import { resetRateLimitsForTests } from "../api/_lib/rateLimit.js";

function createMockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let jsonBody: any = null;

  const res = {
    setHeader(key: string, value: string) {
      headers[key] = value;
      return res;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: any) {
      jsonBody = payload;
      return res;
    },
  };

  return {
    res,
    get statusCode() {
      return statusCode;
    },
    get body() {
      return jsonBody;
    },
    headers,
  };
}

const TEST_USER: VerifiedUser = {
  uid: "user_test_123",
  email: "tester@recompass.dev",
  idToken: "valid-firebase-id-token",
  projectId: "recompass-test",
};

describe("POST /api/compass", () => {
  const prevApiKey = process.env.AI_API_KEY;

  beforeEach(() => {
    process.env.AI_API_KEY = "test-gemini-key";
    resetRateLimitsForTests();
    __setTokenVerifierForTests(async () => TEST_USER);
  });

  afterEach(() => {
    __setTokenVerifierForTests(null);
    __setGenAIClientFactoryForTests(null);
    __setServerDbAdapterForTests(null);
    resetRateLimitsForTests();
    if (prevApiKey === undefined) {
      delete process.env.AI_API_KEY;
    } else {
      process.env.AI_API_KEY = prevApiKey;
    }
  });

  it("rejects non-POST methods with 405 Method Not Allowed", async () => {
    const mock = createMockRes();
    await handler({ method: "GET", headers: {} }, mock.res);
    expect(mock.statusCode).toBe(405);
    expect(mock.headers.Allow).toBe("POST");
  });

  it("rejects missing or malformed Authorization header with 401", async () => {
    const mock = createMockRes();
    await handler({ method: "POST", headers: {}, body: {} }, mock.res);
    expect(mock.statusCode).toBe(401);
    expect(mock.body.error).toMatch(/bearer/i);
  });

  it("rejects invalid Zod request payloads with 400", async () => {
    const mock = createMockRes();
    await handler(
      {
        method: "POST",
        headers: { authorization: "Bearer valid-firebase-id-token" },
        body: { action: "estimate_macros", payload: { foodName: "   " } },
      },
      mock.res
    );
    expect(mock.statusCode).toBe(400);
    expect(mock.body.error).toBe("Invalid request payload");
  });

  it("normalizes estimate_macros response from mocked @google/genai client", async () => {
    __setGenAIClientFactoryForTests(() => ({
      interactions: {
        create: async () =>
          ({
            output_text: JSON.stringify({
              name: "PANEER BHURJI",
              calories: 280,
              macronutrients: {
                protein_g: 18,
                carbohydrates_g: 6,
                total_fat_g: 20,
              },
            }),
          }) as any,
      },
      models: {
        list: async function* () {},
      },
    }));

    const mock = createMockRes();
    await handler(
      {
        method: "POST",
        headers: { authorization: "Bearer valid-firebase-id-token", "x-forwarded-for": "10.0.0.1" },
        body: {
          action: "estimate_macros",
          payload: { foodName: "1 ladle Paneer Bhurji" },
        },
      },
      mock.res
    );

    expect(mock.statusCode).toBe(200);
    expect(mock.body.protein).toBe(18);
    expect(mock.body.carbs).toBe(6);
    expect(mock.body.fats).toBe(20);
  });

  it("executes chat LOG_MEAL agent command server-side and returns touched metadata", async () => {
    const store = new Map<string, Record<string, any>>();
    const mockDb: ServerDbAdapter = {
      async getUserDoc(_ctx, subPath) {
        return store.get(subPath) || null;
      },
      async setUserDoc(_ctx, subPath, data, options) {
        const prev = options?.merge ? store.get(subPath) || {} : {};
        store.set(subPath, { ...prev, ...data });
      },
      async getLatestMenu() {
        return null;
      },
    };
    __setServerDbAdapterForTests(mockDb);

    __setGenAIClientFactoryForTests(() => ({
      interactions: {
        create: async () =>
          ({
            output_text:
              'Logged your eggs for breakfast!\n```command\n{"action":"LOG_MEAL","data":{"mealType":"breakfast","foodName":"Boiled Eggs","quantity":"2 pieces","calories":156,"protein":12.6,"carbs":1.2,"fats":10.6}}\n```',
          }) as any,
      },
      models: {
        list: async function* () {},
      },
    }));

    const mock = createMockRes();
    await handler(
      {
        method: "POST",
        headers: { authorization: "Bearer valid-firebase-id-token", "x-forwarded-for": "10.0.0.2" },
        body: {
          action: "chat",
          payload: {
            message: "Log 2 boiled eggs for breakfast",
            localDate: "2026-12-07",
          },
        },
      },
      mock.res
    );

    expect(mock.statusCode).toBe(200);
    expect(mock.body.text).toBe("Logged your eggs for breakfast!");
    expect(mock.body.touchedStores).toContain("nutrition");
    expect(mock.body.touchedDates).toContain("2026-12-07");
    expect(mock.body.actions).toHaveLength(1);

    const savedLog = store.get("logs/2026-12-07");
    expect(savedLog?.breakfast).toHaveLength(1);
    expect(savedLog?.breakfast?.[0]?.name).toBe("BOILED EGGS");
    expect(savedLog?.totals?.calories).toBe(156);
    expect(savedLog?.totals?.protein).toBe(12.6);
  });

  it("enforces per-user sliding-window rate limits with 429 and Retry-After", async () => {
    __setGenAIClientFactoryForTests(() => ({
      interactions: {
        create: async () => ({ output_text: '{"calories":100,"protein":5,"carbs":10,"fats":4}' }) as any,
      },
      models: {
        list: async function* () {},
      },
    }));

    for (let i = 0; i < 30; i++) {
      const m = createMockRes();
      await handler(
        {
          method: "POST",
          headers: { authorization: "Bearer valid-firebase-id-token", "x-forwarded-for": `10.1.0.${i + 1}` },
          body: { action: "estimate_macros", payload: { foodName: "Banana" } },
        },
        m.res
      );
      expect(m.statusCode).toBe(200);
    }

    const blocked = createMockRes();
    await handler(
      {
        method: "POST",
        headers: { authorization: "Bearer valid-firebase-id-token", "x-forwarded-for": "10.1.0.99" },
        body: { action: "estimate_macros", payload: { foodName: "Banana" } },
      },
      blocked.res
    );
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers["Retry-After"])).toBeGreaterThanOrEqual(1);
  });

  it("fails over when a candidate returns malformed JSON and refuses destructive empty REMOVE_STAPLE", async () => {
    const store = new Map<string, Record<string, any>>();
    store.set("staples/current", {
      items: [{ id: "st_1", name: "Oats Shake" }],
    });
    store.set("profile/main", {
      goal: "maintain",
      targetOverrides: { enabled: true, calories: 2350, protein: 165, carbs: 240, fats: 70 },
    });

    const mockDb: ServerDbAdapter = {
      async getUserDoc(_ctx, subPath) {
        return store.get(subPath) || null;
      },
      async setUserDoc(_ctx, subPath, data, options) {
        const prev = options?.merge ? store.get(subPath) || {} : {};
        store.set(subPath, { ...prev, ...data });
      },
      async getLatestMenu() {
        return null;
      },
    };
    __setServerDbAdapterForTests(mockDb);

    let jsonAttempts = 0;
    __setGenAIClientFactoryForTests(() => ({
      interactions: {
        create: async (params: any) => {
          if (params?.response_format) {
            jsonAttempts += 1;
            if (jsonAttempts === 1) {
              return { output_text: "not valid json" } as any;
            }
            return { output_text: '{"name":"BANANA","calories":105,"protein":1.3,"carbs":27,"fats":0.4}' } as any;
          }
          return {
            output_text:
              'Updated!\r\n```command\r\n{"action":"REMOVE_STAPLE","data":{"name":""}}\r\n```\r\n```command\r\n{"action":"UPDATE_GOAL","data":{"goal":"recomp"}}\r\n```',
          } as any;
        },
      },
      models: {
        list: async function* () {},
      },
    }));

    const macroRes = createMockRes();
    await handler(
      {
        method: "POST",
        headers: { authorization: "Bearer valid-firebase-id-token", "x-forwarded-for": "10.2.0.1" },
        body: { action: "estimate_macros", payload: { foodName: "1 Banana" } },
      },
      macroRes.res
    );
    expect(macroRes.statusCode).toBe(200);
    expect(macroRes.body.calories).toBe(105);
    expect(jsonAttempts).toBe(2);

    const chatRes = createMockRes();
    await handler(
      {
        method: "POST",
        headers: { authorization: "Bearer valid-firebase-id-token", "x-forwarded-for": "10.2.0.2" },
        body: { action: "chat", payload: { message: "Switch goal to recomp", localDate: "2026-12-07" } },
      },
      chatRes.res
    );
    expect(chatRes.statusCode).toBe(200);
    expect(store.get("staples/current")?.items).toHaveLength(1);
    expect(store.get("profile/main")?.goal).toBe("recomp");
    expect(store.get("profile/main")?.targetOverrides).toEqual({
      enabled: false,
      calories: 2350,
      protein: 165,
      carbs: 240,
      fats: 70,
    });
  });

  it("fails fast with 502 on upstream Gemini 401 ACCOUNT_STATE_INVALID errors", async () => {
    let calls = 0;
    __setGenAIClientFactoryForTests(() => ({
      interactions: {
        create: async () => {
          calls += 1;
          throw new Error(
            '401 API error occurred: {"error":{"code":401,"status":"UNAUTHENTICATED","reason":"ACCOUNT_STATE_INVALID"}}'
          );
        },
      },
      models: {
        list: async function* () {},
      },
    }));

    const res = createMockRes();
    await handler(
      {
        method: "POST",
        headers: { authorization: "Bearer valid-firebase-id-token", "x-forwarded-for": "10.3.0.1" },
        body: { action: "estimate_macros", payload: { foodName: "Egg Whites" } },
      },
      res.res
    );

    expect(res.statusCode).toBe(502);
    expect(res.body.error).toMatch(/AI_API_KEY|service account/i);
    expect(calls).toBe(1);
  });

  it("preserves explicit 0 macros on UPDATE_MEAL, removes single historical/staple items cleanly, and merges metric pantry units", async () => {
    const store = new Map<string, Record<string, any>>();
    store.set("logs/2026-12-07", {
      date: "2026-12-07",
      breakfast: [
        { id: "m_coffee", name: "AMERICANO", quantity: "1 cup", calories: 5, protein: 0, carbs: 1, fats: 0 },
      ],
      lunch: [
        { id: "m_dal", name: "DAL TADKA", quantity: "1 ladle", calories: 140, protein: 7, carbs: 18, fats: 4 },
        { id: "m_dal2", name: "DAL MAKHANI", quantity: "1 ladle", calories: 220, protein: 8, carbs: 22, fats: 10 },
      ],
      dinner: [],
      snacks: [],
    });
    store.set("staples/current", {
      items: [
        { id: "st_1", name: "Protein Shake" },
        { id: "st_2", name: "Oats Protein Bar" },
      ],
    });
    store.set("pantry/current", {
      items: [{ id: "p_oats", name: "Rolled Oats", category: "Grains", quantity: 500, unit: "g" }],
    });

    const mockDb: ServerDbAdapter = {
      async getUserDoc(_ctx, subPath) {
        return store.get(subPath) || null;
      },
      async setUserDoc(_ctx, subPath, data, options) {
        const prev = options?.merge ? store.get(subPath) || {} : {};
        store.set(subPath, { ...prev, ...data });
      },
      async getLatestMenu() {
        return null;
      },
    };
    __setServerDbAdapterForTests(mockDb);

    __setGenAIClientFactoryForTests(() => ({
      interactions: {
        create: async () =>
          ({
            output_text: [
              "Done!",
              "```command",
              '{"action":"LOG_MEAL","data":{"mealType":"breakfast","foodName":"2 PIECES EGG WHITES","quantity":"2 pieces","calories":34,"protein":7.2,"carbs":0.5,"fats":0.1}}',
              "```",
              "```command",
              '{"action":"UPDATE_MEAL","data":{"mealType":"breakfast","foodName":"AMERICANO","calories":0,"protein":0,"carbs":0,"fats":0}}',
              "```",
              "```command",
              '{"action":"REMOVE_DATE_MEAL","data":{"date":"2026-12-07","mealType":"lunch","foodName":"Dal"}}',
              "```",
              "```command",
              '{"action":"REMOVE_STAPLE","data":{"name":"Protein"}}',
              "```",
              "```command",
              '{"action":"ADD_PANTRY","data":{"name":"Rolled Oats","quantity":1,"unit":"kg"}}',
              "```",
            ].join("\n"),
          }) as any,
      },
      models: {
        list: async function* () {},
      },
    }));

    const res = createMockRes();
    await handler(
      {
        method: "POST",
        headers: { authorization: "Bearer valid-firebase-id-token", "x-forwarded-for": "10.3.0.99" },
        body: { action: "chat", payload: { message: "Update americano and pantry", localDate: "2026-12-07" } },
      },
      res.res
    );

    expect(res.statusCode).toBe(200);
    expect(store.get("logs/2026-12-07")?.breakfast?.[0]?.calories).toBe(0);
    const loggedEggWhites = store
      .get("logs/2026-12-07")
      ?.breakfast?.find((m: any) => m.quantity === "2 pieces");
    expect(loggedEggWhites?.name).toBe("EGG WHITES");
    // Removing "Dal" removes only ONE item rather than wiping both Dal dishes
    expect(store.get("logs/2026-12-07")?.lunch).toHaveLength(1);
    // Removing "Protein" removes only ONE staple rather than wiping both
    expect(store.get("staples/current")?.items).toHaveLength(1);
    // Adding 1 kg Rolled Oats to 500 g converts cleanly to 1500 g
    const oats = store.get("pantry/current")?.items?.find((p: any) => p.name === "Rolled Oats");
    expect(oats?.quantity).toBe(1500);
    expect(oats?.unit).toBe("g");
  });
});
