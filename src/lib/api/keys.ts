import "server-only";
import { createHash, randomBytes } from "node:crypto";

// REST API keys: rdl_<43 random characters>. Only the SHA-256 hash is stored
// (api_keys.key_hash); the key is shown once when it's made. The hint keeps
// the first and last characters so people can tell keys apart.
const KEY = /^rdl_[A-Za-z0-9_-]{43}$/;

export function newApiKey() {
  const key = `rdl_${randomBytes(32).toString("base64url")}`;
  return { key, hash: hashApiKey(key), hint: `${key.slice(0, 10)}…${key.slice(-4)}` };
}

export const hashApiKey = (key: string) => createHash("sha256").update(key).digest("hex");
export const isApiKey = (s: string) => KEY.test(s);
