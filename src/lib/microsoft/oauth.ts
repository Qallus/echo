import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { decryptKey } from "@/lib/ai/keys";
import { seal, type Connection } from "@/lib/google/oauth";
import { secrets } from "@/lib/secrets";
import { siteOrigin } from "@/lib/site";
import type { createClient } from "@/lib/supabase/server";

// Connect Outlook: the Microsoft sign-in (OAuth with PKCE) and token refresh.
// Works for personal Microsoft accounts (Outlook.com, Hotmail) and work or
// school Microsoft 365 accounts (the "common" endpoint). The client ID and
// secret come from Admin -> Settings -> Integrations (MICROSOFT_CLIENT_ID /
// MICROSOFT_CLIENT_SECRET). Tokens are stored encrypted in
// account_connections (provider 'microsoft') and only used on the server.
//
// Microsoft has no revoke call for personal accounts: disconnecting deletes
// our tokens, and people remove Redial's access at MICROSOFT_ACCESS_PAGE.

type Db = Awaited<ReturnType<typeof createClient>>;

const AUTHORITY = "https://login.microsoftonline.com/common/oauth2/v2.0";
// The same six permissions set on the Entra app registration.
export const MICROSOFT_CALENDAR_SCOPES = ["openid", "profile", "email", "offline_access", "User.Read", "Calendars.ReadWrite"];
export const MS_STATE_COOKIE = "redial_microsoft_oauth";
export const MS_COOKIE_PATH = "/api/integrations/microsoft";
export const MICROSOFT_ACCESS_PAGE = "https://account.live.com/consent/Manage";

export async function microsoftKeys() {
  const k = await secrets("MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET");
  return k.MICROSOFT_CLIENT_ID && k.MICROSOFT_CLIENT_SECRET ? { id: k.MICROSOFT_CLIENT_ID, secret: k.MICROSOFT_CLIENT_SECRET } : null;
}

export const msRedirectUri = async () => `${await siteOrigin()}/api/integrations/microsoft/callback`;

const b64url = (b: Buffer) => b.toString("base64url");

// The Microsoft sign-in URL, plus what the callback needs to check (kept in a
// short-lived, http-only cookie).
export async function msAuthStart(clientId: string, next: string) {
  const state = b64url(randomBytes(24));
  const verifier = b64url(randomBytes(48));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const url = new URL(`${AUTHORITY}/authorize`);
  url.search = new URLSearchParams({
    client_id: clientId, redirect_uri: await msRedirectUri(), response_type: "code", response_mode: "query",
    scope: MICROSOFT_CALENDAR_SCOPES.join(" "), prompt: "select_account", state,
    code_challenge: challenge, code_challenge_method: "S256",
  }).toString();
  return { url: url.toString(), cookie: JSON.stringify({ state, verifier, next }) };
}

type TokenResponse = { access_token: string; expires_in: number; refresh_token?: string; scope?: string; error?: string; error_description?: string };

export class MicrosoftAuthError extends Error {
  constructor(public code: string, detail?: string) { super(detail ? `${code}: ${detail.split("\r\n")[0]}` : code); }
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const keys = await microsoftKeys();
  if (!keys) throw new MicrosoftAuthError("not_configured");
  const res = await fetch(`${AUTHORITY}/token`, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, cache: "no-store",
    body: new URLSearchParams({ client_id: keys.id, client_secret: keys.secret, scope: MICROSOFT_CALENDAR_SCOPES.join(" "), ...body }),
  });
  const json = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok || !json.access_token) throw new MicrosoftAuthError(json.error ?? `http_${res.status}`, json.error_description);
  return json;
}

// Swap the sign-in code for tokens, and read who signed in. Personal accounts
// often have no `mail`, so the sign-in name (their email) is the fallback.
export async function msExchangeCode(code: string, verifier: string) {
  const t = await tokenRequest({ code, code_verifier: verifier, redirect_uri: await msRedirectUri(), grant_type: "authorization_code" });
  const who = await fetch("https://graph.microsoft.com/v1.0/me?$select=id,mail,userPrincipalName", { headers: { authorization: `Bearer ${t.access_token}` }, cache: "no-store" });
  const me = (await who.json().catch(() => ({}))) as { id?: string; mail?: string | null; userPrincipalName?: string };
  return { ...t, sub: me.id ?? null, email: me.mail || me.userPrincipalName || null };
}

// A working access token for this connection, refreshed when it's about to
// expire. Microsoft may send a new refresh token each time; it's kept. A
// revoked or expired grant marks the connection so the person can reconnect.
export async function msAccessToken(db: Db, c: Connection): Promise<string> {
  if (c.access_token && c.expires_at && Date.parse(c.expires_at) - Date.now() > 90_000) return decryptKey(c.access_token);
  if (!c.refresh_token) throw new MicrosoftAuthError("no_refresh_token");
  try {
    const t = await tokenRequest({ refresh_token: decryptKey(c.refresh_token), grant_type: "refresh_token" });
    const expires = new Date(Date.now() + t.expires_in * 1000).toISOString();
    const patch = { access_token: seal(t.access_token), expires_at: expires, ...(t.refresh_token ? { refresh_token: seal(t.refresh_token) } : {}) };
    await db.from("account_connections").update(patch).eq("id", c.id);
    Object.assign(c, patch);
    return t.access_token;
  } catch (e) {
    if (e instanceof MicrosoftAuthError && (e.code === "invalid_grant" || e.code === "interaction_required")) {
      await db.from("account_connections").update({ status: "error", last_error: "Microsoft access was removed or expired. Reconnect Outlook." }).eq("id", c.id);
    }
    throw e;
  }
}
