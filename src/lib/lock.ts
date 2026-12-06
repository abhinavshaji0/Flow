/** Biometric lock timing: locked on cold start, and again after 60 s in the background. */
export const RELOCK_AFTER_MS = 60_000;

export function shouldRelock(enabled: boolean, backgroundedAt: number | null, now: number): boolean {
  if (!enabled || backgroundedAt === null) return false;
  return now - backgroundedAt >= RELOCK_AFTER_MS;
}
