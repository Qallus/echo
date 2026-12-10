import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/safe-next";

// /.well-known: OAuth discovery for the MCP connector (fetched without a session).
// /live-agents: the public Live Agents browse, profiles and how-it-works pages.
// /l: tracked short links in texts and campaigns.
// /d: a design's landing page (lead form).
// /robots.txt, /sitemap.xml, /llms.txt: read by search engines and AI assistants.
const PUBLIC_PATHS = ["/login", "/signup", "/forgot-password", "/auth", "/.well-known", "/book", "/card", "/s", "/live-agents", "/l", "/d", "/m",
  "/robots.txt", "/sitemap.xml", "/llms.txt",
  // Feature, industry and comparison pages, and ad landing pages.
  "/features", "/for", "/vs", "/lp"];
// Signed-in visitors skip these and go where they were headed.
const SIGNED_OUT_ONLY = ["/login", "/signup", "/forgot-password"];
// Marketing pages (exact paths). "/" is always the homepage, signed in or not;
// the dashboard is /home.
const MARKETING = ["/", "/pricing", "/compatibility", "/redial/business", "/home-phone", "/business-phone", "/recording-studio", "/become-a-live-agent", "/faq", "/cart", "/terms", "/privacy", "/developers", "/suspended", "/contact", "/support", "/unsubscribe", "/protect", "/numbers", "/partners", "/phones", "/delete-account", "/trust", "/integrations", "/industries"];

// Refreshes the auth session cookie on every request and sends signed-out
// visitors to /login. API routes check auth themselves and return 401.
export async function updateSession(request: NextRequest) {
  // The page path, for code that serves both dashboards (lib/crm/scope.ts).
  // Server actions post to their page, so they see the same path.
  request.headers.set("x-redial-path", request.nextUrl.pathname);
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    },
  );

  // Keep this call directly after createServerClient (see Supabase SSR docs).
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);

  const path = request.nextUrl.pathname;
  // Share images are served at /opengraph-image-<hash> for pages in a route group.
  const isPublic = MARKETING.includes(path) || PUBLIC_PATHS.some((p) => path === p || path.startsWith(`${p}/`)) || /^\/(opengraph|twitter)-image(-\w+)?$/.test(path);
  if (!signedIn && !isPublic && !path.startsWith("/api/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    // Keep the query: /oauth/consent needs its authorization_id after sign-in.
    const back = path + request.nextUrl.search;
    url.search = back === "/home" ? "" : `?next=${encodeURIComponent(back)}`;
    return NextResponse.redirect(url);
  }
  if (signedIn && SIGNED_OUT_ONLY.includes(path)) {
    return NextResponse.redirect(new URL(safeNext(request.nextUrl.searchParams.get("next")), request.url));
  }
  return response;
}
