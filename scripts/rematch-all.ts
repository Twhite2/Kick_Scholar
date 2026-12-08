import "dotenv/config";
import { PrismaClient } from "../lib/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { isCliEntrypoint } from "../lib/cliEntrypoint";
import { runMatchForStudent } from "../lib/matching/runMatchForStudent";
import { ENGINE_VERSION } from "../lib/matching/weights";

/**
 * Recomputes every student's matches with the current engine. Run it after
 * a change to the matching rules (ENGINE_VERSION), since stored matches keep
 * the verdicts of the engine that computed them until the student next saves
 * their profile.
 *
 *   npm run match:all -- [--stale-only]
 *
 *   --stale-only  Only students with a match computed by an older engine.
 */
async function main() {
  const staleOnly = process.argv.includes("--stale-only");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  try {
    const profiles = await prisma.studentProfile.findMany({
      where: staleOnly ? { user: { matches: { some: { engineVersion: { not: ENGINE_VERSION } } } } } : undefined,
      select: { userId: true },
    });
    console.log(`Rematching ${profiles.length} student(s) with engine ${ENGINE_VERSION}…`);
    for (const { userId } of profiles) {
      const started = Date.now();
      const result = await runMatchForStudent(prisma, userId);
      console.log(`  ${userId}  ${result.programMatches} programmes, ${result.scholarshipMatches} scholarships  (${Math.round((Date.now() - started) / 1000)}s)`);
    }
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
