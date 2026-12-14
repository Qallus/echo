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
  }).filter((r) => /^[a-z][a-z0-9_]{0,39}$/.test(r.out));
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
