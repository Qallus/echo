// An AI step in a call tree can send the call on (Plan: complex AI agents,
// step 1). The call tree's runner stores the AI block's connected paths in
// the run's vars (flow.ai_routes, one "out|label" per line); the assistant's
// session turns them into a route_call tool and instructions. The gateway
// reports the choice, and webhooks/twilio/redial/after continues the tree.

export type AiRoute = { out: string; label: string };

export function aiRoutes(flowVars: Record<string, string>): AiRoute[] {
  return (flowVars.ai_routes ?? "").split("\n").filter(Boolean).map((l) => {
    const [out, ...label] = l.split("|");
    return { out, label: label.join("|") };
  }).filter((r) => /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(r.out));
}

export function routeTool(routes: AiRoute[]) {
  return {
    type: "function", name: "route_call",
    description: "Send the caller on to the next step of the phone menu. Say a short line first (for example \"Let me get you to the right place\"), then call this.",
    parameters: {
      type: "object",
      properties: { path: { type: "string", enum: routes.map((r) => r.out), description: "Where the caller should go." } },
      required: ["path"],
    },
  };
}

export function routeInstructions(routes: AiRoute[]) {
  const list = routes.map((r) => `- ${r.out}: ${r.out === "handoff" ? "the caller needs something you can't do here, or asks for a person" : r.label}`).join("\n");
  return `This call came through the phone menu. When the caller's need matches one of these, say a short line and use route_call with that path (don't hang up yourself):\n${list}\nOtherwise, help them yourself as usual.`;
}

// AI collect: the details the block asks for (flow.ai_collect, JSON).
export type CollectField = { key: string; label: string; required: boolean };

export function aiCollect(flowVars: Record<string, string>): CollectField[] {
  try {
    const raw = JSON.parse(flowVars.ai_collect || "[]") as Partial<CollectField>[];
    return raw.filter((f) => typeof f.key === "string" && /^[a-z][a-z0-9_]{0,39}$/.test(f.key) && typeof f.label === "string")
      .slice(0, 12).map((f) => ({ key: f.key!, label: f.label!.slice(0, 60), required: f.required !== false }));
  } catch {
    return [];
  }
}

export function collectTool(fields: CollectField[]) {
  return {
    type: "function", name: "collect_details",
    description: "Save the details the caller gave, once you have every required one. The call then moves on.",
    parameters: {
      type: "object",
      properties: Object.fromEntries(fields.map((f) => [f.key, { type: "string", description: f.label }])),
      required: fields.filter((f) => f.required).map((f) => f.key),
    },
  };
}

export function collectInstructions(fields: CollectField[], canRefuse: boolean) {
  const list = fields.map((f) => `- ${f.label}${f.required ? "" : " (optional)"}`).join("\n");
  return `Your job at this step of the phone menu is to get these details from the caller:\n${list}\n`
    + "Ask naturally, one or two at a time. Read back names, numbers and addresses to check them. "
    + "When you have every required detail, say a short line and use collect_details. Don't hang up yourself."
    + (canRefuse ? " If the caller won't give them, use route_call with path refused." : "");
}

// AI transfer: the people the block can put the caller through to
// (routes person_0, person_1, …). The summary is whispered to whoever answers.
export const isPerson = (r: AiRoute) => /^person_\d+$/.test(r.out);

export function transferTool(people: AiRoute[]) {
  return {
    type: "function", name: "transfer_call",
    description: "Put the caller through to the right person. Say a short line first (for example \"I'll put you through to Mike now\").",
    parameters: {
      type: "object",
      properties: {
        person: { type: "string", enum: people.map((p) => p.out), description: "Who to transfer to." },
        caller_name: { type: "string", description: "The caller's name, if they gave it." },
        summary: { type: "string", description: "One or two sentences for the person answering: who is calling and what they need." },
      },
      required: ["person", "summary"],
    },
  };
}

export function transferInstructions(people: AiRoute[], canSayNone: boolean) {
  const list = people.map((p) => `- ${p.out}: ${p.label}`).join("\n");
  return `Your job at this step of the phone menu is to put the caller through to the right person:\n${list}\n`
    + "Find out who they're calling for or what they need (ask their name too), then say a short line and use transfer_call. Don't hang up yourself."
    + (canSayNone ? " If nobody on the list fits, use route_call with path noMatch." : " If nobody on the list fits, take a message instead.");
}
