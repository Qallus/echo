"use client";

import { useCallback } from "react";
import { usePathname } from "next/navigation";

// The CRM screens are shared by Admin (Redial staff's CRM) and the user
// dashboard (a workspace's CRM), and their links are written as /admin/….
// From the user dashboard they must stay there: /admin/contacts/1 becomes
// /contacts/1 (and /admin/workspace becomes /docs), matching crmScope() in
// scope.ts. Lead Gen (/leads/lead-gen) works on the staff CRM.

export function crmPath(path: string, pathname: string | null): string {
  const staff = !pathname || pathname.startsWith("/admin") || pathname.startsWith("/leads/lead-gen");
  return staff ? path : path.replace(/^\/admin\/workspace(?=\/|$)/, "/docs").replace(/^\/admin(?=\/|$)/, "") || "/";
}

/** Maps an /admin/… CRM link to the CRM the person is in. */
export function useCrmPath(): (path: string) => string {
  const pathname = usePathname();
  return useCallback((path: string) => crmPath(path, pathname), [pathname]);
}
