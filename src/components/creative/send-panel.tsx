"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Copy, ExternalLink, Loader2, Mail, MessageSquare, Send, Share2, UserRound, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiCombobox } from "@/components/ui/multi-combobox";
import { Pick } from "@/components/ui/pick";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { SendContact, SendData } from "@/lib/creative/data";
import { attachCreative, emailDraft, endTest, savePage, sendSample, shareLink, socialDraft, textDesign } from "@/lib/creative/send-actions";
import { sizeById } from "@/lib/creative/sizes";

type Props = {
  open: boolean; onOpenChange: (open: boolean) => void;
  creative: { id: string; title: string; status: string; sizes: string[]; contact_id: string | null };
  size: string; dirty: boolean; send: SendData;
  /** The design's saved versions (for an A/B test's version B). */
  versions: { id: string; label: string | null; created_at: string }[]; currentVersionId: string | null;
};
type Note = { ok: boolean; text: string; href?: string; link?: string } | null;

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
const roleLabel: Record<string, string> = { lead: "Lead", prospect: "Prospect", client: "Client", partner: "Partner", contact: "Contact" };

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

// One contact, searchable (MultiCombobox kept to a single pick).
function ContactPick({ contacts, value, onChange, show }: { contacts: SendContact[]; value: string; onChange: (id: string) => void; show: (c: SendContact) => string | null }) {
  const options = contacts.flatMap((c) => {
    const hint = show(c);
    return hint ? [{ value: c.id, label: c.company && c.company !== c.name ? `${c.name} · ${c.company}` : c.name, hint, group: roleLabel[c.role] ?? "Contact" }] : [];
  });
  return <MultiCombobox label="Contact" options={options} value={value ? [value] : []} onChange={(v) => onChange(v.at(-1) ?? "")} placeholder="Search contacts…" empty="No contacts with that." />;
}

function Message({ note }: { note: Note }) {
  if (!note) return null;
  return (
    <p role={note.ok ? "status" : "alert"} className={note.ok ? "rounded-lg border border-emerald-500/40 bg-emerald-500/5 px-3 py-2 text-sm" : "rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"}>
      {note.text}{" "}
      {note.href && <Link href={note.href} className="font-medium underline underline-offset-2">{note.link ?? "Open"}</Link>}
    </p>
  );
}

// Sending a design out: social and email drafts, a picture text, the CRM, and
// a landing page. Anything that reaches a person asks once more before it goes.
const pct = (leads: number, views: number) => (views ? `${((leads / views) * 100).toFixed(1)}%` : "–");

// Which side is ahead, said carefully: small numbers often flip.
function verdict(a: { views: number; leads: number }, b: { views: number; leads: number }) {
  if (a.views < 100 || b.views < 100) return "Too early to tell: wait for at least 100 views on each side.";
  const ra = a.leads / a.views, rb = b.leads / b.views;
  if (ra === rb) return "Even so far.";
  const [win, lo, hi] = rb > ra ? ["B", ra, rb] : ["A", rb, ra];
  return lo > 0 && hi / lo < 1.2 ? `${win} is slightly ahead; keep it running for a clearer answer.` : `${win} is ahead.`;
}

export function SendPanel({ open, onOpenChange, creative, size: editorSize, dirty, send, versions, currentVersionId }: Props) {
  const router = useRouter();
  const [size, setSize] = useState(editorSize);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [copied, setCopied] = useState(false);
  const approved = creative.status === "approved" || creative.status === "sent";

  const [post, setPost] = useState(creative.title);
  const [mail, setMail] = useState({ subject: creative.title, heading: "", text: "", button: "Learn more", link: "https://redial.si" });
  const [textTo, setTextTo] = useState("");
  const [textBody, setTextBody] = useState(`${creative.title}\nReply STOP to opt out.`);
  const [attachTo, setAttachTo] = useState(creative.contact_id ?? "");
  const [sampleTo, setSampleTo] = useState(creative.contact_id ?? "");
  const [sample, setSample] = useState({ subject: "We made this for you", text: "Hi {{first_name}},\n\nWe put together an ad for your business. Take a look, and reply if you'd like it in other sizes or for print." });
  const [confirm, setConfirm] = useState<"text" | "sample" | null>(null);
  const [page, setPage] = useState({
    slug: send.page?.slug ?? slugify(creative.title), headline: send.page?.headline ?? creative.title, body: send.page?.body ?? "",
    cta: send.page?.cta ?? "Get in touch", published: send.page?.published ?? false,
    versionB: send.page?.ab?.versionB ?? null, headlineB: send.page?.ab?.headlineB ?? "",
  });
  const ab = send.page?.ab ?? null;
  const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const otherVersions = versions.filter((v) => v.id !== currentVersionId);

  const run = async (key: string, f: () => Promise<Note>) => {
    setBusy(key);
    setNote(null);
    const n = await f();
    setBusy(null);
    setNote(n);
    setConfirm(null);
    if (n?.ok) router.refresh();
  };
  const spin = (key: string) => busy === key && <Loader2 className="size-4 animate-spin" />;
  const contact = (id: string) => send.contacts.find((c) => c.id === id);
  const blocked = dirty ? "Save your changes first." : null;

  const copy = () => run("copy", async () => {
    const r = await shareLink(creative.id, size);
    if (!r.ok) return { ok: false, text: r.error };
    await navigator.clipboard?.writeText(r.data.url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    return { ok: true, text: "Public link copied. Anyone with it can see this picture." };
  });

  return (
    <ResponsivePanel id="design-send" open={open} onOpenChange={onOpenChange} title="Send"
      description={send.staff ? "Share this design: social, email, a picture text, the CRM or its own page." : "Copy a public link to this picture to post or send anywhere."} bodyClassName="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-40 flex-1 space-y-1.5">
          <Label>Size to send</Label>
          <Pick label="Size to send" value={size} onChange={(v) => setSize(v)}
            options={creative.sizes.map((s) => ({ value: s, label: sizeById(s)?.label ?? s }))} />
        </div>
        <Button variant="outline" onClick={copy} disabled={!!blocked || !!busy}>{spin("copy") || (copied ? <Check className="size-4" /> : <Copy className="size-4" />)} Copy public link</Button>
      </div>
      {blocked && <p className="text-sm text-muted-foreground">{blocked}</p>}
      <p className="text-xs text-muted-foreground">Designs are private. A public copy of the picture is made only when you share or send it.</p>
      <Message note={note} />

      {send.staff && (
      <Tabs defaultValue="social">
        <TabsList className="w-full">
          <TabsTrigger value="social"><Share2 className="size-4" /> Social</TabsTrigger>
          <TabsTrigger value="email"><Mail className="size-4" /> Email</TabsTrigger>
          <TabsTrigger value="text"><MessageSquare className="size-4" /> Text</TabsTrigger>
          <TabsTrigger value="crm"><UserRound className="size-4" /> CRM</TabsTrigger>
          <TabsTrigger value="page"><Globe className="size-4" /> Page</TabsTrigger>
        </TabsList>

        <TabsContent value="social" className="space-y-3 pt-3">
          <p className="text-sm text-muted-foreground">Makes a draft post with this picture in Admin → Social. Pick the accounts and publish it there.</p>
          <Field label="Post" htmlFor="send-post"><Textarea id="send-post" rows={4} value={post} onChange={(e) => setPost(e.target.value)} maxLength={5000} /></Field>
          <Button disabled={!!blocked || !!busy} onClick={() => run("social", async () => {
            const r = await socialDraft(creative.id, size, post);
            return r.ok ? { ok: true, text: "Draft post saved.", href: "/admin/social", link: "Open Social" } : { ok: false, text: r.error };
          })}>{spin("social") || <Share2 className="size-4" />} Save draft post</Button>
        </TabsContent>

        <TabsContent value="email" className="space-y-3 pt-3">
          <p className="text-sm text-muted-foreground">Makes a draft email template with this picture at the top. Edit, test and send it from Communications.</p>
          <Field label="Subject" htmlFor="send-subject"><Input id="send-subject" value={mail.subject} maxLength={300} onChange={(e) => setMail({ ...mail, subject: e.target.value })} /></Field>
          <Field label="Heading (optional)" htmlFor="send-heading"><Input id="send-heading" value={mail.heading} maxLength={200} onChange={(e) => setMail({ ...mail, heading: e.target.value })} /></Field>
          <Field label="Text (optional)" htmlFor="send-text" hint="Merge fields like {{first_name}} work here."><Textarea id="send-text" rows={4} value={mail.text} onChange={(e) => setMail({ ...mail, text: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Button" htmlFor="send-button"><Input id="send-button" value={mail.button} maxLength={60} onChange={(e) => setMail({ ...mail, button: e.target.value })} /></Field>
            <Field label="Link" htmlFor="send-link"><Input id="send-link" type="url" value={mail.link} onChange={(e) => setMail({ ...mail, link: e.target.value })} /></Field>
          </div>
          <Button disabled={!!blocked || !!busy} onClick={() => run("email", async () => {
            const r = await emailDraft(creative.id, size, mail);
            return r.ok ? { ok: true, text: "Draft email saved.", href: "/admin/communications?tab=email", link: "Open Email" } : { ok: false, text: r.error };
          })}>{spin("email") || <Mail className="size-4" />} Save draft email</Button>
        </TabsContent>

        <TabsContent value="text" className="space-y-3 pt-3">
          <p className="text-sm text-muted-foreground">Texts the picture (MMS) to one contact from Redial&apos;s number. Numbers that replied STOP can&apos;t be texted. It&apos;s logged on their record.</p>
          <ContactPick contacts={send.contacts} value={textTo} onChange={setTextTo} show={(c) => c.phone} />
          <Field label="Message" htmlFor="send-sms"><Textarea id="send-sms" rows={3} value={textBody} maxLength={1500} onChange={(e) => setTextBody(e.target.value)} /></Field>
          {!approved && <p className="text-sm text-muted-foreground">Approve the design to send it to people.</p>}
          {confirm === "text"
            ? (
              <div className="space-y-2 rounded-lg border p-3 text-sm">
                <p>Text this picture to <strong>{contact(textTo)?.name}</strong> at {contact(textTo)?.phone}?</p>
                <div className="flex gap-2">
                  <Button size="sm" disabled={!!busy} onClick={() => run("text", async () => {
                    const r = await textDesign(creative.id, textTo, size, textBody);
                    return r.ok ? { ok: true, text: r.data.message } : { ok: false, text: r.error };
                  })}>{spin("text") || <Send className="size-4" />} Yes, send it</Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
                </div>
              </div>
            )
            : <Button disabled={!!blocked || !!busy || !approved || !textTo || !textBody.trim()} onClick={() => setConfirm("text")}><MessageSquare className="size-4" /> Text picture…</Button>}
        </TabsContent>

        <TabsContent value="crm" className="space-y-5 pt-3">
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Attach to a contact</h3>
            <p className="text-sm text-muted-foreground">Links this design to their record and adds a note to their timeline.</p>
            <ContactPick contacts={send.contacts} value={attachTo} onChange={setAttachTo} show={(c) => c.email ?? c.phone ?? roleLabel[c.role] ?? "Contact"} />
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={!!busy || !attachTo || attachTo === creative.contact_id} onClick={() => run("attach", async () => {
                const r = await attachCreative(creative.id, attachTo);
                return r.ok ? { ok: true, text: `Attached to ${contact(attachTo)?.name}.`, href: `/admin/contacts/${attachTo}`, link: "Open contact" } : { ok: false, text: r.error };
              })}>{spin("attach") || <UserRound className="size-4" />} Attach</Button>
              {creative.contact_id && (
                <Button variant="ghost" disabled={!!busy} onClick={() => run("detach", async () => {
                  const r = await attachCreative(creative.id, null);
                  setAttachTo("");
                  return r.ok ? { ok: true, text: "Removed from the contact." } : { ok: false, text: r.error };
                })}>Remove</Button>
              )}
            </div>
            {creative.contact_id && <p className="text-xs text-muted-foreground">Attached to {contact(creative.contact_id)?.name ?? "a contact"}.</p>}
          </section>

          <section className="space-y-3 border-t pt-4">
            <h3 className="text-sm font-semibold">Send sample to prospect</h3>
            <p className="text-sm text-muted-foreground">Emails them their own ad. Unsubscribed people are skipped. It&apos;s logged on their record.</p>
            <ContactPick contacts={send.contacts} value={sampleTo} onChange={setSampleTo} show={(c) => c.email} />
            <Field label="Subject" htmlFor="sample-subject"><Input id="sample-subject" value={sample.subject} maxLength={300} onChange={(e) => setSample({ ...sample, subject: e.target.value })} /></Field>
            <Field label="Note above the picture" htmlFor="sample-text"><Textarea id="sample-text" rows={4} value={sample.text} onChange={(e) => setSample({ ...sample, text: e.target.value })} /></Field>
            {!approved && <p className="text-sm text-muted-foreground">Approve the design to send it to people.</p>}
            {confirm === "sample"
              ? (
                <div className="space-y-2 rounded-lg border p-3 text-sm">
                  <p>Email this design to <strong>{contact(sampleTo)?.name}</strong> at {contact(sampleTo)?.email}?</p>
                  <div className="flex gap-2">
                    <Button size="sm" disabled={!!busy} onClick={() => run("sample", async () => {
                      const r = await sendSample(creative.id, sampleTo, size, sample);
                      return r.ok ? { ok: true, text: r.data.message, href: `/admin/contacts/${sampleTo}`, link: "Open contact" } : { ok: false, text: r.error };
                    })}>{spin("sample") || <Send className="size-4" />} Yes, send it</Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
                  </div>
                </div>
              )
              : <Button disabled={!!blocked || !!busy || !approved || !sampleTo || !sample.subject.trim()} onClick={() => setConfirm("sample")}><Mail className="size-4" /> Send sample…</Button>}
          </section>
        </TabsContent>

        <TabsContent value="page" className="space-y-3 pt-3">
          <p className="text-sm text-muted-foreground">A simple public page with this picture, your words and a form. People who fill it in become leads in the CRM, and you get a notification.</p>
          <Field label="Link" htmlFor="page-slug" hint={`redial.si/d/${page.slug || "…"}`}>
            <Input id="page-slug" value={page.slug} maxLength={60} onChange={(e) => setPage({ ...page, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} />
          </Field>
          <Field label="Headline" htmlFor="page-headline"><Input id="page-headline" value={page.headline} maxLength={160} onChange={(e) => setPage({ ...page, headline: e.target.value })} /></Field>
          <Field label="Text (optional)" htmlFor="page-body"><Textarea id="page-body" rows={3} value={page.body} maxLength={2000} onChange={(e) => setPage({ ...page, body: e.target.value })} /></Field>
          <Field label="Form button" htmlFor="page-cta"><Input id="page-cta" value={page.cta} maxLength={40} onChange={(e) => setPage({ ...page, cta: e.target.value })} /></Field>
          <section className="space-y-3 rounded-lg border p-3">
            <div>
              <h4 className="text-sm font-medium">A/B test (optional)</h4>
              <p className="text-xs text-muted-foreground">Half the visitors see version B instead (each person always sees the same one). Views and leads are counted for each side, so you can keep the one that works better.</p>
            </div>
            <Field label="Version B">
              <Pick label="Version B" value={page.versionB ?? ""} onChange={(v) => setPage({ ...page, versionB: v || null })}
                options={[{ value: "", label: otherVersions.length ? "No test" : "No test (save another version first)" },
                  ...otherVersions.map((v) => ({ value: v.id, label: `${v.label || "Version"} · ${when(v.created_at)}` }))]} />
            </Field>
            {page.versionB && (
              <Field label="Headline B (optional)" htmlFor="page-headline-b" hint="Leave empty to test only the picture.">
                <Input id="page-headline-b" value={page.headlineB} maxLength={160} onChange={(e) => setPage({ ...page, headlineB: e.target.value })} />
              </Field>
            )}
            {ab && (
              <div className="space-y-2">
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted-foreground"><tr><th className="text-left font-normal">Since {when(ab.startedAt)}</th><th className="text-right font-normal">Views</th><th className="text-right font-normal">Leads</th><th className="text-right font-normal">Rate</th></tr></thead>
                  <tbody>
                    {(["a", "b"] as const).map((k) => (
                      <tr key={k}><td>{k.toUpperCase()}{k === "a" ? " (current)" : ""}</td><td className="text-right tabular-nums">{ab[k].views.toLocaleString()}</td><td className="text-right tabular-nums">{ab[k].leads.toLocaleString()}</td><td className="text-right tabular-nums">{pct(ab[k].leads, ab[k].views)}</td></tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-xs text-muted-foreground">{verdict(ab.a, ab.b)}</p>
                <div className="flex flex-wrap gap-2">
                  {(["a", "b"] as const).map((k) => (
                    <Button key={k} size="sm" variant="outline" disabled={!!busy || (k === "b" && !ab.versionB)} onClick={() => run(`keep-${k}`, async () => {
                      const r = await endTest(creative.id, k);
                      if (r.ok) setPage((p) => ({ ...p, versionB: null, headlineB: "", ...(k === "b" && ab.headlineB ? { headline: ab.headlineB } : {}) }));
                      return r.ok ? { ok: true, text: k === "b" ? "Test ended. Version B is now the design and the page." : "Test ended. The page keeps version A." } : { ok: false, text: r.error };
                    })}>{spin(`keep-${k}`) || <Check className="size-4" />} Keep {k.toUpperCase()}</Button>
                  ))}
                </div>
              </div>
            )}
          </section>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={page.published} onCheckedChange={(on) => setPage({ ...page, published: on })} disabled={!approved && !page.published} />
            Live (anyone with the link can see it)
          </label>
          {!approved && <p className="text-sm text-muted-foreground">Approve the design to put its page live.</p>}
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={!!blocked || !!busy} onClick={() => run("page", async () => {
              const r = await savePage(creative.id, { ...page, size });
              return r.ok ? { ok: true, text: page.published ? "Page saved and live." : "Page saved (not live)." } : { ok: false, text: r.error };
            })}>{spin("page") || <Globe className="size-4" />} Save page</Button>
            {send.page?.published && (
              <Button variant="outline" render={<a href={`/d/${send.page.slug}`} target="_blank" rel="noreferrer" />} nativeButton={false}><ExternalLink className="size-4" /> Open page</Button>
            )}
          </div>
          {send.page && <p className="text-xs text-muted-foreground">{send.page.views.toLocaleString()} views · {send.page.leads.toLocaleString()} leads</p>}
        </TabsContent>
      </Tabs>
      )}
    </ResponsivePanel>
  );
}
