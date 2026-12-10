// Video settings (platform_settings "video"), safe for the browser too.

export type VideoLimits = {
  open: boolean; // Video is open to users (off: staff only)
  who: "everyone" | "bolt_on"; // once open: every signed-in person, or only people with the Video bolt-on
  maxPeople: number; // people in one meeting at once
  recording: boolean; // users (not just staff) may record meetings
};

export const DEFAULT_VIDEO_LIMITS: VideoLimits = { open: false, who: "everyone", maxPeople: 10, recording: true };

export function readVideoLimits(value: unknown): VideoLimits {
  const v = (value && typeof value === "object" ? value : {}) as Partial<Record<keyof VideoLimits, unknown>>;
  const n = Number(v.maxPeople);
  return {
    open: v.open === true,
    who: v.who === "bolt_on" ? "bolt_on" : "everyone",
    maxPeople: Number.isInteger(n) && n >= 2 && n <= 50 ? n : DEFAULT_VIDEO_LIMITS.maxPeople,
    recording: v.recording !== false,
  };
}
