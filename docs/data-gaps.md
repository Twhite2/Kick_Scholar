# What's missing: data and sources

What the catalogue still lacks, measured against what the people on the waitlist asked for. Counts are from the database on 18 Dec 2026; local and production match.

For missing facts on records we already hold (intakes, credits, logos and so on), see [ui-remodel-data-gaps.md](ui-remodel-data-gaps.md). This list is about whole countries, degree levels and sources.

## What the waitlist wants, and what we have

539 people are waiting. They want Master's (375), Bachelor's (140) and PhD (24).

| Country | Waiting | Universities | With programmes | Bachelor's | Master's | PhD | Scholarships for this country |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| United Kingdom | 222 | 334 | 128 | 10,183 | **0** | **0** | 38 |
| Germany | 113 | 377 | 195 | 182 | 1,113 | 122 | 148 |
| Australia | 106 | 100 | 65 | **4** | 2,413 | 460 | **0** |
| Netherlands | 71 | 59 | 33 | **0** | 821 | 0 | **0** |
| China | 55 | 1,417 | **0** | 0 | 0 | 0 | **0** |
| Ireland | 43 | 27 | **0** | 0 | 0 | 0 | **0** |
| Finland | 35 | 33 | **0** | 0 | 0 | 0 | **0** |
| Japan | 34 | 749 | **0** | 0 | 0 | 0 | 16 |
| Norway | 32 | 30 | **0** | 0 | 0 | 0 | **0** |
| France | 31 | 275 | 88 | **0** | 4,801 | 0 | **0** |
| Italy | 30 | 138 | **0** | 0 | 0 | 0 | **0** |
| Spain | 27 | 122 | **0** | 0 | 0 | 0 | **0** |
| Sweden | 27 | 42 | **0** | 0 | 0 | 0 | **0** |
| Türkiye | 21 | 201 | **0** | 0 | 0 | 0 | 28 |
| Austria | 20 | 43 | **0** | 0 | 0 | 0 | **0** |
| Denmark | 20 | 20 | **0** | 0 | 0 | 0 | **0** |
| Belgium | 18 | 37 | **0** | 0 | 0 | 0 | **0** |
| Portugal | 10 | 43 | **0** | 0 | 0 | 0 | **0** |
| Poland | 8 | 137 | **0** | 0 | 0 | 0 | **0** |
| Czechia | 3 | 38 | **0** | 0 | 0 | 0 | **0** |

Waiting counts are per preference, so one person can appear under several countries. The UK also has 506 diplomas and certificates. Another 211 Erasmus Mundus scholarships are open across several European countries.

In short:
- **15 of the 20 countries people asked for have no programmes at all.** Together they make up 383 country preferences.
- **The UK, the country most asked for, has no Master's or PhD programmes**, and Master's is the level most asked for.
- **Australia and the Netherlands have almost no Bachelor's**, even though the files we already downloaded include them.

Candidate sources below come from what is publicly known and have not been checked yet. As with every current source, check each one's terms, licence and robots.txt before importing, and prefer the official register over commercial course sites.

---

## Priority 1: the biggest gaps in demand

### 1. UK Master's and PhD programmes

**The gap:** 0 postgraduate programmes. Discover Uni, our only UK programme source, covers undergraduate courses only.

**Why it matters:** the UK is the top country (222 people) and Master's is the top level (375 people).

**How to close it:** there is no single national register of UK postgraduate taught courses, so this is the largest piece of work on this list.
- **Each university's own postgraduate course pages.** These are official and primary. The 128 UK universities that already have programmes are the place to start. Some publish course feeds (XCRI-CAP), which would be easier to read than crawling pages.
- **UCAS Postgraduate.** Check how many universities it covers and whether its terms allow reuse.
- **FindAMasters and Prospects.** Commercial aggregators: use them for discovery only, never as the source of record, and only if their terms allow.

The UK also needs postgraduate deadlines. UCAS covers undergraduate dates only, and most UK Master's admit on a rolling basis.

### 2. Bachelor's for Australia and the Netherlands (quick win)

**The gap:** Australia has 4 Bachelor's and the Netherlands has none. The CRICOS and DUO files we already download include Bachelor's courses, but `lib/ingest/registers/adapters.ts` keeps only Master's and doctoral courses ("bachelor's come later").

**How to close it:** add the Bachelor levels to the adapters (Australia's `AU_LEVEL`; the Netherlands' `HBO-BA` and `WO-BA` levels) and re-run `scripts/import-register.ts`. No new source is needed.

### 3. Programmes for the 15 countries with none

Each country already has universities in the catalogue (from ROR), but no programmes.

| Country | Waiting | Candidate programme sources (official first) |
| --- | ---: | --- |
| China | 55 | Study in China (the government portal run with CSC); the universities' international admissions pages. Avoid agent sites. |
| Ireland | 43 | Education in Ireland course finder; CAO for undergraduate courses; Qualifax, the national learners' database |
| Finland | 35 | Studyinfo.fi (Opintopolku), the national admissions service; check its open APIs |
| Japan | 34 | JASSO "Study in Japan" search for English-taught degree programmes |
| Norway | 32 | Study in Norway (HK-dir) programme search; Samordna opptak for undergraduate courses |
| Italy | 30 | Universitaly (the ministry's portal) course catalogue |
| Spain | 27 | RUCT, the official register of degrees (Registro de Universidades, Centros y Títulos) |
| Sweden | 27 | Universityadmissions.se, the national admissions service |
| Türkiye | 21 | YÖK Atlas, the official programme database from the Council of Higher Education |
| Austria | 20 | Study in Austria (OeAD) programme search; Studienwahl.at (the ministry's site) |
| Denmark | 20 | Study in Denmark (the ministry's site); UddannelsesGuiden |
| Belgium | 18 | Study in Flanders; Study in Belgium (Wallonia-Brussels) |
| Portugal | 10 | DGES, the government's register of higher-education courses |
| Poland | 8 | POL-on / RAD-on, the national register (has open data); NAWA's "Study in Poland" search |
| Czechia | 3 | Study in Czechia (DZS) programme search |

Suggested order, by how many people asked: China, Ireland, Finland, Japan, Norway, Italy, then the rest. For the English-language portals (Finland, Sweden, Denmark, Norway, Austria, Czechia), keep English-taught programmes first, as the DAAD import does.

### 4. Bachelor's for Germany and France

**The gap:** Germany has 182 Bachelor's, all English-taught programmes from DAAD; France has none.

**How to close it:**
- **Germany:** Hochschulkompass (HRK), the national register of every German programme. Check its terms.
- **France:** Parcoursup's published list of undergraduate courses (French open data, if it is under the same Licence Ouverte as Mon Master).

### 5. "Why you match" is empty for 93% of programmes

**The gap:** only DAAD programmes have entry requirements (85% of DAAD's 1,417). None of the 19,189 programmes from Discover Uni, Mon Master, CRICOS or DUO have any: no language score, minimum grade or prior degree. Students see a match score, but none of the requirement-by-requirement checks that are the product's main promise.

**How to close it:** the registers don't carry entry requirements. They have to come from each programme's own page: crawl `programUrl`, then run the existing requirement extraction. Start with the programmes that match the most waitlisted students.

---

## Priority 2: data inside the records we have

### 6. Tuition is unknown for 80% of programmes

**The gap:** 16,501 of 20,606 programmes have tuition `UNKNOWN`, including all of Discover Uni, Mon Master and DUO.

**How to close it:**
- **France:** public tuition is set nationally by decree, with different rates for non-EU students. Apply it as a national rule with a citation, like `scripts/apply-national-deadlines.ts` does for deadlines.
- **Netherlands:** non-EU students pay each institution's own fee, so this needs the universities' fee pages.
- **UK:** check whether Discover Uni has international fees; if not, use the universities' fee pages.

### 7. Deadlines are missing for France, the Netherlands and Australia

**The gap:** 0% of Mon Master, DUO and CRICOS programmes have a deadline.

**How to close it:**
- **France:** Mon Master runs one national calendar. Apply it as a national rule, like UCAS.
- **Netherlands:** Studielink and each institution's dates.
- **Australia:** each university's dates.

### 8. Teaching language

**The gap:** Mon Master does not say what language a course is taught in, and most French Master's are taught in French. The same check is needed for DUO.

**Why it matters:** an English-speaking applicant can be shown courses they can't follow.

**How to close it:** Campus France's catalogue of English-taught programmes for France; the programme pages elsewhere.

---

## Priority 3: scholarships

### 9. No scholarships for 16 of the 20 countries

**The gap:**
- **Three sources are registered but paused, with no data:** Australia Awards, the Chinese Government Scholarship (CSC) and the Swedish Institute. CSC matters for the 55 people who want China.
- **No country-level scholarships at all** for the Netherlands, Ireland, Finland, Norway, France, Italy, Spain, Austria, Denmark, Belgium, Portugal, Poland or Czechia.

Candidate official sources:

| Country | Candidates |
| --- | --- |
| China | CSC (registered, paused); the universities' own scholarships |
| Australia | Australia Awards (registered, paused); Destination Australia; Research Training Program (PhD) |
| Sweden | Swedish Institute (registered, paused) |
| Netherlands | Nuffic's Study in NL scholarship listings (Holland Scholarship, Orange Tulip) |
| France | Campus France's scholarship directory (Campus Bourses); Eiffel Excellence |
| Ireland | Government of Ireland International Education Scholarships |
| Italy | Study in Italy / MAECI government scholarships; regional need-based grants (DSU) |
| Austria | Grants.at, the OeAD scholarship database |
| Belgium | VLIR-UOS (Flanders); ARES (Wallonia-Brussels) |
| Finland | Finland Scholarship (through the universities); EDUFI |
| Poland | NAWA programmes |
| Czechia | Czech Government Scholarships (MŠMT) |
| UK | GREAT Scholarships (British Council); the universities' own awards |

Many awards are open to some nationalities and not others. Store those rules as NATIONALITY criteria, so matching only shows each student the awards they can hold.

### 10. Most scholarships can't be checked against a student's nationality

**The gap:** matching can only rule an award out if its rules were captured. The share of awards with a nationality rule:

| Source | Awards | With any eligibility rule | With a nationality rule | With an amount | With a deadline |
| --- | ---: | ---: | ---: | ---: | ---: |
| Erasmus Mundus | 211 | 0% | 0% | 0% | 0% |
| DAAD | 148 | 99% | 53% | 18% | 32% |
| Türkiye Burslari | 28 | 61% | 14% | 0% | 0% |
| Commonwealth | 25 | 76% | 36% | 0% | 0% |
| MEXT | 16 | 69% | 0% | 31% | 0% |
| Chevening | 13 | 77% | 46% | 0% | 0% |

Award counts include page-level records that the 12 Nov cleanup unlisted; they are not shown to students.

**How to close it:** re-extract eligibility, starting with Commonwealth, Chevening and Türkiye. Their eligibility rules are published as lists of eligible countries.

### 11. Erasmus Mundus is stored as scholarships only

**The gap:** the 211 Erasmus Mundus records are joint Master's programmes, each of which offers scholarships. They have no eligibility rules, amounts or deadlines, and they are not in the programme catalogue.

**How to close it:**
- **Amounts:** the European Commission publishes standard scholarship rates; apply them with a citation.
- **Deadlines:** read them from each programme's site.
- **Programme catalogue:** add each joint Master's as a programme, so it appears in programme search and matching.

### 12. Links that only go to DAAD

**The gap:** 66 of 148 DAAD scholarships have no official link of their own, so "Apply" opens daad.de. DAAD doesn't load from Nigeria without a VPN.

**How to close it:** find each award's own page (the provider's or the university's), and keep the DAAD page as a secondary link.

### 13. University-level scholarships

**The gap:** no scholarships offered by the universities themselves. In the UK and Australia these are the most common kind of funding for international students.

**How to close it:** when crawling a university's programme pages (items 1 and 5), also read its scholarships page.

---

## Priority 4: matching, profiles and product

- **Field matching is too broad.** For a Computer Science graduate who wants Data Science or AI, the top match is Environmental Science (Hohenheim) at "Field fit 100%", because both count as broadly STEM. Matching should compare subjects (for example ISCED-F detailed fields or keywords), not only the broad group.
- **University profiles are thin.** Of 4,222 universities, 0% have a description, 19% a logo and 23% a photo.
- **Visas and proof of funds are missing.** For applicants from Nigeria and similar countries, the visa route and the funds they must show (for example Germany's blocked account) often decide the choice of country. One cited fact sheet per country would cover it.
- **Living costs per country.** Matching compares the student's budget with tuition only, so living-cost scholarships are never suggested (already listed in the UI doc).
- **"Why you match" overflows on phones.** The requirements table runs off the right edge, so the "You have" column is hidden.
- **Nobody has been invited yet.** 539 people are waiting and none have an invite. The UK Master's gap (item 1) is the main reason to hold back the people who want UK Master's; people who want Germany, Australia or France could already be invited.

## Done since the UI data-gaps doc

- **Nationality spellings** (listed there as open) are fixed. Nationality rules are now read as ISO country codes, regions and country groups (`lib/matching/places.ts`). Scholarships whose stated rules rule a student out are hidden from their list (engine 2026.12.1).
- **DAAD programme links** now go to the university's own course page, and 152 programmes that had been filed under the wrong university were moved.
