# Automations canvas: email, SMS and voice on one visual builder

## Why
Today Redial has three separate ways to automate:
- **Call Tree:** a visual canvas, but only for live calls.
- **AI Voice Agents:** outbound calls, scripted with a Call Tree.
- **Staff-only form builders:** Admin → Automation ("rules") and Admin → Communications → Email → Automations, each a single step.

Regular users have no automations at all.

This plan adds **Automations**: the same canvas as Call Tree, with the same three build modes (Visual builder · Build with AI · {} JSON). On it, a person moves through email, SMS, AI calls and every other Redial feature over minutes, hours or weeks. Claude and ChatGPT can build and run these automations through the Redial connector.

## The big decision: one canvas, every channel
**Recommendation: one Automations canvas with blocks for every channel**, not separate email and SMS builders.
- Real follow-ups mix channels, for example: text now, email if no reply, AI call tomorrow, then tell the owner.
- Separate builders would force people to stitch flows together.
- The block library gets channel filters (All · Email · SMS · Voice · CRM · AI), and starters are grouped by channel, so an email-only drip still feels like an "email builder".

## Built separately first, then it becomes the one builder
Jeremy's direction: build Automations **independently from the current builders**, so it can be checked on its own before anything else depends on it.
- **Separate code:** its own code in `src/lib/automations/*` and `src/components/automations/*`, and its own tables.
- **Nothing existing changes:** Call Tree, AI Voice Agents and the admin rules stay exactly as they are while it's being checked.
- **Copied, not shared:** canvas pieces worth keeping (React Flow setup, autosave, versions, AI-builder panel) are copied in and adapted, never shared, so a change here can't break Call Tree.
- **Room for everything later:** the block format is designed from day one to hold everything, including IVR and live-call blocks, inbound and outbound AI voice agents, email, SMS and CRM. After Jeremy has checked it, the last step makes it the **all-in-one builder**:
  - Call Tree (IVR) and AI Voice Agent scripts move onto it
  - the old builders are retired
- **Until then, the two link both ways:**
  - An **"AI call"** block places an outbound AI call with an existing AI Voice Agent and branches on its outcome.
  - Call triggers (missed call, call ended) read from the existing call records.

## What it looks like (same as Call Tree)
- **Header:**
  - Breadcrumb "Automations · Live: version N" and a Saved indicator
  - Issues
  - **Test**: run it on yourself, using the test phone and your own email
  - **People**: who's in it now, where each person is, and remove/skip
  - **Runs**: per-person history, with the path highlighted on the canvas
  - **Insights**: per-block entered / sent / delivered / opened / clicked / replied / failed
  - Versions, Pause/Resume, ⋯ (tidy up, import/export JSON), Publish
- **Left:** block library with search and channel filters.
- **Center:** React Flow canvas, minimap and zoom.
- **Right:** configuration panel (label, block form, where each output goes, checks, delete). With nothing selected it shows the automation's settings:
  - sending line and email "from" name
  - time zone
  - quiet hours
  - re-entry rule: once ever, once per N days, or every time
  - exit goal
  - frequency cap per person
- **Mobile:** list, People and Runs work on phones. Editing on the canvas needs a tablet or desktop, as Call Tree does today.

## Blocks

### Triggers (who enters)
- **Added by hand:** from a contact, lead, client or prospect list selection ("Add to automation"), or by Claude or ChatGPT.
- **CRM:**
  - lead created
  - tag added or removed
  - lead status changed
  - deal added to pipeline
  - stage changed (pick the stage)
  - won / lost
  - deal stalled N days
  - next step overdue
- **Calendar:**
  - booking created / canceled / rescheduled
  - **time before a booking** (for reminders)
  - no-show
  - event starts
- **Calls:**
  - missed call
  - call ended, with filters on line, duration and outcome
  - voicemail left
  - AI Voice Agent outcome (booked, not interested, callback requested…)
  - Call Tree "Start automation" block
- **Messages:**
  - text received, optionally with a keyword (e.g. "PRICING")
  - email received
  - email opened or link clicked
- **Echo / Video:**
  - recording summary ready
  - video meeting ended
  - action item created
- **Forms and web:**
  - website / booking form submitted
  - business card lead
  - inbound webhook (REST API, with a workspace key)
- **Schedule:**
  - recurring (every Monday 9am, for a saved audience)
  - date field (birthday, renewal date)
- **Admin only:**
  - waitlist joined
  - signup
  - purchase / subscription started / canceled
  - sign-up fee paid

### Timing and logic
- **Wait:** for a duration, until a time of day or weekday, or until N before/after a date such as a booking.
- **Wait for:**
  - for a reply / open / click / booking / call answered
  - with a timeout
  - outputs: *happened* · *timed out*
- **Split:** conditions on contact, deal, booking or variables, with rules like Call Tree's split.
- **A/B split:** a percentage per branch.
- **Business hours / quiet hours.**
- **Goal:** exit everyone when the goal is reached, e.g. a booking is made or the deal is won.
- **Go to automation.**
- **End.**

### Email
- **Send email:**
  - pick a template, or write inline with the existing block email editor (`src/lib/comms/blocks.ts`)
  - merge fields
  - unsubscribe footer added automatically on marketing sends
  - outputs: sent · skipped (unsubscribed / no email) · failed
- **Email a team member:** an internal alert.

### SMS
- **Send text:**
  - from one of your Redial lines (users) or the platform number (admin)
  - body with merge fields
  - optional picture (MMS)
  - STOP line added on the first marketing text
  - shows a segment count
  - outputs: sent · skipped (opted out / no consent / quiet hours) · failed
- **Text a team member.**

### Voice
- **AI call:**
  - places an outbound AI call with an AI Voice Agent and its script
  - runs the same eligibility check (consent, business landline, calling window, do-not-call)
  - outputs by outcome: booked · interested · not interested · callback · voicemail · no answer · opted out · skipped
- **Call me, then connect:** rings the owner or a team member first, then connects them to the contact (click-to-call bridge).
- **Send to Call Tree:** for inbound callbacks, the contact's next call to the line goes to a chosen tree.

### CRM and work
- Update contact field
- Add / remove tag
- Set lead status
- Create deal
- Move stage (follows the stage checklist)
- Assign owner (round-robin option)
- Log note / activity
- Create task
- Add plan task
- Mark DNC / opt out

### Calendar and video
- **Send booking link.**
- **Create booking / event.**
- **Schedule video meeting:** uses `scheduleMeeting`, which texts and emails the invite with the short link.

### AI
- **AI write:** drafts an email or text from a prompt plus the contact's history, then either sends it or saves it for approval. The model comes from the workspace's AI settings.
- **AI classify reply:** reads the last reply and branches by intent (interested / question / not now / stop).
- **AI summarize:** summarizes the conversation so far into a note.

### Team and data
- **Notify:** in-app / push / email to owner or person.
- **Approval:** pause until a team member approves, with outputs approved · declined · timed out. This is useful for AI-written messages.
- **Set variable.**
- **HTTP request / outgoing webhook.**
- **Look up contact.**

## Rules built in (every block, can't be switched off)
- **Text consent and opt-outs:**
  - line opt-outs and the global STOP list
  - quiet hours in the **recipient's** time zone; sends outside them wait for the next window
  - frequency cap per person across all automations
- **Email:**
  - the unsubscribe list
  - marketing vs. transactional flag per send block (only marketing adds the footer)
  - workspace daily caps, as on `/email` today
- **Voice:**
  - the outbound `eligibility()` check
  - AI disclosure and opt-out stay required in the outbound script
- **Usage and limits:**
  - texts draw from the line's text balance; AI calls draw from AI minutes; email has daily caps
  - when a limit is hit the step waits and the owner is notified, so nothing silently drops
- **Test:**
  - only ever sends to the tester's own phone and email
  - never to real contacts

## How it works under the hood
- **Its own flow format and editor.**
  - `src/lib/automations/schema.ts`: a block registry where each block declares its channel, outputs, config schema, description, default config and summary. Graph checks, the library, the config forms, the AI builder and the connector's catalog are all generated from it, so adding a block (including the later IVR blocks) is a single entry.
  - The editor lives in `src/components/automations/*`, copied from the Call Tree editor and made generic from the start: per-block summaries, per-trigger settings and no phone-specific header buttons.
- **Tables (new, separate from `call_flows`):**
  - `automations`: workspace_id (null = staff/admin), owner, name, draft, draft_rev, status, published_version_id.
  - `automation_versions`: immutable, written by a publish RPC, with a rollback RPC.
  - New `automation_enrollments`: automation, version, contact, status, current block, `wake_at`, variables, entered/exited times, and the reason for exiting.
  - New `automation_steps`: one row per block per person, with an idempotency key so a retried step never sends twice.
  - New `automation_events`: a queue of trigger events.
  - All with RLS through `private.is_member` / `has_role`, and the service role only for the engine.
- **Engine** (`src/lib/automations/engine.ts`):
  - A one-minute cron, `/api/cron/automations`, claims enrollments that are due (`for update skip locked`) and advances each one until it reaches a wait.
  - New events start enrollments right away (`after()`), so speed-to-lead texts go out within seconds rather than at the next cron run.
  - Wait-for-reply resumes come from the existing inbound SMS webhook, inbound email, Resend open/click events, booking writes and outbound call outcomes.
- **Sending reuses what's already there:**
  - email: `sendToRecipients` / `sendEmail`
  - SMS: `sendLineText` / `twilioSms`
  - calls: `callWithAi` / `placeOutboundCall`
  - CRM: `moveDealStage`, `saveContact`
  - plans: `addTask`
  - video: `scheduleMeeting`
  - webhooks: `callWebhook`
  - templates and conditions: `render` / `splitOut` from `flows/eval.ts`
- **Existing admin automations:**
  - `automation_rules` and the single-step email automations get a one-click "Open as canvas" conversion.
  - They keep running until converted, then the old pages are retired.

## Build with AI and JSON
- **Build with AI:** same panel as Call Tree.
  - The block catalog is generated from the registry, as today, so new blocks are known automatically.
  - Prompts like "When a lead comes in, text them in a minute, email the price sheet, AI-call them tomorrow if no reply, and tell me if they book" produce a full flow. You see a diff before applying.
- **JSON:** the same schema, with validation and import/export.
- **Starters:**
  - speed to lead
  - booking reminders (email 24h, text 2h, AI confirm call)
  - missed-call text-back
  - no-show rebook
  - post-meeting recap (video ended, then summary email)
  - re-engage cold leads
  - review request after deal won
  - new client onboarding
  - birthday / renewal
  - keyword text reply (text PRICING, get the sheet)

## Claude and ChatGPT (Redial connector)
One MCP endpoint already serves both. New tools are registered with `defineTool`, so they appear in Claude and ChatGPT automatically.
- **Read:**
  - `automation_blocks`: the catalog and JSON schema, so a model can write valid flows
  - `automation_list`, `automation_get` (draft, issues, live version)
  - `automation_runs` (people, steps, insights)
- **Write (draft only, never live):**
  - `automation_create` (from JSON, a starter, or a plain-English request via Build with AI)
  - `automation_add_block`, `automation_update_block`, `automation_connect`, `automation_delete_block`
  - `automation_validate`
- **High risk (preview, then `confirm_action`):**
  - `automation_publish`
  - `automation_pause` / `automation_resume`
  - `automation_enroll` (shows the count and who)
  - `automation_test` (sends only to the signed-in user)
- Once Call Trees move onto this builder (step 8), they get the same create / add / connect tools.
- Agent accounts (Track C) use these tools with dashboard-set limits.

## Users vs. Admin
- **Users (`/automations`, under Communication, next to Call Tree):**
  - Workspace automations on their own CRM.
  - Sending from their Redial lines and "Name via Redial" email.
  - Their AI Voice Agents.
  - Limits by plan (pricing stays on hold).
- **Admin (`/admin/automation`):**
  - The same canvas on the staff CRM, plus staff-only triggers (waitlist, signup, purchase), the platform number, staff email templates and audiences.
  - A cross-workspace view of all automations with pause/disable for abuse, and the audit log.
- **Both get:** the feature flag `automations`, Insights, and notifications on failures and limits.

## Build order (one approval-gated step each)
1. **The builder on its own, for Jeremy to check (it sends nothing yet):** *(built)*
   - The block registry with every block in this plan. Blocks whose engine isn't built yet are marked "coming soon" but can still be placed and configured.
   - `automations` and `automation_versions` tables with RLS.
   - `/automations` list and editor: canvas, library with channel filters, config panel, checks, autosave, versions, publish.
   - Build with AI, {} JSON, and the starter templates.
   - Visible to staff only (feature flag) until Jeremy signs off.
   - Call Tree and every existing builder untouched.
2. **Engine plus core blocks:**
   - triggers: added by hand, CRM events
   - blocks: wait, split, send email, send text, notify, CRM updates, end
   - Test, People
   - enrollments / steps / events tables
   - *(built)* The database records CRM changes (`automation_events`, only for workspaces with a live automation) and pings `/api/automations/run`; the 1-minute `/api/cron/automations` task wakes waits, and the 5-minute comms cron runs the engine as a fallback. Each step is written before it runs (one row per enrollment, block and visit), so a retry never sends twice. Sends run as the person who published the version, re-checked every time. Blocks marked Soon can't be published.
3. **Wait-for blocks and message events:** reply, open, click, keyword text, email received, quiet hours, goal, A/B.
   - *(built)* New database events: a text to one of the owner's Redial lines (`text_received`) and an open or click on a workspace email (`email_opened` / `email_clicked`, from Resend tracking). A text from an unknown number that matches a keyword or "Text received" trigger creates a lead (source "Text message").
   - *(built)* Triggers: text received (optional line, optional first-word keyword), email opened or clicked, schedule (daily / weekly / monthly, each run recorded once in `automation_runs`), date field (birthday, 9:00 am in the automation's time zone).
   - *(built)* Blocks: Wait for a text reply / email open / email click (with a time-out path; the reply text is kept for later blocks), Wait until a time or weekday in the person's time zone, Business hours, A/B split (stable per person), Goal (anyone who reaches it jumps there and leaves the flow), Go to another automation.
   - Moved later because the data has no workspace or contact yet: email received and form triggers, and Wait for an email reply, a booking or an answered call (inbound email, forms, bookings and Redial calls are staff-only today), plus Wait until around a booking. They stay Soon and can't be published. Renewal dates are dropped until contacts have a renewal field.
4. **Voice and calendar:**
   - AI call block, call triggers (missed / ended / outcome)
   - Call Tree "Start automation" block
   - booking reminders, video meeting
   - *(4a built)* Triggers: missed call, voicemail left, call ended (answered calls, by direction and length), AI Voice Agent result, recording summary ready (for the contact it's attached to, met with, logged on or called), video meeting ended. A missed call, voicemail or answered call from an unknown number creates a lead (source "Phone call").
   - *(4a built)* AI call: the person is queued on the chosen AI Voice Agent (`added_via = 'automation'`), whose dialer does the calling with its own consent, do-not-call, calling-hours and retry rules; the block waits up to 7 days for the result and follows Booked, Interested, Not interested, Callback, Voicemail, No answer, Opted out, Talked (no result) or Skipped. An agent that automations feed isn't marked completed when its list runs out. Wait for "a booking" and the Goal "booked" count an AI agent booking; Wait for "an answered call" works.
   - *(4a built)* Add to calendar (synced to Google / Outlook when connected) and Video meeting invite (hosted by the publisher, linked to the contact, invite by text and/or email). Opt out → "AI calls" adds them to the workspace's do-not-call list.
   - *(4b, built)* Call Tree "Start automation" block (staff preview; `automation_from_call_tree` adds a `call_tree` event, and the engine starts the caller from the automation's "Added by hand" trigger, adding a new lead for unknown callers). "Next call goes to a Call Tree" (`call_tree_next`: one-time, per owner and caller, used by the Redial voice route before the line's own tree; only the publisher's own published inbound trees). "Call me, then connect" (rings the teammate's verified Notifications phone, or the line's forward number for its owner, from a line the publisher owns; they press 1 and `/api/webhooks/twilio/redial/bridge` dials the contact; waits for the call to end, up to a day; holds for quiet hours; skips do-not-call numbers).
   - Moved to step 9: booking triggers, Before a booking, Send booking link and Wait until around a booking (customer workspaces have no booking pages yet; bookings are Redial's own staff calendar).
5. **AI blocks, Build with AI, starters.** *(built; Build with AI and the starters came with step 1 and now include these blocks)*
   - AI writes a message (send now, save as `{{ai.message}}`, or ask for approval first: the draft can be edited before it's sent), AI sorts the reply (the reply that started or woke them, else their latest text) and AI summary (`{{ai.summary}}`, plus a note when chosen). They use Redial's AI key and read only this workspace's CRM and the publisher's own lines.
   - Approval: `automation_approvals`, decided with `automation_decide()` from the Approvals sheet on the Automations page (the notification links to it). AI-written texts sent without approval follow the marketing rules (quiet hours, daily cap, STOP line).
6. **Connector tools for Claude and ChatGPT**, including the missing Call Tree tools. *(built; automation tools are staff-only while automations are in preview)*
   - Read: `automation_blocks` (blocks, outputs, settings, merge fields, starters), `automation_list`, `automation_get`, `automation_runs`, `automation_approvals`.
   - Draft edits (never live until published): `automation_create` (starter, full definition, or a plain-language request through Build with AI), `automation_set_definition`, `automation_add_block`, `automation_update_block`, `automation_connect`, `automation_delete_block`, `automation_validate`. Each save checks the draft revision and returns problems and the page link.
   - Confirm first (preview, then `confirm_action`): `automation_publish`, `automation_pause` / `automation_resume`, `automation_enroll`, `automation_test` (same test mode as the page) and `automation_approval_decide`.
   - Call Trees: `call_tree_blocks`, `call_tree_create` (blank, sample, outbound job or full definition), `call_tree_add_block`, `call_tree_connect`, `call_tree_delete_block`, joining the existing get, update-block, set-voice and publish tools.
   - The page and the connector share one code path (`src/lib/automations/ops.ts` for publish checks, test runs and Build with AI; the pure edit functions in `build.ts`).
7. **Admin:** staff triggers, conversion of old rules and email automations, cross-workspace view, Insights.
   - *(7a, built)* Admin → Automation is the canvas on Redial's own CRM (staff automations: `workspace_id` null, comms.view / comms.manage). Staff-only triggers run: joined the waitlist, new account (adds them to the CRM if needed), purchase or subscription (paid, started, canceled). Texts go from Redial's number (STOP rules as before), email uses staff templates or written text through the staff sender (unsubscribe, tracking), teammates are staff. Texts to Redial's number and opens/clicks on staff email are staff events. Call, voicemail, AI Voice Agent, Call Tree and calendar blocks aren't available to staff yet.
   - The old single-step rules and email automations had nothing in them, so there's no conversion: they're hidden (code and tables stay until step 8's cleanup).
   - *(7b, built)* Insights: an Insights sheet in the editor (7, 30 or 90 days: entered, in progress, finished, removed, failed; people per day; per block ran / skipped / failed and who is waiting there now; why people left early), from `automation_insights()` (RLS applies). The connector's `automation_runs` includes the same 30-day numbers.
   - *(7b, built)* Admin → Automation → All workspaces (`workspaces.view`): every automation on Redial with 30-day numbers (entered, sent, failed steps, last run), platform totals, and a review sheet showing exactly what the live version says plus recent failures. `workspaces.manage` can turn one off for abuse with a reason (`automation_admin_disable`): it's paused, the workspace sees "Turned off by Redial" with the reason, and publish, resume and rollback are refused until staff allow it again (`automation_admin_enable`; it stays paused). Both are written to the audit log.
8. **Become the all-in-one builder** (only after Jeremy's sign-off):
   - add the live-call (IVR) blocks and inbound/outbound AI voice agent blocks to the registry
   - give calls their own run mode in the engine
   - convert existing Call Trees and AI Voice Agent scripts
   - point the old pages at the new builder and retire the old builders
   - *(8a, built)* Phone call automations: an automation that starts with "Incoming call" or "Outbound call answered" holds only phone blocks (every Call Tree block, `call.<type>`, with Call Tree's own forms, outputs and checks; starters "Phone menu" and "Outbound AI call script"). It runs as a linked call tree (`call_flows.automation_id`, only the automation's maker can link one), so the existing call runner, line answering, test calls and AI Voice Agent scripts are unchanged. Test call and Publish sync the linked tree; Publish also publishes the tree for the lines already using it. Lines are chosen in Call Tree ("Lines and calls"), which marks these trees "Made in Automations". Not yet: People and Insights (calls show in Call Tree), switching a tree between incoming and outbound, staff phone automations.
   - *(8b groundwork, built)* Pause and resume: pausing takes the linked tree's published version off (`call_flows.paused_version_id`, a trigger on the automation's status, so Redial staff turning one off does it too): lines answer with their usual screening and AI Voice Agents using it stop dialing; calls in progress finish. Call Tree and the connector can't publish the tree while it's paused. Roll back: the automation goes back to that version and its tree is published again from it for the same lines (maker only, not while paused). AI voice picker in the phone automation's settings (clips are made on publish, as in Call Tree).
   - *(8b, not started)* convert existing Call Trees and agent scripts, then retire the old builders.
9. **Customer bookings, inbox and forms** (not scheduled yet): booking pages for workspaces, inbound email and website forms that reach a workspace's CRM. Then the booking, email received and form triggers, Send booking link and Wait until around a booking run.

## Jeremy's tasks (added as a Plan when we start)
- *(done: Plan created)* Add the Coolify scheduled task for `/api/cron/automations` every minute.
- Turn on open and click tracking for the sending domain in Resend (needed for the email opened / clicked triggers).
- Decide plan limits for automations (when pricing resumes).

## Verification (each step)
- `npx tsc --noEmit`, eslint, `npm test`; schema and engine unit tests (waits, splits, idempotency, quiet hours in other time zones).
- Migrations applied through MCP; RLS tested with two users in two workspaces.
- Real sends only to the Redial test phone (623-273-9220) and Jeremy's own email.
- Playwright at 1440 and 390 for the list, editor, People and Runs.
- Connector tested from Claude: build, validate, publish with confirm, enroll a test contact.
