import { importPKCS8, SignJWT } from "jose";
import type { VerifiedUser } from "./auth.js";

export interface FirestoreRestContext {
  projectId: string;
  uid: string;
  idToken: string;
}

type ServiceAccountCreds = {
  client_email: string;
  private_key: string;
};

let cachedAdminToken: { token: string; expiresAt: number } | null = null;
let inflightAdminToken: Promise<string> | null = null;

function encodeSubPath(subPath: string): string {
  return subPath
    .split("/")
    .map(seg => encodeURIComponent(seg))
    .join("/");
}

function isSafePropKey(key: string): boolean {
  return key !== "__proto__" && key !== "constructor" && key !== "prototype";
}

function parseServiceAccount(): ServiceAccountCreds | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!raw) return null;
  try {
    const decoded = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const parsed = JSON.parse(decoded);
    if (parsed?.client_email && parsed?.private_key) {
      return {
        client_email: String(parsed.client_email),
        private_key: String(parsed.private_key).replace(/\\n/g, "\n"),
      };
    }
  } catch (err) {
    console.warn("[firestoreServer] Invalid FIREBASE_SERVICE_ACCOUNT format:", err);
  }
  return null;
}

async function resolveBearerAuth(ctx: FirestoreRestContext): Promise<string> {
  const sa = parseServiceAccount();
  if (!sa) {
    return ctx.idToken;
  }

  if (cachedAdminToken && cachedAdminToken.expiresAt > Date.now() + 60_000) {
    return cachedAdminToken.token;
  }

  if (inflightAdminToken) {
    return inflightAdminToken;
  }

  inflightAdminToken = (async () => {
    try {
      const privateKey = await importPKCS8(sa.private_key, "RS256");
      const nowSec = Math.floor(Date.now() / 1000);
      const assertion = await new SignJWT({
        scope: "https://www.googleapis.com/auth/datastore",
      })
        .setProtectedHeader({ alg: "RS256", typ: "JWT" })
        .setIssuer(sa.client_email)
        .setSubject(sa.client_email)
        .setAudience("https://oauth2.googleapis.com/token")
        .setIssuedAt(nowSec)
        .setExpirationTime(nowSec + 3600)
        .sign(privateKey);

      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion,
        }),
      });

      if (!tokenRes.ok) {
        throw new Error(`Service account token exchange failed (${tokenRes.status})`);
      }

      const tokenData = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
      if (!tokenData?.access_token) {
        throw new Error("Service account response missing access_token");
      }
      cachedAdminToken = {
        token: tokenData.access_token,
        expiresAt: Date.now() + Number(tokenData.expires_in || 3600) * 1000,
      };
      return cachedAdminToken.token;
    } finally {
      inflightAdminToken = null;
    }
  })();

  return inflightAdminToken;
}

export function toFirestoreValue(val: any): Record<string, any> {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return { nullValue: null };
    return Number.isInteger(val) && Math.abs(val) <= Number.MAX_SAFE_INTEGER
      ? { integerValue: String(val) }
      : { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) {
    return {
      arrayValue: val.length > 0 ? { values: val.map(toFirestoreValue) } : {},
    };
  }
  if (typeof val === "object") {
    const fields: Record<string, any> = Object.create(null);
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined && isSafePropKey(k)) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields: { ...fields } } };
  }
  return { stringValue: String(val) };
}

export function fromFirestoreValue(val: any): any {
  if (!val || typeof val !== "object") return undefined;
  if ("nullValue" in val) return null;
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("stringValue" in val) return String(val.stringValue);
  if ("timestampValue" in val) return String(val.timestampValue);
  if ("arrayValue" in val) {
    return Array.isArray(val.arrayValue?.values)
      ? val.arrayValue.values.map(fromFirestoreValue)
      : [];
  }
  if ("mapValue" in val) {
    const fields = val.mapValue?.fields || {};
    const out: Record<string, any> = Object.create(null);
    for (const [k, v] of Object.entries(fields)) {
      if (isSafePropKey(k)) {
        out[k] = fromFirestoreValue(v);
      }
    }
    return { ...out };
  }
  return undefined;
}

export function fromFirestoreDoc(docJson: any): Record<string, any> {
  const fields = docJson?.fields || {};
  const result: Record<string, any> = Object.create(null);
  for (const [k, v] of Object.entries(fields)) {
    if (isSafePropKey(k)) {
      result[k] = fromFirestoreValue(v);
    }
  }
  return { ...result };
}

export interface ServerDbAdapter {
  getUserDoc: (ctx: FirestoreRestContext, subPath: string) => Promise<Record<string, any> | null>;
  setUserDoc: (
    ctx: FirestoreRestContext,
    subPath: string,
    data: Record<string, any>,
    options?: { merge?: boolean }
  ) => Promise<void>;
  getLatestMenu: (
    ctx: FirestoreRestContext
  ) => Promise<{ subPath: string; data: Record<string, any> } | null>;
}

let customDbAdapterForTests: ServerDbAdapter | null = null;

export function __setServerDbAdapterForTests(adapter: ServerDbAdapter | null) {
  customDbAdapterForTests = adapter;
}

const defaultAdapter: ServerDbAdapter = {
  async getUserDoc(ctx, subPath) {
    const token = await resolveBearerAuth(ctx);
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(ctx.projectId)}/databases/(default)/documents/users/${encodeURIComponent(ctx.uid)}/${encodeSubPath(subPath)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`Firestore read failed (${res.status}) on ${subPath}`);
    }
    const json = await res.json();
    return fromFirestoreDoc(json);
  },

  async setUserDoc(ctx, subPath, data, options) {
    const token = await resolveBearerAuth(ctx);
    const cleanEntries = Object.entries(data).filter(([k, v]) => v !== undefined && isSafePropKey(k));
    if (options?.merge && cleanEntries.length === 0) {
      return;
    }

    const fields: Record<string, any> = Object.create(null);
    for (const [k, v] of cleanEntries) {
      fields[k] = toFirestoreValue(v);
    }

    const params = new URLSearchParams();
    if (options?.merge) {
      for (const [k] of cleanEntries) {
        const masked = /^[a-zA-Z0-9_]+$/.test(k) ? k : `\`${k.replace(/`/g, "\\`")}\``;
        params.append("updateMask.fieldPaths", masked);
      }
    }

    const qs = params.toString();
    const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(ctx.projectId)}/databases/(default)/documents/users/${encodeURIComponent(ctx.uid)}/${encodeSubPath(subPath)}`;
    const url = qs ? `${base}?${qs}` : base;

    const res = await fetch(url, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ fields: { ...fields } }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Firestore write failed (${res.status}) on ${subPath}: ${errText}`);
    }
  },

  async getLatestMenu(ctx) {
    const token = await resolveBearerAuth(ctx);
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(ctx.projectId)}/databases/(default)/documents/users/${encodeURIComponent(ctx.uid)}:runQuery`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: "menus" }],
          orderBy: [{ field: { fieldPath: "uploadedAt" }, direction: "DESCENDING" }],
          limit: 1,
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Firestore menu query failed (${res.status})`);
    }
    const rows = (await res.json()) as any[];
    const firstDoc = rows.find(r => r?.document)?.document;
    if (!firstDoc?.name) return null;
    const rawName = String(firstDoc.name);
    const marker = `/users/${ctx.uid}/`;
    const encodedMarker = `/users/${encodeURIComponent(ctx.uid)}/`;
    const idx = rawName.indexOf(marker);
    if (idx !== -1) {
      return { subPath: rawName.slice(idx + marker.length), data: fromFirestoreDoc(firstDoc) };
    }
    const eIdx = rawName.indexOf(encodedMarker);
    if (eIdx !== -1) {
      return {
        subPath: decodeURIComponent(rawName.slice(eIdx + encodedMarker.length)),
        data: fromFirestoreDoc(firstDoc),
      };
    }
    return null;
  },
};

export function getServerDb(): ServerDbAdapter {
  return customDbAdapterForTests || defaultAdapter;
}

export function ctxFromUser(user: VerifiedUser): FirestoreRestContext {
  return {
    projectId: user.projectId,
    uid: user.uid,
    idToken: user.idToken,
  };
}
