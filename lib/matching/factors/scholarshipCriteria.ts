import type { FactorScore, MatchTarget, StudentProfileForMatching } from "../types";
import { countryCode, placeListIncludes } from "../places";
import { inferFieldCategory } from "../../extraction/parsers/fieldCategory";

const DEGREE_LEVELS = new Set(["HIGH_SCHOOL", "BACHELOR", "MASTER", "PHD", "DIPLOMA", "CERTIFICATE"]);
const FIELD_CATEGORIES = new Set(["STEM", "BUSINESS", "HUMANITIES", "SOCIAL_SCIENCES", "ARTS", "HEALTH", "LAW", "EDUCATION"]);

/**
 * A scholarship's degree rule names levels without saying whether they are
 * the level the applicant holds ("graduates" = BACHELOR) or the one they will
 * study ("for Master's students" = MASTER); sources use both. The student
 * passes when either their current or their intended level is listed.
 */
function degreeLevelMet(levels: string[], profile: StudentProfileForMatching): boolean | null {
  const listed = levels.map((l) => l.trim().toUpperCase()).filter((l) => DEGREE_LEVELS.has(l));
  if (listed.length === 0) return null;
  const known = [profile.desiredDegreeLevel, profile.currentEducationLevel].filter((l) => l !== null);
  if (known.length === 0) return null;
  if (known.some((l) => listed.includes(l))) return true;
  // "OTHER" or an unrecognised entry may still cover the student.
  return listed.length < levels.length ? null : false;
}

/** Subject categories, from enum values or the source's own words ("engineering"). */
function fieldCategories(values: string[]): { categories: Set<string>; unreadable: boolean } {
  const categories = new Set<string>();
  let unreadable = false;
  for (const v of values) {
    const upper = v.trim().toUpperCase();
    const category = FIELD_CATEGORIES.has(upper) ? upper : upper === "OTHER" ? null : inferFieldCategory(v);
    if (category) categories.add(category);
    else unreadable = true;
  }
  return { categories, unreadable };
}

/** The student's subjects as categories: what they want to study, and what they studied. */
function studentFields(profile: StudentProfileForMatching): Set<string> {
  const out = new Set<string>();
  for (const f of [...profile.desiredFields, profile.fieldOfStudy ?? ""]) {
    const c = f ? inferFieldCategory(f) : null;
    if (c) out.add(c);
  }
  return out;
}

/** Wording that states who is excluded rather than who is eligible. */
const EXCLUSION = /\b(not eligible|ineligible|cannot|can ?not|not be considered|excluded|exclusion|exception|except|not open to|are not|is not|no longer than)\b/i;

/** Wording that makes a number an age. */
const AGE_WORDING = /\b(age|aged|years? old|born|younger|older|birthday)\b/i;

function ageOn(dateOfBirth: Date, today: Date): number {
  let age = today.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < dateOfBirth.getUTCMonth() ||
    (today.getUTCMonth() === dateOfBirth.getUTCMonth() && today.getUTCDate() < dateOfBirth.getUTCDate());
  return beforeBirthday ? age - 1 : age;
}

/** Work experience a rule asks for, in months. Rules state years unless they say months. */
function requiredMonths(numericValue: number, wording: string): number {
  return /month/i.test(wording) ? numericValue : numericValue * 12;
}

/**
 * The comprehensive scholarship-only factor: walks every ScholarshipEligibility
 * row against the student profile, field by field. This is what lets
 * scholarships be matched independently of whether a university advertises
 * them — see the product's core "external scholarship that may fund this
 * program" distinction. Any explicit failing rule excludes the scholarship
 * entirely (hardFail); any rule where either side's data is missing is
 * tracked as a warning, never silently treated as a pass.
 *
 * Degree level, field, age and work experience are checked here too. For a
 * programme the dedicated factors read them from the programme itself; a
 * scholarship states them only as eligibility rules, which those factors
 * never see, so a scholarship's own limits went unchecked.
 */
export function scholarshipCriteria(
  profile: StudentProfileForMatching,
  target: MatchTarget,
): FactorScore {
  if (target.eligibility.length === 0) {
    // A programme carries no eligibility rules itself, but the scholarships
    // linked to it do. Answering "how many of these could you actually win?"
    // is the question this product exists for, so it is scored rather than
    // dismissed as not applicable.
    const linked = target.linkedScholarships;
    if (linked && linked.total > 0) {
      const share = Math.round((linked.eligible / linked.total) * 100);
      return {
        factor: "SCHOLARSHIP_ELIGIBILITY",
        score: share,
        weight: 0,
        explanation:
          linked.eligible === 0
            ? `None of the ${linked.total} scholarships linked to this programme match your profile.`
            : `You meet the stated criteria for ${linked.eligible} of ${linked.total} scholarships linked to this programme.`,
      };
    }
    return {
      factor: "SCHOLARSHIP_ELIGIBILITY",
      score: null,
      weight: 0,
      explanation:
        linked && linked.total === 0
          ? "No scholarships are linked to this programme yet."
          : "Not applicable.",
    };
  }

  const unassessed: string[] = [];
  // Rows of one kind are alternatives, not conditions to meet together: a
  // scholarship stating degree levels in two rows ("Bachelor's, Master's or
  // PhD" and "associate degrees") accepts either. So each kind passes if any
  // of its rows does, is unknown if none does but one cannot be judged, and
  // fails only if every row fails.
  const verdicts = new Map<string, boolean | null>();

  for (const criterion of target.eligibility) {
    let result: boolean | null = null;
    let label: string = criterion.criterionType;
    // A sentence stating who is NOT eligible, stored as if it listed who is,
    // would rule out exactly the people it lets in. Skip it.
    if (EXCLUSION.test(`${criterion.description ?? ""} ${criterion.textValue ?? ""}`)) continue;

    switch (criterion.criterionType) {
      case "NATIONALITY": {
        // Both sides as countries: the profile stores a name ("Nigeria"), the
        // rule whatever the source wrote ("Nigerian", "Sub-Saharan Africa").
        const nationality = countryCode(profile.nationality);
        result = placeListIncludes(criterion.valueList, nationality, target.countries[0] ?? null);
        label = "nationality";
        if (profile.nationality === null) unassessed.push("nationality");
        break;
      }
      case "FINANCIAL_NEED":
        result = profile.financialNeedSelfReported === null ? null : profile.financialNeedSelfReported;
        label = "financial need";
        if (profile.financialNeedSelfReported === null) unassessed.push("financial need status");
        break;
      case "COUNTRY_OF_STUDY":
        // Where the award is held, not who may hold it: it describes the
        // scholarship, so it never rules a student out. (Compared with the
        // scholarship's own country it failed for every in-region award.)
        continue;
      case "DEGREE_LEVEL":
        if (criterion.operator !== "IN_LIST") continue;
        result = degreeLevelMet(criterion.valueList, profile);
        label = "degree level";
        if (profile.desiredDegreeLevel === null && profile.currentEducationLevel === null) unassessed.push("degree level");
        break;
      case "FIELD_OF_STUDY": {
        if (criterion.operator !== "IN_LIST") continue;
        const asked = fieldCategories(criterion.valueList);
        const have = studentFields(profile);
        if (asked.categories.size === 0) continue;
        if (have.size === 0) {
          unassessed.push("fields of study");
          continue;
        }
        const overlap = [...have].some((c) => asked.categories.has(c));
        result = overlap ? true : asked.unreadable ? null : false;
        label = "field of study";
        break;
      }
      case "MAX_AGE": {
        if (criterion.numericValue === null || (criterion.operator !== "LT" && criterion.operator !== "LTE")) continue;
        // Only a limit that is about age: "resident in Germany for no longer
        // than 15 months" was extracted as an age limit of 15.
        if (criterion.numericValue < 16 || !AGE_WORDING.test(`${criterion.description ?? ""} ${criterion.textValue ?? ""}`)) continue;
        if (!profile.dateOfBirth) {
          unassessed.push("date of birth");
          continue;
        }
        const age = ageOn(profile.dateOfBirth, new Date());
        result = criterion.operator === "LT" ? age < criterion.numericValue : age <= criterion.numericValue;
        label = "age limit";
        break;
      }
      case "WORK_EXPERIENCE": {
        if (criterion.numericValue === null || criterion.operator !== "GTE") continue;
        if (profile.workExperienceMonths === null) {
          unassessed.push("work experience");
          continue;
        }
        const months = requiredMonths(criterion.numericValue, `${criterion.textValue ?? ""} ${criterion.description ?? ""}`);
        result = profile.workExperienceMonths >= months;
        label = "work experience";
        break;
      }
      case "ACADEMIC_EXCELLENCE":
        // No single objective threshold — treated as informational, not scored.
        continue;
      default:
        // MIN_GPA (grading scales differ too much to compare), LANGUAGE and
        // UNIVERSITY are left to the official page.
        continue;
    }

    const previous = verdicts.has(label) ? verdicts.get(label)! : false;
    verdicts.set(label, previous === true || result === true ? true : previous === null || result === null ? null : false);
  }

  const missing = [...new Set(unassessed)];
  const failures = [...verdicts].filter(([, v]) => v === false).map(([label]) => label);
  const checkable = [...verdicts.values()].filter((v) => v !== null).length;
  const passed = [...verdicts.values()].filter((v) => v === true).length;

  if (failures.length > 0) {
    return {
      factor: "SCHOLARSHIP_ELIGIBILITY",
      score: 0,
      weight: 0,
      hardFail: true,
      explanation: `Does not meet a stated eligibility requirement: ${failures.join(", ")}.`,
    };
  }

  if (checkable === 0) {
    return {
      factor: "SCHOLARSHIP_ELIGIBILITY",
      score: null,
      weight: 0,
      explanation:
        missing.length > 0
          ? `Add ${missing.join(" and ")} to your profile to assess eligibility.`
          : "No checkable eligibility criteria for your profile.",
      missingProfileData: missing[0],
    };
  }

  return {
    factor: "SCHOLARSHIP_ELIGIBILITY",
    score: Math.round((passed / checkable) * 100),
    weight: 0,
    explanation: `Meets ${passed}/${checkable} checkable eligibility criteria.`,
  };
}
