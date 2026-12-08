import { describe, it, expect } from "vitest";
import { compatibleNames, sameSite, siteDomain } from "../institutionNames";

describe("compatibleNames", () => {
  it("matches the same institution under English and German names", () => {
    expect(compatibleNames("Technische Universität Dresden", "Dresden University of Technology")).toBe(true);
    expect(compatibleNames("University of Applied Sciences Kaiserslautern", "Kaiserslautern University of Applied Sciences")).toBe(true);
    expect(compatibleNames("Munich University of Applied Sciences", "Hochschule München University of Applied Sciences")).toBe(true);
  });

  it("keeps apart names that differ only in the place (the merges this fixes)", () => {
    expect(compatibleNames("Hamburg University of Technology", "Dresden University of Technology")).toBe(false);
    expect(compatibleNames("Hof University of Applied Sciences", "Neu-Ulm University of Applied Sciences")).toBe(false);
    expect(compatibleNames("HTW Berlin - University of Applied Sciences", "htw saar - University of Applied Sciences")).toBe(false);
    expect(compatibleNames("Max Planck Institute for Biogeochemistry", "Max Planck Institute of Biochemistry")).toBe(false);
  });

  it("keeps a university apart from the applied-sciences or education university in its city", () => {
    expect(compatibleNames("Universität Ulm", "Ulm University of Applied Sciences")).toBe(false);
    expect(compatibleNames("University of Freiburg", "University of Education Freiburg")).toBe(false);
  });
});

describe("sameSite", () => {
  it("compares registrable domains", () => {
    expect(sameSite("https://tu-dresden.de/", "https://www.tu-dresden.de/en")).toBe(true);
    expect(sameSite("https://www.hs-fresenius.com/", "https://www.hs-fresenius.de/")).toBe(true);
    expect(sameSite("https://tu.berlin/", "https://www.tu-darmstadt.de/")).toBe(false);
  });

  it("does not treat a shared academic suffix as one site", () => {
    expect(siteDomain("https://www.ox.ac.uk/admissions")).toBe("ox.ac.uk");
    expect(sameSite("https://www.ox.ac.uk/", "https://www.cam.ac.uk/")).toBe(false);
    // Short labels are too common to match across endings.
    expect(sameSite("https://hm.edu/", "https://hm.de/")).toBe(false);
  });

  it("tells institutes apart under a research society's shared domain", () => {
    expect(sameSite("https://www.bgc-jena.mpg.de/", "https://imprs-ml.mpg.de/")).toBe(false);
    expect(sameSite("https://www.bgc-jena.mpg.de/", "https://bgc-jena.mpg.de/en")).toBe(true);
  });
});
