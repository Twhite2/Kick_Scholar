import type { PrismaClient } from "../generated/prisma/client";
import { compatibleNames, sameSite, siteLabel } from "./institutionNames";

export interface MatchCandidate {
  id: string;
  dedupeKey: string;
  name: string;
  similarity: number; // 1.0 = exact dedupeKey match
  matchedOn: "dedupeKey" | "name-similarity" | "canonical-url" | "website";
}

const SIMILARITY_THRESHOLD = 0.6;

/**
 * Names that say nothing about which award a record is ("Scholarships",
 * "Fellowships"). Two such records share a name by accident, never by being
 * the same award: MEXT's "Scholarships" page merged into the Commonwealth
 * Commission's "Scholarships" overview this way. They match only on their
 * exact dedupe key.
 */
const GENERIC_NAME = /^(the )?(scholarships?|fellowships?|grants?|awards?|funding|bursar(y|ies)|programmes?|programs?)$/i;

export function isGenericScholarshipName(name: string): boolean {
  return GENERIC_NAME.test(name.trim());
}

/**
 * Across sources, a fuzzy name match also needs providers that look alike,
 * so one provider's award is never merged into another provider's.
 */
const PROVIDER_SIMILARITY = 0.3;

/**
 * Ranks existing University rows against a normalized candidate. Exact
 * dedupeKey match short-circuits (score 1.0); otherwise falls back to
 * pg_trgm name similarity, hard-gated to the same country so "University of
 * X" in two different countries never merges on name alone.
 */
export async function matchUniversityCandidates(
  prisma: PrismaClient,
  candidate: {
    dedupeKey: string;
    name: string;
    country: string;
    /**
     * The candidate's ROR id, when it has one. Supplying it blocks fuzzy
     * merges onto universities that already carry a DIFFERENT ROR id.
     *
     * Country-gating alone is not enough. Germany has dozens of institutions
     * whose names differ only at the end ("… University of Applied Sciences
     * Biberach" / "… Wildau" / "… Landshut"), so pg_trgm scores them well
     * above 0.6 and merges them. Importing 1,248 ROR-vetted institutions
     * produced just 792 universities — 456 lost, with one row absorbing 38
     * separate institutions. ROR ids are authoritative unique identity: two
     * different ids are two different organisations, whatever the names look
     * like. A university with no ROR id yet is still fair game to merge onto,
     * which is what lets ROR enrich an already-crawled university.
     */
    rorId?: string | null;
    /**
     * The website the source states for the institution. When given, it is
     * matched first, and a name match must also agree on what the names
     * distinguish (compatibleNames): a crawled page's "Dresden University of
     * Technology" was otherwise merged onto "Hamburg University of
     * Technology" on name similarity alone. Links back to an aggregator are
     * not the institution's site and are ignored.
     */
    website?: string | null;
  },
): Promise<MatchCandidate[]> {
  const exact = await prisma.university.findUnique({ where: { dedupeKey: candidate.dedupeKey } });
  if (exact) {
    return [{ id: exact.id, dedupeKey: exact.dedupeKey, name: exact.name, similarity: 1, matchedOn: "dedupeKey" }];
  }

  const website = candidate.website && !AGGREGATOR_SITE.test(candidate.website) ? candidate.website : null;
  const label = siteLabel(website);
  if (website && label) {
    const pattern = `%${label}%`;
    const bySite = (
      await prisma.$queryRaw<Array<{ id: string; dedupeKey: string; name: string; website: string; domain: string | null; similarity: number }>>`
        SELECT id, "dedupeKey", name, website, domain, similarity(name, ${candidate.name}) AS similarity
        FROM "University"
        WHERE country = ${candidate.country}
          AND (website ILIKE ${pattern} OR domain ILIKE ${pattern})
        ORDER BY similarity DESC
      `
    ).filter((u) => sameSite(u.website, website) || sameSite(u.domain, website));
    // One site shared by several rows (a university and its institutes): the
    // one whose name agrees. With none agreeing, the site does not decide.
    const best = bySite.find((u) => compatibleNames(u.name, candidate.name)) ?? (bySite.length === 1 ? bySite[0] : undefined);
    if (best) {
      return [{ id: best.id, dedupeKey: best.dedupeKey, name: best.name, similarity: best.similarity, matchedOn: "website" }];
    }
  }

  const candidateRorId = candidate.rorId ?? null;

  const fuzzy = await prisma.$queryRaw<Array<{ id: string; dedupeKey: string; name: string; similarity: number }>>`
    SELECT id, "dedupeKey", name, similarity(name, ${candidate.name}) AS similarity
    FROM "University"
    WHERE country = ${candidate.country}
      AND similarity(name, ${candidate.name}) > ${SIMILARITY_THRESHOLD}
      AND (
        ${candidateRorId}::text IS NULL
        OR "rorId" IS NULL
        OR "rorId" = ${candidateRorId}::text
      )
    ORDER BY similarity DESC
    LIMIT 5
  `;
  return fuzzy
    .filter((f) => !website || compatibleNames(f.name, candidate.name))
    .map((f) => ({ ...f, matchedOn: "name-similarity" as const }));
}

/** Aggregators whose pages link to themselves where an institution's site should be. */
const AGGREGATOR_SITE = /^https?:\/\/([^/]+\.)?daad\.de(\/|$)/i;

/** Same shape for Program, gated to the same university + degree level. */
export async function matchProgramCandidates(
  prisma: PrismaClient,
  candidate: { dedupeKey: string; name: string; universityId: string; degreeLevel: string },
): Promise<MatchCandidate[]> {
  const exact = await prisma.program.findUnique({ where: { dedupeKey: candidate.dedupeKey } });
  if (exact) {
    return [{ id: exact.id, dedupeKey: exact.dedupeKey, name: exact.name, similarity: 1, matchedOn: "dedupeKey" }];
  }

  const fuzzy = await prisma.$queryRaw<Array<{ id: string; dedupeKey: string; name: string; similarity: number }>>`
    SELECT id, "dedupeKey", name, similarity(name, ${candidate.name}) AS similarity
    FROM "Program"
    WHERE "universityId" = ${candidate.universityId}
      AND "degreeLevel" = ${candidate.degreeLevel}::"DegreeLevel"
      AND similarity(name, ${candidate.name}) > ${SIMILARITY_THRESHOLD}
    ORDER BY similarity DESC
    LIMIT 5
  `;
  return fuzzy.map((f) => ({ ...f, matchedOn: "name-similarity" as const }));
}

/**
 * Same shape for Scholarship. Not gated by country (scholarships can be
 * global), but gated by *provenance*: a fuzzy name match never merges two
 * records that the SAME source published at DIFFERENT URLs.
 *
 * Why: fuzzy matching exists to reconcile the same scholarship described by
 * different sources. When one source publishes two separate detail pages, it
 * is asserting they are two different scholarships, and it is authoritative
 * about its own catalogue — so name similarity must not overrule it.
 *
 * This is not hypothetical. DAAD lists KOSPIE separately for Tunisia, Mexico,
 * Colombia and India; the names share a ~90-character prefix ("Combined study
 * and practice stays for engineers from developing countries (KOSPIE) with
 * …"), so pg_trgm scored them well above the 0.6 threshold and collapsed all
 * four into one row. Loading the 149-page DAAD corpus silently produced 122
 * scholarships — 27 distinct programmes lost. Cross-source reconciliation
 * (e.g. a Bright Scholarship post matching an ARES record) is unaffected,
 * because those carry a different primarySourceId.
 */
export async function matchScholarshipCandidates(
  prisma: PrismaClient,
  candidate: {
    dedupeKey: string;
    name: string;
    /** Source publishing this record; omit to disable the guard. */
    sourceId?: string;
    /** The record's own page URL within that source. */
    sourceUrl?: string;
    /** The awarding body; across sources, fuzzy matches must name a similar one. */
    providerName?: string;
  },
): Promise<MatchCandidate[]> {
  const exact = await prisma.scholarship.findUnique({ where: { dedupeKey: candidate.dedupeKey } });
  if (exact) {
    return [{ id: exact.id, dedupeKey: exact.dedupeKey, name: exact.name, similarity: 1, matchedOn: "dedupeKey" }];
  }

  if (isGenericScholarshipName(candidate.name)) return [];

  const guardSourceId = candidate.sourceId ?? null;
  const guardSourceUrl = candidate.sourceUrl ?? null;
  const guardProvider = candidate.providerName ?? null;

  const fuzzy = await prisma.$queryRaw<Array<{ id: string; dedupeKey: string; name: string; similarity: number }>>`
    SELECT id, "dedupeKey", name, similarity(name, ${candidate.name}) AS similarity
    FROM "Scholarship"
    WHERE similarity(name, ${candidate.name}) > ${SIMILARITY_THRESHOLD}
      AND NOT (
        ${guardSourceId}::text IS NOT NULL
        AND "primarySourceId" = ${guardSourceId}::text
        AND "sourceUrl" IS DISTINCT FROM ${guardSourceUrl}::text
      )
      AND NOT (
        ${guardProvider}::text IS NOT NULL
        AND "primarySourceId" IS DISTINCT FROM ${guardSourceId}::text
        AND similarity("providerName", ${guardProvider}::text) <= ${PROVIDER_SIMILARITY}
      )
    ORDER BY similarity DESC
    LIMIT 5
  `;
  return fuzzy.map((f) => ({ ...f, matchedOn: "name-similarity" as const }));
}
