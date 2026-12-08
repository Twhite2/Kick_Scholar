/**
 * Links an aggregator page points to on the institution's own site.
 *
 * DAAD lists programmes and scholarships that universities and foundations
 * run themselves, and each listing links to the owner's page ("Course
 * website", "Weblink"). That page is where a student applies, and it stays
 * up when the listing does not, so it is what "Apply" should open. The
 * listing stays the cited source.
 */

/** Campaign parameters listings append so the owner can count referrals. */
const TRACKING = /^(utm_|mtm_|pk_|matomo_)/i;

/** An outbound http(s) link off the aggregator, tracking stripped; null otherwise. */
export function outboundUrl(raw: string, aggregatorHost: RegExp): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (aggregatorHost.test(url.hostname)) return null;
  for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key);
  return url.toString();
}

/** The target of the first markdown link with this exact label (title text ignored). */
export function linkLabelled(markdown: string, label: string): string | null {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = markdown.match(new RegExp(`\\[\\s*${escaped}\\s*\\]\\((\\S+?)(?:\\s+"[^"]*")?\\)`, "i"));
  return match?.[1] ?? null;
}

export const DAAD_HOST = /(^|\.)daad\.de$/i;
