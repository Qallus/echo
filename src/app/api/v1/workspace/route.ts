import { apiJson, authenticate } from "@/lib/api/v1";

// GET /api/v1/workspace: the workspace this key reads, and what it may do.
export async function GET(req: Request) {
  const a = await authenticate(req);
  if (a instanceof Response) return a;
  const { data } = await a.db.from("workspaces").select("id, name, is_personal").eq("id", a.key.workspace_id).single();
  return apiJson({ data: { id: data?.id, name: data?.is_personal ? "Personal" : data?.name, access: a.key.access, includes_calls: a.key.include_calls } });
}
