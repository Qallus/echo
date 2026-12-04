"use client";

import { useRef, useState } from "react";
import { Drum, Link2 } from "lucide-react";

import { AudioPlayer } from "@/components/studio/audio-player";
import { Button } from "@/components/ui/button";
import { Pick } from "@/components/ui/pick";
import { Input } from "@/components/ui/input";

type LibAudio = { id: string; name: string; url: string | null };

// Background music for the classic studio: a file, a URL or a library track
// (saved beats included). Beats are made in the Sound System tab.
export function BackgroundMusic({
  library,
  onMusic,
  onOpenSoundSystem,
}: {
  library: LibAudio[];
  onMusic: (buffer: AudioBuffer, name: string) => void;
  onOpenSoundSystem?: () => void;
}) {
  const ctxRef = useRef<AudioContext | null>(null);
  const getCtx = () => (ctxRef.current ??= new AudioContext({ sampleRate: 44100 }));

  const [libPick, setLibPick] = useState("");
  const [musicSrc, setMusicSrc] = useState<string | null>(null);

  async function loadDecoded(arrayBuffer: ArrayBuffer, name: string, src: string) {
    const buf = await getCtx().decodeAudioData(arrayBuffer);
    onMusic(buf, name);
    setMusicSrc(src);
  }

  async function pickFile(file: File | null) {
    if (!file) return;
    await loadDecoded(await file.arrayBuffer(), file.name, URL.createObjectURL(file));
  }
  async function pickLibrary(id: string) {
    if (!id) return;
    const a = library.find((x) => x.id === id);
    if (!a?.url) return;
    await loadDecoded(await (await fetch(a.url)).arrayBuffer(), a.name, a.url);
  }
  const [url, setUrl] = useState("");
  const [urlMsg, setUrlMsg] = useState<string | null>(null);
  async function loadUrl() {
    if (!url.trim()) return;
    setUrlMsg("Loading…");
    try {
      const res = await fetch(url.trim());
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await loadDecoded(await res.arrayBuffer(), url.split("/").pop() || "URL track", url.trim());
      setUrlMsg("Loaded.");
    } catch (e) {
      setUrlMsg(`Couldn't load it. The site may not allow other sites to play its audio (${(e as Error).message}).`);
    }
  }

  return (
    <div className="space-y-3">
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">Upload a music file</span>
            <input type="file" accept="audio/*" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} className="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:text-sm file:text-secondary-foreground" />
          </label>
          <div>
            <span className="mb-1 block text-xs text-muted-foreground">…or paste an audio URL</span>
            <div className="flex gap-2">
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/track.mp3" />
              <Button variant="outline" onClick={loadUrl}><Link2 className="h-4 w-4" /> Load</Button>
            </div>
            {urlMsg && <p className="mt-1 text-xs text-muted-foreground">{urlMsg}</p>}
          </div>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">…or pick from library</span>
            <Pick label="Library track" value={libPick} onChange={(v) => { setLibPick(v); void pickLibrary(v); }} options={[{ value: "", label: "Select…" }, ...library.map((a) => ({ value: a.id, label: a.name }))]} />
          </label>
          {musicSrc && <AudioPlayer src={musicSrc} downloadName="background-music" />}
        </div>
      {onOpenSoundSystem && (
        <Button variant="outline" className="w-full" onClick={onOpenSoundSystem}>
          <Drum /> Make a beat in Sound System
        </Button>
      )}
    </div>
  );
}
