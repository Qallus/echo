"use client";

import { useState } from "react";
import { FORMS } from "@/components/flows/block-forms";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { BlockType as FlowType } from "@/lib/flows/schema";

// Settings for a phone call block: Call Tree's own form for that block (the
// same one the Call Tree page shows), or its settings as JSON for the few
// blocks that have no form there either.

type Config = Record<string, unknown>;

export function CallBlockForm({ form, nodeId, config, onChange }: { form: string; nodeId: string; config: Config; onChange: (c: Config) => void }) {
  const Form = FORMS[form as FlowType];
  if (Form) return <Form config={config} onChange={onChange} nodeId={nodeId} />;
  return <JsonSettings key={nodeId} config={config} onChange={onChange} />;
}

function JsonSettings({ config, onChange }: { config: Config; onChange: (c: Config) => void }) {
  const [text, setText] = useState(() => JSON.stringify(config, null, 2));
  const [error, setError] = useState<string | null>(null);
  const apply = () => {
    try {
      const v = JSON.parse(text) as unknown;
      if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("Settings must be a JSON object.");
      setError(null);
      onChange(v as Config);
    } catch (e) { setError(e instanceof Error ? e.message : "That isn't valid JSON."); }
  };
  return (
    <div className="space-y-2">
      <span className="block text-sm font-medium">Settings (JSON)</span>
      <Textarea rows={10} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} className="font-mono text-xs" aria-label="Block settings (JSON)" />
      {error && <p className="text-xs text-destructive">{error}</p>}
      <Button size="sm" variant="outline" onClick={apply}>Apply</Button>
    </div>
  );
}
