import { resolveCountryName } from "../constants/countryNames";
import { ISO_COUNTRY_CODES } from "../ui/iso-countries";

/**
 * Reads the places scholarship rules name ("Nigeria", "Nigerian", "the Czech
 * Republic", "Sub-Saharan Africa", "developing Commonwealth countries",
 * "non-EU countries", "all nationalities") as sets of ISO 3166-1 alpha-2
 * codes, so a rule can be checked against a student's nationality.
 *
 * The rules were extracted with each place written as the source wrote it,
 * and the matcher compared those words to the profile's country name. That
 * failed both ways: "Africa", "all countries" and "Commonwealth country"
 * ruled Nigerians out, and "Czech" or "Germans" never matched anyone.
 *
 * A term this cannot read ("women", "the following countries") resolves to
 * `unknown`: the rule is then not assessed, never treated as a fail.
 */

export type PlaceTerm =
  | { kind: "any" }
  /** Anyone not from the host country ("students from abroad"). */
  | { kind: "foreign" }
  | { kind: "countries"; codes: ReadonlySet<string> }
  | { kind: "unknown" };

const set = (codes: string) => new Set(codes.split(/\s+/).filter(Boolean));

// --- Regions and groups ----------------------------------------------------
// Memberships as published: UN M49 regions, the EU, the Commonwealth, the
// OECD, the Islamic Development Bank, and the OECD DAC List of ODA Recipients
// (2024-2025), which is what "developing countries" means in award rules.

const AFRICA = set(`DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA
  MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW EH RE YT SH`);
const NORTH_AFRICA = set("DZ EG LY MA TN SD EH");
/** World Bank usage: Africa less the Maghreb, Egypt and Libya (Sudan stays in). */
const SUB_SAHARAN = new Set([...AFRICA].filter((c) => !["DZ", "EG", "LY", "MA", "TN", "EH"].includes(c)));
const EUROPE = set(`AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR HU IS IE IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO
  RU SM RS SK SI ES SE CH UA GB VA GI FO AX GG JE IM`);
const EU = set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE");
const CENTRAL_EASTERN_EUROPE = set("AL BA BG BY CZ EE HR HU LT LV MD ME MK PL RO RS SI SK UA XK");
const WESTERN_EUROPE = set("AT BE FR DE LI LU MC NL CH GB IE");
const POST_SOVIET = set("AM AZ BY EE GE KZ KG LT LV MD RU TJ TM UA UZ");
const CENTRAL_ASIA = set("KZ KG TJ TM UZ");
const CAUCASUS = set("AM AZ GE");
const ASIA = set(`AF AM AZ BH BD BT BN KH CN CY GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA
  SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE`);
const MIDDLE_EAST = set("BH CY EG IR IQ IL JO KW LB OM PS QA SA SY TR AE YE");
const ARAB_STATES = set("DZ BH KM DJ EG IQ JO KW LB LY MR MA OM PS QA SA SO SD SY TN AE YE");
const LATIN_AMERICA = set(`AR BO BR CL CO CR CU DO EC SV GT HN MX NI PA PY PE PR UY VE AG BS BB BZ DM GD GY HT JM KN LC VC SR
  TT AI MS TC VG KY AW CW`);
const NORTH_AMERICA = set("US CA MX");
const OECD = set("AU AT BE CA CL CO CR CZ DK EE FI FR DE GR HU IS IE IL IT JP KR LV LT LU MX NL NZ NO PL PT SK SI ES SE CH TR GB US");
const COMMONWEALTH = set(`AG AU BS BD BB BZ BW BN CM CA CY DM SZ FJ GA GM GH GD GY IN JM KE KI LS MW MY MV MT MU MZ NA NR NZ NG
  PK PG RW KN LC VC WS SC SL SG SB ZA LK TG TO TT TV UG GB TZ VU ZM`);
const ISDB = set(`AF AL DZ AZ BH BD BJ BN BF CM TD KM CI DJ EG GA GM GN GW GY ID IR IQ JO KZ KW KG LB LY MY MV ML MR MA MZ NE
  NG OM PK PS QA SA SN SL SO SD SR SY TJ TG TN TR TM UG AE UZ YE`);
const DAC = set(`AF AL DZ AO AR AM AZ BD BY BZ BJ BT BO BA BW BR BF BI CV KH CM CF TD CN CO KM CG CD CR CI CU DJ DM DO EC EG
  SV GQ ER SZ ET FJ GA GM GE GH GD GT GN GW GY HT HN IN ID IR IQ JM JO KZ KE KI XK KG LA LB LS LR LY MG MW MY MV ML MH MR MU
  MX FM MD MN ME MS MA MZ MM NA NR NP NI NE NG NU MK PK PW PS PA PG PY PE PH RW SH LC VC WS ST SN RS SL SB SO ZA SS LK SD SR
  SY TJ TZ TH TL TG TK TO TN TR TM TV UG UA UZ VU VE VN WF YE ZM ZW`);
const GLOBAL_SOUTH = new Set([...DAC, ...AFRICA, ...LATIN_AMERICA]);

const intersect = (a: ReadonlySet<string>, b: ReadonlySet<string>) => new Set([...a].filter((c) => b.has(c)));
const except = (a: ReadonlySet<string>, b: ReadonlySet<string>) => new Set([...a].filter((c) => !b.has(c)));
const ALL = new Set(ISO_COUNTRY_CODES);

/** Checked in order, so the specific phrasing wins ("non-European developing" before "non-European"). */
const REGION_RULES: Array<[RegExp, ReadonlySet<string> | "any" | "foreign"]> = [
  [/^(any|all|everyone|any nation|any nationality|all nationalities|all countries|any country|worldwide|international|international students|citizens of all countries|applicants from all countries)$/, "any"],
  [/^(abroad|from abroad|foreign|foreigners|foreign nationals|foreign students|non-?german)$/, "foreign"],
  [/non-?european developing|non-?european .*transition/, except(DAC, EUROPE)],
  [/^non-?eu\b|non-?european union/, except(ALL, EU)],
  [/^non-?european/, except(ALL, EUROPE)],
  [/developing commonwealth|commonwealth .*developing/, intersect(COMMONWEALTH, DAC)],
  [/(oecd )?dac.*sub.?saharan|sub.?saharan.*dac/, intersect(SUB_SAHARAN, DAC)],
  [/sub.?saharan/, SUB_SAHARAN],
  [/north africa/, NORTH_AFRICA],
  [/^africa(n)?( countries| states| nations)?$/, AFRICA],
  [/global south/, GLOBAL_SOUTH],
  [/developing|emerging|newly industriali[sz]ed|transition countr|oda recipient|dac list/, DAC],
  [/commonwealth/, COMMONWEALTH],
  [/^[il]sdb|islamic development bank/, ISDB],
  [/post-?soviet|soviet union/, POST_SOVIET],
  [/central asia/, CENTRAL_ASIA],
  [/caucasus/, CAUCASUS],
  [/(central|eastern|south-?east(ern)?).*europe/, CENTRAL_EASTERN_EUROPE],
  [/western europe/, WESTERN_EUROPE],
  [/european union|^eu( member states| countries| citizens)?$|citizens of the eu/, EU],
  [/^europe(an)?( countries| states)?$/, EUROPE],
  [/middle east/, MIDDLE_EAST],
  [/arab/, ARAB_STATES],
  [/latin america|south america|caribbean/, LATIN_AMERICA],
  [/north americ/, NORTH_AMERICA],
  [/^asia(n)?( countries)?$/, ASIA],
  [/^oecd( member)?( countries| states)?$/, OECD],
];

// --- Countries -------------------------------------------------------------

/** Nationalities as rules write them, where they differ from the country name. */
const DEMONYMS: Record<string, string> = {
  nigerian: "NG", ghanaian: "GH", kenyan: "KE", ugandan: "UG", tanzanian: "TZ", rwandan: "RW", ethiopian: "ET",
  cameroonian: "CM", "south african": "ZA", zambian: "ZM", zimbabwean: "ZW", malawian: "MW", egyptian: "EG",
  moroccan: "MA", tunisian: "TN", algerian: "DZ", senegalese: "SN", sudanese: "SD",
  german: "DE", germans: "DE", czech: "CZ", czechs: "CZ", polish: "PL", french: "FR", italian: "IT", spanish: "ES",
  dutch: "NL", irish: "IE", british: "GB", english: "GB", scottish: "GB", welsh: "GB", austrian: "AT", swiss: "CH",
  turkish: "TR", greek: "GR", ukrainian: "UA", russian: "RU", romanian: "RO", hungarian: "HU",
  chinese: "CN", japanese: "JP", korean: "KR", indian: "IN", pakistani: "PK", bangladeshi: "BD", indonesian: "ID",
  vietnamese: "VN", filipino: "PH", thai: "TH", malaysian: "MY", jordanian: "JO", palestinian: "PS", israeli: "IL",
  iranian: "IR", iraqi: "IQ", syrian: "SY", lebanese: "LB", afghan: "AF",
  american: "US", canadian: "CA", mexican: "MX", colombian: "CO", brazilian: "BR", argentinian: "AR", argentine: "AR",
  chilean: "CL", peruvian: "PE", paraguayan: "PY", australian: "AU", "new zealander": "NZ",
};

/** Short or older names sources use that Intl's en-GB names do not. */
const ALIASES: Record<string, string> = {
  czech: "CZ", "czech republic": "CZ", swaziland: "SZ", turkey: "TR", "türkiye": "TR", turkiye: "TR",
  "the gambia": "GM", gambia: "GM", "republic of tunisia": "TN", "people's republic of china": "CN", "pr china": "CN",
  palestine: "PS", "palestinian territories": "PS", "state of palestine": "PS", "state of israel": "IL",
  "holy see": "VA", vatican: "VA", "brunei darussalam": "BN", brunei: "BN", laos: "LA", syria: "SY", moldova: "MD",
  "republic of moldova": "MD", russia: "RU", "russian federation": "RU", "south korea": "KR", "north korea": "KP",
  vietnam: "VN", "viet nam": "VN", "ivory coast": "CI", "cote d'ivoire": "CI", "côte d'ivoire": "CI", "cape verde": "CV",
  "dr congo": "CD", "democratic republic of the congo": "CD", "republic of the congo": "CG", "east timor": "TL",
  burma: "MM", macedonia: "MK", kosovo: "XK", taiwan: "TW", "hong kong": "HK", macao: "MO", macau: "MO",
  "st kitts and nevis": "KN", "saint kitts and nevis": "KN", "st lucia": "LC", "saint lucia": "LC",
  "st vincent and the grenadines": "VC", "saint vincent and the grenadines": "VC", "st helena": "SH", "saint helena": "SH",
  "united states": "US", us: "US", usa: "US", "united kingdom": "GB", uk: "GB", "great britain": "GB",
  "bosnia and herzegovina": "BA", "trinidad and tobago": "TT", "antigua and barbuda": "AG",
};

/** Two-letter codes sources use that are not countries. */
const NOT_COUNTRIES = new Set(["EU", "UN", "EA"]);

let byName: Map<string, string> | null = null;
function countryNames(): Map<string, string> {
  if (byName) return byName;
  byName = new Map();
  try {
    const intl = new Intl.DisplayNames(["en-GB"], { type: "region", fallback: "none" });
    for (const code of ISO_COUNTRY_CODES) {
      const name = intl.of(code);
      if (name) byName.set(fold(name), code);
    }
  } catch {
    // Intl without region names: aliases and the corpus resolver still apply.
  }
  return byName;
}

function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’`]/g, "'")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9' -]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** ISO code for one country, written as a name, an alias or a nationality; null otherwise. */
export function countryCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^[A-Z]{2}$/.test(trimmed)) return NOT_COUNTRIES.has(trimmed) ? null : trimmed;
  let text = fold(trimmed)
    .replace(/^(the|citizens of|nationals of|applicants from|students from|from)\s+/, "")
    .replace(/^the\s+/, "")
    .replace(/\s+(nationals|citizens|students|applicants|nationality)$/, "");
  if (!text) return null;
  const hit = ALIASES[text] ?? DEMONYMS[text] ?? countryNames().get(text);
  if (hit) return hit;
  text = text.replace(/^(republic of|state of|kingdom of)\s+/, "");
  return ALIASES[text] ?? countryNames().get(text) ?? resolveCountryName(trimmed);
}

/** One term of a rule's list, as countries. */
export function placeTerm(raw: string): PlaceTerm {
  const text = fold(raw).replace(/^the\s+/, "");
  if (!text) return { kind: "unknown" };
  const code = countryCode(raw);
  if (code) return { kind: "countries", codes: new Set([code]) };
  for (const [pattern, value] of REGION_RULES) {
    if (!pattern.test(text)) continue;
    if (value === "any") return { kind: "any" };
    if (value === "foreign") return { kind: "foreign" };
    return { kind: "countries", codes: value };
  }
  return { kind: "unknown" };
}

/**
 * Whether a country is among the places a rule lists. True when any term
 * includes it; null when none does but a term could not be read (the rule
 * may still include it); false only when every term was read and none
 * includes it. `host` is the scholarship's own country, for "from abroad".
 */
export function placeListIncludes(valueList: string[], country: string | null, host: string | null = null): boolean | null {
  if (!country || valueList.length === 0) return null;
  let unreadable = false;
  for (const raw of valueList) {
    const term = placeTerm(raw);
    switch (term.kind) {
      case "any":
        return true;
      case "foreign":
        if (!host) unreadable = true;
        else if (country !== host) return true;
        break;
      case "countries":
        if (term.codes.has(country)) return true;
        break;
      case "unknown":
        unreadable = true;
    }
  }
  return unreadable ? null : false;
}
