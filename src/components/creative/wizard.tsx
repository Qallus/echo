"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, AudioLines, Check, Loader2, Mic, MicOff, RefreshCw, Sparkles, WandSparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MultiCombobox } from "@/components/ui/multi-combobox";
import { Textarea } from "@/components/ui/textarea";
import { useDictation } from "@/hooks/use-dictation";
import { chooseVariation, makeVariation, startCreative } from "@/lib/creative/actions";
import { improvePrompt } from "@/lib/creative/editor-actions";
import type { IdeaRecording } from "@/lib/creative/data";
import { TEMPLATES, type Brief } from "@/lib/creative/layout";
import { ALL_SIZES, CAMPAIGN_PACK, DEFAULT_SIZES, PRINT_PACK, sizeById } from "@/lib/creative/sizes";
import { CREATIVE_TYPES, type BrandKit, type Business } from "@/lib/creative/types";
import { InspirationStep, type Upload } from "./inspiration-step";
import { WhoStep, type Goal } from "./who-step";
import { cn } from "@/lib/utils";

type Slot = { state: "busy" | "done" | "error"; versionId?: string; error?: string };
const STEPS = ["What", "Who", "Inspiration", "Idea", "Pick one"] as const;
const GROUPS = [...new Set(ALL_SIZES.map((s) => s.group))];
const renderUrl = (v: string, size: string, max = 720) => `/api/creative/render?v=${v}&size=${size}&max=${max}`;

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

// New Design: what to make and its sizes, who it's for (staff: Redial or a CRM
// business; everyone else designs for themselves, so that step is skipped),
// inspiration, the idea (typed, spoken or from an Echo recording), then up to
// three variations to pick from (as many as their AI pictures allow).
export function DesignWizard({ businesses, kits, recordings, staff, picturesLeft }: {
  businesses: Business[]; kits: BrandKit[]; recordings: IdeaRecording[]; staff: boolean; picturesLeft: number | null;
}) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [type, setType] = useState("ad");
  const [sizes, setSizes] = useState<string[]>(DEFAULT_SIZES.ad);
  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState<string | null>(null);
  const [creativeId, setCreativeId] = useState<string | null>(null);
  const [brief, setBrief] = useState<Brief | null>(null);
  const [writing, setWriting] = useState(false);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [preview, setPreview] = useState<string>("");
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [goal, setGoal] = useState<Goal>("own");
  const [businessKey, setBusinessKey] = useState<string | null>(null);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [improving, setImproving] = useState(false);

  // Speaking adds after whatever is already typed.
  const before = useRef("");
  const dictation = useDictation((heard) => setPrompt(`${before.current}${heard}`));
  const talk = () => {
    if (!dictation.listening) before.current = prompt && !prompt.endsWith(" ") ? `${prompt} ` : prompt;
    dictation.toggle();
  };

  const improve = async () => {
    setImproving(true);
    setError(null);
    const r = await improvePrompt(prompt);
    setImproving(false);
    if (r.ok) setPrompt(r.data); else setError(r.error);
  };

  const pickType = (t: string) => { setType(t); setSizes(DEFAULT_SIZES[t] ?? ["square"]); };
  const toggleSize = (id: string) => setSizes((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const paint = (id: string, which: number[]) => {
    setSlots((s) => { const next = [...s]; for (const i of which) next[i] = { state: "busy" }; return next; });
    for (const i of which) {
      makeVariation(id, i).then((r) => setSlots((s) => {
        const next = [...s];
        next[i] = r.ok ? { state: "done", versionId: r.data.versionId } : { state: "error", error: r.error };
        return next;
      }));
    }
  };

  const pictures = picturesLeft === null ? 3 : Math.min(3, Math.max(picturesLeft, 0));
  const generate = async () => {
    setError(null);
    if (!pictures) { setError("You have no AI pictures left."); return; }
    setStep(4);
    setWriting(true);
    setSlots([0, 1, 2].map((i): Slot => (i < pictures ? { state: "busy" } : { state: "error", error: "Not painted: no AI pictures left for this one." })));
    setPreview(sizes[0]);
    const inspiration = uploads.flatMap((u) => (u.state === "done" && u.path ? [u.path] : []));
    const r = await startCreative({ type, sizes, prompt, style, goal, businessKey: goal === "own" ? null : businessKey, inspiration, recordingId });
    setWriting(false);
    if (!r.ok) { setError(r.error); setStep(3); setSlots([]); return; }
    setCreativeId(r.data.id);
    setBrief(r.data.brief);
    paint(r.data.id, [0, 1, 2].slice(0, pictures));
  };

  const keep = async (versionId: string) => {
    if (!creativeId) return;
    setSaving(versionId);
    const r = await chooseVariation(creativeId, versionId);
    setSaving(null);
    if (!r.ok) { setError(r.error); return; }
    router.push(`/design/${creativeId}`);
  };

  const busy = writing || slots.some((s) => s.state === "busy");

  return (
    <div className="space-y-6">
      <ol className="flex flex-wrap items-center gap-2 text-sm">
        {STEPS.map((label, i) => ({ label, i })).filter(({ i }) => staff || i !== 1).map(({ label, i }, n) => (
          <li key={label} className={cn("flex items-center gap-2 rounded-full border px-3 py-1", i === step ? "border-foreground font-medium" : "text-muted-foreground")}>
            <span className={cn("grid size-5 place-items-center rounded-full text-xs", i < step ? "bg-foreground text-background" : "bg-muted")}>{i < step ? <Check className="size-3" /> : n + 1}</span>
            {label}
          </li>
        ))}
      </ol>

      {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}

      {step === 0 && (
        <section className="space-y-6">
          <div className="space-y-2">
            <h2 className="font-semibold">What are you making?</h2>
            <div className="flex flex-wrap gap-2">
              {CREATIVE_TYPES.map((t) => (
                <Button key={t.id} size="sm" variant={type === t.id ? "default" : "outline"} onClick={() => pickType(t.id)}>{t.label}</Button>
              ))}
            </div>
          </div>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Sizes</h2>
              <span className="flex flex-col items-end gap-1 sm:flex-row">
                <Button size="sm" variant="ghost" onClick={() => setSizes(CAMPAIGN_PACK.every((s) => sizes.includes(s)) ? DEFAULT_SIZES[type] ?? [] : CAMPAIGN_PACK)}>
                  {CAMPAIGN_PACK.every((s) => sizes.includes(s)) ? "Back to the usual sizes" : "Campaign pack (every digital size)"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSizes((x) => PRINT_PACK.every((s) => x.includes(s)) ? x.filter((s) => !PRINT_PACK.includes(s)) : [...new Set([...x, ...PRINT_PACK])])}>
                  {PRINT_PACK.every((s) => sizes.includes(s)) ? "Remove the print pack" : "+ Print pack"}
                </Button>
              </span>
            </div>
            {GROUPS.map((g) => (
              <div key={g} className="space-y-1.5">
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g}</p>
                <div className="flex flex-wrap gap-2">
                  {ALL_SIZES.filter((s) => s.group === g).map((s) => {
                    const on = sizes.includes(s.id);
                    return (
                      <button key={s.id} type="button" onClick={() => toggleSize(s.id)}
                        className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors", on ? "border-foreground bg-muted" : "hover:bg-muted/60")}>
                        <span className="flex size-6 shrink-0 items-center justify-center">
                          <span className="rounded-[2px] border border-current" style={{ width: Math.max(4, 22 * Math.min(1, s.w / s.h)), height: Math.max(4, 22 * Math.min(1, s.h / s.w)) }} />
                        </span>
                        <span><span className="block font-medium">{s.label}</span><span className="block text-xs text-muted-foreground">{s.print ? `${s.print.productName} · ${s.print.inW}×${s.print.inH} in` : `${s.w}×${s.h}`}</span></span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">Print sizes are Ctrl+P products, made with bleed and a safe zone, ready to order.</p>
          </div>
          <div className="flex justify-end">
            <Button onClick={() => setStep(staff ? 1 : 2)} disabled={!sizes.length}>Next <ArrowRight className="size-4" /></Button>
          </div>
        </section>
      )}

      {step === 1 && (
        <WhoStep goal={goal} setGoal={setGoal} businesses={businesses} kits={kits} businessKey={businessKey} setBusinessKey={setBusinessKey}
          onBack={() => setStep(0)} onNext={() => setStep(2)} />
      )}

      {step === 2 && (
        <InspirationStep uploads={uploads} setUploads={setUploads} style={style} setStyle={setStyle} onBack={() => setStep(staff ? 1 : 0)} onNext={() => setStep(3)} />
      )}

      {step === 3 && (
        <section className="space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">Your idea</h2>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={improve} disabled={improving || prompt.trim().length < 5}>
                  {improving ? <Loader2 className="size-4 animate-spin" /> : <WandSparkles className="size-4" />} Improve my idea
                </Button>
                {dictation.supported && (
                  <Button size="sm" variant={dictation.listening ? "default" : "outline"} onClick={talk}>
                    {dictation.listening ? <><MicOff className="size-4" /> Stop</> : <><Mic className="size-4" /> Speak</>}
                  </Button>
                )}
              </div>
            </div>
            <Textarea rows={6} value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={8000}
              placeholder="Example: Taquería La Trokita, $18 TGIF combo (taco, chips and a drink), Fridays only, 1150 S Flower St. Fun, sunny, street-food feel." />
            <p className="text-xs text-muted-foreground">Name the business, the offer, the price and where, if they matter. Only what you write here (or say in the recording) is used for prices, addresses and phone numbers.</p>
          </div>
          <div className="space-y-2">
            <h2 className="font-semibold">Use an Echo recording <span className="font-normal text-muted-foreground">(optional)</span></h2>
            <p className="text-sm text-muted-foreground">Recorded an idea on your phone? Pick it and the AI takes the offer, audience and tone from its summary.</p>
            <MultiCombobox className="md:max-w-xl" label="Recording" placeholder="Search your recordings…" empty="No recordings with a summary."
              options={recordings.map((r) => ({ value: r.id, label: r.title, hint: day(r.createdAt), icon: AudioLines }))}
              value={recordingId ? [recordingId] : []} onChange={(v) => setRecordingId(v.at(-1) ?? null)} />
          </div>
          <div className="flex justify-between">
            <Button variant="outline" onClick={() => setStep(2)}><ArrowLeft className="size-4" /> Back</Button>
            <Button onClick={generate} disabled={prompt.trim().length < 5 && !recordingId}><Sparkles className="size-4" /> Make 3 designs</Button>
          </div>
        </section>
      )}

      {step === 4 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">{writing ? "Writing the brief…" : brief?.title ?? "Pick one"}</h2>
              {brief && <p className="text-sm text-muted-foreground">“{brief.text.headline}” · {brief.text.cta}</p>}
            </div>
            <div className="flex flex-wrap gap-1">
              {sizes.map((s) => (
                <Button key={s} size="sm" variant={preview === s ? "default" : "ghost"} onClick={() => setPreview(s)}>{sizeById(s)?.label}</Button>
              ))}
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {[0, 1, 2].map((i) => {
              const slot = slots[i];
              const tpl = TEMPLATES.find((t) => t.id === brief?.variations[i]?.template);
              const size = sizeById(preview);
              return (
                <div key={i} className="space-y-2 rounded-xl border p-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">Variation {i + 1}</span>
                    <span className="text-xs text-muted-foreground">{tpl?.label}</span>
                  </div>
                  <div className="grid place-items-center overflow-hidden rounded-lg bg-muted" style={{ aspectRatio: size ? `${size.w} / ${size.h}` : "1" }}>
                    {slot?.state === "done" && slot.versionId
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={renderUrl(slot.versionId, preview)} alt={`Variation ${i + 1}`} className="size-full object-contain" />
                      : slot?.state === "error"
                        ? <p className="p-4 text-center text-sm text-destructive">{slot.error}</p>
                        : <span className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> {writing ? "Writing…" : "Painting…"}</span>}
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" className="flex-1" disabled={slot?.state !== "done" || saving !== null} onClick={() => slot?.versionId && keep(slot.versionId)}>
                      {saving === slot?.versionId ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Use this
                    </Button>
                    <Button size="sm" variant="outline" aria-label="New picture" disabled={!creativeId || slot?.state === "busy"} onClick={() => creativeId && paint(creativeId, [i])}>
                      <RefreshCw className="size-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex justify-between">
            <Button variant="outline" disabled={busy} onClick={() => { setStep(3); setSlots([]); setCreativeId(null); setBrief(null); }}><ArrowLeft className="size-4" /> Change the idea</Button>
            <p className="self-center text-xs text-muted-foreground">Each picture takes about 20–60 seconds. The words are added by Redial, so they&apos;re always spelled right.</p>
          </div>
        </section>
      )}
    </div>
  );
}
