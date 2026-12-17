// Which CRM an automation works on: a workspace's, or Redial staff's own
// (workspace_id null, from Admin -> Automation).

type Scopable = { is(column: string, value: null): unknown; eq(column: string, value: string): unknown };

/**
 * Limit a query to the automation's CRM: a workspace, or staff rows
 * (workspace_id null). Unconstrained on purpose: Supabase's builder types
 * are too deep for TypeScript to check against a constraint.
 */
export function inWs<T>(q: T, ws: string | null): T {
  const b = q as unknown as Scopable;
  return (ws ? b.eq("workspace_id", ws) : b.is("workspace_id", null)) as T;
}

/** Where an automation's pages live. */
export const automationsBase = (ws: string | null) => (ws ? "/automations" : "/admin/automation");
