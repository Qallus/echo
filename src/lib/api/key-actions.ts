"use server";

import { revalidatePath } from "next/cache";
import { isUuid, requireUser } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { newApiKey } from "./keys";

// Developer -> API keys. Runs as the signed-in person: RLS lets only a
// workspace's owners and admins create, see and revoke its keys.

type Result = { ok?: string; error?: string; key?: string };

export async function createApiKey(input: { workspaceId: string; name: string; access: "read" | "write"; includeCalls: boolean }): Promise<Result> {
  const user = await requireUser();
  const name = input.name.trim().slice(0, 80);
  if (!isUuid(input.workspaceId)) return { error: "Choose a workspace." };
  if (!name) return { error: "Give the key a name, like the app that will use it." };
  const access = input.access === "write" ? "write" : "read";
  const { key, hash, hint } = newApiKey();
  const supabase = await createClient();
  const { error } = await supabase.from("api_keys").insert({
    workspace_id: input.workspaceId, created_by: user.id, name, hint, key_hash: hash, access, include_calls: Boolean(input.includeCalls),
  });
  if (error) return { error: error.code === "42501" ? "Only owners and admins of this workspace can make API keys." : error.message };
  revalidatePath("/developer");
  return { ok: "Key created. Copy it now: you won't see it again.", key };
}

export async function revokeApiKey(id: string): Promise<Result> {
  await requireUser();
  if (!isUuid(id)) return { error: "Key not found." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", id).is("revoked_at", null).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Key not found or already revoked." };
  revalidatePath("/developer");
  return { ok: "Revoked. Apps using it stop working right away." };
}
