// Default to a real camera. Browsers pick the first camera Windows or macOS
// lists, which is often a virtual one (Phone Link's "Windows Virtual Camera",
// OBS, Snap Camera...). Those show a spinner or a lock picture until the
// phone or app is ready, so people think video is broken.

const VIRTUAL = /virtual|phone link|\bobs\b|snap camera|manycam|xsplit|droidcam|epoccam|iriun|\bcamo\b|\bndi\b|mmhmm|nvidia broadcast|continuity/i;
const CHOICES = "lk-user-choices"; // where LiveKit's join screen keeps the last camera
const KEEP = "redial-virtual-camera"; // a virtual camera someone deliberately joined with

export const isVirtualCamera = (label: string) => VIRTUAL.test(label);

async function cameras() {
  const list = await navigator.mediaDevices.enumerateDevices();
  return list.filter((d) => d.kind === "videoinput");
}

// Names are hidden until the site may use the camera: ask once (capped, in
// case a virtual camera never answers), then let it go straight away.
async function withNames() {
  let cams = await cameras();
  if (!cams.length || cams.some((c) => c.label)) return cams;
  try {
    const stream = await Promise.race([
      navigator.mediaDevices.getUserMedia({ video: true }),
      new Promise<null>((r) => setTimeout(() => r(null), 5000)),
    ]);
    stream?.getTracks().forEach((t) => t.stop());
  } catch {
    return cams; // blocked: the join screen explains
  }
  cams = await cameras();
  return cams;
}

/** The camera the join screen should start with, or undefined to leave it alone. */
export async function preferredCamera(): Promise<string | undefined> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return undefined;
  try {
    const cams = await withNames();
    const real = cams.find((c) => c.label && !isVirtualCamera(c.label));
    if (!real) return undefined;
    const saved = JSON.parse(localStorage.getItem(CHOICES) || "{}") as { videoDeviceId?: string };
    const current = cams.find((c) => c.deviceId === saved.videoDeviceId);
    if (current && (!isVirtualCamera(current.label) || localStorage.getItem(KEEP) === current.deviceId)) return current.deviceId;
    // The saved camera is gone or virtual: start with the real one.
    localStorage.setItem(CHOICES, JSON.stringify({ ...saved, videoDeviceId: real.deviceId }));
    return real.deviceId;
  } catch {
    return undefined;
  }
}

/** On join: remember a virtual camera someone picked on purpose. */
export async function rememberCamera(deviceId: string) {
  try {
    const cam = (await cameras()).find((c) => c.deviceId === deviceId);
    if (cam && isVirtualCamera(cam.label)) localStorage.setItem(KEEP, deviceId);
    else localStorage.removeItem(KEEP);
  } catch { /* nothing to remember */ }
}
