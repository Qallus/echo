import { NextResponse, type NextRequest } from "next/server";
import { siteOrigin } from "@/lib/site";
import { getPersonalWorkspace, getUser } from "@/lib/data";
import { seal } from "@/lib/google/oauth";
import { syncOutlookCalendar } from "@/lib/microsoft/calendar-sync";
import { msExchangeCode, MS_COOKIE_PATH, MS_STATE_COOKIE } from "@/lib/microsoft/oauth";
import { createClient } from "@/lib/supabase/server";

// Microsoft sends people back here after sign-in. Checks the state and PKCE
// verifier from the start route's cookie, swaps the code for tokens, and
// stores them encrypted on the person's own connection row (provider
// 'microsoft'), then runs the first calendar sync.
export async function GET(req: NextRequest) {
  // Behind the proxy the request URL is the internal address; links use the public one.
  const origin = await siteOrigin();
  const p = req.nextUrl.searchParams;
  let saved: { state?: string; verifier?: string; next?: string } = {};
  try { saved = JSON.parse(req.cookies.get(MS_STATE_COOKIE)?.value ?? "{}"); } catch { /* missing or bad cookie */ }
  const next = saved.next ?? "/settings/connections";
  const done = (q: string) => {
    const res = NextResponse.redirect(new URL(`${next}${next.includes("?") ? "&" : "?"}${q}`, origin));
    res.cookies.delete({ name: MS_STATE_COOKIE, path: MS_COOKIE_PATH });
    return res;
  };

  if (p.get("error")) return done(p.get("error") === "access_denied" ? "error=microsoft_denied" : "error=microsoft_failed");
  const code = p.get("code"), state = p.get("state");
  if (!code || !state || !saved.state || state !== saved.state || !saved.verifier) return done("error=microsoft_state");
  const user = await getUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/settings/connections", origin));

  try {
    const t = await msExchangeCode(code, saved.verifier);
    if (!t.refresh_token) throw new Error("Microsoft didn't return a refresh token.");
    const supabase = await createClient();
    const { data: existing } = await supabase.from("account_connections").select("id, account_id").eq("user_id", user.id).eq("provider", "microsoft").maybeSingle();
    const sameAccount = existing && existing.account_id === t.sub;
    const row = {
      provider: "microsoft", account_email: t.email, account_id: t.sub, scopes: (t.scope ?? "").split(" ").filter(Boolean).slice(0, 30),
      access_token: seal(t.access_token), refresh_token: seal(t.refresh_token),
      expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(),
      // A different Microsoft account starts fresh; the same one keeps its sync.
      ...(sameAccount ? {} : { sync_token: null, workspace_id: (await getPersonalWorkspace()).id }),
      status: "active", last_error: null,
    };
    const write = existing
      ? await supabase.from("account_connections").update(row).eq("id", existing.id)
      : await supabase.from("account_connections").insert(row);
    if (write.error) throw new Error(write.error.message);
    if (existing && !sameAccount) await supabase.from("calendar_sync_links").delete().eq("connection_id", existing.id);
    await syncOutlookCalendar(supabase, user.id);
    return done("connected=microsoft");
  } catch (e) {
    console.error("[microsoft-oauth] callback failed:", e instanceof Error ? e.message : e);
    return done("error=microsoft_failed");
  }
}
