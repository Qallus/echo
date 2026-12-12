"use client";

import { useState } from "react";
import { Grid3x3, History } from "lucide-react";
import { PhoneModeContext } from "@/components/phone/phone-mode";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { allows, type Access, type Call, type Callback, type Line, type ListEntry } from "@/lib/redial/types";
import type { RedialUsage } from "@/lib/redial/usage";
import { cn } from "@/lib/utils";
import { Callbacks } from "./callbacks";
import { LinePeople } from "./line-people";
import { LiveCalls } from "./live-calls";
import type { DirectoryEntry, LinePerson } from "@/lib/redial/data";
import { DirectorySettings } from "./directory-settings";
import { MirrorSettingsPanel } from "./mirror-settings";
import type { MirrorSettings } from "@/lib/redial/mirror";
import { RulesSettings, useLineForm } from "./line-settings";
import { AssistantSummary } from "./assistant/assistant-summary";
import type { CallCosts } from "@/lib/redial/costs";
import { PhoneCenter, isUnreadCall } from "./phone-center";
import { UsageBar } from "./usage-button";
import { ProtectionSettings } from "./protection-settings";
import type { ProtectionData } from "@/lib/redial/data";

export { prettyNumber } from "./phone-center";

// One Redial line: the Phone (dial pad and every call in and out), callbacks,
// rules, the assistant, directory, Mirror and the people it's shared with.
export function CallsView({ line, access, calls, entries, callbacks, people, directory, mirror, initialCall, initialTab, ownerFirst, usage, canCrm = false, costs = null, protection = null }: {
  line: Line; access: Access; calls: Call[]; entries: ListEntry[]; callbacks: Callback[]; people: LinePerson[]; directory: DirectoryEntry[]; mirror: MirrorSettings;
  initialCall: string | null; initialTab: string | null; ownerFirst: string; usage: RedialUsage | null; canCrm?: boolean; costs?: CallCosts | null; protection?: ProtectionData | null;
}) {
  const manage = allows(access, "manage_rules");
  const editDirectory = allows(access, "manage_directory");
  const form = useLineForm(line);
  const openCallbacks = callbacks.filter((c) => !c.done_at).length;
  const needsSetup = !line.forward_to;
  const tabs = ["phone", "callbacks", ...(manage ? ["rules", "assistant"] : []), ...(editDirectory ? ["directory"] : []), ...(manage ? ["mirror"] : []), ...(access.owner ? ["protection", "people"] : [])];
  const start = initialTab === "inbox" ? "phone" : tabs.includes(initialTab ?? "") ? initialTab! : "phone";
  // Phones (and narrow tablets) show the keypad or the call log, one at a time;
  // with room for both they sit side by side.
  const [mode, setMode] = useState<"pad" | "log">(initialCall || initialTab === "inbox" ? "log" : "pad");
  const unreadCalls = calls.filter(isUnreadCall).length;
  const modes = [{ id: "pad" as const, label: "Keypad", Icon: Grid3x3 }, { id: "log" as const, label: "Call log", Icon: History }];

  return (
    <div className="space-y-4">
      {line.paused && <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">Screening is paused: calls ring straight through. Turn it back on under Rules.</p>}
      {/* Minutes live behind "Add minutes" up top; shown here only when they run out. */}
      {usage && usage.remaining_seconds < 30 && <UsageBar usage={usage} />}
      {manage && needsSetup && !line.paused && <p className="rounded-xl border p-3 text-sm">Add the phone number your assistant should ring (usually your cell) under <span className="font-medium">Rules</span>, so it can put important calls through.</p>}
      <LiveCalls line={line} owner={access.owner} canReadTranscript={allows(access, "read_transcript")} canListen={allows(access, "monitor_live")} canTakeOver={allows(access, "takeover_live")} canDirect={allows(access, "direct_agent")}
        canTransfer={allows(access, "transfer_call")} canCustomTransfer={allows(access, "dial_custom_destination")} directory={directory}
        canMirror={allows(access, "mirror") && mirror.enabled} />
      {!access.owner && <p className="rounded-xl border p-3 text-sm text-muted-foreground">This line is shared with you{manage ? "" : ". You can see its calls; only the owner changes its settings"}.</p>}
      <Tabs defaultValue={start}>
        <TabsList variant="line">
          <TabsTrigger value="phone">Phone</TabsTrigger>
          <TabsTrigger value="callbacks">Callbacks{openCallbacks ? ` (${openCallbacks})` : ""}</TabsTrigger>
          {manage && <TabsTrigger value="rules">Rules</TabsTrigger>}
          {manage && <TabsTrigger value="assistant">Assistant</TabsTrigger>}
          {editDirectory && <TabsTrigger value="directory">Directory</TabsTrigger>}
          {manage && <TabsTrigger value="mirror">Mirror</TabsTrigger>}
          {access.owner && protection && <TabsTrigger value="protection">Protection</TabsTrigger>}
          {access.owner && <TabsTrigger value="people">People{people.length ? ` (${people.length})` : ""}</TabsTrigger>}
        </TabsList>

        <TabsContent value="phone" className="@container space-y-4 pt-4">
          <div role="tablist" aria-label="Phone" className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1 @2xl:hidden">
            {modes.map(({ id, label, Icon }) => (
              <button key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => setMode(id)}
                className={cn("flex h-9 items-center justify-center gap-1.5 rounded-full text-sm font-medium transition-colors", mode === id ? "bg-background shadow-sm" : "text-muted-foreground")}>
                <Icon className="size-4" /> {label}
                {id === "log" && unreadCalls > 0 && <span className="min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 text-primary-foreground">{unreadCalls > 99 ? "99+" : unreadCalls}</span>}
              </button>
            ))}
          </div>
          <PhoneModeContext.Provider value={mode}>
            <PhoneCenter lines={[line]} calls={calls} entries={entries} manageLines={access.owner ? [line.id] : []} canCrm={canCrm} costs={costs} initialCall={initialCall} fit="space" />
          </PhoneModeContext.Provider>
        </TabsContent>
        <TabsContent value="callbacks" className="pt-4"><Callbacks line={line} callbacks={callbacks} calls={calls} /></TabsContent>
        {manage && <TabsContent value="rules" className="pt-4"><RulesSettings line={line} form={form} entries={entries} /></TabsContent>}
        {manage && <TabsContent value="assistant" className="pt-4"><AssistantSummary line={line} ownerFirst={ownerFirst} /></TabsContent>}
        {editDirectory && <TabsContent value="directory" className="pt-4"><DirectorySettings lineId={line.id} entries={directory} canEdit /></TabsContent>}
        {manage && <TabsContent value="mirror" className="pt-4"><MirrorSettingsPanel lineId={line.id} initial={mirror} /></TabsContent>}
        {access.owner && protection && <TabsContent value="protection" className="pt-4"><ProtectionSettings lineId={line.id} data={protection} ownerFirst={ownerFirst} /></TabsContent>}
        {access.owner && <TabsContent value="people" className="pt-4"><LinePeople lineId={line.id} people={people} /></TabsContent>}
      </Tabs>
    </div>
  );
}
