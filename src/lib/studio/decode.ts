// Turns a file or a library URL into audio the mixer can use (browser only).

let ctx: AudioContext | null = null;
const decoder = () => (ctx ??= new AudioContext({ sampleRate: 44100 }));

export async function decodeFile(file: File): Promise<AudioBuffer> {
  return decoder().decodeAudioData(await file.arrayBuffer());
}

export async function decodeUrl(url: string): Promise<AudioBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Couldn't load the audio (${res.status}).`);
  return decoder().decodeAudioData(await res.arrayBuffer());
}
