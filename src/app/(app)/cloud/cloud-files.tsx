"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink, File, Folder, FolderInput, FolderPlus, HardDriveDownload, Upload } from "lucide-react";
import { CollectionView, type CollectionColumn } from "@/components/collection/collection-view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import type { DriveFile } from "@/lib/google/drive";
import { drivePicker, driveUploadTarget, newDriveFolder, setDriveSaveTo } from "./actions";

const FOLDER = "application/vnd.google-apps.folder";
const isFolder = (f: DriveFile) => f.mimeType === FOLDER;
const KIND: [RegExp, string][] = [
  [/folder$/, "Folder"], [/document|wordprocessing|msword|text\//, "Document"], [/spreadsheet|excel|csv/, "Spreadsheet"],
  [/presentation|powerpoint/, "Slides"], [/pdf/, "PDF"], [/^image\//, "Image"], [/^audio\//, "Audio"], [/^video\//, "Video"],
];
const kindOf = (f: DriveFile) => KIND.find(([re]) => re.test(f.mimeType))?.[1] ?? "File";
const size = (f: DriveFile) => {
  const n = Number(f.size);
  if (!f.size || !Number.isFinite(n)) return "";
  return n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(1)} GB`;
};
const when = (f: DriveFile) => (f.modifiedTime ? new Date(f.modifiedTime).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "");

// Google's picker script, loaded once.
type PickerApi = {
  DocsView: new (id?: string) => DocsView;
  PickerBuilder: new () => PickerBuilder; ViewId: { DOCS: string; FOLDERS: string }; Feature: { MULTISELECT_ENABLED: string }; Action: { PICKED: string };
};
type DocsView = { setIncludeFolders(b: boolean): DocsView; setSelectFolderEnabled(b: boolean): DocsView; setEnableDrives(b: boolean): DocsView; setMimeTypes(m: string): DocsView };
type Picked = { action: string; docs?: { id: string; name: string }[] };
type PickerBuilder = {
  addView(v: unknown): PickerBuilder; enableFeature(f: string): PickerBuilder; setOAuthToken(t: string): PickerBuilder; setDeveloperKey(k: string): PickerBuilder;
  setAppId(id: string): PickerBuilder; setTitle(t: string): PickerBuilder; setCallback(fn: (d: Picked) => void): PickerBuilder; build(): { setVisible(b: boolean): void };
};
declare global { interface Window { gapi?: { load(lib: string, cb: () => void): void }; google?: { picker?: PickerApi } } }
function loadPicker(): Promise<PickerApi> {
  return new Promise((resolve, reject) => {
    const ready = () => window.gapi!.load("picker", () => (window.google?.picker ? resolve(window.google.picker) : reject(new Error("Google's picker didn't load."))));
    if (window.gapi) return ready();
    const s = document.createElement("script");
    s.src = "https://apis.google.com/js/api.js";
    s.onload = ready;
    s.onerror = () => reject(new Error("Google's picker didn't load."));
    document.head.appendChild(s);
  });
}

// Upload one file straight to Google (resumable upload), with progress.
async function upload(file: globalThis.File, token: string, folderId: string, onProgress: (pct: number) => void) {
  const type = file.type || "application/octet-stream";
  const init = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=UTF-8", "x-upload-content-type": type },
    body: JSON.stringify({ name: file.name, parents: [folderId] }),
  });
  const session = init.headers.get("location");
  if (!init.ok || !session) throw new Error(`Google Drive said ${init.status} for ${file.name}.`);
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", session);
    xhr.setRequestHeader("content-type", type);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Google Drive said ${xhr.status} for ${file.name}.`)));
    xhr.onerror = () => reject(new Error(`${file.name} didn't upload. Check your connection.`));
    xhr.send(file);
  });
}

type Ref = { id: string; name: string };

export function CloudFiles({ files, more, folder, saveTo }: { files: DriveFile[]; more: boolean; folder: Ref | null; saveTo: Ref | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [pending, start] = useTransition();

  const open = (f: DriveFile) => (isFolder(f) ? router.push(`/cloud?folder=${encodeURIComponent(f.id)}`) : f.webViewLink && window.open(f.webViewLink, "_blank", "noopener"));

  const onFiles = async (list: FileList | null) => {
    const chosen = Array.from(list ?? []);
    if (input.current) input.current.value = "";
    if (!chosen.length) return;
    setMsg({});
    const target = await driveUploadTarget(folder?.id);
    if ("error" in target) return setMsg({ error: target.error });
    let done = 0;
    try {
      for (const f of chosen) {
        await upload(f, target.token, target.folderId, (pct) => setBusy(`Uploading ${f.name} (${done + 1} of ${chosen.length}) · ${pct}%`));
        done++;
      }
      setMsg({ ok: `Uploaded ${done} file${done === 1 ? "" : "s"} to ${folder?.name ?? saveTo?.name ?? "the Redial folder"}.` });
    } catch (e) {
      setMsg({ error: `${done ? `Uploaded ${done}, then stopped: ` : ""}${e instanceof Error ? e.message : "Upload failed."}` });
    } finally {
      setBusy(null);
      router.refresh();
    }
  };

  // Google's picker: files and folders to add, or one folder for Save to.
  // My Drive and Shared Drives both show.
  const pick = async (mode: "files" | "saveTo") => {
    setMsg({});
    setBusy("Opening Google Drive…");
    try {
      const cfg = await drivePicker();
      if ("error" in cfg) return setMsg({ error: cfg.error });
      const picker = await loadPicker();
      const view = new picker.DocsView(mode === "saveTo" ? picker.ViewId.FOLDERS : picker.ViewId.DOCS)
        .setIncludeFolders(true).setSelectFolderEnabled(true).setEnableDrives(true);
      if (mode === "saveTo") view.setMimeTypes(FOLDER);
      const b = new picker.PickerBuilder().addView(view).setOAuthToken(cfg.token).setDeveloperKey(cfg.apiKey).setAppId(cfg.appId);
      if (mode === "files") b.enableFeature(picker.Feature.MULTISELECT_ENABLED);
      b.setTitle(mode === "saveTo" ? "Choose where Redial saves new files" : "Add files from your Drive")
        .setCallback((d) => {
          if (d.action !== picker.Action.PICKED) return;
          if (mode === "files") { setMsg({ ok: "Added from Drive." }); router.refresh(); return; }
          const id = d.docs?.[0]?.id;
          if (id) start(async () => { setMsg(await setDriveSaveTo(id)); router.refresh(); });
        })
        .build().setVisible(true);
    } catch (e) {
      setMsg({ error: e instanceof Error ? e.message : "Google Drive didn't open." });
    } finally {
      setBusy(null);
    }
  };

  const columns: CollectionColumn<DriveFile>[] = [
    { id: "name", label: "Name", cell: (f) => f.name, sort: (f) => `${isFolder(f) ? 0 : 1}${f.name.toLowerCase()}` },
    { id: "kind", label: "Type", cell: kindOf, sort: kindOf },
    { id: "size", label: "Size", cell: size, sort: (f) => Number(f.size) || 0, className: "tabular-nums" },
    { id: "modified", label: "Modified", cell: when, sort: (f) => f.modifiedTime ?? "" },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {folder ? (
          <>
            <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/cloud" />}><ArrowLeft /> All files</Button>
            <span className="font-medium">{folder.name}</span>
          </>
        ) : <span className="text-muted-foreground">Files Redial can see: ones you added here or picked from your Drive.</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
        <FolderInput className="size-4 text-muted-foreground" />
        <span className="text-muted-foreground">Save to:</span>
        <span className="font-medium">{saveTo?.name ?? "Redial (made in My Drive on the first upload)"}</span>
        <Button variant="outline" size="sm" className="ml-auto" onClick={() => pick("saveTo")} disabled={Boolean(busy) || pending}>Change</Button>
        {saveTo && <Button variant="ghost" size="sm" onClick={() => start(async () => { setMsg(await setDriveSaveTo(null)); router.refresh(); })} disabled={pending}>Use the Redial folder</Button>}
      </div>
      {busy && <p role="status" className="text-sm text-muted-foreground">{busy}</p>}
      {(msg.ok || msg.error) && <p role="status" className={msg.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{msg.error ?? msg.ok}</p>}
      {more && <p className="text-sm text-muted-foreground">Showing the first 2,000 files.</p>}
      <input ref={input} type="file" multiple hidden onChange={(e) => onFiles(e.target.files)} />

      <CollectionView
        items={files} getId={(f) => f.id} title={(f) => f.name} subtitle={(f) => [kindOf(f), size(f)].filter(Boolean).join(" · ")}
        media={(f) => isFolder(f) ? <Folder className="size-5 text-muted-foreground" /> : f.iconLink
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={f.iconLink} alt="" className="size-5" /> : <File className="size-5 text-muted-foreground" />}
        meta={when} columns={columns} searchText={(f) => `${f.name} ${kindOf(f)}`}
        filters={[{ id: "all", label: "All", test: () => true }, { id: "folders", label: "Folders", test: isFolder }, { id: "files", label: "Files", test: (f) => !isFolder(f) }]}
        date={(f) => f.modifiedTime ?? null} onOpen={open} storageKey="cloud-drive" defaultView="list" noun={["file", "files"]}
        empty={folder ? "This folder is empty." : "Nothing here yet. Upload a file, or add files from your Drive."}
        actions={[{ label: "Open in Drive", icon: ExternalLink, single: true, run: ([f]) => f?.webViewLink && window.open(f.webViewLink, "_blank", "noopener") }]}
        toolbar={
          <>
            <Button variant="outline" size="sm" onClick={() => pick("files")} disabled={Boolean(busy)}><HardDriveDownload /> Add from Drive</Button>
            <Button variant="outline" size="sm" onClick={() => input.current?.click()} disabled={Boolean(busy)}><Upload /> Upload</Button>
            <Button variant="outline" size="sm" onClick={() => { setName(""); setNaming(true); }}><FolderPlus /> New folder</Button>
          </>
        }
      />

      {naming && (
        <ResponsivePanel open onOpenChange={(o) => !o && setNaming(false)} id="new-folder" defaultWidth={420} title="New folder"
          description={`Adds a folder inside ${folder?.name ?? saveTo?.name ?? "the Redial folder"} in your Google Drive.`}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setNaming(false)} disabled={pending}>Cancel</Button>
              <Button type="submit" form="drive-folder-form" disabled={pending || !name.trim()}><FolderPlus /> {pending ? "Creating…" : "Create folder"}</Button>
            </div>
          }>
          <form id="drive-folder-form" className="space-y-1.5" onSubmit={(e) => {
            e.preventDefault();
            start(async () => { const r = await newDriveFolder(name, folder?.id); setMsg(r); if (r.ok) { setNaming(false); router.refresh(); } });
          }}>
            <Label htmlFor="drive-folder-name">Folder name</Label>
            <Input id="drive-folder-name" autoFocus maxLength={200} placeholder="e.g. Contracts" value={name} onChange={(e) => setName(e.target.value)} />
            {msg.error && naming && <p className="text-sm text-destructive">{msg.error}</p>}
          </form>
        </ResponsivePanel>
      )}
    </div>
  );
}
