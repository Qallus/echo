import { isUuid } from "@/lib/data";

// "Try it live": the owner talks with their own assistant from the browser.
// The browser joins the voice gateway the way a phone call does, under the
// id "try_<line id>", so the session webhook gives it that line's settings
// and the result webhook keeps nothing (it's practice, not a call).
export const TRY_PREFIX = "try_";
export const TRY_SECONDS = 120;
export const tryCallId = (lineId: string) => `${TRY_PREFIX}${lineId}`;
export const tryLineId = (callId: string) => {
  const id = callId.startsWith(TRY_PREFIX) ? callId.slice(TRY_PREFIX.length) : "";
  return isUuid(id) ? id : null;
};
