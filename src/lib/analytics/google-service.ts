import "server-only";
import { createSign } from "node:crypto";
import { secret } from "@/lib/secrets";

// Redial's Google service account (the JSON key saved in Admin -> Settings ->
// Integrations -> Google Workspace), used read-only by the Analytics syncs:
// Search Console and Google Analytics 4. Each Google product needs the
// account's email added as a user (Search Console) or Viewer (GA4).

export type ServiceKey = { client_email: string; private_key: string };

export async function serviceKey(): Promise<ServiceKey | null> {
  try {
    const k = JSON.parse((await secret("GOOGLE_WORKSPACE_SERVICE_ACCOUNT")) ?? "");
    return k.client_email && k.private_key ? k : null;
  } catch {
    return null;
  }
}

export async function serviceToken(key: ServiceKey, scope: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: key.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(key.private_key, "base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, cache: "no-store",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!j.access_token) throw new Error(`Google sign-in failed: ${j.error_description ?? res.status}`);
  return j.access_token;
}

// YYYY-MM-DD, offset in days from today (UTC).
export const dayOffset = (offset: number) => new Date(Date.now() + offset * 86400_000).toISOString().slice(0, 10);
