// The services whose credentials can be set in Admin -> Settings ->
// Integrations. Each field's key is the same name as its Coolify variable, so
// a value set in the dashboard replaces the Coolify one and a blank falls back
// to it. `secret` fields are masked; others (IDs, numbers, addresses) show.

export type Field = { key: string; label: string; secret?: boolean; placeholder?: string; help?: string; required?: boolean };
export type Service = { id: string; name: string; description: string; fields: Field[]; testable?: boolean };

export const SERVICES: Service[] = [
  {
    id: "twilio", name: "Twilio", description: "Texts, calls and the admin browser phone, plus notification texts.", testable: true,
    fields: [
      { key: "TWILIO_ACCOUNT_SID", label: "Account SID", placeholder: "AC…", required: true },
      { key: "TWILIO_AUTH_TOKEN", label: "Auth token", secret: true, required: true },
      { key: "TWILIO_FROM_NUMBER", label: "Phone number", placeholder: "+14805550100", required: true },
      { key: "TWILIO_API_KEY_SID", label: "API key SID (browser phone)", placeholder: "SK…" },
      { key: "TWILIO_API_KEY_SECRET", label: "API key secret (browser phone)", secret: true },
      { key: "TWILIO_TWIML_APP_SID", label: "TwiML App SID (browser phone)", placeholder: "AP…" },
      { key: "ECHO_CALL_LINE", label: "Echo call line number (members' Call & record)", placeholder: "+14805550111", help: "A second Twilio number, not the notification number." },
      { key: "TWILIO_SIP_DOMAIN", label: "SIP domain (desk phones)", placeholder: "redial-xxxx.sip.twilio.com", help: "Set by Admin > Redial > Set up desk phones." },
      { key: "TWILIO_SIP_DOMAIN_SID", label: "SIP domain SID (desk phones)", placeholder: "SD…" },
      { key: "TWILIO_SIP_CREDENTIAL_LIST_SID", label: "SIP credential list SID (desk phones)", placeholder: "CL…" },
    ],
  },
  {
    id: "resend", name: "Resend", description: "Every email Echo sends, and inbound email for the Inbox.", testable: true,
    fields: [
      { key: "RESEND_API_KEY", label: "API key", secret: true, placeholder: "re_…", required: true },
      { key: "EMAIL_FROM", label: "From address", placeholder: "Echo <hello@redial.si>", required: true },
      { key: "RESEND_REPLY_TO", label: "Reply-to address", placeholder: "hello@redial.si" },
      { key: "RESEND_WEBHOOK_SECRET", label: "Inbound webhook signing secret", secret: true, placeholder: "whsec_…" },
    ],
  },
  {
    id: "stripe", name: "Stripe", description: "Checkout, subscriptions, refunds and promo codes.", testable: true,
    fields: [
      { key: "STRIPE_SECRET_KEY", label: "Secret key", secret: true, placeholder: "sk_live_… or sk_test_…", required: true },
      { key: "STRIPE_WEBHOOK_SECRET", label: "Webhook signing secret", secret: true, placeholder: "whsec_…", required: true },
    ],
  },
  {
    id: "openai", name: "OpenAI", description: "Transcription (recordings and calls), ChatGPT in Ask Echo, backup summaries.", testable: true,
    fields: [{ key: "OPENAI_API_KEY", label: "API key", secret: true, placeholder: "sk-…", required: true }],
  },
  {
    id: "anthropic", name: "Anthropic", description: "Claude: summaries and Ask Echo.", testable: true,
    fields: [
      { key: "ANTHROPIC_API_KEY", label: "API key", secret: true, placeholder: "sk-ant-…", required: true },
      { key: "ANTHROPIC_WORKSPACE_ID", label: "Workspace ID", placeholder: "wrkspc_…" },
    ],
  },
  { id: "xai", name: "xAI", description: "Grok in Ask Echo and backup summaries.", testable: true, fields: [{ key: "XAI_API_KEY", label: "API key", secret: true, placeholder: "xai-…", required: true }] },
  { id: "gemini", name: "Google Gemini", description: "Gemini in Ask Echo and backup summaries.", testable: true, fields: [{ key: "GEMINI_API_KEY", label: "API key", secret: true, required: true }] },
  { id: "openrouter", name: "OpenRouter", description: "Many models through one key.", testable: true, fields: [{ key: "OPENROUTER_API_KEY", label: "API key", secret: true, placeholder: "sk-or-…", required: true }] },
  { id: "moonshot", name: "Moonshot (Kimi)", description: "Kimi in Ask Echo.", testable: true, fields: [{ key: "MOONSHOT_API_KEY", label: "API key", secret: true, required: true }] },
  {
    id: "linkedin", name: "LinkedIn", description: "Admin -> Social: post as your LinkedIn profile right away, and as the Redial company page once LinkedIn approves the Community Management API. From the LinkedIn developer app (products: Sign In with LinkedIn using OpenID Connect, Share on LinkedIn). Redirect URL: https://redial.si/api/integrations/linkedin/callback. Steps: Plans -> Social posting: LinkedIn.",
    fields: [
      { key: "LINKEDIN_CLIENT_ID", label: "Client ID", required: true },
      { key: "LINKEDIN_CLIENT_SECRET", label: "Client secret", secret: true, required: true },
      { key: "LINKEDIN_COMPANY_PAGES", label: "Company page posting approved?", placeholder: "yes, once the Community Management API is approved", help: "Then click Connect LinkedIn again to add the company page." },
      { key: "LINKEDIN_API_VERSION", label: "API version (optional)", placeholder: "202610", help: "LinkedIn's monthly API version (YYYYMM). Leave blank for the default." },
    ],
  },
  {
    id: "meta", name: "Meta (Facebook & Instagram)", description: "Admin -> Social: post to the Redial Facebook Page and its linked Instagram business account. From the Meta developer app (type Business, Facebook Login for Business). Valid OAuth redirect URI: https://redial.si/api/integrations/meta/callback. Works for Pages you admin while the app is in development; App Review is needed before going live. Steps: Plans -> Social posting: Facebook and Instagram.",
    fields: [
      { key: "META_APP_ID", label: "App ID", required: true },
      { key: "META_APP_SECRET", label: "App secret", secret: true, required: true },
      { key: "META_GRAPH_VERSION", label: "Graph API version (optional)", placeholder: "v23.0", help: "Leave blank for the default." },
    ],
  },
  {
    id: "cron", name: "Scheduled jobs", description: "Protects /api/cron/comms (automations and reminders). Generate one here and put the same value in the Coolify scheduled task.",
    fields: [{ key: "CRON_SECRET", label: "Cron secret", secret: true, required: true }],
  },
  {
    id: "redial", name: "Redial voice gateway", description: "AI call screening. The voice gateway (voice-gateway/ in the repo, its own Coolify service) streams calls to xAI; it uses the xAI key above.",
    fields: [
      { key: "REDIAL_GATEWAY_URL", label: "Gateway URL", placeholder: "wss://voice.redial.si", required: true },
      { key: "REDIAL_GATEWAY_SECRET", label: "Shared secret (same value in the gateway's Coolify variables)", secret: true, required: true },
      { key: "REDIAL_AI_APP_SID", label: "AI participant TwiML App SID (AP…), for conference routing", placeholder: "AP…" },
      { key: "MIRROR_TRANSCRIBE_MODEL", label: "Mirror live transcription model (OpenAI; uses the OpenAI key above)", placeholder: "gpt-4o-transcribe" },
    ],
  },
  {
    id: "livekit", name: "LiveKit (video calls)", description: "Video meetings in Redial. LiveKit is open source and runs as its own Coolify service (server, egress for recordings, and Redis). The API key and secret are the pair in the LiveKit server's config; the webhook URL to set there is https://redial.si/api/webhooks/livekit. Steps: Plans -> Video calls: LiveKit server.",
    fields: [
      { key: "LIVEKIT_URL", label: "Server URL", placeholder: "wss://video.redial.si", required: true },
      { key: "LIVEKIT_API_KEY", label: "API key", placeholder: "API…", required: true },
      { key: "LIVEKIT_API_SECRET", label: "API secret", secret: true, required: true },
      // Recording: egress saves the meeting audio into Supabase Storage over its S3 protocol.
      { key: "VIDEO_S3_ACCESS_KEY_ID", label: "Storage access key ID (recording; Supabase S3 key)" },
      { key: "VIDEO_S3_SECRET_ACCESS_KEY", label: "Storage secret access key (recording)", secret: true },
      { key: "VIDEO_S3_REGION", label: "Storage region (recording)", placeholder: "us-east-1" },
      // Phone dial-in: callers ring this Twilio number, enter the meeting PIN and are put
      // through to the room by the LiveKit SIP service (Admin -> Billing -> Video -> Connect).
      { key: "VIDEO_DIALIN_NUMBER", label: "Dial-in phone number (Twilio, e.g. +16025550100)" },
      { key: "VIDEO_SIP_HOST", label: "LiveKit SIP address (dial-in)", placeholder: "sip.redial.si" },
      { key: "VIDEO_SIP_PASSWORD", label: "SIP password (dial-in; any long random text)", secret: true },
    ],
  },
  {
    id: "google_calendar", name: "Google (Calendar, Gmail, Contacts, Drive)", description: "Lets people connect their Google account: Calendar two-way sync first, then Gmail send, Contacts and Drive. From the Redial Google Cloud project's OAuth client (Web application). Redirect URIs: https://redial.si/api/integrations/google/callback and https://redial.si/api/calendar/google/callback. Setup: docs/Integrations/GOOGLE_CLOUD_TODO.md",
    fields: [
      { key: "GOOGLE_CLIENT_ID", label: "OAuth client ID", placeholder: "….apps.googleusercontent.com", required: true },
      { key: "GOOGLE_CLIENT_SECRET", label: "OAuth client secret", secret: true, required: true },
      { key: "GOOGLE_PICKER_API_KEY", label: "Picker API key (File Manager -> Cloud -> Add from Drive)", placeholder: "AIza…", help: "APIs & Services -> Credentials -> Create credentials -> API key. Restrict it to websites https://redial.si/* and to the Google Picker API. It's used in the browser." },
      { key: "GOOGLE_PROJECT_NUMBER", label: "Project number (Picker app ID)", placeholder: "123456789012", help: "Google Cloud console -> the project's Dashboard (or IAM & Admin -> Settings): Project number." },
    ],
  },
  {
    id: "google_workspace", name: "Google Workspace (Redial's own)", description: "Only for Redial's own @redial.si mailboxes and files (domain-wide delegation); never used for customers. Create the service account in the Redial Google Cloud project, allow its Client ID in admin.google.com, then paste the JSON key here. The same key reads Google Search Console and Google Analytics 4 for Admin -> Analytics (Search and Google Analytics tabs). Steps: docs/Integrations/GOOGLE_API_ACCESS.md §7",
    fields: [
      { key: "GOOGLE_WORKSPACE_ADMIN_EMAIL", label: "Workspace account it acts as", placeholder: "jw@redial.si" },
      { key: "GOOGLE_WORKSPACE_SERVICE_ACCOUNT", label: "Service account JSON key", secret: true },
      { key: "SEARCH_CONSOLE_PROPERTY", label: "Search Console property (Analytics)", placeholder: "sc-domain:redial.si", help: "Add the service account's email as a user on this property in Search Console." },
      { key: "GA4_PROPERTY_ID", label: "Google Analytics 4 property ID (Analytics)", placeholder: "394710303", help: "Google Analytics -> Admin -> Property details: the number, not the G- ID. Add the service account's email as a Viewer in Property access management, and turn on the Google Analytics Data API in its Google Cloud project." },
    ],
  },
  {
    id: "google_maps", name: "Google Maps (Places)", description: "Admin -> Prospects -> Find businesses: search a category and a city on Google Maps and add the businesses as prospects. In the Redial Google Cloud project: turn on \"Places API (New)\" (billing must be on), then APIs & Services -> Credentials -> Create credentials -> API key, restricted to Places API (New). Each page of up to 20 results is billed by Google.",
    fields: [{ key: "GOOGLE_MAPS_API_KEY", label: "API key", secret: true, placeholder: "AIza…", required: true }],
  },
  {
    id: "google_search", name: "Google Programmable Search", description: "Google results for AI agents' web_search tool. Create a search engine at programmablesearchengine.google.com and copy its ID (new engines search only the sites you list, up to 50: business directories like Yelp, BBB and Angi work well); in the Redial Google Cloud project enable the Custom Search API and create an API key restricted to it. 100 searches a day are free, then about $5 per 1,000.",
    fields: [
      { key: "GOOGLE_SEARCH_API_KEY", label: "API key", secret: true, placeholder: "AIza…", required: true },
      { key: "GOOGLE_SEARCH_ENGINE_ID", label: "Search engine ID (cx)", placeholder: "0123456789abcdef0", required: true },
    ],
  },
  {
    id: "tavily", name: "Tavily", description: "Web search built for AI agents: clean results and a short answer. Sign up at app.tavily.com and copy the API key.",
    fields: [{ key: "TAVILY_API_KEY", label: "API key", secret: true, placeholder: "tvly-…", required: true }],
  },
  {
    id: "microsoft_calendar", name: "Microsoft (Outlook, OneDrive, Teams)", description: "Lets people connect a Microsoft account (personal or Microsoft 365): Outlook Calendar two-way sync first, then Outlook mail, Contacts and OneDrive. From the Redial Microsoft Entra app registration. Redirect URIs: https://redial.si/api/integrations/microsoft/callback and https://redial.si/api/calendar/microsoft/callback. Setup: docs/Integrations/MICROSOFT_API_ACCESS.md",
    fields: [
      { key: "MICROSOFT_CLIENT_ID", label: "Application (client) ID", placeholder: "00000000-0000-0000-0000-000000000000", required: true },
      { key: "MICROSOFT_CLIENT_SECRET", label: "Client secret (Value)", secret: true, required: true },
    ],
  },
  {
    id: "mobile", name: "Redial mobile app", description: "Push notifications to the Redial app go through Expo's push service. Optional: only needed if you turn on enhanced push security in your Expo account.",
    fields: [{ key: "EXPO_ACCESS_TOKEN", label: "Expo access token (push security)", secret: true }],
  },
  {
    id: "automation", name: "Automation webhooks", description: "Signs webhook calls from Automation rules (X-Echo-Signature: sha256=HMAC of the body), so the receiver can check they came from Echo.",
    fields: [{ key: "AUTOMATION_WEBHOOK_SECRET", label: "Webhook signing secret", secret: true }],
  },
];

export const SECRET_KEYS = new Set(SERVICES.flatMap((s) => s.fields.map((f) => f.key)));
export const fieldFor = (key: string) => SERVICES.flatMap((s) => s.fields).find((f) => f.key === key);
