// The events a webhook can send (also on /developers).
export const WEBHOOK_EVENTS = [
  { id: "call.completed", label: "A call ended", detail: "On a Redial line you own." },
  { id: "recording.ready", label: "A recording is ready", detail: "Transcribed, in this workspace." },
  { id: "sms.received", label: "A text arrived", detail: "On a Redial line you own." },
];
