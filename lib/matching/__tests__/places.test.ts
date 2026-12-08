import { describe, it, expect } from "vitest";
import { countryCode, placeListIncludes, placeTerm } from "../places";

describe("countryCode", () => {
  it("reads names, aliases and nationalities", () => {
    expect(countryCode("Nigeria")).toBe("NG");
    expect(countryCode("Nigerian")).toBe("NG");
    expect(countryCode("Czech")).toBe("CZ");
    expect(countryCode("the Czech Republic")).toBe("CZ");
    expect(countryCode("Germans")).toBe("DE");
    expect(countryCode("Turks and Caicos Islands")).toBe("TC");
    expect(countryCode("Swaziland")).toBe("SZ");
  });

  it("does not take a region or an organisation for a country", () => {
    expect(countryCode("EU")).toBeNull();
    expect(countryCode("Africa")).toBeNull();
  });
});

describe("placeListIncludes", () => {
  it("rules a Nigerian out of a scholarship for Germans and Czechs", () => {
    // German-Czech Fund for the Future, the case that prompted this.
    expect(placeListIncludes(["Germany", "Czech"], "NG")).toBe(false);
    expect(placeListIncludes(["Germany", "Czech"], "CZ")).toBe(true);
  });

  it("lets a Nigerian into the regions and groups that include Nigeria", () => {
    for (const region of [
      "Africa",
      "Sub-Saharan Africa",
      "Commonwealth country",
      "developing Commonwealth countries",
      "developing and emerging countries",
      "IsDB member countries",
      "non-EU countries",
      "countries on the OECD DAC list in Sub Saharan Africa",
      "all nationalities",
    ]) {
      expect(placeListIncludes([region], "NG"), region).toBe(true);
    }
  });

  it("keeps a Nigerian out of regions that do not include Nigeria", () => {
    for (const region of ["European countries", "Latin America", "Central Asia", "Arab states", "post-Soviet states", "OECD countries"]) {
      expect(placeListIncludes([region], "NG"), region).toBe(false);
    }
  });

  it("reads 'from abroad' against the scholarship's own country", () => {
    expect(placeListIncludes(["from abroad"], "NG", "DE")).toBe(true);
    expect(placeListIncludes(["from abroad"], "DE", "DE")).toBe(false);
    expect(placeListIncludes(["from abroad"], "NG", null)).toBeNull();
  });

  it("does not rule anyone out on a term it cannot read", () => {
    expect(placeTerm("women").kind).toBe("unknown");
    expect(placeListIncludes(["women", "Ghana"], "NG")).toBeNull();
    expect(placeListIncludes(["women", "Nigeria"], "NG")).toBe(true);
  });

  it("is unassessed without a nationality", () => {
    expect(placeListIncludes(["Germany"], null)).toBeNull();
  });
});
