const KEEPALIVE_INTERVAL_MS = 120_000;
let lastWakeupPingAt = 0;

/**
 * Best-effort wake-up ping for sleeping extraction hosts (e.g. Render Free Web Service).
 * Bounded by a short timeout so Vercel serverless sends the request without blocking UX.
 */
export async function triggerExtractorWakeup(timeoutMs = 4000): Promise<void> {
  const baseUrl = (process.env.EXTRACTOR_SERVICE_URL ?? "")
    .trim()
    .replace(/\/+$/, "");
  if (!baseUrl || !/^https?:\/\//i.test(baseUrl)) return;

  lastWakeupPingAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    await fetch(`${baseUrl}/health`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
  } catch {
    // Non-fatal wake-up signal; worker will poll once boot completes
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Throttled keep-alive ping used while jobs are actively queued or running so
 * free-tier hosts (e.g. Render 15-minute HTTP idle sleep) stay awake mid-batch.
 */
export async function triggerExtractorKeepAliveIfNeeded(
  hasActiveJobs: boolean
): Promise<void> {
  if (!hasActiveJobs) return;
  if (Date.now() - lastWakeupPingAt < KEEPALIVE_INTERVAL_MS) return;
  await triggerExtractorWakeup(1500);
}
