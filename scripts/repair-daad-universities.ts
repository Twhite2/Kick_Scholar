import "dotenv/config";
import { readFileSync } from "node:fs";
import { PrismaClient } from "../lib/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { isCliEntrypoint } from "../lib/cliEntrypoint";
import { matchUniversityCandidates } from "../lib/deduplication/matchCandidates";
import { universitySiteFrom } from "../lib/extraction/parsers/daadProgramme";
import { DAAD_HOST, outboundUrl } from "../lib/extraction/parsers/outbound";
import { normalizeUniversity } from "../lib/normalization/normalizeUniversity";
import { canonical, extractionFiles, indexRaw, markdownOf, writeIfChanged } from "./backfill-hidden-facts";

/**
 * Moves DAAD programmes that were filed under the wrong university.
 *
 * The loader matched each DAAD page's university to an existing one by name
 * similarity alone, so "Dresden University of Technology" landed on "Hamburg
 * University of Technology", "Neu-Ulm University of Applied Sciences" on
 * "Hof University of Applied Sciences", and so on. The matcher now checks the
 * website and the distinctive part of the name (lib/deduplication/
 * institutionNames.ts); this re-resolves every DAAD programme's university
 * with it, from the extraction files on disk:
 *
 *   - a programme whose university resolves elsewhere is moved there, with
 *     its dedupe key (which starts with the university id) and its funding
 *     links;
 *   - a university the catalogue lacks is created from what the DAAD page
 *     states (name, city, website), as the loader would have.
 *
 * Also patches extraction files whose university website was a link back to
 * DAAD. Safe to re-run; runs against any database loaded from these files.
 *
 *   npm run data:repair-daad-universities -- [--dry-run] [--no-files] [--verbose]
 */

const SOURCE_ID = "src-daad-programmes";

interface Options {
  dryRun: boolean;
  files: boolean;
  verbose: boolean;
}

interface PageUniversity {
  name: string;
  country: string;
  city: string;
  website: string;
  description: string | null;
  sourceUrl: string;
  sourceQuote: string;
}

const t = {
  filesPatched: 0,
  programmesChecked: 0,
  programmesAlreadyRight: 0,
  programmesMoved: 0,
  programmesKeyClash: 0,
  universitiesCreated: 0,
  fundingLinksMoved: 0,
};

/** Each DAAD programme's university as its page states it, by canonical listing URL. */
function pageUniversities(opts: Options): Map<string, PageUniversity> {
  const { byChecksum } = indexRaw(SOURCE_ID);
  const out = new Map<string, PageUniversity>();
  for (const file of extractionFiles(SOURCE_ID)) {
    const before = readFileSync(file, "utf8");
    const data = JSON.parse(before);
    const uni = data.universities?.[0];
    const program = data.programs?.[0];
    if (!uni || !program) continue;
    // Listings whose university link pointed back at DAAD: use the site the
    // course page is on, as the parser now does.
    if (!outboundUrl(uni.website, DAAD_HOST)) {
      const page = byChecksum.get(String(data.sourceDocumentId ?? "").split(":")[1] ?? "");
      const site = page ? universitySiteFrom(null, markdownOf(page)) : null;
      if (site) {
        uni.website = site;
        program.universityWebsite = site;
        if (opts.files && writeIfChanged(file, before, data, opts.dryRun)) t.filesPatched += 1;
      }
    }
    out.set(canonical(program.sourceUrl), uni);
  }
  return out;
}

async function main() {
  const argv = process.argv.slice(2);
  const opts: Options = { dryRun: argv.includes("--dry-run"), files: !argv.includes("--no-files"), verbose: argv.includes("--verbose") };
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

  try {
    const source = await prisma.source.findUniqueOrThrow({ where: { id: SOURCE_ID }, select: { authorityLevel: true } });
    const primary = source.authorityLevel === "PRIMARY";
    const pages = pageUniversities(opts);
    const universities = new Map((await prisma.university.findMany({ where: { country: "DE" }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    const programmes = await prisma.program.findMany({
      where: { primarySourceId: SOURCE_ID },
      select: { id: true, name: true, dedupeKey: true, universityId: true, sourceUrl: true },
      orderBy: { id: "asc" },
    });

    // One resolution per university as the page states it; in a dry run a
    // university that would be created is keyed by its would-be dedupe key.
    const resolved = new Map<string, string>();
    async function resolve(u: PageUniversity): Promise<string> {
      const normalized = normalizeUniversity(u);
      const key = `${normalized.dedupeKey}|${normalized.website}`;
      const hit = resolved.get(key);
      if (hit) return hit;
      const [best] = await matchUniversityCandidates(prisma, normalized);
      let id: string | undefined = best?.id;
      if (!id) {
        const createdKey = [...resolved.entries()].find(([k]) => k.startsWith(`${normalized.dedupeKey}|`))?.[1];
        id = createdKey ?? (opts.dryRun ? `new:${normalized.dedupeKey}` : undefined);
        if (!id) {
          const created = await prisma.university.create({
            data: {
              dedupeKey: normalized.dedupeKey,
              name: normalized.name,
              country: normalized.country,
              city: normalized.city,
              website: normalized.website,
              description: normalized.description,
              primarySourceId: SOURCE_ID,
              sourceUrl: u.sourceUrl,
              authorityLevel: source.authorityLevel,
              confidence: primary ? 1 : source.authorityLevel === "SECONDARY" ? 0.75 : 0.5,
              verified: primary,
              verificationStatus: primary ? "VERIFIED" : "UNVERIFIED",
              lastVerifiedAt: primary ? new Date() : null,
            },
          });
          await prisma.sourceCitation.upsert({
            where: { sourceableType_sourceableId_sourceId: { sourceableType: "UNIVERSITY", sourceableId: created.id, sourceId: SOURCE_ID } },
            create: { sourceableType: "UNIVERSITY", sourceableId: created.id, sourceId: SOURCE_ID, role: "PRIMARY_MATCH", capturedAt: new Date() },
            update: { capturedAt: new Date() },
          });
          id = created.id;
        }
        if (!createdKey) {
          t.universitiesCreated += 1;
          console.log(`  new university  ${normalized.name} (${normalized.city}, ${normalized.website})`);
        }
        universities.set(id, normalized.name);
      }
      resolved.set(key, id);
      return id;
    }

    for (const p of programmes) {
      const u = pages.get(canonical(p.sourceUrl));
      if (!u) continue;
      t.programmesChecked += 1;
      const target = await resolve(u);
      if (target === p.universityId) {
        t.programmesAlreadyRight += 1;
        continue;
      }
      const dedupeKey = p.dedupeKey.startsWith(`${p.universityId}-`) ? `${target}${p.dedupeKey.slice(p.universityId.length)}` : p.dedupeKey;
      const clash = target.startsWith("new:") ? null : await prisma.program.findUnique({ where: { dedupeKey }, select: { id: true } });
      if (clash && clash.id !== p.id) {
        t.programmesKeyClash += 1;
        console.log(`  CLASH  ${p.name.slice(0, 50)}: ${universities.get(target)} already has it (${clash.id}); left in place`);
        continue;
      }
      if (opts.verbose) console.log(`  move  ${p.name.slice(0, 45).padEnd(45)} ${universities.get(p.universityId)} → ${universities.get(target)}`);
      if (opts.dryRun) {
        t.fundingLinksMoved += await prisma.fundingOpportunity.count({ where: { programId: p.id, universityId: p.universityId } });
      } else {
        const [, funding] = await prisma.$transaction([
          prisma.program.update({ where: { id: p.id }, data: { universityId: target, dedupeKey } }),
          prisma.fundingOpportunity.updateMany({ where: { programId: p.id, universityId: p.universityId }, data: { universityId: target } }),
        ]);
        t.fundingLinksMoved += funding.count;
      }
      t.programmesMoved += 1;
    }

    console.log(`${opts.dryRun ? "Dry run: nothing written.\n" : ""}${Object.entries(t).map(([k, v]) => `  ${k.padEnd(24)} ${v}`).join("\n")}`);
  } finally {
    await prisma.$disconnect();
  }
}

if (isCliEntrypoint(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
