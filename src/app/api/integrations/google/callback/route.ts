import { NextResponse, type NextRequest } from "next/server";
import { can, getStaff } from "@/lib/admin/guard";
import { siteOrigin } from "@/lib/site";
import { getPersonalWorkspace, getUser } from "@/lib/data";
import { syncGoogleCalendar } from "@/lib/google/calendar-sync";
import { exchangeCode, PROVIDER_OF, seal, STATE_COOKIE, type GoogleProduct } from "@/lib/google/oauth";
import { createClient } from "@/lib/supabase/server";

// Google sends people back here after the permission screen. Checks the
// state and PKCE verifier from the start route's cookie, swaps the code for
// tokens, stores them encrypted on the person's own connection row, then
// runs the first calendar sync.
export async function GET(req: NextRequest) {
  // Behind the proxy the request URL is the internal address; links use the public one.
  const origin = await siteOrigin();
  const p = req.nextUrl.searchParams;
  let saved: { state?: string; verifier?: string; next?: string; product?: GoogleProduct } = {};
  try { saved = JSON.parse(req.cookies.get(STATE_COOKIE)?.value ?? "{}"); } catch { /* missing or bad cookie */ }
  const next = saved.next ?? "/settings/connections";
  const done = (q: string) => {
    const res = NextResponse.redirect(new URL(`${next}${next.includes("?") ? "&" : "?"}${q}`, origin));
    res.cookies.delete({ name: STATE_COOKIE, path: "/api/integrations/google" });
    return res;
  };

  const product: GoogleProduct = saved.product === "drive" || saved.product === "contacts" || saved.product === "analytics" ? saved.product : "calendar";
  // Drive, Contacts and Analytics are their own connections: no calendar sync.
  const drive = product !== "calendar";
  const tag = product === "calendar" ? "google" : product;
  if (p.get("error")) return done(`error=${tag}_denied`);
  const code = p.get("code"), state = p.get("state");
  if (!code || !state || !saved.state || state !== saved.state || !saved.verifier) return done(`error=${tag}_state`);
  const user = await getUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/settings/connections", origin));
  if (product === "analytics") {
    const staff = await getStaff();
    if (!staff?.mfaVerified || !can(staff, "settings.manage")) return done("error=analytics_denied");
  }

  try {
    const t = await exchangeCode(code, saved.verifier);
    const supabase = await createClient();
    const { data: existing } = await supabase.from("account_connections").select("id, workspace_id, account_id").eq("user_id", user.id).eq("provider", PROVIDER_OF[product]).maybeSingle();
    const sameAccount = existing && existing.account_id === t.sub;
    if (!t.refresh_token && !sameAccount) throw new Error("Google didn't return a refresh token.");
    const row = {
      provider: PROVIDER_OF[product], account_email: t.email, account_id: t.sub, scopes: (t.scope ?? "").split(" ").filter(Boolean).slice(0, 30),
      access_token: seal(t.access_token), expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(),
      ...(t.refresh_token ? { refresh_token: seal(t.refresh_token) } : {}),
      // A different Google account starts fresh; the same one keeps its sync.
      ...(sameAccount || drive ? {} : { sync_token: null, workspace_id: (await getPersonalWorkspace()).id }),
      status: "active", last_error: null,
    };
    const write = existing
      ? await supabase.from("account_connections").update(row).eq("id", existing.id)
      : await supabase.from("account_connections").insert(row);
    if (write.error) throw new Error(write.error.message);
    if (drive) return done(`connected=${product}`);
    if (existing && !sameAccount) await supabase.from("calendar_sync_links").delete().eq("connection_id", existing.id);
    await syncGoogleCalendar(supabase, user.id);
    return done("connected=google");
  } catch (e) {
    console.error("[google-oauth] callback failed:", e instanceof Error ? e.message : e);
    return done(`error=${tag}_failed`);
  }
}
