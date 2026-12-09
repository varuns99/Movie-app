// Which streaming services are most used in each country, most popular first.
// This is our own judgement from public market-share reports, not data from the
// service, and it is meant to be edited. A service is matched by its id or its
// name with capitals, spaces and symbols ignored ("Prime Video" matches
// "primevideo" and "prime"). Countries not listed, and services not listed, use
// the world list below; services not listed anywhere go last, A to Z.
// The wall of posters shows the first service of this list that has the title,
// and "+2" for the others.
export const normalise = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

const WORLD = [
  "netflix", "prime", "disney", "hbo", "apple", "paramount", "skyshowtime", "hulu", "peacock",
  "crunchyroll", "plutotv", "tubi", "plex", "kanopy", "mubi",
];

const EUROPE_NORTH = ["netflix", "hbo", "disney", "prime", "viaplay", "skyshowtime", "apple", "paramount"];
const LATIN_AMERICA = ["netflix", "prime", "disney", "hbo", "vix", "paramount", "apple", "mercadoplay", "globoplay"];
const GULF = ["netflix", "shahid", "prime", "disney", "osn", "starzplay", "apple", "hbo"];
const SOUTH_EAST_ASIA = ["netflix", "disney", "prime", "hbo", "viu", "iqiyi", "vidio", "apple", "hotstar"];

const BY_COUNTRY: Record<string, string[]> = {
  us: ["netflix", "prime", "disney", "hbo", "hulu", "apple", "paramount", "peacock", "roku", "plutotv", "tubi"],
  ca: ["netflix", "prime", "disney", "crave", "apple", "paramount", "cbcgem", "tubi", "plutotv"],
  gb: ["netflix", "prime", "disney", "now", "apple", "paramount", "itvx", "bbciplayer", "channel4", "britbox"],
  ie: ["netflix", "prime", "disney", "now", "apple", "paramount", "rteplayer", "itvx"],
  au: ["netflix", "prime", "disney", "stan", "binge", "paramount", "apple", "hbo", "abciview", "sbsondemand", "ninenow", "sevenplus", "ten"],
  nz: ["netflix", "disney", "prime", "neon", "apple", "paramount", "tvnz"],
  in: ["hotstar", "jiohotstar", "netflix", "prime", "sonyliv", "zee5", "aha", "sunnxt", "apple", "mxplayer"],
  de: ["netflix", "prime", "disney", "rtl", "joyn", "apple", "paramount", "wow", "sky", "hbo"],
  at: ["netflix", "prime", "disney", "rtl", "joyn", "apple", "paramount", "canalplus", "hbo"],
  ch: ["netflix", "disney", "prime", "apple", "paramount", "hbo", "blue"],
  fr: ["netflix", "prime", "disney", "canalplus", "apple", "paramount", "francetv", "tf1", "arte", "hbo"],
  be: ["netflix", "prime", "disney", "hbo", "apple", "vrtmax", "videoland", "rtl", "canalplus"],
  nl: ["netflix", "prime", "disney", "videoland", "hbo", "apple", "skyshowtime", "npo", "paramount"],
  es: ["netflix", "prime", "movistarplus", "disney", "hbo", "apple", "skyshowtime", "filmin", "rtve", "paramount"],
  pt: ["netflix", "prime", "disney", "hbo", "skyshowtime", "apple", "rtp", "paramount"],
  it: ["netflix", "prime", "disney", "now", "apple", "paramount", "raiplay", "mediasetinfinity", "hbo", "discovery"],
  pl: ["netflix", "hbo", "disney", "canalplus", "prime", "skyshowtime", "player", "apple", "polsatbox"],
  se: ["netflix", "hbo", "disney", "viaplay", "prime", "skyshowtime", "svtplay", "tv4play", "apple"],
  no: ["netflix", "hbo", "disney", "viaplay", "prime", "skyshowtime", "nrktv", "tv2play", "apple"],
  dk: ["netflix", "hbo", "disney", "viaplay", "prime", "skyshowtime", "apple", "tv2play", "dr"],
  fi: ["netflix", "hbo", "disney", "viaplay", "prime", "skyshowtime", "yle", "apple", "ruutu"],
  is: EUROPE_NORTH,
  ee: EUROPE_NORTH,
  lt: EUROPE_NORTH,
  lv: EUROPE_NORTH,
  cz: ["netflix", "hbo", "disney", "primaplus", "prime", "skyshowtime", "oneplay", "apple", "canalplus"],
  sk: ["netflix", "hbo", "disney", "prime", "skyshowtime", "apple"],
  hu: ["netflix", "hbo", "disney", "prime", "skyshowtime", "apple", "rtl"],
  ro: ["netflix", "hbo", "disney", "prime", "skyshowtime", "apple", "voyo"],
  bg: ["netflix", "hbo", "disney", "prime", "skyshowtime", "apple"],
  gr: ["netflix", "disney", "prime", "hbo", "skyshowtime", "apple", "cosmote"],
  tr: ["netflix", "prime", "disney", "hbo", "exxen", "tabii", "bluetv", "gain", "apple"],
  br: ["netflix", "prime", "disney", "hbo", "globoplay", "paramount", "apple", "mercadoplay"],
  mx: LATIN_AMERICA,
  ar: LATIN_AMERICA,
  cl: LATIN_AMERICA,
  co: LATIN_AMERICA,
  pe: LATIN_AMERICA,
  ec: LATIN_AMERICA,
  pa: LATIN_AMERICA,
  jp: ["netflix", "prime", "unext", "disney", "abema", "dazn", "apple", "hulu", "tver", "dtv"],
  kr: ["netflix", "tving", "coupangplay", "wavve", "disney", "prime", "apple", "watcha"],
  hk: ["netflix", "disney", "prime", "viu", "hbo", "apple", "iqiyi"],
  sg: SOUTH_EAST_ASIA,
  my: SOUTH_EAST_ASIA,
  ph: SOUTH_EAST_ASIA,
  id: ["netflix", "disney", "vidio", "prime", "viu", "hbo", "apple", "iqiyi", "hotstar"],
  th: ["netflix", "disney", "viu", "prime", "hbo", "iqiyi", "apple", "wetv"],
  vn: ["netflix", "fptplay", "vieon", "disney", "prime", "hbo", "apple", "iqiyi"],
  ae: GULF,
  sa: GULF,
  qa: GULF,
  eg: GULF,
  ma: GULF,
  il: ["netflix", "disney", "prime", "hbo", "apple", "yes", "hot", "paramount"],
  za: ["netflix", "showmax", "prime", "disney", "apple", "hbo", "paramount"],
};

export const rankOf = (country: string, option: { id: string; name: string }) => {
  const list = [...(BY_COUNTRY[country] ?? []), ...WORLD];
  const keys = [normalise(option.id), normalise(option.name)];
  const found = list.findIndex((token) => keys.includes(normalise(token)));
  return found < 0 ? list.length : found;
};
