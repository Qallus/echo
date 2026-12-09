import type { KitTokens } from "./tokens";
// Design (Marketing -> Design): ads and marketing creative. Called "creatives"
// in code so it doesn't clash with summary designs (src/lib/designs).

export const CREATIVE_TYPES = [
  { id: "ad", label: "Ad" },
  { id: "social", label: "Social post" },
  { id: "story", label: "Story" },
  { id: "email", label: "Email header" },
  { id: "sms", label: "SMS / MMS" },
  { id: "hero", label: "Landing hero" },
  { id: "flyer", label: "Flyer" },
  { id: "display", label: "Display ad" },
  { id: "print", label: "Print" },
] as const;
export type CreativeType = (typeof CREATIVE_TYPES)[number]["id"];

export const CREATIVE_STATUSES = [
  { id: "draft", label: "Draft" },
  { id: "approved", label: "Approved" },
  { id: "scheduled", label: "Scheduled" },
  { id: "sent", label: "Sent" },
  { id: "archived", label: "Archived" },
] as const;
export type CreativeStatus = (typeof CREATIVE_STATUSES)[number]["id"];

export const CREATIVE_SOURCES = [
  { id: "prompt", label: "Prompt" },
  { id: "recording", label: "Echo idea" },
  { id: "upload", label: "Upload" },
] as const;
export type CreativeSource = (typeof CREATIVE_SOURCES)[number]["id"];

export type Creative = {
  id: string;
  title: string;
  type: CreativeType;
  status: CreativeStatus;
  goal: "own" | "their_business" | "pitch_redial";
  source: CreativeSource;
  prompt: string | null;
  sizes: string[];
  tags: string[];
  brand_kit_id: string | null;
  contact_id: string | null;
  recording_id: string | null;
  current_version_id: string | null;
  scheduled_at: string | null;
  created_at: string;
  updated_at: string;
  /** Signed URL of the cover image, if there is one. */
  cover: string | null;
  business: string | null;
  brandKit: string | null;
};

export const typeLabel = (t: string) => CREATIVE_TYPES.find((x) => x.id === t)?.label ?? t;
export const statusLabel = (s: string) => CREATIVE_STATUSES.find((x) => x.id === s)?.label ?? s;
export const sourceLabel = (s: string) => CREATIVE_SOURCES.find((x) => x.id === s)?.label ?? s;

export type BrandKit = {
  id: string;
  name: string;
  website: string | null;
  contact_id: string | null;
  logo_path: string | null;
  /** Signed URL of the logo. */
  logo: string | null;
  colors: Partial<{ bg: string; fg: string; accent: string; accentFg: string }>;
  voice: string | null;
  notes: string | null;
  is_default: boolean;
  updated_at: string;
  version: number;
  /** Imported design tokens (see tokens.ts). */
  tokens: Partial<KitTokens>;
  /** Uploaded font files for designs: storage path and family name. */
  fonts: KitFonts;
  /** Button shape and headline case. */
  components: KitComponents;
  imagery: KitImagery;
  copy: KitCopy;
};

export type KitFont = { family: string; path: string };
export type KitFonts = { heading?: KitFont | null; body?: KitFont | null; licensed?: boolean };
export type ButtonShape = "pill" | "rounded" | "square";
export type KitComponents = { button?: ButtonShape; uppercase?: boolean };
export type KitImagery = { style?: "photo" | "illustration" | "3d" | ""; mood?: string; use?: string[]; avoid?: string[] };
export type KitCopy = { taglines?: string[]; avoid?: string[] };

/** A business to design for: a CRM contact, a prospect or a Lead Gen find. */
export type Business = {
  key: string; // c:<crm contact id> | p:<prospect id> | g:<lead gen result id>
  name: string;
  group: "Leads" | "Prospects" | "Clients" | "Contacts" | "Lead Gen";
  website: string | null;
  phone: string | null;
  address: string | null;
  category: string | null;
  contactId: string | null;
};
