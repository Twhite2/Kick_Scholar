import type { DegreeLevel, FieldCategory, RequirementOperator } from "../generated/prisma/enums";

export type FactorKey =
  | "ACADEMIC_COMPATIBILITY"
  | "DEGREE_COMPATIBILITY"
  | "FIELD_COMPATIBILITY"
  | "COUNTRY_PREFERENCE"
  | "LANGUAGE_COMPATIBILITY"
  | "BUDGET_COMPATIBILITY"
  | "SCHOLARSHIP_ELIGIBILITY"
  | "WORK_EXPERIENCE";

export interface FactorScore {
  factor: FactorKey;
  /** 0-100, or null when there isn't enough published/profile data to assess this factor. */
  score: number | null;
  weight: number;
  explanation: string;
  /** True for an explicit, stated disqualification (e.g. nationality excluded) — classify.ts always surfaces this as MISSING_REQUIREMENT regardless of the aggregate score. */
  hardFail?: boolean;
  /** True when this factor found a requirement the student doesn't yet meet purely for lack of profile data (e.g. no IELTS score on file) — feeds missingRequirements/recommendedActions. */
  missingProfileData?: string;
}

export interface StudentLanguageProficiencyLike {
  testName: string;
  score: number | null;
  cefrLevel: string | null;
}

export interface StudentProfileForMatching {
  nationality: string | null;
  currentEducationLevel: DegreeLevel | null;
  currentGpa: number | null;
  gpaScale: number | null;
  fieldOfStudy: string | null;
  desiredDegreeLevel: DegreeLevel | null;
  desiredFields: string[];
  preferredCountries: string[];
  budgetMaxPerYear: number | null;
  budgetCurrency: string | null;
  workExperienceMonths: number | null;
  financialNeedSelfReported: boolean | null;
  languageProficiencies: StudentLanguageProficiencyLike[];
  /** For scholarship age limits. Optional so callers that never check age need not supply it. */
  dateOfBirth?: Date | null;
}

/** A ProgramRequirement or ScholarshipEligibility row, in whichever shape the factor needs. */
export interface RequirementLike {
  requirementType:
    | "LANGUAGE_TEST"
    | "MIN_GPA"
    | "DEGREE_PREREQUISITE"
    | "WORK_EXPERIENCE"
    | "STANDARDIZED_TEST"
    | "PORTFOLIO"
    | "INTERVIEW"
    | "OTHER";
  testName: string | null;
  operator: RequirementOperator;
  value: string;
  unit: string | null;
  verified: boolean;
}

export interface EligibilityLike {
  criterionType:
    | "NATIONALITY"
    | "DEGREE_LEVEL"
    | "FIELD_OF_STUDY"
    | "MIN_GPA"
    | "MAX_AGE"
    | "COUNTRY_OF_STUDY"
    | "UNIVERSITY"
    | "FINANCIAL_NEED"
    | "ACADEMIC_EXCELLENCE"
    | "WORK_EXPERIENCE"
    | "LANGUAGE"
    | "OTHER";
  operator: RequirementOperator;
  valueList: string[];
  numericValue: number | null;
  textValue: string | null;
  /** The source's own sentence; says whether a number is years or months. */
  description?: string | null;
  verified: boolean;
}

/** Normalized shape both a Program and a Scholarship are reduced to before scoring. */
export interface MatchTarget {
  degreeLevel: DegreeLevel | null;
  fieldCategory: FieldCategory | null;
  countries: string[]; // empty = no country restriction stated
  tuitionType: "FREE" | "PAID" | "UNKNOWN" | "VARIES" | null;
  tuitionAmount: number | null;
  tuitionCurrency: string | null;
  requirements: RequirementLike[];
  eligibility: EligibilityLike[];
  /**
   * For a programme: how many of the scholarships that could fund it the
   * student actually qualifies for.
   *
   * A programme has no eligibility rules of its own, so this factor used to
   * report "Not applicable" on every programme — the single most useful
   * question the product can answer was left blank. It is an aggregate rather
   * than a merged rule list on purpose: pooling several scholarships'
   * criteria into one set would AND them together, so a single scholarship
   * restricted to one nationality would disqualify the student from the
   * programme itself. Each scholarship is judged on its own and the results
   * are counted.
   */
  linkedScholarships?: { total: number; eligible: number } | null;
}

export interface MatchResult {
  score: number;
  matchStrength: "STRONG_MATCH" | "LIKELY_ELIGIBLE" | "POTENTIAL_MATCH" | "MISSING_REQUIREMENT" | "NEEDS_VERIFICATION";
  factorScores: FactorScore[];
  strengths: string[];
  missingRequirements: string[];
  warnings: string[];
  recommendedActions: string[];
  engineVersion: string;
}
