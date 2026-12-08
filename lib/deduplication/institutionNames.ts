/**
 * Telling two institutions apart when their names look alike.
 *
 * pg_trgm similarity is dominated by the shared boilerplate of German
 * institution names: "Dresden University of Technology" scores above the
 * merge threshold against "Hamburg University of Technology", and "Neu-Ulm
 * University of Applied Sciences" against "Hof University of Applied
 * Sciences". The loader merged 150 DAAD programmes onto the wrong university
 * that way. What identifies an institution is what is left once the
 * boilerplate is removed (usually the place), its kind, and its website.
 */

/** Words that say what kind of institution something is, not which one. */
const GENERIC = new Set(
  (
    "university universitat universitaet universite universita universidad universiteit uni " +
    "of the and for in at an a de der des die und fur fuer du la le el " +
    "applied sciences science arts art technology technical technische technik " +
    "hochschule fachhochschule fh th tu hs haw htw htwg owl college school institute institut " +
    "international state public private business management campus graduate " +
    "max planck fraunhofer helmholtz leibniz"
  ).split(" "),
);

/** English and German spellings of the same place. */
const EXONYMS: Record<string, string> = {
  munchen: "munich",
  muenchen: "munich",
  koln: "cologne",
  koeln: "cologne",
  nurnberg: "nuremberg",
  nuernberg: "nuremberg",
  hanover: "hannover",
  brunswick: "braunschweig",
};

/** Universities of applied sciences and similar, which never merge with a university. */
const APPLIED = /applied sciences|hochschule|fachhochschule|\b(fh|th|haw|hs|htwg?)\b|polytechnic/i;

function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** The words that pick out one institution: "Dresden University of Technology" → {dresden}. */
export function distinctiveWords(name: string): Set<string> {
  const words = fold(name)
    .split(" ")
    .filter((w) => w.length > 1 && !GENERIC.has(w))
    .map((w) => EXONYMS[w] ?? w);
  return new Set(words);
}

/**
 * Whether two names can be the same institution: the same kind (university
 * or university of applied sciences) and the same distinctive words.
 * "Technische Universität Dresden" and "Dresden University of Technology"
 * can; "University of Education Freiburg" and "University of Freiburg"
 * cannot, nor can "Ulm University of Applied Sciences" and "Universität Ulm".
 */
export function compatibleNames(a: string, b: string): boolean {
  if (APPLIED.test(a) !== APPLIED.test(b)) return false;
  const wa = distinctiveWords(a);
  const wb = distinctiveWords(b);
  if (wa.size === 0 || wa.size !== wb.size) return false;
  for (const w of wa) if (!wb.has(w)) return false;
  return true;
}

/** Second-level labels under which a country code is the registrable suffix: ox.ac.uk, unimelb.edu.au. */
const SECOND_LEVEL = new Set(["ac", "co", "com", "edu", "gov", "net", "org"]);

/** The registrable domain of a URL or bare host ("www2.tu-dresden.de/x" → "tu-dresden.de"). */
export function siteDomain(urlOrHost: string | null | undefined): string | null {
  if (!urlOrHost) return null;
  let host: string;
  try {
    host = new URL(urlOrHost.includes("://") ? urlOrHost : `https://${urlOrHost}`).hostname.toLowerCase();
  } catch {
    return null;
  }
  const parts = host.split(".").filter(Boolean);
  if (parts.length < 2) return null;
  const take = parts.length >= 3 && parts.at(-1)!.length === 2 && SECOND_LEVEL.has(parts.at(-2)!) ? 3 : 2;
  return parts.slice(-take).join(".");
}

/**
 * Whether two sites belong to the same institution: the same registrable
 * domain, or the same distinctive label under another ending (hs-fresenius.de
 * and hs-fresenius.com). Short labels ("tu", "hm") are too common to count.
 */
export function sameSite(a: string | null | undefined, b: string | null | undefined): boolean {
  const da = siteDomain(a);
  const db = siteDomain(b);
  if (!da || !db) return false;
  // Research societies host each institute under one domain (bgc-jena.mpg.de,
  // imprs-ml.mpg.de): there only the full host identifies the institute.
  if (UMBRELLA.has(da) || UMBRELLA.has(db)) return host(a) === host(b);
  if (da === db) return true;
  const la = da.split(".")[0];
  return la.length >= 6 && la === db.split(".")[0];
}

const UMBRELLA = new Set(["mpg.de", "fraunhofer.de", "helmholtz.de", "leibniz-gemeinschaft.de", "dhbw.de"]);

function host(urlOrHost: string | null | undefined): string | null {
  if (!urlOrHost) return null;
  try {
    return new URL(urlOrHost.includes("://") ? urlOrHost : `https://${urlOrHost}`).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** The searchable label of a site ("tu-dresden"), for narrowing candidates in SQL. */
export function siteLabel(urlOrHost: string | null | undefined): string | null {
  return siteDomain(urlOrHost)?.split(".")[0] ?? null;
}
