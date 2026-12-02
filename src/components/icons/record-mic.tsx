import { createLucideIcon } from "lucide-react";

// The Record icon: a studio microphone (capsule, cradle, stem and base),
// drawn in the same 24px, 2px-stroke style as the Lucide icons around it.
export const RecordMic = createLucideIcon("RecordMic", [
  ["rect", { x: "8.5", y: "2", width: "7", height: "13", rx: "3.5", key: "capsule" }],
  ["path", { d: "M5 10.5a7 7 0 0 0 14 0", key: "cradle" }],
  ["path", { d: "M12 17.5V21", key: "stem" }],
  ["path", { d: "M8 21h8", key: "base" }],
]);
