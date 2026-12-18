import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { resumeStuckTranscriptions, runTranscription } from "@/lib/transcription/run";
import { sendBookingReminders, sendEventReminders } from "@/lib/bookings/reminders";
import { processRuleRuns, queueTimedRules } from "@/lib/automation/run";
import { processDueRuns, queueTimed } from "@/lib/comms/automations";
import { runScheduled } from "@/lib/comms/schedule";
import { processLookupQueue } from "@/lib/prospects/runner";
import { visibilityCron } from "@/lib/analytics/ai-visibility";
import { sendAnalyticsDigest } from "@/lib/analytics/digest";
import { syncGa4 } from "@/lib/analytics/ga4";
import { syncSearchConsole } from "@/lib/analytics/search-console";
import { fillCallCosts } from "@/lib/redial/call-log";
import { fillTextCosts, runLineScheduled } from "@/lib/sms/runner";
import { publishDuePosts } from "@/lib/social/publish";
import { remindExpiringSocial } from "@/lib/social/reminders";
import { sendWeeklySummaries } from "@/lib/redial/alerts";
import { pruneWebhooks, sendDueWebhooks } from "@/lib/api/webhooks";
import { secret } from "@/lib/secrets";
import { createAdminClient } from "@/lib/supabase/admin";
import { endAbandonedMeetings } from "@/lib/video/auto-end";
import { runAutomations } from "@/lib/automations/engine";

// Scheduled job (a Coolify scheduled task every 5 minutes):
//   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://redial.si/api/cron/comms
// No user session: the shared CRON_SECRET is checked, then the service role
// sends scheduled emails and texts that are due, queues time-based
// automations and rules, runs everything that's due, sends booking
// reminders, fills in Twilio's cost for Redial calls that just ended, and
// finishes prospect lookup runs nobody's page is driving, copies Google
// Search Console daily, runs the monthly AI visibility check and sends the
// Monday analytics digest, publishes scheduled social posts, and gives a
// week's notice before a LinkedIn sign-in runs out. Video meetings whose
// room has been empty for 10 minutes are marked ended. Automations (the
// visual builder) get a fallback run in case the 1-minute task is missing.

export const maxDuration = 300;

async function authorized(req: Request) {
  const expected = await secret("CRON_SECRET");
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!expected || !given) return false;
  const a = Buffer.from(expected), b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function run(req: Request) {
  if (!(await authorized(req))) return Response.json({ error: "Not allowed." }, { status: 403 });
  const db = createAdminClient();
  // Transcriptions a restart cut off carry on in the background (the
  // recording's owner is notified when they finish, by the database trigger).
  const resumed = await resumeStuckTranscriptions(db).catch((e) => { console.error("[transcribe resume]", e); return [] as string[]; });
  for (const id of resumed) after(() => runTranscription(db, id));
  // Scheduled sends first, with most of the time budget (big text sends carry on next run).
  const scheduled = await runScheduled(db, 180_000);
  // Customers' scheduled texts from their own lines, and Twilio's price for recent texts.
  const lineTexts = await runLineScheduled(db, 45_000).catch((e) => { console.error("[line texts]", e); return 0; });
  const textCosts = await fillTextCosts(db).catch(() => 0);
  const queued = (await queueTimed(db)) + (await queueTimedRules(db));
  const sent = await processDueRuns(db);
  const rules = await processRuleRuns(db);
  const reminders = (await sendBookingReminders(db)) + (await sendEventReminders(db));
  // Twilio's price for Redial calls that just ended (no-op before the call-log migration).
  const costs = await fillCallCosts(db).catch(() => 0);
  // Sundays: fraud protection weekly summaries for trusted contacts.
  const summaries = await sendWeeklySummaries(db).catch((e) => { console.error("[weekly summary]", e); return 0; });
  // Prospect lookups left running when the page was closed.
  const lookups = await processLookupQueue(db, 60_000).catch((e) => { console.error("[prospect lookups]", e); return 0; });
  // Analytics: Search Console once a day, Google Analytics every 6 hours, the monthly AI visibility check, the Monday digest.
  const search = await syncSearchConsole(db, { system: true }).then((r) => r.rows ?? 0, () => 0);
  const ga4 = await syncGa4(db, { system: true }).then((r) => r.rows ?? 0, () => 0);
  const aiChecks = await visibilityCron(db, 45_000).catch((e) => { console.error("[ai visibility]", e); return 0; });
  const digest = await sendAnalyticsDigest(db).catch((e) => { console.error("[analytics digest]", e); return 0; });
  // Social posts whose time has come (no-op before the social posting migration).
  const social = await publishDuePosts(db).catch((e) => { console.error("[social]", e); return 0; });
  // A week's notice before a LinkedIn sign-in runs out.
  const socialReminders = await remindExpiringSocial(db).catch((e) => { console.error("[social reminders]", e); return 0; });
  // Outgoing webhooks that need another try, and the 30-day log limit.
  const webhooks = await sendDueWebhooks(db, 20_000).catch((e) => { console.error("[webhooks out]", e); return 0; });
  await pruneWebhooks(db);
  // Video meetings nobody ended (room empty for 10 minutes).
  const meetings = await endAbandonedMeetings(db).catch((e) => { console.error("[video auto-end]", e); return 0; });
  // Automations: fallback for the 1-minute /api/cron/automations task.
  const flows = await runAutomations(db, 20_000).catch((e) => { console.error("[automations]", e); return { enrolled: 0, advanced: 0 }; });
  return Response.json({ ok: true, flows, webhooks, transcriptions: resumed.length, scheduled, lineTexts, textCosts, queued, sent, rules, reminders, costs, summaries, lookups, search, ga4, aiChecks, digest, social, socialReminders, meetings });
}

export const GET = run;
export const POST = run;
