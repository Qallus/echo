// Design limits (platform_settings "design"), safe for the browser too.

export type DesignLimits = {
  open: boolean; // Design is open to everyone (off: staff only)
  trialDesigns: number; // free designs anyone can start, once
  trialPictures: number; // free AI pictures on the trial, once
  monthlyPictures: number; // AI pictures a month per Design bolt-on
  monthlyCapCents: number; // all Design AI spend this month stops here (staff too)
};

export const DEFAULT_DESIGN_LIMITS: DesignLimits = { open: false, trialDesigns: 3, trialPictures: 9, monthlyPictures: 100, monthlyCapCents: 5000 };

const whole = (v: unknown, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : fallback;

export function readDesignLimits(value: unknown): DesignLimits {
  const v = (value && typeof value === "object" ? value : {}) as Partial<Record<keyof DesignLimits, unknown>>;
  const d = DEFAULT_DESIGN_LIMITS;
  return {
    open: v.open === true,
    trialDesigns: whole(v.trialDesigns, 100, d.trialDesigns),
    trialPictures: whole(v.trialPictures, 1000, d.trialPictures),
    monthlyPictures: whole(v.monthlyPictures, 100_000, d.monthlyPictures),
    monthlyCapCents: whole(v.monthlyCapCents, 10_000_000, d.monthlyCapCents),
  };
}
