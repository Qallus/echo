"use client";

import { useState, useTransition } from "react";
import { FolderPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { createFolder } from "@/lib/actions";
import type { Workspace } from "@/lib/types";

// Sidebar -> File Manager -> New folder: a side sheet (bottom sheet on phones)
// asking for the folder name.
export function NewFolderPanel({ workspace, onClose }: { workspace: Workspace; onClose: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const where = workspace.isPersonal ? "Personal files" : workspace.name;

  const save = () => {
    if (!name.trim()) return setError("Give the folder a name.");
    start(async () => {
      try {
        await createFolder(name, workspace.id);
        onClose();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't create the folder.");
      }
    });
  };

  return (
    <ResponsivePanel open onOpenChange={(o) => !o && onClose()} id="new-folder" defaultWidth={420}
      title="New folder" description={`Adds a folder to ${where}. Drag recordings onto it in the sidebar to file them.`}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" form="new-folder-form" disabled={pending || !name.trim()}><FolderPlus /> {pending ? "Creating…" : "Create folder"}</Button>
        </div>
      }>
      <form id="new-folder-form" className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Label htmlFor="new-folder-name">Folder name</Label>
        <Input id="new-folder-name" autoFocus maxLength={120} placeholder="e.g. Client calls" value={name}
          onChange={(e) => { setName(e.target.value); setError(undefined); }} aria-invalid={Boolean(error)} />
        {error && <p className="text-sm text-destructive">{error}</p>}
      </form>
    </ResponsivePanel>
  );
}
