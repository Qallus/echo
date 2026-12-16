// Coolify's healthcheck: is the app up and answering? Deliberately touches
// nothing else (no database, no secrets), so a slow service elsewhere can't
// get a healthy app restarted.

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}
