import Link from "next/link";
import { COMPANY, LegalDoc, type LegalSection } from "@/components/marketing/legal-doc";

export const metadata = {
  title: "Privacy Policy · Redial",
  description: "What Redial collects, why, who processes it, how long we keep it, and the choices you have about your data.",
  alternates: { canonical: "/privacy" },
};

const UPDATED = "December 8, 2026";

const PROVIDERS = [
  { name: "Supabase", purpose: "Database, sign-in and file storage (your audio, transcripts and account data)" },
  { name: "Anthropic", purpose: "Summaries, and Ask Echo answers when you choose Claude" },
  { name: "OpenAI", purpose: "Transcription, backup summaries, and Ask Echo answers when you choose ChatGPT" },
  { name: "Google", purpose: "Backup summaries, and Ask Echo answers when you choose Gemini" },
  { name: "xAI", purpose: "Backup summaries, and Ask Echo answers when you choose Grok" },
  { name: "Moonshot AI", purpose: "Ask Echo answers when you choose Kimi" },
  { name: "OpenRouter", purpose: "Backup summaries, and Ask Echo answers when you choose OpenRouter (it routes the request to a model provider)" },
  { name: "Stripe", purpose: "Payments, invoices and receipts" },
  { name: "Resend", purpose: "Account and notification emails" },
  { name: "Twilio", purpose: "SMS notifications and verification codes" },
  { name: "Our hosting provider", purpose: "Runs the Echo web app (virtual private server)" },
];

const sections: LegalSection[] = [
  {
    id: "who",
    title: "Who we are",
    body: (
      <p>{COMPANY.product} is operated by {COMPANY.name} (&quot;we&quot;, &quot;us&quot;). This policy explains how we handle personal information when you use {COMPANY.site} and its apps, connectors and APIs (the &quot;Service&quot;). For recordings you make, you decide what is recorded and why: we process that content for you.</p>
    ),
  },
  {
    id: "collect",
    title: "What we collect",
    body: (
      <ul>
        <li><strong>Account and profile:</strong> name, email, password (stored hashed by our auth provider), and anything you add to your profile, such as photo, job title, company, phone, time zone and location.</li>
        <li><strong>Your content:</strong> audio you record or upload, transcripts, speaker labels, notes, highlights, summaries, action items and chat messages.</li>
        <li><strong>Notification details:</strong> extra email addresses, phone numbers and browser push subscriptions you add, and your preferences.</li>
        <li><strong>Billing:</strong> plan, orders and invoices. Card details go straight to Stripe; we never see or store full card numbers.</li>
        <li><strong>Usage and device:</strong> sign-in times, actions taken by connected apps (for example, which Echo tools Claude used), IP address, browser type, and error logs.</li>
      </ul>
    ),
  },
  {
    id: "use",
    title: "How we use it",
    body: (
      <ul>
        <li>to provide the Service: record, store, transcribe, summarize, search and share your content;</li>
        <li>to send the emails, texts and push notifications you&apos;ve chosen, plus essential account messages;</li>
        <li>to process payments, prevent fraud and abuse, and keep the Service secure;</li>
        <li>to support you, and to improve the Service using aggregated, de-identified usage information;</li>
        <li>to meet legal obligations.</li>
      </ul>
    ),
  },
  {
    id: "ai",
    title: "AI processing",
    body: (
      <p>To transcribe and summarize, we send the relevant audio or text to the AI provider for that task (listed below), under terms that prohibit using it to train their models. <strong>We do not use your recordings or transcripts to train AI models.</strong></p>
    ),
  },
  {
    id: "sharing",
    title: "Who we share it with",
    body: (
      <>
        <p>We don&apos;t sell or rent personal information, and we don&apos;t share it for cross-context behavioral advertising. We share it only:</p>
        <ul>
          <li>with people you choose: members of a Business workspace you record into, and anyone you send a share link, embed or file to;</li>
          <li>with apps you connect, such as Claude through the Echo connector;</li>
          <li>with the service providers below, who process it for us under contract;</li>
          <li>if required by law, or to protect rights and safety, or as part of a merger or sale of our business (with notice to you).</li>
        </ul>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left"><tr><th className="px-3 py-2 font-medium">Provider</th><th className="px-3 py-2 font-medium">What for</th></tr></thead>
            <tbody className="divide-y">
              {PROVIDERS.map((p) => <tr key={p.name}><td className="px-3 py-2 align-top font-medium">{p.name}</td><td className="px-3 py-2">{p.purpose}</td></tr>)}
            </tbody>
          </table>
        </div>
      </>
    ),
  },
  {
    id: "google-user-data",
    title: "Google user data",
    body: (
      <>
        <p>If you connect a Google account, you choose which features to turn on, and Google shows you each permission before you agree. Depending on those features, we access:</p>
        <ul>
          <li><strong>Google Calendar:</strong> your calendar list and the events Redial creates or syncs, to keep bookings and appointments in step with your calendar;</li>
          <li><strong>Gmail:</strong> permission to send email you write or approve in Redial from your own address. We don&apos;t read your inbox;</li>
          <li><strong>Google Contacts:</strong> names and phone numbers, to show who&apos;s calling and to import contacts you pick;</li>
          <li><strong>Google Drive (File Manager → Cloud):</strong> only files and folders Redial creates for you or that you pick yourself in Google&apos;s file picker, in My Drive or a Shared Drive. Redial lists their names, types, sizes and dates so you can see and open them in Redial, uploads the files you choose into the folder you set as Save to (a &ldquo;Redial&rdquo; folder by default), and creates folders you ask for. It can&apos;t see the rest of your Drive and doesn&apos;t copy your files to its own servers. Drive is connected separately from Calendar;</li>
          <li><strong>Google Docs and Sheets:</strong> only the files Redial creates or that you choose, such as transcripts, summaries and exports;</li>
          <li><strong>Your Google profile:</strong> name, email and photo, to identify the connected account.</li>
        </ul>
        <p>Redial&apos;s use and transfer to any other app of information received from Google APIs will adhere to the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements. We use Google data only to provide the features you turn on. We don&apos;t sell it, don&apos;t use it for advertising, don&apos;t use it to train AI models, and people at Redial don&apos;t read it unless you ask us to for support, it&apos;s needed for security, or the law requires it.</p>
        <p>Access tokens are stored encrypted. You can disconnect Google at any time in Settings → Connected accounts (Calendar) or File Manager → Cloud (Drive), or at <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">myaccount.google.com/permissions</a>. When you disconnect, we delete the stored tokens; copies Redial made for you (for example a synced booking, or files uploaded to your Drive) stay until you delete them.</p>
      </>
    ),
  },
  {
    id: "microsoft-user-data",
    title: "Microsoft user data",
    body: (
      <>
        <p>If you connect a Microsoft account (Outlook.com, Hotmail, or a work or school Microsoft 365 account), you choose which features to turn on, and Microsoft shows you each permission before you agree. Depending on those features, we access:</p>
        <ul>
          <li><strong>Outlook Calendar:</strong> the events on your main Outlook calendar from 30 days ago onward, so they appear in Redial, and the events Redial adds or changes there, to keep bookings and appointments in step with your calendar. Redial never sends meeting invitations;</li>
          <li><strong>Outlook Mail:</strong> permission to send email you write or approve in Redial from your own address. We don&apos;t read your inbox;</li>
          <li><strong>Outlook Contacts:</strong> names and phone numbers, to show who&apos;s calling and to import contacts you pick;</li>
          <li><strong>OneDrive:</strong> only Redial&apos;s own folder (Apps → Redial), for recordings, transcripts, summaries and exports you choose to save there;</li>
          <li><strong>Your Microsoft profile:</strong> name and email, to identify the connected account.</li>
        </ul>
        <p>We use Microsoft data only to provide the features you turn on, as permitted by the <a href="https://learn.microsoft.com/legal/microsoft-apis/terms-of-use" target="_blank" rel="noreferrer">Microsoft APIs Terms of Use</a>. We don&apos;t sell it, don&apos;t use it for advertising, don&apos;t use it to train AI models, and people at Redial don&apos;t read it unless you ask us to for support, it&apos;s needed for security, or the law requires it.</p>
        <p>Access tokens are stored encrypted. You can disconnect Microsoft at any time in Settings → Connected accounts. To also remove Redial&apos;s access from your Microsoft account, go to <a href="https://account.live.com/consent/Manage" target="_blank" rel="noreferrer">account.live.com/consent/Manage</a> (personal accounts) or <a href="https://myapps.microsoft.com" target="_blank" rel="noreferrer">myapps.microsoft.com</a> (work or school accounts). When you disconnect, we delete the stored tokens; copies Redial made for you (for example a synced booking) stay until you delete them.</p>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies",
    body: (
      <>
        <p>Some cookies are necessary: they keep you signed in and secure, and they&apos;re always on. Your browser may also store small preferences locally (for example, a collapsed sidebar or your cookie choice).</p>
        <p>On our public website and sign-up pages, and only if you allow them in the cookie banner, we may also use:</p>
        <ul>
          <li><strong>Analytics cookies</strong> (Google Analytics, Google Tag Manager), to see which pages people read and how they move through the site;</li>
          <li><strong>Advertising cookies</strong> (such as Google Ads, Meta, LinkedIn, TikTok, X, Pinterest and Microsoft Advertising), to measure which ads bring visitors and signups. These networks may use the data under their own privacy policies.</li>
        </ul>
        <p>Nothing in these two groups loads until you choose, and you can change your choice at any time with <strong>Cookie settings</strong> at the bottom of every page. If your browser sends a Global Privacy Control signal, we treat it as a no to advertising cookies. These cookies never run inside your Redial dashboard, and we never share your calls, recordings, messages or contacts with ad networks.</p>
      </>
    ),
  },
  {
    id: "site-analytics",
    title: "Site analytics",
    body: (
      <>
        <p>To understand which pages help and how people find us, our public website counts visits without cookies. For each visit we record the page, the site or campaign link that brought you (for example a search engine or one of our emails), the type of device, and an anonymous code that changes every day. We don&apos;t store your IP address, don&apos;t follow you across other websites, and don&apos;t share this with advertisers.</p>
        <p>If you create an account, we keep the channel that first brought you (such as &quot;search&quot; or &quot;email&quot;) with your account. If your browser sends a Global Privacy Control or Do Not Track signal, we don&apos;t count your visits at all.</p>
      </>
    ),
  },
  {
    id: "retention",
    title: "How long we keep it",
    body: (
      <ul>
        <li>Your content stays until you delete it. Items in Trash can be restored until you permanently delete them.</li>
        <li>When your account is deleted, we delete your content and profile within 30 days. Backups are overwritten on a regular schedule.</li>
        <li>We keep billing records as long as tax and accounting laws require, and security logs for up to 12 months.</li>
      </ul>
    ),
  },
  {
    id: "security",
    title: "Security",
    body: (
      <p>Data is encrypted in transit (HTTPS) and at rest by our storage provider. Access is controlled per workspace by database rules, so recordings are only reachable by people in that workspace. No system is perfectly secure; if a breach affects your personal information, we&apos;ll notify you as the law requires.</p>
    ),
  },
  {
    id: "rights",
    title: "Your choices and rights",
    body: (
      <>
        <p>You can view and edit your profile, change notification settings, export recordings and delete recordings in the app. To delete your whole account, use <Link href="/settings/account#delete">Settings → Account → Delete account</Link>, or see <Link href="/delete-account">other ways to ask</Link>. Depending on where you live (for example California, the EU or the UK), you may also have the right to access, correct, delete or port your personal information, and to object to or restrict certain processing.</p>
        <p>To make a request, email <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>. We&apos;ll verify your identity and reply within 30 days. We won&apos;t discriminate against you for exercising your rights. If a request concerns a recording that someone else made in their workspace, we&apos;ll refer you to them, because they control that content.</p>
      </>
    ),
  },
  {
    id: "sms",
    title: "Text messages",
    body: (
      <p>If you add a phone number, we text it only a verification code and the notifications you turn on. Message and data rates may apply. Reply STOP to opt out, or HELP for help. We don&apos;t share your phone number for marketing.</p>
    ),
  },
  {
    id: "international",
    title: "International transfers",
    body: (
      <p>We&apos;re based in the United States, and our providers may process data in the U.S. and other countries. Where required, we rely on appropriate safeguards such as standard contractual clauses.</p>
    ),
  },
  {
    id: "children",
    title: "Children",
    body: <p>The Service isn&apos;t for anyone under 18, and we don&apos;t knowingly collect personal information from children.</p>,
  },
  {
    id: "changes",
    title: "Changes",
    body: (
      <p>We&apos;ll post updates here and change the date above. If a change is material, we&apos;ll tell you by email or in the Service before it takes effect. See also our <Link href="/terms">Terms of Service</Link>.</p>
    ),
  },
  {
    id: "contact",
    title: "Contact",
    body: <p>{COMPANY.name} · {COMPANY.address} · <a href={COMPANY.phoneHref}>{COMPANY.phone}</a> · <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a></p>,
  },
];

export default function PrivacyPage() {
  return (
    <LegalDoc
      title="Privacy Policy"
      updated={UPDATED}
      intro={<p>We collect what&apos;s needed to run Echo, never sell it, and never use your recordings to train AI.</p>}
      sections={sections}
    />
  );
}
