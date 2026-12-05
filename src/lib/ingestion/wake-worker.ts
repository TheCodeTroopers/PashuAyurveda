/**
 * Best-effort wake-up ping for sleeping extraction hosts (e.g. Render Free Web Service).
 * Bounded by a short timeout so Vercel serverless sends the request without blocking UX.
 */
export async function triggerExtractorWakeup(): Promise<void> {
  const baseUrl = (process.env.EXTRACTOR_SERVICE_URL ?? "")
    .trim()
    .replace(/\/+$/, "");
  if (!baseUrl || !/^https?:\/\//i.test(baseUrl)) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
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
