"use client";

import { useEffect, useRef, useState } from "react";
import type * as THREE from "three";

// The hero's 3D shot. The kitchen photo is projected onto a simple set
// (counter, back wall, cabinet front) from the camera that took it, so the
// first frame is the photo itself; a modelled phone replaces the photographed
// one in the same pose. Then the camera rises up, over and around the phone and
// comes down until it looks straight onto the screen, in portrait.
//
// Everything is in metres. The photo camera and the phone's pose were fitted
// to the photographed phone's four glass corners (see POSE in acts.tsx):
// focal length 2.414 stage heights, 8.73 degrees above the counter, phone
// turned 29 degrees, one stage height = 0.533 m at the phone.

export type StageBox = { w: number; h: number; stageW: number; stageH: number; stageLeft: number };

const PHONE = { w: 0.0696, h: 0.147, t: 0.0078, r: 0.0093, bezel: 0.002, screenR: 0.0075 };
const FOCAL = 2.414; // stage heights
const UNIT = 0.533; // metres per stage height at the phone
const ELEV = (8.73 * Math.PI) / 180;
const YAW = (-28.95 * Math.PI) / 180;
const DIST = FOCAL * UNIT; // camera to glass centre
// Where the glass centre sits in the photo (fractions of the 16:9 stage).
const AT = { u: 0.65 + (0.0122 * 9) / 16, v: 0.8 - 0.0176 };
const GLASS_Y = PHONE.t;
const BG = [0.055, 0.047, 0.039] as const; // canvas colour, linear-ish

// Lines measured on kitchen.webp (fractions of the image).
const WALL = [[0.3, 0.713], [1.0, 0.74]] as const; // counter meets the tiles
const EDGE = [[0.3, 0.792], [1.0, 0.885]] as const; // counter's front edge

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type Scene3D = {
  three: typeof THREE;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  setMat: THREE.ShaderMaterial;
  phone: THREE.Group;
  screen: THREE.MeshPhysicalMaterial;
  app: THREE.MeshBasicMaterial;
  lock: LockScreen;
  glare: THREE.MeshBasicMaterial;
};

// What the phone shows, from the hero's scroll: the screen lighting up, Redial's
// notifications arriving (0 to 1 each), then the app's live call screen.
export type ScreenState = { lit: number; notes: [number, number, number]; app: number; phase: number };

// Point the camera's axis at its target but show that point at `shift` (NDC):
// a shifted lens, which is how the photo frames the phone off centre.
function shiftLens(camera: THREE.PerspectiveCamera, sx: number, sy: number) {
  camera.updateProjectionMatrix();
  camera.projectionMatrix.elements[8] = -sx;
  camera.projectionMatrix.elements[9] = -sy;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

function photoCamera(three: typeof THREE) {
  const cam = new three.PerspectiveCamera((2 * Math.atan(0.5 / FOCAL) * 180) / Math.PI, 16 / 9, 0.01, 50);
  cam.position.set(0, GLASS_Y + DIST * Math.sin(ELEV), DIST * Math.cos(ELEV));
  cam.lookAt(0, GLASS_Y, 0);
  cam.updateMatrixWorld();
  shiftLens(cam, AT.u * 2 - 1, 1 - AT.v * 2);
  return cam;
}

// Where a pixel of the photo lands on the counter (y = 0).
function ground(three: typeof THREE, cam: THREE.PerspectiveCamera, u: number, v: number) {
  const p = new three.Vector3(u * 2 - 1, 1 - v * 2, 0.5).unproject(cam);
  const d = p.sub(cam.position).normalize();
  const t = -cam.position.y / d.y;
  return cam.position.clone().addScaledVector(d, t);
}

function roundedRect(three: typeof THREE, w: number, h: number, r: number) {
  const s = new three.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// A flat rounded rectangle with 0-1 UVs across its bounds.
function plate(three: typeof THREE, w: number, h: number, r: number) {
  const g = new three.ShapeGeometry(roundedRect(three, w, h, r), 12);
  const pos = g.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) / w + 0.5;
    uv[i * 2 + 1] = pos.getY(i) / h + 0.5;
  }
  g.setAttribute("uv", new three.BufferAttribute(uv, 2));
  return g;
}

// What the screen shows as it wakes: the Redial app's live call screen as
// app-screen.tsx draws it (dark theme), without the transcript yet. Laid out
// in that screen's CSS pixels (about 294 x 640).
function screenTexture(three: typeof THREE, font: string) {
  const W = 294, H = 640, k = 3;
  const c = document.createElement("canvas");
  c.width = W * k;
  c.height = H * k;
  const g = c.getContext("2d")!;
  g.scale(k, k);
  const fg = "#fafafa", muted = "#a1a1a1", line = "rgba(255,255,255,0.1)";
  const rr = (x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  g.fillStyle = "#0a0a0a";
  g.fillRect(0, 0, W, H);
  // Positions measured from app-screen.tsx at desktop size.
  statusBar(g, font);
  // App header.
  g.strokeStyle = fg; g.lineWidth = 1.2; rr(17, 58, 12, 12, 3); g.stroke();
  g.fillStyle = fg; g.font = `600 12px ${font}`; g.fillText("Calls", 36, 68);
  g.fillStyle = "#e5e5e5"; rr(238, 54, 40, 20, 10); g.fill();
  g.fillStyle = "#171717"; g.font = `500 12px ${font}`;
  g.fillText("Live", 258 - g.measureText("Live").width / 2, 68);
  g.fillStyle = line; g.fillRect(0, 84, W, 1);
  // Live call card (before the transcript starts).
  g.fillStyle = "rgba(229,229,229,0.05)"; rr(12, 97, 270, 98, 12); g.fill();
  g.strokeStyle = "rgba(229,229,229,0.4)"; g.lineWidth = 1; g.stroke();
  g.fillStyle = "#e5e5e5"; g.beginPath(); g.arc(30, 119, 5, 0, Math.PI * 2); g.fill();
  g.strokeStyle = fg; g.lineWidth = 1.2; rr(44, 111, 13, 13, 3); g.stroke();
  g.fillStyle = fg; g.font = `600 14px ${font}`; g.fillText("Live: (480) 555-0126", 63, 124);
  g.fillStyle = muted; g.font = `400 12px ${font}`; g.fillText("0:18 · Redial is talking with the caller", 43, 143);
  ["Listen live", "Take over", "Transfer"].forEach((label, i) => {
    const x = 24 + i * 84, bw = 78;
    if (i === 1) { g.fillStyle = "#e5e5e5"; rr(x, 159, bw, 24, 8); g.fill(); g.fillStyle = "#171717"; }
    else { g.strokeStyle = line; rr(x, 159, bw, 24, 8); g.stroke(); g.fillStyle = fg; }
    g.font = `500 12px ${font}`;
    const w = g.measureText(label).width + 16;
    g.fillText(label, x + (bw - w) / 2 + 16, 175);
    g.strokeStyle = i === 1 ? "#171717" : fg; g.lineWidth = 1;
    rr(x + (bw - w) / 2, 165, 11, 11, 2); g.stroke();
  });
  // Tab bar.
  g.fillStyle = line; g.fillRect(0, 571, W, 1);
  g.font = `400 10px ${font}`;
  ["Calls", "Echo", "Ask", "Settings"].forEach((label, i) => {
    const cx = 8 + 69.5 * (i + 0.5);
    g.fillStyle = i === 0 ? fg : muted;
    g.fillText(label, cx - g.measureText(label).width / 2, 607);
    g.strokeStyle = g.fillStyle; g.lineWidth = 1.3; rr(cx - 7, 580, 14, 14, 3); g.stroke();
  });
  g.fillStyle = "rgba(250,250,250,0.8)"; rr(W / 2 - 48, 628, 96, 4, 2); g.fill();
  const t = new three.CanvasTexture(c);
  t.colorSpace = three.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const SW = 294, SH = 640, SK = 3;
const rrect = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, r); };

// Redial's equalizer mark (lucide AudioLines) in a small rounded tile.
function appIcon(g: CanvasRenderingContext2D, x: number, y: number, size: number) {
  g.fillStyle = "#fafafa"; rrect(g, x, y, size, size, size * 0.22); g.fill();
  g.fillStyle = "#0a0a0a";
  const u = size / 16;
  [[3.5, 4], [6.5, 8], [9.5, 6], [12.5, 3]].forEach(([bx, h]) => g.fillRect(x + (bx - 0.7) * u, y + 8 * u - (h * u) / 2, 1.4 * u, h * u));
}

// Status bar as app-screen.tsx draws it: Redial with its icon; the island; Wi-Fi, signal, battery.
function statusBar(g: CanvasRenderingContext2D, font: string) {
  const fg = "#fafafa";
  appIcon(g, 20, 16.5, 16);
  g.fillStyle = fg; g.font = `600 11px ${font}`; g.fillText("Redial", 42, 28.5);
  g.fillStyle = "#000"; rrect(g, SW / 2 - 40, 10, 80, 24, 12); g.fill();
  g.strokeStyle = fg; g.fillStyle = fg; g.lineWidth = 1.3;
  [3, 6].forEach((r) => { g.beginPath(); g.arc(229, 29, r, Math.PI * 1.25, Math.PI * 1.75); g.stroke(); }); // wifi
  g.beginPath(); g.arc(229, 29, 0.9, 0, Math.PI * 2); g.fill();
  [[0, 3], [3.5, 5], [7, 7], [10.5, 9]].forEach(([x, h]) => g.fillRect(241 + x, 29 - h, 2, h)); // signal
  rrect(g, 258, 20, 14, 8, 2); g.stroke(); g.fillRect(259.5, 21.5, 11, 5); g.fillRect(273, 22.5, 1.4, 3); // battery
}

function wrap(g: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// Redial's notifications while the camera comes down: what it is doing with
// this unknown call, newest on top, as Redial sends them to the lock screen.
const NOTES = [
  { title: "Redial answered an unknown number", body: "(480) 555-0126 · Scottsdale, AZ. Your phone stays quiet." },
  { title: "Redial is asking who's calling and why", body: "You'll get the name and the reason before you decide." },
  { title: "Redial is listening for scam signs", body: "Money, pressure, secrecy or a request for codes. You're told right away." },
];

type LockScreen = { tex: THREE.CanvasTexture; draw: (st: ScreenState) => void; key: string };

function lockScreen(three: typeof THREE, font: string): LockScreen {
  const c = document.createElement("canvas");
  c.width = SW * SK;
  c.height = SH * SK;
  const g = c.getContext("2d")!;
  const tex = new three.CanvasTexture(c);
  tex.colorSpace = three.SRGBColorSpace;
  tex.anisotropy = 8;
  const fg = "#fafafa", muted = "#a1a1a1";
  const lock: LockScreen = {
    tex,
    key: "",
    draw(st) {
      const q = (n: number) => Math.round(n * 24) / 24;
      const notes = st.notes.map(q);
      const phase = Math.floor(st.phase * 6);
      const key = `${notes.join()}|${phase}`;
      if (key === lock.key) return;
      lock.key = key;
      g.setTransform(SK, 0, 0, SK, 0, 0);
      const bg = g.createLinearGradient(0, 0, 0, SH);
      bg.addColorStop(0, "#1c1b1a"); bg.addColorStop(1, "#0a0a0a");
      g.fillStyle = bg; g.fillRect(0, 0, SW, SH);
      statusBar(g, font);
      // Time and date.
      g.fillStyle = fg; g.font = `300 64px ${font}`;
      g.fillText("2:14", SW / 2 - g.measureText("2:14").width / 2, 128);
      g.fillStyle = "rgba(250,250,250,0.75)"; g.font = `500 13px ${font}`;
      g.fillText("Tuesday, June 9", SW / 2 - g.measureText("Tuesday, June 9").width / 2, 66);
      // Notifications: each slides in at the top and pushes the older ones down.
      const laid = NOTES.map((n) => {
        g.font = `600 13px ${font}`; const t = wrap(g, n.title, 238);
        g.font = `400 12px ${font}`; const b = wrap(g, n.body, 238);
        return { t, b, h: 38 + t.length * 17 + b.length * 16 };
      });
      NOTES.forEach((_, i) => {
        const a = smooth(notes[i]);
        if (a <= 0) return;
        let y = 162;
        for (let j = i + 1; j < NOTES.length; j++) y += smooth(notes[j]) * (laid[j].h + 8);
        y -= (1 - a) * 18;
        const { t, b, h } = laid[i];
        g.globalAlpha = a;
        g.fillStyle = "rgba(38,38,38,0.92)"; rrect(g, 12, y, 270, h, 16); g.fill();
        g.strokeStyle = "rgba(255,255,255,0.1)"; g.lineWidth = 1; g.stroke();
        appIcon(g, 24, y + 12, 18);
        g.fillStyle = muted; g.font = `500 10px ${font}`;
        g.fillText("REDIAL", 50, y + 25);
        g.fillText("now", 270 - g.measureText("now").width, y + 25);
        g.fillStyle = fg; g.font = `600 13px ${font}`;
        t.forEach((line, k) => g.fillText(line, 24, y + 49 + k * 17));
        g.fillStyle = muted; g.font = `400 12px ${font}`;
        b.forEach((line, k) => g.fillText(line, 24, y + 49 + t.length * 17 + k * 16));
        g.globalAlpha = 1;
      });
      // Redial on the call: a pill with the equalizer moving.
      g.fillStyle = "#171717"; rrect(g, SW / 2 - 78, 540, 156, 34, 17); g.fill();
      g.strokeStyle = "rgba(255,255,255,0.1)"; g.stroke();
      g.fillStyle = "#e5e5e5";
      for (let k = 0; k < 5; k++) {
        const h = 4 + 9 * Math.abs(Math.sin(phase * 0.9 + k * 1.3));
        g.fillRect(SW / 2 - 62 + k * 4, 557 - h / 2, 2, h);
      }
      g.fillStyle = fg; g.font = `500 12px ${font}`;
      g.fillText("Redial is on the call", SW / 2 - 34, 561);
      g.fillStyle = "rgba(250,250,250,0.8)"; rrect(g, SW / 2 - 48, 628, 96, 4, 2); g.fill();
      tex.needsUpdate = true;
    },
  };
  return lock;
}

// The window reflected in the glass at the photo's low angle.
function glareTexture(three: typeof THREE) {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 64, 256);
  grad.addColorStop(0, "#eef1f4");
  grad.addColorStop(0.45, "#cdd5de");
  grad.addColorStop(0.7, "#e2e7ec");
  grad.addColorStop(1, "#bcc5cf");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 256);
  const t = new three.CanvasTexture(c);
  t.colorSpace = three.SRGBColorSpace;
  return t;
}

function shadowTexture(three: typeof THREE) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.filter = "blur(18px)";
  g.fillStyle = "rgba(0,0,0,0.9)";
  g.beginPath();
  g.roundRect(48, 48, 160, 416, 40);
  g.fill();
  return new three.CanvasTexture(c);
}

async function build(canvas: HTMLCanvasElement, font: string): Promise<Scene3D> {
  const three = await import("three");
  const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");

  const renderer = new three.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = three.SRGBColorSpace;
  renderer.toneMapping = three.NoToneMapping;
  renderer.setClearColor(new three.Color(BG[0], BG[1], BG[2]), 1);

  const scene = new three.Scene();
  const pmrem = new three.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  // Warm window light from back right, as in the photo, and a soft fill.
  const sun = new three.DirectionalLight(0xffc58a, 2.2);
  sun.position.set(1.2, 1.0, -1.4);
  scene.add(sun);
  scene.add(new three.AmbientLight(0xffe6cc, 0.25));

  // ---- The set: the photo projected from the camera that took it.
  const photo = photoCamera(three);
  const map = await new three.TextureLoader().loadAsync("/marketing/call-home/kitchen.webp");
  map.colorSpace = three.SRGBColorSpace;
  map.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const projector = new three.Matrix4().multiplyMatrices(photo.projectionMatrix, photo.matrixWorldInverse);
  const setMat = new three.ShaderMaterial({
    uniforms: { uMap: { value: map }, uProjector: { value: projector }, uBlur: { value: 0 }, uDim: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform mat4 uProjector;
      varying vec4 vProj;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vProj = uProjector * wp;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uBlur;
      uniform float uDim;
      varying vec4 vProj;
      void main() {
        vec3 bg = vec3(${BG.join(", ")});
        vec2 uv = vProj.xy / vProj.w * 0.5 + 0.5;
        float inside = step(0.0, vProj.w);
        vec3 c = texture2D(uMap, clamp(uv, 0.0, 1.0), uBlur).rgb;
        c = mix(bg, c, inside);
        gl_FragColor = vec4(mix(c, bg, uDim), 1.0);
        #include <colorspace_fragment>
      }`,
    toneMapped: false,
  });

  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, segs = 24) => {
    // A subdivided quad a-b-c-d, so the projection stays accurate.
    const g = new three.PlaneGeometry(1, 1, segs, segs);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const s = pos.getX(i) + 0.5, t = pos.getY(i) + 0.5;
      const top = a.clone().lerp(b, s), bottom = d.clone().lerp(c, s);
      const p = bottom.lerp(top, t);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    g.computeVertexNormals();
    const m = new three.Mesh(g, setMat);
    m.material.side = three.DoubleSide;
    scene.add(m);
  };
  const along = (p: THREE.Vector3, q: THREE.Vector3, k: number) => p.clone().lerp(q, k);
  const w0 = ground(three, photo, WALL[0][0], WALL[0][1]), w1 = ground(three, photo, WALL[1][0], WALL[1][1]);
  const e0 = ground(three, photo, EDGE[0][0], EDGE[0][1]), e1 = ground(three, photo, EDGE[1][0], EDGE[1][1]);
  // Extend both lines well past the frame on each side.
  const W0 = along(w0, w1, -2), W1 = along(w0, w1, 3), E0 = along(e0, e1, -2), E1 = along(e0, e1, 3);
  const up = new three.Vector3(0, 1.2, 0), down = new three.Vector3(0, -0.9, 0);
  quad(W0, W1, E1, E0); // counter top
  quad(W0.clone().add(up), W1.clone().add(up), W1, W0); // back wall
  quad(E0, E1, E1.clone().add(down), E0.clone().add(down)); // cabinet front

  // ---- The phone.
  const phone = new three.Group();
  const body = new three.Mesh(
    new three.ExtrudeGeometry(roundedRect(three, PHONE.w - 0.003, PHONE.h - 0.003, PHONE.r - 0.0015), {
      depth: PHONE.t - 0.003, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 6, curveSegments: 16,
    }),
    new three.MeshPhysicalMaterial({ color: 0x2b2c2f, metalness: 0.85, roughness: 0.3, clearcoat: 0.4 }),
  );
  body.position.z = 0.0015;
  phone.add(body);
  // Front glass with its black border, and the screen under it.
  const front = new three.Mesh(plate(three, PHONE.w - 0.0012, PHONE.h - 0.0012, PHONE.r - 0.0006),
    new three.MeshPhysicalMaterial({ color: 0x050506, metalness: 0, roughness: 0.06, envMapIntensity: 0.15 }));
  front.position.z = PHONE.t + 0.00005;
  phone.add(front);
  // The lock screen lights first; the app's live call screen fades in over it.
  const lock = lockScreen(three, font);
  const screen = new three.MeshPhysicalMaterial({
    color: 0x0a0a0b, metalness: 0, roughness: 0.04, clearcoat: 0, envMapIntensity: 0.12,
    emissive: 0xffffff, emissiveMap: lock.tex, emissiveIntensity: 0,
  });
  const scr = new three.Mesh(plate(three, PHONE.w - 2 * PHONE.bezel, PHONE.h - 2 * PHONE.bezel, PHONE.screenR), screen);
  scr.position.z = PHONE.t + 0.0001;
  phone.add(scr);
  const app = new three.MeshBasicMaterial({ map: screenTexture(three, font), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const appScr = new three.Mesh(plate(three, PHONE.w - 2 * PHONE.bezel, PHONE.h - 2 * PHONE.bezel, PHONE.screenR), app);
  appScr.position.z = PHONE.t + 0.00012;
  phone.add(appScr);
  const glare = new three.MeshBasicMaterial({ map: glareTexture(three), transparent: true, opacity: 1, depthWrite: false, toneMapped: false });
  const gl = new three.Mesh(plate(three, PHONE.w - 2 * PHONE.bezel, PHONE.h - 2 * PHONE.bezel, PHONE.screenR), glare);
  gl.position.z = PHONE.t + 0.00015;
  phone.add(gl);
  // Side buttons: power on the right, volume on the left.
  const metal = new three.MeshPhysicalMaterial({ color: 0x3a3b3f, metalness: 0.9, roughness: 0.25 });
  const button = (x: number, y: number, len: number) => {
    const b = new three.Mesh(new three.BoxGeometry(0.0012, len, 0.0035), metal);
    b.position.set(x, y, PHONE.t / 2);
    phone.add(b);
  };
  button(PHONE.w / 2 + 0.0004, 0.032, 0.016);
  button(-PHONE.w / 2 - 0.0004, 0.04, 0.011);
  button(-PHONE.w / 2 - 0.0004, 0.025, 0.011);
  // Lie it face up (screen +y, top of the phone away from the camera), turned like the photo's.
  phone.rotation.set(-Math.PI / 2, 0, 0);
  const holder = new three.Group();
  holder.add(phone);
  holder.rotation.y = YAW;
  // Soft contact shadow.
  const shadow = new three.Mesh(new three.PlaneGeometry(PHONE.w * 1.5, PHONE.h * 1.25),
    new three.MeshBasicMaterial({ map: shadowTexture(three), color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.0004;
  holder.add(shadow);
  scene.add(holder);

  const camera = new three.PerspectiveCamera(30, 1, 0.005, 50);
  return { three, renderer, scene, camera, setMat, phone: holder, screen, app, lock, glare };
}

// The camera move. t: 0 = the photo's camera, 1 = straight down onto the
// screen, portrait, at the size of the drawn phone that takes over.
function frame(s: Scene3D, box: StageBox, t: number, st: ScreenState, mobile: boolean, endHeight: number, endShift: number) {
  const { three, camera } = s;
  const fovRad = 2 * Math.atan(box.h / 2 / (FOCAL * box.stageH));
  camera.fov = (fovRad * 180) / Math.PI;
  camera.aspect = box.w / box.h;

  // Distance at which the phone is `endHeight` of the screen tall.
  const endDist = PHONE.h / (endHeight * 2 * Math.tan(fovRad / 2));
  const k = smooth(t);
  const elev = lerp(ELEV, Math.PI / 2 - 0.0001, smooth(clamp01(t * 1.08)));
  const az = lerp(0, YAW, k);
  const dist = lerp(DIST, endDist, k) + 0.35 * Math.sin(Math.PI * t) * (1 - t * 0.3);
  const target = new three.Vector3(0, GLASS_Y, 0);
  camera.position.set(
    dist * Math.cos(elev) * Math.sin(az),
    GLASS_Y + dist * Math.sin(elev),
    dist * Math.cos(elev) * Math.cos(az),
  );
  // Up turns from the world's up to the phone's top, so it ends in portrait.
  const top = new three.Vector3(Math.sin(-YAW), 0, -Math.cos(YAW));
  camera.up.set(0, 1, 0).lerp(top, smooth(clamp01((t - 0.35) / 0.65))).normalize();
  camera.lookAt(target);

  // Lens shift: from where the photo frames the phone to the drawn phone's spot.
  const px = box.stageLeft + AT.u * box.stageW, py = AT.v * box.stageH;
  const sx0 = (px / box.w) * 2 - 1, sy0 = 1 - (py / box.h) * 2;
  shiftLens(camera, lerp(sx0, 0, k), lerp(sy0, mobile ? -endShift : 0, k));

  s.setMat.uniforms.uBlur.value = 4.5 * smooth(clamp01(t * 1.3));
  s.setMat.uniforms.uDim.value = 0.35 * k;
  s.lock.draw(st);
  s.screen.emissiveIntensity = st.lit;
  s.app.opacity = st.app;
  // A lit screen outshines the window's reflection.
  s.glare.opacity = (1 - smooth(clamp01(t * 2.2))) * (1 - 0.75 * st.lit);
  // Looking straight down, the room's lights would bloom across the glass.
  s.scene.environmentIntensity = lerp(0.55, 0.04, smooth(clamp01(t * 1.6)));
  s.renderer.setSize(box.w, box.h, false);
  s.renderer.render(s.scene, camera);
}

export function PhoneScene({ box, t, screen, visible, mobile, endHeight, endShift, onReady }: {
  box: StageBox; t: number; screen: ScreenState; visible: number; mobile: boolean; endHeight: number; endShift: number;
  onReady: (ok: boolean) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [s, setS] = useState<Scene3D | null>(null);
  const ready = useRef(onReady);
  useEffect(() => { ready.current = onReady; });

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let live = true;
    let made: Scene3D | null = null;
    build(canvas, getComputedStyle(document.body).fontFamily)
      .then((x) => { made = x; if (live) { setS(x); ready.current(true); } else x.renderer.dispose(); })
      .catch(() => ready.current(false));
    return () => { live = false; made?.renderer.dispose(); };
  }, []);

  useEffect(() => {
    if (s && visible > 0) frame(s, box, t, screen, mobile, endHeight, endShift);
  }, [s, box, t, screen, visible, mobile, endHeight, endShift]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" style={{ opacity: visible }} />;
}
