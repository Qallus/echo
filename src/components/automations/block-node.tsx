"use client";

import { memo } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { AlertTriangle } from "lucide-react";
import { BlockBadge } from "@/components/automations/block-icon";
import { useChoices } from "@/components/automations/choices";
import { BLOCKS, isTrigger } from "@/lib/automations/blocks";
import { outLabel, outputsOf, type AutoNode } from "@/lib/automations/schema";
import { summary } from "@/lib/automations/summary";
import { cn } from "@/lib/utils";

// One block on the canvas: an input handle on top (not on triggers), a short
// summary, and an output chip (with its own handle) for each path.

export type BlockNodeData = { node: AutoNode; issue?: "error" | "warning" };
export type BlockFlowNode = Node<BlockNodeData, "block">;

function BlockNodeView({ data, selected }: NodeProps<BlockFlowNode>) {
  const { node, issue } = data;
  const choices = useChoices();
  const outs = outputsOf(node);
  const trigger = isTrigger(node.type);
  return (
    <div className={cn("w-64 rounded-xl border bg-card text-card-foreground shadow-sm transition-shadow",
      selected ? "border-foreground ring-2 ring-foreground/15" : "hover:shadow-md", issue === "error" && !selected && "border-destructive/60", trigger && "border-foreground/30")}>
      {!trigger && <Handle type="target" position={Position.Top} className="!size-2.5 !border-2 !border-background !bg-muted-foreground" />}
      <div className="flex items-center gap-2.5 border-b px-3 py-2.5">
        <BlockBadge type={node.type} size="sm" />
        <div className="min-w-0 flex-1">
          {trigger && <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">Trigger</p>}
          <p className="truncate text-sm font-semibold">{node.label || BLOCKS[node.type].label}</p>
        </div>
        {issue && <AlertTriangle className={cn("size-3.5 shrink-0", issue === "error" ? "text-destructive" : "text-amber-500")} aria-label={issue === "error" ? "Has errors" : "Has warnings"} />}
      </div>
      <p className="line-clamp-2 px-3 pt-2 text-xs leading-snug text-muted-foreground">{summary(node, choices)}</p>
      {outs.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 px-3 pt-2 pb-3">
          {outs.map((out) => (
            <span key={out} className={cn("relative rounded-md border px-1.5 py-0.5 text-[10px] font-medium", node.next[out] ? "bg-muted text-foreground" : "border-dashed text-muted-foreground")}>
              {outLabel(node, out)}
              <Handle type="source" id={out} position={Position.Bottom} className="!-bottom-[5px] !size-2.5 !border-2 !border-background !bg-foreground" />
            </span>
          ))}
        </div>
      ) : <div className="pb-3" />}
    </div>
  );
}

export const BlockNode = memo(BlockNodeView);
