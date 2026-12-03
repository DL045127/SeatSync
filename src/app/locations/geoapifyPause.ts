import { GEOAPIFY_QUOTA_FALLBACK_SECONDS } from "../../contracts/geoapify-quota.ts";

let pausedUntil = 0;

export function observeGeoapifyPause(response: Response, code: unknown): boolean {
  if (code !== "ADDRESS_QUOTA" && code !== "ROUTING_QUOTA") return false;
  const retryAfter = response.headers.get("retry-after");
  const seconds = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : NaN;
  const delay = Number.isSafeInteger(seconds) && seconds > 0 ? seconds : GEOAPIFY_QUOTA_FALLBACK_SECONDS;
  pausedUntil = Math.max(pausedUntil, performance.now() + delay * 1000);
  return true;
}

export function isGeoapifyPaused(): boolean {
  return performance.now() < pausedUntil;
}
