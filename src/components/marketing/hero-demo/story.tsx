import { PhoneIncoming, User, type LucideIcon } from "lucide-react";
import type { DemoScene } from "./hero-demo";
import { Chat, Choices, clickAt, DarkCall, DarkRow, Fields, Note, Opening, Screen, Thread, Whisper, type SceneProps } from "./phone-kit";
import { slowed } from "./redial-scenes";

// Ready-made scenes for the industry stories: the busy moment, the talk that
// fills in a form, the call put through, and the text. Each page adds its own
// picture with `scene`.

type Says = ["ai" | string, string]; // who ("ai" or the caller's name), words
const chat = (lines: Says[], start = 300, step = 1500) =>
  lines.map(([who, text], i) => (who === "ai" ? { at: start + i * step, who: "ai" as const, text } : { at: start + i * step, who: "caller" as const, name: who, text }));

export function busy(o: { label: string; tint: string; color: string; kicker: string; title: string; rows: [LucideIcon, string, string][]; over: string; from: string; sub: string; fix?: string; fixSub: string }): DemoScene {
  function Busy({ t }: SceneProps) {
    return (
      <Opening t={t} tint={o.tint} kicker={o.kicker} title={o.title} fix={o.fix ?? "{agent} answers"} fixSub={o.fixSub}>
        {o.rows.map(([icon, title, sub], i) => <DarkRow key={title} show={t > 300 + i * 500} icon={icon} title={title} sub={sub} />)}
        <DarkCall show={t > 1500} icon={PhoneIncoming} color={o.color} over={o.over} title={o.from} sub={o.sub} />
      </Opening>
    );
  }
  return { label: o.label, ms: 5200, Scene: Busy, screen: "dark" };
}

export function talk(o: { label: string; title: string; sub: string; lines: Says[]; form: string; icon?: LucideIcon; fields: [string, string][] }): DemoScene {
  function Talk({ t }: SceneProps) {
    return (
      <Screen title={o.title} sub={o.sub}>
        <Chat t={t} lines={chat(o.lines)} />
        <Fields t={t} title={o.form} icon={o.icon ?? User} className="mt-auto" fields={o.fields.map(([label, value], i) => ({ label, value, at: 1900 + i * 900 }))} />
      </Screen>
    );
  }
  return { label: o.label, ms: 6400, Scene: Talk, screen: "light" };
}

export function ring(o: { label: string; title: string; sub: string; lines: Says[]; choices?: { icon: LucideIcon; title: string; sub: string }[]; who: string; text: string }): DemoScene {
  function Ring({ t }: SceneProps) {
    return (
      <Screen title={o.title} sub={o.sub}>
        <Chat t={t} lines={chat(o.lines, 300, 1300)} />
        {o.choices && <Choices picked={t > 2500 ? o.choices[0].title : undefined} items={o.choices} />}
        <div className="mt-auto" />
        <Whisper show={t > 3000} done={t > 4700} who={o.who} text={o.text} />
      </Screen>
    );
  }
  return { label: o.label, ms: 6200, Scene: Ring, screen: "light", cursor: clickAt("press1", 4700) };
}

export function text(o: { label?: string; name: string; color: string; draft: string; reply: string }): DemoScene {
  function Text({ t }: SceneProps) {
    return <Thread t={t} name={o.name} sub="From your business number" color={o.color} draft={o.draft} sentAt={3000} after={[{ at: 4300, text: o.reply }]} />;
  }
  return { label: o.label ?? "Text", ms: 5800, Scene: Text, screen: "light", cursor: clickAt("send-text", 3000) };
}

// A picture of its own, with an optional line at the bottom.
export function scene(label: string, title: string, sub: string, Body: (p: SceneProps) => React.ReactNode, note?: { at: number; text: string }): DemoScene {
  function Picture({ t }: SceneProps) {
    return (
      <Screen title={title} sub={sub}>
        <Body t={t} />
        {note && <Note show={t > note.at} className="mt-auto">{note.text}</Note>}
      </Screen>
    );
  }
  return { label, ms: 5600, Scene: Picture, screen: "light" };
}

export const story = (...scenes: DemoScene[]) => scenes.map(slowed);
