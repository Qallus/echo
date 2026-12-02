import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { EMPTY_TAGS, readTags, type TrackingTags } from "./tracking";

/** The saved tracking tags, for public pages (works signed out). Once per request. */
export const loadPublicTags = cache(async (): Promise<TrackingTags> => {
  try {
    const supabase = await createClient();
    const { data } = await supabase.rpc("public_tracking_tags");
    return readTags(data);
  } catch {
    return EMPTY_TAGS;
  }
});
