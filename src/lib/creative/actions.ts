"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/admin/guard";
import { createClient } from "@/lib/supabase/server";
import type { Brief, Layout } from "./layout";
import { createDesign, paintVariation, pickVersion, type Result, type StartInput } from "./create";

// Design's writes from the web. Staff only while it's built (crm.manage); RLS
// checks again. The work itself is in create.ts (shared with the connector).

export type { StartInput } from "./create";

/** Writes the brief and saves the design (no pictures yet). */
export async function startCreative(input: StartInput): Promise<Result<{ id: string; brief: Brief }>> {
  await requireStaff("crm.manage");
  return createDesign(await createClient(), input);
}

/** Paints variation `index` (0-2) of a design's brief and saves it as a version. */
export async function makeVariation(creativeId: string, index: number): Promise<Result<{ versionId: string; layout: Layout }>> {
  await requireStaff("crm.manage");
  return paintVariation(await createClient(), creativeId, index);
}

/** Keeps one variation as the design's current version. */
export async function chooseVariation(creativeId: string, versionId: string): Promise<Result<null>> {
  await requireStaff("crm.manage");
  const r = await pickVersion(await createClient(), creativeId, versionId);
  if (r.ok) {
    revalidatePath("/design");
    revalidatePath(`/design/${creativeId}`);
  }
  return r;
}
