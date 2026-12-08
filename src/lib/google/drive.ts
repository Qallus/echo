import "server-only";
import { secrets } from "@/lib/secrets";
import type { createClient } from "@/lib/supabase/server";
import { accessToken, CONNECTION_COLS, GoogleAuthError, type Connection } from "./oauth";

// File Manager -> Cloud: a person's Google Drive, as the signed-in person.
// The scope is drive.file, so Redial only sees files it added or that the
// person picked with Google's picker. New files go in a "Redial" folder.

type Db = Awaited<ReturnType<typeof createClient>>;
const API = "https://www.googleapis.com/drive/v3";
export const FOLDER_MIME = "application/vnd.google-apps.folder";
const FIELDS = "id,name,mimeType,size,modifiedTime,webViewLink,iconLink,parents,trashed";
// Shared Drives too (only folders and files the person picked or Redial added).
const ALL = "supportsAllDrives=true";

export type DriveFile = {
  id: string; name: string; mimeType: string; size?: string; modifiedTime?: string; webViewLink?: string; iconLink?: string; parents?: string[]; trashed?: boolean;
};

export type DriveConnection = Connection & { root_folder_id: string | null };

export async function driveConnection(db: Db, userId: string): Promise<DriveConnection | null> {
  const { data } = await db.from("account_connections").select(`${CONNECTION_COLS}, root_folder_id`).eq("user_id", userId).eq("provider", "google_drive").maybeSingle();
  return (data as DriveConnection | null) ?? null;
}

export class DriveError extends Error {}

async function call<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, { ...init, cache: "no-store", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...init?.headers } });
  if (res.status === 401 || res.status === 403) throw new DriveError("Google Drive refused the request. Try Reconnect Google Drive.");
  if (!res.ok) throw new DriveError(`Google Drive said ${res.status}.`);
  return (await res.json()) as T;
}

// A working token, with a plain message when access is gone.
export async function driveToken(db: Db, c: Connection) {
  try {
    return await accessToken(db, c);
  } catch (e) {
    if (e instanceof GoogleAuthError && e.code === "invalid_grant") throw new DriveError("Google Drive access was removed or expired. Reconnect Google Drive.");
    throw e;
  }
}

// Files Redial can see: everything (folder omitted), or one folder's contents.
// Stops at 2,000 and says so.
export async function listDrive(token: string, folderId?: string): Promise<{ files: DriveFile[]; more: boolean }> {
  const q = ["trashed = false", folderId ? `'${folderId.replace(/[^\w-]/g, "")}' in parents` : ""].filter(Boolean).join(" and ");
  const files: DriveFile[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 2; page++) {
    const params = new URLSearchParams({
      q, fields: `nextPageToken,files(${FIELDS})`, pageSize: "1000", orderBy: "folder,modifiedTime desc",
      corpora: "allDrives", includeItemsFromAllDrives: "true", supportsAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const body = await call<{ files?: DriveFile[]; nextPageToken?: string }>(token, `/files?${params}`);
    files.push(...(body.files ?? []));
    pageToken = body.nextPageToken;
    if (!pageToken) break;
  }
  return { files, more: Boolean(pageToken) };
}

export async function driveFile(token: string, id: string) {
  return call<DriveFile>(token, `/files/${encodeURIComponent(id)}?fields=${FIELDS}&${ALL}`);
}

export async function createDriveFolder(token: string, name: string, parent?: string) {
  return call<DriveFile>(token, `/files?fields=${FIELDS}&${ALL}`, {
    method: "POST", body: JSON.stringify({ name, mimeType: FOLDER_MIME, ...(parent ? { parents: [parent] } : {}) }),
  });
}

// Where new files go ("Save to"): the folder the person chose (My Drive or a
// Shared Drive), or else a "Redial" folder at the top of My Drive, made the
// first time it's needed. Remembered on the connection (Drive's search can lag
// behind a folder just made, so it isn't looked up by name each time).
export async function redialFolder(db: Db, c: DriveConnection, token: string) {
  if (c.root_folder_id) {
    const res = await fetch(`${API}/files/${encodeURIComponent(c.root_folder_id)}?fields=id,trashed&${ALL}`, { cache: "no-store", headers: { authorization: `Bearer ${token}` } });
    const f = res.ok ? ((await res.json()) as { trashed?: boolean }) : null;
    if (f && !f.trashed) return c.root_folder_id;
  }
  const q = `name = 'Redial' and mimeType = '${FOLDER_MIME}' and 'root' in parents and trashed = false`;
  const found = await call<{ files?: DriveFile[] }>(token, `/files?${new URLSearchParams({ q, fields: "files(id)", orderBy: "createdTime", pageSize: "1" })}`);
  const id = found.files?.[0]?.id ?? (await createDriveFolder(token, "Redial")).id;
  const { error } = await db.from("account_connections").update({ root_folder_id: id }).eq("id", c.id);
  if (error) throw new DriveError("Couldn't save the Redial folder.");
  c.root_folder_id = id;
  return id;
}

// Save to: a folder the person picked. Checked with Google first.
export async function setSaveTo(db: Db, c: DriveConnection, token: string, folderId: string | null) {
  if (folderId) {
    const f = await driveFile(token, folderId);
    if (f.mimeType !== FOLDER_MIME || f.trashed) throw new DriveError("Pick a folder.");
  }
  const { error } = await db.from("account_connections").update({ root_folder_id: folderId }).eq("id", c.id);
  if (error) throw new DriveError("Couldn't save where files go.");
}

// What Google's picker needs in the browser (keys from Admin -> Integrations).
export async function pickerKeys() {
  const k = await secrets("GOOGLE_PICKER_API_KEY", "GOOGLE_PROJECT_NUMBER");
  return k.GOOGLE_PICKER_API_KEY && k.GOOGLE_PROJECT_NUMBER ? { apiKey: k.GOOGLE_PICKER_API_KEY, appId: k.GOOGLE_PROJECT_NUMBER } : null;
}
