import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_TRANSCRIBE_BYTES, parseSetting, type TranscriptionSetting } from "./models";
import { TranscriptionAuthError, transcribeWithOpenAI } from "./openai";
import { customerKeys, logUsage, reportKeyFailure } from "@/lib/ai/providers";
import { decryptKey } from "@/lib/ai/keys";
import { generateSummary } from "@/lib/summaries/generate";
import { secret } from "@/lib/secrets";

export async function getTranscriptionSetting(supabase: SupabaseClient): Promise<TranscriptionSetting> {
  const { data } = await supabase.from("platform_settings").select("value").eq("key", "transcription").maybeSingle();
  return parseSetting(data?.value);
}

const STALE_MS = 10 * 60 * 1000; // a job "processing" longer than this is treated as dead

// Marks the recording as transcribing. "running" means a job is already in progress.
export async function startTranscription(supabase: SupabaseClient, recordingId: string): Promise<{ error?: string; running?: boolean }> {
  const { data: rec, error } = await supabase
    .from("recordings").select("id, status, storage_path, updated_at").eq("id", recordingId).maybeSingle();
  if (error || !rec) return { error: "Recording not found or you don't have access." };
  if (!rec.storage_path) return { error: "This recording has no audio to transcribe." };
  if (rec.status === "processing" && Date.now() - Date.parse(rec.updated_at) < STALE_MS) return { running: true };
  const { error: upErr } = await supabase
    .from("recordings").update({ status: "processing", processing_error: null }).eq("id", recordingId);
  return upErr ? { error: upErr.message } : {};
}

// Downloads the audio, transcribes it with the configured provider, and
// replaces the transcript. Runs after the HTTP response (see /api/transcribe).
// afterTranscript runs once the transcript is saved and before the summary
// (video meetings use it to put real names on the speakers); afterSummary once
// the summary is written (video meetings copy it to the CRM timeline).
export async function runTranscription(supabase: SupabaseClient, recordingId: string, opts: { afterTranscript?: () => Promise<void>; afterSummary?: () => Promise<void> } = {}): Promise<void> {
  try {
    const { data: rec, error } = await supabase
      .from("recordings").select("storage_path, duration_sec, workspace_id, summary_template").eq("id", recordingId).single();
    if (error || !rec?.storage_path) throw new Error("This recording has no audio to transcribe.");

    const { data: audio, error: dlErr } = await supabase.storage.from("recordings").download(rec.storage_path);
    if (dlErr || !audio) throw new Error(`Couldn't read the audio file: ${dlErr?.message ?? "not found"}`);
    if (audio.size > MAX_TRANSCRIBE_BYTES) {
      throw new Error(`The audio is ${(audio.size / 1024 / 1024).toFixed(0)} MB; transcription currently handles files up to 25 MB.`);
    }

    const setting = await getTranscriptionSetting(supabase);
    const fileName = rec.storage_path.split("/").pop() ?? "audio.webm";
    const result = await transcribe(supabase, audio, fileName, setting.model, rec.duration_sec, rec.workspace_id, recordingId);
    if (!result.segments.length) throw new Error("No speech was found in this recording.");

    // New segments go after the old ones, then the old ones are removed, so a
    // failure never leaves the recording without a transcript.
    const { data: last } = await supabase
      .from("transcript_segments").select("position").eq("recording_id", recordingId)
      .order("position", { ascending: false }).limit(1).maybeSingle();
    const base = (last?.position ?? -1) + 1;
    for (let i = 0; i < result.segments.length; i += 500) {
      const chunk = result.segments.slice(i, i + 500).map((s, j) => ({ ...s, recording_id: recordingId, position: base + i + j }));
      const { error: insErr } = await supabase.from("transcript_segments").insert(chunk);
      if (insErr) throw new Error(insErr.message);
    }
    if (base > 0) await supabase.from("transcript_segments").delete().eq("recording_id", recordingId).lt("position", base);

    if (result.durationSec && !rec.duration_sec) await supabase.from("recordings").update({ duration_sec: result.durationSec }).eq("id", recordingId);

    if (opts.afterTranscript) await opts.afterTranscript().catch((e) => console.error(`[transcribe] after transcript ${recordingId}:`, e));

    // Summary, action items and highlights, in the template picked when it was
    // saved (Adaptive if none). A failed summary doesn't fail the transcript;
    // it can be generated from the page.
    const gen = await generateSummary(supabase, recordingId, { templateId: rec.summary_template ?? "adaptive" });
    if (gen.error) console.error(`[transcribe] summary for ${recordingId}:`, gen.error);
    else if (opts.afterSummary) await opts.afterSummary().catch((e) => console.error(`[transcribe] after summary ${recordingId}:`, e));

    const { data: summary } = await supabase.from("summaries").select("recording_id").eq("recording_id", recordingId).maybeSingle();
    await supabase.from("recordings").update({
      status: summary ? "generated" : "none",
      processing_error: null,
      ...(result.durationSec && !rec.duration_sec ? { duration_sec: result.durationSec } : {}),
    }).eq("id", recordingId);
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    console.error(`[transcribe] ${recordingId}:`, message);
    await supabase.from("recordings").update({ status: "failed", processing_error: message }).eq("id", recordingId);
  }
}

// The customer's own OpenAI key first (if they've added one), then Echo's.
// Each attempt is logged in ai_usage.
async function transcribe(supabase: SupabaseClient, audio: Blob, fileName: string, model: TranscriptionSetting["model"], durationSec: number, workspaceId: string, recordingId: string) {
  const own = (await customerKeys(supabase, workspaceId)).find((k) => k.provider === "gpt");
  const attempts: { key: string; keyId?: string; source: "own" | "echo" }[] = [];
  if (own) {
    try { attempts.push({ key: decryptKey(own.ciphertext), keyId: own.id, source: "own" }); } catch { /* unreadable key: use Echo's */ }
  }
  const echoKey = await secret("OPENAI_API_KEY");
  if (echoKey) attempts.push({ key: echoKey, source: "echo" });
  if (!attempts.length) throw new Error("Transcription isn't set up: add an OpenAI key in Admin → Settings → Integrations.");

  for (const [i, a] of attempts.entries()) {
    const started = Date.now();
    const usage = { workspaceId, recordingId, feature: "transcription", fallback: i > 0, resolved: { provider: "gpt", modelName: model, keySource: a.source } } as const;
    try {
      const result = await transcribeWithOpenAI(audio, fileName, model, durationSec, a.key);
      void logUsage(supabase, { ...usage, audioSeconds: result.durationSec ?? durationSec, latencyMs: Date.now() - started });
      return result;
    } catch (e) {
      void logUsage(supabase, { ...usage, ok: false, error: e instanceof Error ? e.message : String(e), latencyMs: Date.now() - started });
      if (!(e instanceof TranscriptionAuthError) || !a.keyId || i === attempts.length - 1) throw e;
      await reportKeyFailure(supabase, a.keyId, e);
    }
  }
  throw new Error("Transcription failed.");
}

// Picks up transcriptions a server restart (a deploy) cut off, so a recording
// never sits on "Transcribing…": the scheduled job calls this every few
// minutes with the service-role client. A job counts as cut off once it has
// shown "processing" for STALE_MS; anything older than a day is left alone.
export async function resumeStuckTranscriptions(db: SupabaseClient, max = 2): Promise<string[]> {
  const now = Date.now();
  const { data } = await db.from("recordings").select("id")
    .eq("status", "processing").is("deleted_at", null).not("storage_path", "is", null)
    .lt("updated_at", new Date(now - STALE_MS).toISOString()).gt("updated_at", new Date(now - 24 * 3600_000).toISOString())
    .order("updated_at", { ascending: true }).limit(max);
  const ids: string[] = [];
  for (const { id } of data ?? []) {
    // Touch it first so a second run of the job doesn't pick it up too.
    const { error } = await db.from("recordings").update({ status: "processing", processing_error: null }).eq("id", id).eq("status", "processing");
    if (!error) ids.push(id);
  }
  return ids;
}
