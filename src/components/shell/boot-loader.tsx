// The Redial mark with its bars moving like an equalizer. Shown full screen
// while the app opens (src/app/loading.tsx). Pure CSS, so it shows before
// any JavaScript loads; with "reduce motion" on, the bars stay still.

// Each bar's resting height (from the app icon), speed and start offset.
const BARS = [
  { h: 26, speed: "0.9s", delay: "-0.2s" },
  { h: 64, speed: "1.1s", delay: "-0.5s" },
  { h: 100, speed: "0.8s", delay: "-0.1s" },
  { h: 46, speed: "1.2s", delay: "-0.7s" },
  { h: 76, speed: "0.95s", delay: "-0.35s" },
  { h: 26, speed: "1.05s", delay: "-0.6s" },
];

export function BootLoader() {
  return (
    <div role="status" aria-label="Loading Redial" className="boot-in fixed inset-0 z-50 flex items-center justify-center bg-background">
      <div className="flex size-16 items-center justify-center gap-[5px] rounded-[1.1rem] bg-[#0a0a0a] dark:ring-1 dark:ring-white/15">
        {BARS.map((b, i) => (
          <span key={i} className="eq-bar w-[4.5px] rounded-full bg-white"
            style={{ height: `${b.h * 0.72}%`, "--eq-speed": b.speed, "--eq-delay": b.delay } as React.CSSProperties} />
        ))}
      </div>
    </div>
  );
}
