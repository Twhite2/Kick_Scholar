import "dotenv/config";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "../lib/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { isCliEntrypoint } from "../lib/cliEntrypoint";
import { courseWebsiteFrom } from "../lib/extraction/parsers/daadProgramme";
import { daadPermalinkFrom, scholarshipLinksFrom } from "../lib/extraction/parsers/daadScholarship";
import { extractionFiles, indexRaw, markdownOf, newestByCanonicalUrl, writeIfChanged } from "./backfill-hidden-facts";

/**
 * Points DAAD-listed records at the institution's own pages, re-read from the
 * crawled listings already on disk (no new crawling):
 *
 *   - programmes: "Apply on the university site" opened the DAAD listing; it
 *     now opens the listing's "Course website" link;
 *   - scholarships: "Apply" opens the provider's own page where a university
 *     or foundation runs the scholarship, else DAAD's permanent link for it.
 *
 * Links are stored exactly as the institution published them, minus campaign
 * tags: canonicalising (forcing https, dropping the trailing slash) breaks
 * some university sites.
 *
 * Each new link is checked first. One that is gone (404/410, no such host, a
 * broken certificate) is replaced: a programme opens the university's
 * homepage, a scholarship DAAD's permanent link. Timeouts and 403s (sites
 * refusing automated requests) count as alive. Results are cached in
 * data/link-check.json, so a second database reuses them.
 *
 * sourceUrl stays the DAAD listing: DAAD is still the cited source. Records
 * are matched on it, so the script is safe to re-run, and runs against any
 * database loaded from these pages (local or production) with --no-files.
 *
 *   npm run data:official-links -- [--dry-run] [--no-files] [--no-db] [--no-check] [--recheck] [--verbose]
 */

interface Options {
  dryRun: boolean;
  files: boolean;
  db: boolean;
  check: boolean;
  recheck: boolean;
  verbose: boolean;
}

const t = {
  programmeFilesPatched: 0,
  scholarshipFilesPatched: 0,
  linksChecked: 0,
  linksDead: 0,
  programmesToCoursePage: 0,
  programmesToUniversityHome: 0,
  programmesUnchanged: 0,
  scholarshipsToProvider: 0,
  scholarshipsToDaadPermalink: 0,
  scholarshipsUnchanged: 0,
};

// ---------------------------------------------------------------------------
// Link checking
// ---------------------------------------------------------------------------

const CACHE = path.join(process.cwd(), "data", "link-check.json");
const UA = "Mozilla/5.0 (compatible; VarsityFind-linkcheck/1.0; +https://github.com/Twhite2/Kick_Scholar)";
/** Failures that mean the page is gone for a visitor's browser too. */
const DEAD_ERRORS = new Set(["ENOTFOUND", "ECONNREFUSED", "CERT_HAS_EXPIRED", "ERR_TLS_CERT_ALTNAME_INVALID", "DEPTH_ZERO_SELF_SIGNED_CERT"]);

type Check = { status: number | string; dead: boolean; checkedAt: string };

async function checkOne(url: string): Promise<Check> {
  const checkedAt = new Date().toISOString();
  try {
    const r = await fetch(url, { redirect: "follow", headers: { "user-agent": UA, accept: "text/html,*/*" }, signal: AbortSignal.timeout(25_000) });
    await r.body?.cancel().catch(() => {});
    return { status: r.status, dead: r.status === 404 || r.status === 410, checkedAt };
  } catch (e) {
    const err = e as { cause?: { code?: string }; name?: string };
    const code = err.cause?.code ?? err.name ?? "ERROR";
    return { status: code, dead: DEAD_ERRORS.has(code), checkedAt };
  }
}

/** Checks each URL once, one request at a time per host, many hosts at once. */
async function checkLinks(urls: string[], opts: Options): Promise<Map<string, Check>> {
  const cache: Record<string, Check> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};
  const todo = [...new Set(urls)].filter((u) => opts.recheck || !cache[u]);
  const byHost = new Map<string, string[]>();
  for (const u of todo) {
    const host = new URL(u).hostname;
    byHost.set(host, [...(byHost.get(host) ?? []), u]);
  }
  const queues = [...byHost.values()];
  let next = 0;
  const worker = async () => {
    while (next < queues.length) {
      for (const u of queues[next++]) {
        cache[u] = await checkOne(u);
        t.linksChecked += 1;
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  };
  if (todo.length > 0) console.log(`Checking ${todo.length} link(s) on ${byHost.size} site(s)…`);
  await Promise.all(Array.from({ length: 24 }, worker));
  writeFileSync(CACHE, `${JSON.stringify(cache, null, 1)}\n`);
  return new Map(Object.entries(cache));
}

// ---------------------------------------------------------------------------
// Extraction files: the links the pages state, so a reload agrees
// ---------------------------------------------------------------------------

function patchFiles(opts: Options) {
  {
    const sourceId = "src-daad-programmes";
    const { byChecksum } = indexRaw(sourceId);
    for (const file of extractionFiles(sourceId)) {
      const before = readFileSync(file, "utf8");
      const data = JSON.parse(before);
      const program = data.programs?.[0];
      const page = byChecksum.get(String(data.sourceDocumentId ?? "").split(":")[1] ?? "");
      if (!program || !page) continue;
      const course = courseWebsiteFrom(markdownOf(page));
      if (course) program.programUrl = course;
      if (writeIfChanged(file, before, data, opts.dryRun)) t.programmeFilesPatched += 1;
    }
  }
  {
    const sourceId = "src-daad";
    const { byChecksum } = indexRaw(sourceId);
    for (const file of extractionFiles(sourceId)) {
      const before = readFileSync(file, "utf8");
      const data = JSON.parse(before);
      const s = data.scholarships?.length === 1 ? data.scholarships[0] : null;
      const page = byChecksum.get(String(data.sourceDocumentId ?? "").split(":")[1] ?? "");
      if (!s || !page) continue;
      const links = scholarshipLinksFrom(markdownOf(page), s.sourceUrl ?? page.url);
      s.applicationUrl = links.apply;
      s.officialSourceUrl = links.official ?? s.officialSourceUrl ?? null;
      if (writeIfChanged(file, before, data, opts.dryRun)) t.scholarshipFilesPatched += 1;
    }
  }
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

interface ProgrammePlan { id: string; name: string; current: string; course: string; home: string }
interface ScholarshipPlan { id: string; name: string; currentApply: string; currentOfficial: string | null; official: string | null; fallback: string }

async function plan(prisma: PrismaClient) {
  const programmes: ProgrammePlan[] = [];
  for (const [url, page] of newestByCanonicalUrl(indexRaw("src-daad-programmes").newestByUrl)) {
    const rows = await prisma.program.findMany({
      where: { sourceUrl: { in: [...new Set([url, page.url])] }, primarySourceId: "src-daad-programmes" },
      select: { id: true, name: true, programUrl: true, university: { select: { website: true } } },
    });
    if (rows.length === 0) continue;
    const course = courseWebsiteFrom(markdownOf(page));
    if (!course) continue;
    for (const p of rows) programmes.push({ id: p.id, name: p.name, current: p.programUrl, course, home: p.university.website });
  }

  const scholarships: ScholarshipPlan[] = [];
  for (const [url, page] of newestByCanonicalUrl(indexRaw("src-daad").newestByUrl)) {
    const rows = await prisma.scholarship.findMany({
      where: { sourceUrl: { in: [...new Set([url, page.url])] }, primarySourceId: "src-daad" },
      select: { id: true, name: true, applicationUrl: true, officialSourceUrl: true },
    });
    if (rows.length === 0) continue;
    const md = markdownOf(page);
    const { official } = scholarshipLinksFrom(md, url);
    const fallback = daadPermalinkFrom(md) ?? url;
    for (const s of rows) {
      scholarships.push({ id: s.id, name: s.name, currentApply: s.applicationUrl, currentOfficial: s.officialSourceUrl, official, fallback });
    }
  }
  return { programmes, scholarships };
}

async function updateDb(prisma: PrismaClient, opts: Options) {
  const { programmes, scholarships } = await plan(prisma);
  const checks = opts.check
    ? await checkLinks([...programmes.map((p) => p.course), ...scholarships.flatMap((s) => (s.official ? [s.official] : []))], opts)
    : new Map<string, Check>();
  const dead = (u: string) => checks.get(u)?.dead ?? false;

  for (const p of programmes) {
    const gone = dead(p.course);
    if (gone) t.linksDead += 1;
    const programUrl = gone ? p.home : p.course;
    if (programUrl === p.current) {
      t.programmesUnchanged += 1;
      continue;
    }
    if (opts.verbose || gone) console.log(`  ${gone ? "gone → home" : "course    "}  ${p.name.slice(0, 50).padEnd(50)} ${programUrl}`);
    if (!opts.dryRun) await prisma.program.update({ where: { id: p.id }, data: { programUrl } });
    if (gone) t.programmesToUniversityHome += 1;
    else t.programmesToCoursePage += 1;
  }

  for (const s of scholarships) {
    const gone = s.official ? dead(s.official) : false;
    if (gone) t.linksDead += 1;
    const official = s.official && !gone ? s.official : null;
    const data = { applicationUrl: official ?? s.fallback, officialSourceUrl: official ?? s.currentOfficial };
    if (data.applicationUrl === s.currentApply && data.officialSourceUrl === s.currentOfficial) {
      t.scholarshipsUnchanged += 1;
      continue;
    }
    if (opts.verbose || gone) console.log(`  ${gone ? "gone → DAAD" : "apply      "}  ${s.name.slice(0, 50).padEnd(50)} ${data.applicationUrl}`);
    if (!opts.dryRun) await prisma.scholarship.update({ where: { id: s.id }, data });
    if (official) t.scholarshipsToProvider += 1;
    else t.scholarshipsToDaadPermalink += 1;
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const opts: Options = {
    dryRun: argv.includes("--dry-run"),
    files: !argv.includes("--no-files"),
    db: !argv.includes("--no-db"),
    check: !argv.includes("--no-check"),
    recheck: argv.includes("--recheck"),
    verbose: argv.includes("--verbose"),
  };
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  try {
    if (opts.files) patchFiles(opts);
    if (opts.db) await updateDb(prisma, opts);
    console.log(`${opts.dryRun ? "Dry run: nothing written.\n" : ""}${Object.entries(t).map(([k, v]) => `  ${k.padEnd(28)} ${v}`).join("\n")}`);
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
