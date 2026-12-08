import { describe, it, expect } from "vitest";
import { scholarshipCriteria } from "../factors/scholarshipCriteria";
import type { MatchTarget, StudentProfileForMatching } from "../types";

const profile: StudentProfileForMatching = {
  nationality: "NG",
  currentEducationLevel: "BACHELOR",
  currentGpa: 3.5,
  gpaScale: 4,
  fieldOfStudy: "Computer Science",
  desiredDegreeLevel: "MASTER",
  desiredFields: ["STEM"],
  preferredCountries: ["DE"],
  budgetMaxPerYear: 10000,
  budgetCurrency: "EUR",
  workExperienceMonths: 24,
  financialNeedSelfReported: true,
  languageProficiencies: [],
};

const programTarget = (
  linkedScholarships: MatchTarget["linkedScholarships"],
): MatchTarget => ({
  degreeLevel: "MASTER",
  fieldCategory: "STEM",
  countries: ["DE"],
  tuitionType: "FREE",
  tuitionAmount: null,
  tuitionCurrency: null,
  requirements: [],
  // A programme never carries eligibility rules of its own.
  eligibility: [],
  linkedScholarships,
});

describe("scholarshipCriteria on a programme", () => {
  it("scores the share of linked scholarships the student qualifies for", () => {
    const result = scholarshipCriteria(profile, programTarget({ total: 8, eligible: 6 }));
    expect(result.score).toBe(75);
    expect(result.explanation).toContain("6 of 8");
  });

  it("says so plainly when none of the linked scholarships match", () => {
    const result = scholarshipCriteria(profile, programTarget({ total: 5, eligible: 0 }));
    expect(result.score).toBe(0);
    expect(result.explanation).toContain("None of the 5");
  });

  it("distinguishes 'no scholarships linked' from 'not applicable'", () => {
    // These read the same to a user but mean different things: one is a gap in
    // the catalogue, the other is a factor that cannot apply at all.
    expect(scholarshipCriteria(profile, programTarget({ total: 0, eligible: 0 })).explanation).toContain(
      "No scholarships are linked",
    );
    expect(scholarshipCriteria(profile, programTarget(null)).explanation).toBe("Not applicable.");
  });

  it("leaves the score unassessed rather than zero when nothing is linked", () => {
    // Zero would drag the weighted average down for a programme whose only
    // fault is that our catalogue has not linked it yet.
    expect(scholarshipCriteria(profile, programTarget({ total: 0, eligible: 0 })).score).toBeNull();
    expect(scholarshipCriteria(profile, programTarget(null)).score).toBeNull();
  });
});

describe("scholarshipCriteria on a scholarship", () => {
  const scholarshipTarget = (
    eligibility: MatchTarget["eligibility"],
  ): MatchTarget => ({
    degreeLevel: null,
    fieldCategory: null,
    countries: ["DE"],
    tuitionType: null,
    tuitionAmount: null,
    tuitionCurrency: null,
    requirements: [],
    eligibility,
    linkedScholarships: null,
  });

  it("hard-fails a nationality the scholarship excludes", () => {
    const result = scholarshipCriteria(
      profile,
      scholarshipTarget([
        {
          criterionType: "NATIONALITY",
          operator: "IN_LIST",
          valueList: ["DE", "FR"],
          numericValue: null,
          textValue: null,
          verified: true,
        },
      ]),
    );
    expect(result.hardFail).toBe(true);
    expect(result.score).toBe(0);
  });

  it("passes a nationality the scholarship includes", () => {
    const result = scholarshipCriteria(
      profile,
      scholarshipTarget([
        {
          criterionType: "NATIONALITY",
          operator: "IN_LIST",
          valueList: ["NG", "GH"],
          numericValue: null,
          textValue: null,
          verified: true,
        },
      ]),
    );
    expect(result.hardFail).toBeUndefined();
    expect(result.score).toBe(100);
  });
});

describe("scholarshipCriteria reads a scholarship's rules against the profile", () => {
  const rule = (criterionType: string, extra: Record<string, unknown> = {}) =>
    ({ criterionType, operator: "IN_LIST", valueList: [], numericValue: null, textValue: null, verified: true, ...extra }) as MatchTarget["eligibility"][number];
  const target = (eligibility: MatchTarget["eligibility"], countries = ["DE"]): MatchTarget => ({
    degreeLevel: null,
    fieldCategory: null,
    countries,
    tuitionType: null,
    tuitionAmount: null,
    tuitionCurrency: null,
    requirements: [],
    eligibility,
  });
  const nigerian = { ...profile, nationality: "Nigeria" };

  it("rules a Nigerian out of the German-Czech Fund", () => {
    const result = scholarshipCriteria(nigerian, target([rule("NATIONALITY", { valueList: ["Germany", "Czech"] })]));
    expect(result.hardFail).toBe(true);
    expect(result.explanation).toContain("nationality");
  });

  it("lets a Nigerian into a scholarship for Sub-Saharan Africa", () => {
    const result = scholarshipCriteria(nigerian, target([rule("NATIONALITY", { valueList: ["Sub-Saharan Africa"] })]));
    expect(result.hardFail).toBeUndefined();
    expect(result.score).toBe(100);
  });

  it("matches a country of study written as a name against the stored code", () => {
    // "Germany" in the rule, "DE" on the scholarship: this failed for everyone.
    const result = scholarshipCriteria(nigerian, target([rule("COUNTRY_OF_STUDY", { valueList: ["Germany"] })]));
    expect(result.hardFail).toBeUndefined();
  });

  it("checks the degree level against the level held or sought", () => {
    // Student holds a bachelor's and wants a master's.
    expect(scholarshipCriteria(nigerian, target([rule("DEGREE_LEVEL", { valueList: ["MASTER"] })])).hardFail).toBeUndefined();
    expect(scholarshipCriteria(nigerian, target([rule("DEGREE_LEVEL", { valueList: ["BACHELOR"] })])).hardFail).toBeUndefined();
    const phdOnly = scholarshipCriteria(nigerian, target([rule("DEGREE_LEVEL", { valueList: ["PHD"] })]));
    expect(phdOnly.hardFail).toBe(true);
    expect(phdOnly.explanation).toContain("degree level");
  });

  it("checks the field of study against the student's subjects", () => {
    const humanities = scholarshipCriteria(nigerian, target([rule("FIELD_OF_STUDY", { valueList: ["HUMANITIES", "SOCIAL_SCIENCES"] })]));
    expect(humanities.hardFail).toBe(true);
    expect(humanities.explanation).toContain("field of study");
    expect(scholarshipCriteria(nigerian, target([rule("FIELD_OF_STUDY", { valueList: ["engineering", "computer science"] })])).hardFail).toBeUndefined();
    // "OTHER" says nothing about which subjects: not assessed.
    expect(scholarshipCriteria(nigerian, target([rule("FIELD_OF_STUDY", { valueList: ["OTHER"] })])).hardFail).toBeUndefined();
  });

  it("checks an age limit against the date of birth, and asks for one when missing", () => {
    const thirtyFive = new Date(Date.UTC(new Date().getUTCFullYear() - 35, 0, 1));
    const underThirty = rule("MAX_AGE", { operator: "LT", numericValue: 30, description: "Applicants must be under 30 years of age." });
    expect(scholarshipCriteria({ ...nigerian, dateOfBirth: thirtyFive }, target([underThirty])).hardFail).toBe(true);
    const noDob = scholarshipCriteria(nigerian, target([underThirty]));
    expect(noDob.hardFail).toBeUndefined();
    expect(noDob.explanation).toContain("date of birth");
  });

  it("reads work experience in years unless the rule says months", () => {
    // Profile has 24 months.
    const fiveYears = rule("WORK_EXPERIENCE", { operator: "GTE", numericValue: 5, description: "at least five years' experience" });
    expect(scholarshipCriteria(nigerian, target([fiveYears])).hardFail).toBe(true);
    const twelveMonths = rule("WORK_EXPERIENCE", { operator: "GTE", numericValue: 12, description: "12 months of work experience" });
    expect(scholarshipCriteria(nigerian, target([twelveMonths])).hardFail).toBeUndefined();
  });
});

describe("scholarshipCriteria reads rules the way sources state them", () => {
  const rule = (criterionType: string, extra: Record<string, unknown> = {}) =>
    ({ criterionType, operator: "IN_LIST", valueList: [], numericValue: null, textValue: null, verified: true, ...extra }) as MatchTarget["eligibility"][number];
  const target = (eligibility: MatchTarget["eligibility"], countries = ["DE"]): MatchTarget => ({
    degreeLevel: null, fieldCategory: null, countries, tuitionType: null, tuitionAmount: null, tuitionCurrency: null, requirements: [], eligibility,
  });
  const nigerian = { ...profile, nationality: "Nigeria" };

  it("treats several rows of one kind as alternatives", () => {
    // Türkiye Scholarships: "bachelor's, master's and PhD" in one row, associate degrees in another.
    const result = scholarshipCriteria(nigerian, target([
      rule("DEGREE_LEVEL", { valueList: ["BACHELOR", "MASTER", "PHD"] }),
      rule("DEGREE_LEVEL", { valueList: ["DIPLOMA"] }),
    ]));
    expect(result.hardFail).toBeUndefined();
    expect(result.score).toBe(100);
  });

  it("names a failed kind once, however many rows it had", () => {
    const result = scholarshipCriteria(nigerian, target([
      rule("DEGREE_LEVEL", { valueList: ["PHD"] }),
      rule("DEGREE_LEVEL", { valueList: ["PHD"] }),
    ]));
    expect(result.explanation).toBe("Does not meet a stated eligibility requirement: degree level.");
  });

  it("skips a row that states who is excluded", () => {
    // KAS: "medicine courses are not eligible", stored as a list of fields.
    const result = scholarshipCriteria(nigerian, target([
      rule("FIELD_OF_STUDY", { valueList: ["Human medicine"], description: "Human or dental medicine courses are not eligible for funding." }),
    ]));
    expect(result.hardFail).toBeUndefined();
  });

  it("ignores a number that is not an age", () => {
    const born1999 = new Date(Date.UTC(1999, 11, 29));
    const result = scholarshipCriteria({ ...nigerian, dateOfBirth: born1999 }, target([
      rule("MAX_AGE", { operator: "LT", numericValue: 15, description: "Applicants who have lived in Germany for 15 months." }),
    ]));
    expect(result.hardFail).toBeUndefined();
  });

  it("never rules a student out on where the award is held", () => {
    const result = scholarshipCriteria(nigerian, target([rule("COUNTRY_OF_STUDY", { valueList: ["Kenya", "Ghana"] })]));
    expect(result.hardFail).toBeUndefined();
  });
});
