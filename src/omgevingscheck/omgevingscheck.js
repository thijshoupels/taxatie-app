/*
 * omgevingscheck.js — HV&RE Taxatie App
 *
 * Aangeleverd als losse module (december 2026) en ongewijzigd overgenomen, op één punt na:
 * links naar externe bronnen worden gefilterd op https (veiligeUrl). De koppeling met het
 * dossier (voorstellen voor de velden, rapport) staat in domein/omgevingVoorstellen.js en
 * omgevingscheck/OmgevingscheckPaneel.jsx.
 *
 * Haalt per kadastraal perceel open data van de Vlaamse overheid op die
 * inhoudelijk iets zegt over de waarde, of over wat een koper verplicht
 * moet weten. Elke check levert een status, een korte samenvatting,
 * details, links naar de officiële bron en een zin voor het rapport.
 *
 * - Geen dependencies; draait rechtstreeks in de browser.
 * - Alle bronnen zijn getest op cross-origin toegang (december 2026).
 * - Elke check faalt los van de andere: valt een bron weg, dan krijgt die
 *   check de status "onbekend" met een link naar de officiële bron.
 *
 * Gebruik:
 *   import { runOmgevingscheck } from "./omgevingscheck.js";
 *   const res = await runOmgevingscheck({ capakey: "46026B0581/00C000" });
 *   // of: runOmgevingscheck({ adres: "Oude Heirbaan 27, 9140 Temse" })
 */

export const OMGEVINGSCHECK_VERSIE = "1.0.0";

export const STATUS = Object.freeze({
  OK: "ok",
  INFO: "info",
  AANDACHT: "aandacht",
  ONBEKEND: "onbekend",
});

const GEO = "https://geo.api.vlaanderen.be/";
const MERC = "https://www.mercator.vlaanderen.be/raadpleegdienstenmercatorpubliek/";
const OVAM = "https://www.dov.vlaanderen.be/geoserver/ovam/";
const WATERTOETS = "https://waterinfo.vlaanderen.be/api/watertoets/v1/Percelen/";

/* ------------------------------------------------------------------ */
/* Netwerk                                                             */
/* ------------------------------------------------------------------ */

async function haal(url, opts = {}) {
  const { signal, timeout = 20000 } = opts;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  const stop = () => ctl.abort();
  if (signal) {
    if (signal.aborted) ctl.abort();
    else signal.addEventListener("abort", stop, { once: true });
  }
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } catch (e) {
    if (e && e.name === "AbortError") {
      throw new Error(signal && signal.aborted ? "Afgebroken" : "Time-out");
    }
    throw e;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", stop);
  }
}

async function haalJSON(url, opts) {
  const text = await haal(url, opts);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Onverwacht antwoord van de bron");
  }
}

/** WFS GetFeature als GeoJSON. bb = [minLon, minLat, maxLon, maxLat]. */
async function wfs(dienst, laag, bb, opts, aantal = 100) {
  const [minLon, minLat, maxLon, maxLat] = bb;
  const url =
    `${dienst}wfs?service=WFS&version=2.0.0&request=GetFeature` +
    `&typeNames=${laag}&outputFormat=application/json&srsName=EPSG:4326` +
    `&count=${aantal}&bbox=${minLat},${minLon},${maxLat},${maxLon},urn:ogc:def:crs:EPSG::4326`;
  const json = await haalJSON(url, opts);
  return (json.features || []).filter((f) => f && f.geometry);
}

/* ------------------------------------------------------------------ */
/* Geometrie (lon/lat, WGS84)                                          */
/* ------------------------------------------------------------------ */

const RAD = Math.PI / 180;

function polygonen(geom) {
  if (!geom) return [];
  if (geom.type === "Polygon") return [geom.coordinates];
  if (geom.type === "MultiPolygon") return geom.coordinates;
  return [];
}

function lijnen(geom) {
  if (!geom) return [];
  switch (geom.type) {
    case "LineString":
      return [geom.coordinates];
    case "MultiLineString":
      return geom.coordinates;
    case "Polygon":
      return geom.coordinates;
    case "MultiPolygon":
      return geom.coordinates.flat();
    case "Point":
      return [[geom.coordinates]];
    case "MultiPoint":
      return geom.coordinates.map((c) => [c]);
    default:
      return [];
  }
}

function inRing(pt, ring) {
  const x = pt[0];
  const y = pt[1];
  let binnen = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) binnen = !binnen;
  }
  return binnen;
}

function inPolygonen(pt, polys) {
  return polys.some((poly) => inRing(pt, poly[0]) && !poly.slice(1).some((gat) => inRing(pt, gat)));
}

function kaderVan(polys) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const poly of polys)
    for (const ring of poly)
      for (const [x, y] of ring) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
  return [minX, minY, maxX, maxY];
}

/** Kader vergroten met een marge in meter. */
function vergroot(bb, meter) {
  const midLat = (bb[1] + bb[3]) / 2;
  const dLat = meter / 110574;
  const dLon = meter / (111320 * Math.cos(midLat * RAD));
  return [bb[0] - dLon, bb[1] - dLat, bb[2] + dLon, bb[3] + dLat];
}

/** Lokale projectie naar meter (voldoende nauwkeurig op perceelschaal). */
function projector(lat0) {
  const kx = 111320 * Math.cos(lat0 * RAD);
  const ky = 110574;
  return (c) => [c[0] * kx, c[1] * ky];
}

function ringOppervlakte(ring, pr) {
  let som = 0;
  const r = ring.map(pr);
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) som += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
  return Math.abs(som / 2);
}

function oppervlakteM2(polys, pr) {
  return polys.reduce(
    (tot, poly) => tot + ringOppervlakte(poly[0], pr) - poly.slice(1).reduce((s, gat) => s + ringOppervlakte(gat, pr), 0),
    0
  );
}

/** Rasterpunten binnen het perceel; basis voor oppervlakteaandelen. */
function steekproef(polys, n = 18) {
  const bb = kaderVan(polys);
  const pts = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const p = [bb[0] + ((bb[2] - bb[0]) * (i + 0.5)) / n, bb[1] + ((bb[3] - bb[1]) * (j + 0.5)) / n];
      if (inPolygonen(p, polys)) pts.push(p);
    }
  return pts;
}

function puntSegAfstand(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L = dx * dx + dy * dy;
  let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function kruisen(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}

function segSegAfstand(a, b, c, d) {
  if (kruisen(a, b, c, d)) return 0;
  return Math.min(puntSegAfstand(a, c, d), puntSegAfstand(b, c, d), puntSegAfstand(c, a, b), puntSegAfstand(d, a, b));
}

/** Afstand in meter tussen een geometrie en het perceel (0 bij overlap). */
function afstandTotPerceel(geom, P) {
  const lns = lijnen(geom);
  const fpolys = polygonen(geom);
  if (fpolys.length && P.steekproef.some((s) => inPolygonen(s, fpolys))) return 0;
  for (const ln of lns) for (const pt of ln) if (inPolygonen(pt, P.polys)) return 0;
  let best = Infinity;
  for (const ln of lns) {
    const pl = ln.map(P.proj);
    if (pl.length === 1) {
      for (const [a, b] of P.randen) best = Math.min(best, puntSegAfstand(pl[0], a, b));
      continue;
    }
    for (let i = 1; i < pl.length; i++)
      for (const [a, b] of P.randen) best = Math.min(best, segSegAfstand(pl[i - 1], pl[i], a, b));
  }
  return best;
}

/** Aandeel (0..1) van het perceel dat binnen een vlakgeometrie valt. */
function aandeelVanPerceel(geom, P) {
  const fpolys = polygonen(geom);
  if (!fpolys.length) return 0;
  return P.steekproef.filter((s) => inPolygonen(s, fpolys)).length / P.steekproef.length;
}

/** Ligt een (klein) object op het perceel? Ook voor gebouwen en punten. */
function ligtOpPerceel(geom, P) {
  if (aandeelVanPerceel(geom, P) > 0) return true;
  const fpolys = polygonen(geom);
  if (fpolys.length) {
    const ring = fpolys[0][0];
    const zw = [ring.reduce((s, c) => s + c[0], 0) / ring.length, ring.reduce((s, c) => s + c[1], 0) / ring.length];
    return inPolygonen(zw, P.polys);
  }
  if (geom.type === "Point") return inPolygonen(geom.coordinates, P.polys);
  return false;
}

/* ------------------------------------------------------------------ */
/* Perceel zoeken                                                      */
/* ------------------------------------------------------------------ */

/** "46026B0581/00C000", "46026B0581-00C000" of met spaties -> standaardvorm, anders null. */
export function normCapakey(invoer) {
  const s = String(invoer || "")
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/-/g, "/");
  const m = s.match(/^(\d{5}[A-Z]\d{4})\/?(\d{2}[A-Z_]\d{3})$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

function leesGeo(v) {
  if (!v) return null;
  return typeof v === "string" ? JSON.parse(v) : v;
}

function bouwPerceel(meta, geom) {
  const polys = polygonen(geom);
  if (!polys.length) throw new Error("Geen perceelsgeometrie gevonden");
  const kader = kaderVan(polys);
  let centrum = meta.centrum;
  if (!centrum || !inPolygonen(centrum, polys)) {
    const s = steekproef(polys, 9);
    centrum = s.length ? s[Math.floor(s.length / 2)] : [(kader[0] + kader[2]) / 2, (kader[1] + kader[3]) / 2];
  }
  const proj = projector(centrum[1]);
  const pts = steekproef(polys);
  const randen = [];
  for (const poly of polys)
    for (const ring of poly) {
      const r = ring.map(proj);
      for (let i = 1; i < r.length; i++) randen.push([r[i - 1], r[i]]);
    }
  const P = {
    ...meta,
    centrum,
    kader,
    geometrie: { type: geom.type, coordinates: geom.coordinates },
    oppervlakte: Math.round(oppervlakteM2(polys, proj)),
  };
  // Rekenhulpen: niet opslaan in het dossier.
  Object.defineProperties(P, {
    polys: { value: polys, enumerable: false },
    proj: { value: proj, enumerable: false },
    randen: { value: randen, enumerable: false },
    steekproef: { value: pts.length ? pts : [centrum], enumerable: false },
  });
  return P;
}

async function perceelVanCapakey(capakey, opts) {
  const j = await haalJSON(`${GEO}capakey/v2/parcel/${capakey}?geometry=full&srs=4326`, opts);
  const g = j.geometry || {};
  const vorm = leesGeo(g.shape);
  const midden = leesGeo(g.center);
  if (!vorm) throw new Error(`Perceel ${capakey} niet gevonden in het kadaster`);
  return bouwPerceel(
    {
      capakey: j.capakey || capakey,
      adressen: j.adres || [],
      gemeente: j.municipalityName || "",
      niscode: j.municipalityCode || "",
      afdeling: j.departmentName || "",
      sectie: j.sectionCode || "",
      perceelnummer: j.perceelnummer || "",
      centrum: midden && midden.coordinates ? midden.coordinates : null,
    },
    vorm
  );
}

async function perceelVanPunt(lon, lat, opts) {
  const d = 0.00002;
  const feats = await wfs(`${GEO}Adpf/`, "Adpf:Adpf", [lon - d, lat - d, lon + d, lat + d], opts, 20);
  const raak = feats.find((f) => inPolygonen([lon, lat], polygonen(f.geometry)));
  const key = normCapakey((raak || feats[0] || {}).properties && (raak || feats[0]).properties.CAPAKEY);
  if (!key) throw new Error("Geen kadastraal perceel gevonden op deze locatie");
  return perceelVanCapakey(key, opts);
}

async function zoekAdres(adres, opts) {
  const j = await haalJSON(`${GEO}geolocation/v4/Location?c=5&q=${encodeURIComponent(adres)}`, opts);
  const lijst = j.LocationResult || [];
  const r = lijst.find((x) => x.Housenumber) || lijst[0];
  if (!r) throw new Error("Adres niet gevonden");
  return {
    label: r.FormattedAddress,
    exact: !!r.Housenumber,
    lon: r.Location.Lon_WGS84,
    lat: r.Location.Lat_WGS84,
  };
}

/**
 * Zoekt het perceel op basis van { capakey } of { adres } of { lat, lon }.
 * Een CaPaKey is altijd het betrouwbaarst.
 */
export async function zoekPerceel(invoer = {}, opts = {}) {
  const key = normCapakey(invoer.capakey);
  if (key) return perceelVanCapakey(key, opts);
  if (invoer.lat != null && invoer.lon != null) return perceelVanPunt(+invoer.lon, +invoer.lat, opts);
  if (invoer.adres) {
    const a = await zoekAdres(invoer.adres, opts);
    if (!a.exact) {
      throw new Error(`Adres niet exact gevonden (dichtste treffer: ${a.label}). Geef de CaPaKey op.`);
    }
    const P = await perceelVanPunt(a.lon, a.lat, opts);
    P.zoekadres = a.label;
    return P;
  }
  throw new Error("Geef een CaPaKey of een adres op");
}

/* ------------------------------------------------------------------ */
/* Hulpjes voor tekst                                                  */
/* ------------------------------------------------------------------ */

const procent = (x) => `${Math.round(x * 100)}%`;

export function datumNL(d) {
  if (!d) return "";
  const dt = new Date(d);
  if (isNaN(dt)) return String(d);
  return dt.toLocaleDateString("nl-BE", { day: "numeric", month: "long", year: "numeric" });
}

function opsomming(arr) {
  const a = arr.filter(Boolean);
  if (a.length <= 1) return a.join("");
  return `${a.slice(0, -1).join(", ")} en ${a[a.length - 1]}`;
}

function hoofdletter(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function getal(x, dec = 1) {
  return Number(x).toLocaleString("nl-BE", { maximumFractionDigits: dec });
}

function naamVan(p) {
  if (!p) return "";
  for (const k of ["naam", "NAAM", "name", "titel"]) if (typeof p[k] === "string" && p[k].trim()) return p[k].trim();
  for (const [k, v] of Object.entries(p)) {
    if (typeof v === "string" && v.trim() && /naam|name|titel|gebied/i.test(k) && !/uri|url|id$/i.test(k)) return v.trim();
  }
  return "";
}

/** Enkel gewone https-links: de url's van planfiches en erfgoedobjecten komen uit externe
 *  databanken en worden als link getoond — een "javascript:"-adres mag daar nooit tussen zitten. */
export function veiligeUrl(url) {
  return typeof url === "string" && /^https:\/\/[^\s"'<>]+$/i.test(url.trim()) ? url.trim() : null;
}

function uniekeLinks(links) {
  const gezien = new Set();
  return links.filter((l) => l && veiligeUrl(l.url) && !gezien.has(l.url) && gezien.add(l.url));
}

/* ------------------------------------------------------------------ */
/* Check 1 — Overstromingsgevoeligheid (informatieplicht)              */
/* ------------------------------------------------------------------ */

const SCORE = ["A", "B", "C", "D"];
const SCORE_UITLEG = {
  A: "geen overstroming gemodelleerd",
  B: "kleine overstromingskans onder klimaatverandering tegen 2050",
  C: "kleine overstromingskans onder het huidige klimaat",
  D: "middelgrote overstromingskans onder het huidige klimaat",
};
const WATERBRON = { pluviaal: "hevige neerslag", fluviaal: "waterlopen", kust: "de zee" };

function oorzaken(scores, max) {
  return Object.entries(scores || {})
    .filter(([, v]) => v === max && v > 0)
    .map(([k]) => WATERBRON[k] || k);
}

async function checkOverstroming(P, c, opts) {
  const j = await haalJSON(`${WATERTOETS}${P.capakey.replace("/", "-")}?gebouwen=2&zones=1`, opts);
  const pIdx = j.perceelScore;
  const gIdx = typeof j.gebouwScore === "number" && j.gebouwScore >= 0 ? j.gebouwScore : null;
  const p = SCORE[pIdx];
  const g = gIdx == null ? null : SCORE[gIdx];
  if (!p) throw new Error("Geen perceelscore ontvangen");

  c.samenvatting = `P-score ${p}${g ? ` · G-score ${g}` : ""}`;
  const pOorz = oorzaken(j.perceelScores, pIdx);
  c.details.push(`Perceelscore ${p}: ${SCORE_UITLEG[p]}${pOorz.length ? ` (door ${opsomming(pOorz)})` : ""}.`);
  if (g) {
    const gOorz = oorzaken(j.gebouwScores, gIdx);
    c.details.push(`Gebouwscore ${g}: ${SCORE_UITLEG[g]}${gOorz.length ? ` (door ${opsomming(gOorz)})` : ""}.`);
  } else {
    c.details.push("Gebouwscore: geen geregistreerd gebouw op het perceel.");
  }

  const z = j.zones || {};
  const zoneZinnen = [];
  if (z.risico) {
    c.details.push(
      "Het perceel ligt in een federale risicozone voor overstromingen: verzekeraars kunnen een hogere premie of franchise vragen en voor nieuwe gebouwen dekking weigeren."
    );
    zoneZinnen.push("in een risicozone voor overstromingen");
  }
  if (z.oever) {
    c.details.push("Het perceel ligt in een afgebakend overstromingsgebied of een oeverzone.");
    zoneZinnen.push("in een afgebakend overstromingsgebied of oeverzone");
  }
  if (z.signaalgebied) {
    c.details.push(
      "Het perceel ligt in een signaalgebied: een overstromingsgevoelig gebied waarvoor de overheid de bestemming of de bouwmogelijkheden kan bijsturen."
    );
    zoneZinnen.push("in een signaalgebied");
  }

  const max = Math.max(pIdx, gIdx == null ? 0 : gIdx);
  if (z.risico || z.oever || max >= 2) c.status = STATUS.AANDACHT;
  else if (max === 1 || z.signaalgebied) c.status = STATUS.INFO;
  else c.status = STATUS.OK;

  c.rapportzin =
    `Volgens de informatieplicht over overstromingsgevoeligheid heeft het perceel een P-score ${p} (${SCORE_UITLEG[p]})` +
    (g ? ` en het gebouw een G-score ${g} (${SCORE_UITLEG[g]})` : "") +
    "." +
    (zoneZinnen.length ? ` Het perceel ligt ${opsomming(zoneZinnen)}.` : "");
  c.links.push({ label: "Officieel overstromingsrapport (Waterinfo)", url: `https://www.waterinfo.be/informatieplicht?capakey=${P.capakey}` });
  c.ruw = { perceelScore: j.perceelScore, gebouwScore: j.gebouwScore, zones: z };
}

/* ------------------------------------------------------------------ */
/* Check 2 — Bestemming (gewestplan, RUP's, BPA's)                     */
/* ------------------------------------------------------------------ */

const PLANLAGEN = [
  { laag: "lu:lu_gemrup_gv", type: "Gemeentelijk RUP", rang: 1 },
  { laag: "lu:lu_prorup_gv", type: "Provinciaal RUP", rang: 2 },
  { laag: "lu:lu_gewrup_gv", type: "Gewestelijk RUP", rang: 3 },
  { laag: "lu:lu_bpa_gv", type: "BPA", rang: 4 },
  { laag: "lu:lu_gwp_gv", type: "Gewestplan", rang: 5 },
];
const FASE = {
  ST: "start",
  PV: "plenaire vergadering",
  SP: "scoping",
  ADV: "advisering",
  VV: "voorlopig vastgesteld",
  DV: "definitief vastgesteld",
  BG: "goedgekeurd",
  NA: "goedgekeurd (natraject)",
};
const IN_OPMAAK = new Set(["ST", "PV", "SP", "ADV", "VV"]);
// Categorieën waarbij een woning zonevreemd is of het perceel niet (volledig) bebouwbaar.
const OPEN_RUIMTE = new Set(["LDB", "LNI", "BOS", "NAT", "OVG", "REC"]);

async function checkBestemming(P, c, opts) {
  const bb = vergroot(P.kader, 1);
  const resultaten = await Promise.all(
    PLANLAGEN.map(async (L) => ({ L, feats: await wfs(MERC, L.laag, bb, opts, 200) }))
  );

  const objecten = [];
  for (const { L, feats } of resultaten)
    for (const f of feats) {
      const p = f.properties || {};
      if (!p.categorie || p.categorie === "ZZZ") continue;
      objecten.push({
        geom: f.geometry,
        sleutel: `${p.algplanid || L.type}|${p.svid || p.svnaam}`,
        plantype: L.type,
        rang: L.rang,
        plan: p.naam || "",
        fase: p.fase || "",
        faseLabel: FASE[p.fase] || p.fase || "",
        inOpmaak: IN_OPMAAK.has(p.fase),
        datum: p.fasedatum || p.d_bs || null,
        artikel: p.svnr || "",
        zone: p.svnaam || p.legende || "",
        categorie: p.categorie,
        voorschriften: p.svidlink || null,
        fiche: p.fichelink || null,
      });
    }
  if (!objecten.length) throw new Error("Geen bestemming gevonden voor dit perceel");

  // Per rasterpunt: het meest specifieke geldende plan bepaalt de bestemming.
  const geldig = objecten.filter((o) => !o.inOpmaak).sort((a, b) => a.rang - b.rang);
  const telGeldend = new Map();
  const telGewestplan = new Map();
  for (const s of P.steekproef) {
    const g = geldig.find((o) => inPolygonen(s, polygonen(o.geom)));
    if (g) telGeldend.set(g, (telGeldend.get(g) || 0) + 1);
    const gw = geldig.find((o) => o.rang === 5 && inPolygonen(s, polygonen(o.geom)));
    if (gw) telGewestplan.set(gw, (telGewestplan.get(gw) || 0) + 1);
  }
  const N = P.steekproef.length;
  const bundel = (teller) => {
    const per = new Map();
    for (const [o, n] of teller) {
      const prev = per.get(o.sleutel);
      if (prev) prev.aandeel += n / N;
      else per.set(o.sleutel, { ...o, geom: undefined, aandeel: n / N });
    }
    return [...per.values()].sort((a, b) => b.aandeel - a.aandeel);
  };
  const geldend = bundel(telGeldend).filter((z) => z.aandeel >= 0.02);
  const gewestplan = bundel(telGewestplan).filter((z) => z.aandeel >= 0.02);
  const inOpmaak = [];
  const gezienOpmaak = new Set();
  for (const o of objecten.filter((x) => x.inOpmaak)) {
    if (gezienOpmaak.has(o.sleutel) || aandeelVanPerceel(o.geom, P) <= 0) continue;
    gezienOpmaak.add(o.sleutel);
    inOpmaak.push({ ...o, geom: undefined });
  }
  if (!geldend.length) throw new Error("Geen geldende bestemming gevonden voor dit perceel");

  const planNaam = (z) =>
    z.plantype === "Gewestplan"
      ? `gewestplan ${z.plan.replace(/^origineel\s+/i, "").replace(/^gewestplan\s+/i, "")}`
      : `${z.plantype.toLowerCase().replace("rup", "RUP").replace("bpa", "BPA")} "${z.plan}"`;
  const faseDatum = (z) => (z.datum ? ` (${z.faseLabel ? `${z.faseLabel} op ` : ""}${datumNL(z.datum)})` : "");
  for (const z of geldend) {
    c.details.push(
      `${hoofdletter(planNaam(z))}${faseDatum(z)}: ${hoofdletter(z.zone)}${z.artikel ? ` (${z.artikel})` : ""} — ${procent(z.aandeel)} van het perceel.`
    );
  }
  const vervangen = geldend.some((z) => z.rang < 5);
  if (vervangen && gewestplan.length) {
    c.details.push(`Onderliggend gewestplan: ${opsomming(gewestplan.map((z) => `${z.zone} (${procent(z.aandeel)})`))}.`);
  }
  for (const z of inOpmaak) {
    c.details.push(`In opmaak: ${planNaam(z)}${faseDatum(z)} — voorziene zone: ${z.zone}.`);
  }

  const hoofd = geldend[0];
  c.samenvatting =
    geldend.length === 1
      ? `${hoofdletter(hoofd.zone)} (${hoofd.plantype === "Gewestplan" ? "gewestplan" : hoofd.plantype})`
      : geldend
          .slice(0, 2)
          .map((z) => `${hoofdletter(z.zone)} ${procent(z.aandeel)}`)
          .join(" · ") + (geldend.length > 2 ? ` · +${geldend.length - 2}` : "");

  const openRuimte = geldend.filter((z) => OPEN_RUIMTE.has(z.categorie) && z.aandeel >= 0.05);
  const uitbreiding = geldend.filter((z) => /woonuitbreiding|woonreserve|reservegebied/i.test(z.zone));
  const categorieen = new Set(geldend.filter((z) => z.aandeel >= 0.05).map((z) => z.categorie));
  if (openRuimte.length || uitbreiding.length || categorieen.size > 1) {
    c.status = STATUS.AANDACHT;
    if (openRuimte.length)
      c.details.push(
        `Aandacht: ${procent(openRuimte.reduce((s, z) => s + z.aandeel, 0))} van het perceel heeft een bestemming buiten wonen en bedrijvigheid (${opsomming(
          openRuimte.map((z) => z.zone)
        )}). Bij een woning kan dat wijzen op zonevreemdheid of beperkte bouwmogelijkheden.`
      );
    if (uitbreiding.length)
      c.details.push("Aandacht: woonuitbreidings- of reservegebied is niet zonder meer bebouwbaar.");
  } else if (vervangen || inOpmaak.length) {
    c.status = STATUS.INFO;
    if (vervangen) c.details.push("Er gelden specifieke stedenbouwkundige voorschriften: lees de voorschriften na.");
  } else {
    c.status = STATUS.OK;
  }

  const eenPlan = new Set(geldend.map((z) => planNaam(z))).size === 1;
  if (geldend.length === 1) {
    c.rapportzin = `Volgens het ${planNaam(hoofd)}${faseDatum(hoofd)} ligt het perceel in de zone "${hoofd.zone}"${
      hoofd.artikel ? ` (${hoofd.artikel})` : ""
    }.`;
  } else if (eenPlan) {
    c.rapportzin = `Volgens het ${planNaam(hoofd)}${faseDatum(hoofd)} heeft het perceel een gemengde bestemming: ${opsomming(
      geldend.map((z) => `"${z.zone}" (${procent(z.aandeel)})`)
    )}.`;
  } else {
    c.rapportzin = `Het perceel heeft een gemengde bestemming: ${opsomming(
      geldend.map((z) => `"${z.zone}" (${procent(z.aandeel)}, ${planNaam(z)})`)
    )}.`;
  }
  if (inOpmaak.length) c.rapportzin += ` Er is een plan in opmaak: ${opsomming(inOpmaak.map((z) => planNaam(z)))}.`;

  c.links = uniekeLinks(
    [...geldend, ...inOpmaak].flatMap((z) => [
      z.voorschriften && { label: `Voorschriften ${z.plantype === "Gewestplan" ? "gewestplan" : z.plan}`, url: z.voorschriften },
      z.fiche && { label: `Planfiche ${z.plan}`, url: z.fiche },
    ])
  );
  c.ruw = { geldend, gewestplan, inOpmaak };
}

/* ------------------------------------------------------------------ */
/* Check 3 — Rooilijn en onteigening (in RUP's en BPA's)               */
/* ------------------------------------------------------------------ */

const ROOILIJN_LIJNEN = ["lu:lu_gemrup_roo_ln", "lu:lu_bpa_roo_ln"];
const ROOILIJN_PLANNEN = ["lu:lu_gemrup_roo_ct", "lu:lu_prorup_roo_ct", "lu:lu_bpa_roo_ct"];
const ONTEIGENING = ["lu:lu_gewrup_ont_ct", "lu:lu_prorup_ont_ct", "lu:lu_gemrup_ont_ct", "lu:lu_bpa_ont_ct"];

async function checkRooilijn(P, c, opts) {
  const bb = vergroot(P.kader, 15);
  const haalLagen = (lagen) => Promise.all(lagen.map((l) => wfs(MERC, l, bb, opts, 50))).then((r) => r.flat());
  const [lijnenRoo, plannenRoo, onteig] = await Promise.all([
    haalLagen(ROOILIJN_LIJNEN),
    haalLagen(ROOILIJN_PLANNEN),
    haalLagen(ONTEIGENING),
  ]);

  const opPerceel = [];
  const dichtbij = [];
  for (const f of lijnenRoo) {
    const d = afstandTotPerceel(f.geometry, P);
    const naam = (f.properties && (f.properties.naam || f.properties.algplanid)) || "rooilijnplan";
    if (d <= 2) opPerceel.push({ naam, d });
    else if (d <= 15) dichtbij.push({ naam, d });
  }
  const rooPlannen = [...new Set(plannenRoo.filter((f) => aandeelVanPerceel(f.geometry, P) > 0).map((f) => naamVan(f.properties) || "rooilijnplan"))];
  const onteigPlannen = [
    ...new Set(onteig.filter((f) => aandeelVanPerceel(f.geometry, P) > 0).map((f) => naamVan(f.properties) || (f.properties && f.properties.algplanid) || "onteigeningsplan")),
  ];

  if (onteigPlannen.length) c.details.push(`Het perceel ligt (deels) binnen een onteigeningsplan: ${opsomming(onteigPlannen)}.`);
  if (opPerceel.length)
    c.details.push(
      `Er ligt een rooilijn op of tegen het perceel (${opsomming([...new Set(opPerceel.map((x) => x.naam))])}). Controleer op het plan of een deel van het perceel buiten de rooilijn valt.`
    );
  if (rooPlannen.length && !opPerceel.length) c.details.push(`Het perceel ligt binnen een rooilijnplan: ${opsomming(rooPlannen)}.`);
  if (dichtbij.length)
    c.details.push(`Rooilijn in de onmiddellijke omgeving (op ongeveer ${Math.round(Math.min(...dichtbij.map((x) => x.d)))} m).`);
  c.details.push(
    "Gemeentelijke rooilijnplannen die niet in een RUP of BPA zitten, staan niet in deze bron; die volgen uit de vastgoedinlichtingen (VIP)."
  );

  if (onteigPlannen.length || opPerceel.length) {
    c.status = STATUS.AANDACHT;
    c.samenvatting = onteigPlannen.length ? "Onteigeningsplan op het perceel" : "Rooilijn op of tegen het perceel";
    c.rapportzin = onteigPlannen.length
      ? "Het perceel ligt (deels) binnen een onteigeningsplan. De impact op de waarde moet worden nagegaan in het plan."
      : "Op of tegen het perceel ligt een rooilijn uit een ruimtelijk plan; de exacte ligging ten opzichte van de perceelgrens moet worden nagegaan.";
  } else if (rooPlannen.length || dichtbij.length) {
    c.status = STATUS.INFO;
    c.samenvatting = "Rooilijnplan in de buurt";
    c.rapportzin = "In de ruimtelijke plannen ligt een rooilijn in de omgeving van het perceel, niet op het perceel zelf.";
  } else {
    c.status = STATUS.OK;
    c.samenvatting = "Geen rooilijn of onteigening in RUP of BPA";
    c.rapportzin = "In de ruimtelijke uitvoeringsplannen en bijzondere plannen van aanleg is voor het perceel geen rooilijn of onteigening aangeduid.";
  }
  c.links.push({ label: "Digitale Stedenbouwkundige Informatie (DSI)", url: "https://dsi.omgeving.vlaanderen.be/" });
}

/* ------------------------------------------------------------------ */
/* Check 4 — Recht van voorkoop                                        */
/* ------------------------------------------------------------------ */

const RVV_LAGEN = ["Rvvnr", "Rvvven", "Rvvrup", "Rvviwb", "Rvvdvw", "Rvvsbz", "Rvvhaven", "RvvRvkUkw", "RvvRvkGiw", "Rvvnir", "Rvvlir", "Rvvcp"];

/** De bron bewaart ook afgelopen rechten; einddatum 1900-01-01 betekent "geen einddatum". */
function rechtActief(p, nu = new Date()) {
  const begin = p.BDRVV ? new Date(p.BDRVV) : null;
  const eind = p.EDRVV ? new Date(p.EDRVV) : null;
  if (begin && !isNaN(begin) && begin > nu) return false;
  if (eind && !isNaN(eind) && eind.getFullYear() > 1900 && eind < nu) return false;
  return true;
}

async function checkVoorkoop(P, c, opts) {
  const bb = vergroot(P.kader, 1);
  const resultaten = await Promise.all(RVV_LAGEN.map((l) => wfs(`${GEO}RVV/`, `RVV:${l}`, bb, opts, 50)));
  const treffers = [];
  const gezien = new Set();
  for (const feats of resultaten) {
    for (const f of feats) {
      const p = f.properties || {};
      if (!rechtActief(p) || aandeelVanPerceel(f.geometry, P) <= 0) continue;
      const begunstigde = p.BGUNST || p.SRTTYPELAB || "onbekende begunstigde";
      if (gezien.has(begunstigde)) continue;
      gezien.add(begunstigde);
      const eind = p.EDRVV ? new Date(p.EDRVV) : null;
      treffers.push({ begunstigde, sinds: p.BDRVV || null, tot: eind && eind.getFullYear() > 1900 ? p.EDRVV : null });
    }
  }
  if (treffers.length) {
    c.status = STATUS.AANDACHT;
    c.samenvatting = `Recht van voorkoop: ${opsomming(treffers.map((t) => t.begunstigde))}`;
    for (const t of treffers)
      c.details.push(
        `Ten gunste van ${t.begunstigde}${t.sinds ? `, sinds ${datumNL(t.sinds)}` : ""}${t.tot ? `, tot ${datumNL(t.tot)}` : ""}.`
      );
    c.details.push("Bij verkoop moet het goed eerst aan de begunstigde worden aangeboden; dat kan de verkoop vertragen.");
    c.rapportzin = `Op het perceel rust een Vlaams recht van voorkoop ten gunste van ${opsomming(
      treffers.map((t) => `${t.begunstigde}${t.sinds ? ` (sinds ${datumNL(t.sinds)})` : ""}`)
    )}.`;
  } else {
    c.status = STATUS.OK;
    c.samenvatting = "Geen Vlaams recht van voorkoop";
    c.rapportzin = "Op het perceel rust geen Vlaams recht van voorkoop.";
  }
  c.links.push({ label: "Recht van voorkoop (Geopunt)", url: `https://www.geopunt.be/recht-van-voorkoop?perceel=${P.capakey}` });
}

/* ------------------------------------------------------------------ */
/* Check 5 — Onroerend erfgoed                                         */
/* ------------------------------------------------------------------ */

async function checkErfgoed(P, c, opts) {
  const bb = vergroot(P.kader, 2);
  const [aand, inventaris] = await Promise.all([
    wfs(MERC, "ps:ps_aandobj", bb, opts, 100),
    wfs(MERC, "lu:lu_wet_erfgobj_pub", bb, opts, 100).catch(() => []),
  ]);

  const aanduidingen = [];
  const gezien = new Set();
  for (const f of aand) {
    const p = f.properties || {};
    if (/geen archeologie/i.test(p.type_naam || "")) continue;
    if (!ligtOpPerceel(f.geometry, P)) continue;
    const k = p.aanduid_id || p.naam;
    if (gezien.has(k)) continue;
    gezien.add(k);
    aanduidingen.push({
      type: p.type_naam || "aanduiding",
      naam: p.naam || "",
      locatie: p.locatie || "",
      sinds: p.geld_start || null,
      url: p.url || null,
    });
  }
  const inv = [];
  for (const f of inventaris) {
    if (!ligtOpPerceel(f.geometry, P)) continue;
    const p = f.properties || {};
    const naam = naamVan(p) || "erfgoedobject";
    const url = p.url || p.uri || null;
    if (!inv.some((x) => x.naam === naam)) inv.push({ naam, url });
  }

  for (const a of aanduidingen)
    c.details.push(`${hoofdletter(a.type)}: ${a.naam}${a.locatie ? ` (${a.locatie})` : ""}${a.sinds ? `, sinds ${datumNL(a.sinds)}` : ""}.`);
  const enkelInventaris = inv.filter((x) => !aanduidingen.some((a) => a.naam === x.naam));
  for (const x of enkelInventaris) c.details.push(`Opgenomen in de wetenschappelijke inventaris (zonder rechtsgevolgen): ${x.naam}.`);

  const zwaar = aanduidingen.filter((a) => /beschermd|vastgesteld/i.test(a.type));
  if (zwaar.length) {
    c.status = STATUS.AANDACHT;
    c.samenvatting = hoofdletter(opsomming([...new Set(zwaar.map((a) => a.type))]));
    c.details.push("Aan deze aanduiding zijn rechtsgevolgen verbonden: beperkingen bij verbouwen of slopen, mogelijk premies.");
    c.rapportzin = `Het goed is aangeduid als ${opsomming(zwaar.map((a) => `${a.type.toLowerCase()} ("${a.naam}")`))}.`;
  } else if (aanduidingen.length || inv.length) {
    c.status = STATUS.INFO;
    c.samenvatting = aanduidingen.length ? hoofdletter(opsomming([...new Set(aanduidingen.map((a) => a.type))])) : "In wetenschappelijke inventaris";
    c.rapportzin = aanduidingen.length
      ? `Het perceel valt onder een erfgoedaanduiding (${opsomming(aanduidingen.map((a) => a.type.toLowerCase()))}).`
      : "Het goed is opgenomen in de wetenschappelijke inventaris van het onroerend erfgoed, zonder rechtsgevolgen.";
  } else {
    c.status = STATUS.OK;
    c.samenvatting = "Geen beschermd of vastgesteld erfgoed";
    c.rapportzin = "Op het perceel is geen beschermd of vastgesteld onroerend erfgoed aangeduid.";
  }
  c.links = uniekeLinks([
    ...aanduidingen.map((a) => a.url && { label: a.naam || a.type, url: a.url }),
    ...inv.map((x) => x.url && { label: x.naam, url: x.url }),
    { label: "Geoportaal Onroerend Erfgoed", url: "https://geo.onroerenderfgoed.be/" },
  ]);
}

/* ------------------------------------------------------------------ */
/* Check 6 — Geluidsbelasting (strategische geluidskaarten 2021)       */
/* ------------------------------------------------------------------ */

const GELUID = [
  ["hh:hh_weg_lden_2021_c", "wegverkeer"],
  ["hh:hh_weg_aan_lden_2021_c", "wegverkeer"],
  ["hh:hh_agglo_weg_lden_2021_c", "wegverkeer"],
  ["hh:hh_spoor_lden_2021_c", "spoorverkeer"],
  ["hh:hh_agglo_spoor_lden_2021_c", "spoorverkeer"],
  ["hh:hh_lucht_lden_2021_c", "luchtvaart"],
  ["hh:hh_agglo_lucht_lden_2021_c", "luchtvaart"],
  ["hh:hh_agglo_industrie_lden_2021_c", "industrie"],
];

function geluidKaartLink(P) {
  const dienst = `${MERC}ows?layers=hh:hh_weg_lden_2021_c`;
  return {
    label: "Geluidskaart op Geopunt",
    url: `https://www.geopunt.be/kaart?service=${encodeURIComponent(dienst)}&perceel=${P.capakey}&basemap=grb_grijs`,
  };
}

function geluidsklasse(cat) {
  const m = /(\d{2})(\d{2})?/.exec(String(cat || ""));
  if (!m) return null;
  const van = +m[1];
  const tot = m[2] ? +m[2] : null;
  return { van, tot, label: tot ? `${van}–${tot} dB` : `${van} dB of meer` };
}

async function checkGeluid(P, c, opts) {
  const bb = vergroot(P.kader, 1);
  const resultaten = await Promise.all(GELUID.map(([laag]) => wfs(MERC, laag, bb, opts, 50)));
  const perBron = new Map();
  resultaten.forEach((feats, i) => {
    const bron = GELUID[i][1];
    for (const f of feats) {
      const p = f.properties || {};
      const kl = geluidsklasse(p.category || p.categorie);
      if (!kl) continue;
      const aandeel = aandeelVanPerceel(f.geometry, P);
      if (aandeel <= 0) continue;
      const prev = perBron.get(bron);
      if (!prev || kl.van > prev.van) perBron.set(bron, { ...kl, aandeel });
    }
  });
  const bronnen = [...perBron.entries()].sort((a, b) => b[1].van - a[1].van);
  if (!bronnen.length) {
    c.status = STATUS.OK;
    c.samenvatting = "Onder 55 dB Lden";
    c.details.push("Het perceel ligt buiten de geluidscontouren (die beginnen bij 55 dB Lden).");
    c.rapportzin = "Volgens de strategische geluidsbelastingkaarten (2021) ligt het perceel buiten de geluidscontouren van 55 dB Lden.";
  } else {
    const [hoogsteBron, hoogste] = bronnen[0];
    c.status = hoogste.van >= 65 ? STATUS.AANDACHT : STATUS.INFO;
    c.samenvatting = `Lden ${hoogste.label} (${hoogsteBron})`;
    for (const [bron, kl] of bronnen) c.details.push(`${bron[0].toUpperCase()}${bron.slice(1)}: Lden ${kl.label} op het luidste deel van het perceel.`);
    c.rapportzin = `Volgens de strategische geluidsbelastingkaarten (2021) ligt het perceel ${
      bronnen.length === 1 ? "" : "onder meer "
    }in de geluidsklasse Lden ${hoogste.label} door ${hoogsteBron}.`;
  }
  c.details.push("Lden is het gemiddelde geluidsniveau over 24 uur, met een toeslag voor avond en nacht. Het gaat om berekende kaarten, geen metingen.");
  c.links.push(geluidKaartLink(P));
}

/* ------------------------------------------------------------------ */
/* Check 7 — Ontsluiting (Wegenregister)                               */
/* ------------------------------------------------------------------ */

const DRUKKE_WEG = /hoofdweg|primaire|secundaire|regionale/i;
const ZWAKKE_TOEGANG = /aardeweg|wandel|fiets|veldweg|dienstweg/i;
const WEG_RANG = [/hoofdweg/i, /primaire/i, /secundaire/i, /regionale/i, /lokale ontsluiting/i, /gebiedsontsluiting/i, /erftoegang/i];

function wegRang(u) {
  const i = WEG_RANG.findIndex((r) => r.test(u.categorie));
  return (i < 0 ? WEG_RANG.length : i) + (ZWAKKE_TOEGANG.test(u.klasse) ? 10 : 0);
}

function wegOmschrijving(u) {
  return /niet van toepassing|niet gekend|onbekend/i.test(u.categorie) ? u.klasse || u.categorie : u.categorie;
}

async function checkWegen(P, c, opts) {
  const feats = await wfs(`${GEO}Wegenregister/`, "Wegenregister:Wegsegment", vergroot(P.kader, 30), opts, 200);
  const segmenten = feats
    .map((f) => ({ p: f.properties || {}, d: afstandTotPerceel(f.geometry, P) }))
    .filter((x) => !x.p.wegsegmentstatus || /gebruik|gerealiseerd/i.test(x.p.wegsegmentstatus))
    .sort((a, b) => a.d - b.d);

  const aanliggend = segmenten.filter((x) => x.d <= 12);
  const toon = aanliggend.length ? aanliggend : segmenten.slice(0, 1);
  const uniek = [];
  for (const { p, d } of toon) {
    const straat = p.linkerstraatnaam || p.rechterstraatnaam || "naamloze weg";
    if (uniek.some((u) => u.straat === straat && u.categorie === p.wegcategorie)) continue;
    uniek.push({
      straat,
      categorie: p.wegcategorie || "onbekend",
      klasse: p.morfologischeWegklasse || "",
      beheerder: p.labelWegbeheerder || "",
      toegang: p.toegangsbeperking || "",
      d,
    });
  }
  for (const u of uniek)
    c.details.push(
      `${u.straat}: ${[wegOmschrijving(u) !== u.klasse ? wegOmschrijving(u) : "", u.klasse].filter(Boolean).join(", ")}${
        u.beheerder ? `, beheerder ${u.beheerder}` : ""
      }${u.toegang && u.toegang !== "openbare weg" ? `, ${u.toegang}` : ""}${u.d > 1 ? ` (op ongeveer ${Math.round(u.d)} m)` : ""}.`
    );

  if (!segmenten.length) {
    c.status = STATUS.AANDACHT;
    c.samenvatting = "Geen weg binnen 30 m";
    c.details.push("Binnen 30 m van het perceel ligt geen weg uit het Wegenregister: controleer de ontsluiting.");
    c.rapportzin = "Volgens het Wegenregister grenst het perceel niet aan een geregistreerde weg; de ontsluiting moet worden nagegaan.";
    return;
  }
  if (!aanliggend.length) {
    c.status = STATUS.INFO;
    c.samenvatting = `Geen weg direct aan het perceel (dichtste op ${Math.round(segmenten[0].d)} m)`;
    c.details.push("Mogelijk een achterliggend perceel: controleer de toegang (erfdienstbaarheid, private weg).");
    c.rapportzin = "Het perceel grenst niet rechtstreeks aan een weg uit het Wegenregister; de toegang moet worden nagegaan.";
    return;
  }
  const hoofd = [...uniek].sort((a, b) => wegRang(a) - wegRang(b) || a.d - b.d)[0];
  const enkelZwak = uniek.every((u) => ZWAKKE_TOEGANG.test(u.klasse) || (u.toegang && u.toegang !== "openbare weg"));
  c.samenvatting = `${hoofd.straat}: ${wegOmschrijving(hoofd)}`;
  if (enkelZwak) {
    c.status = STATUS.AANDACHT;
    c.details.push("Het perceel ligt enkel aan een onverharde weg, een fiets- of wandelweg of een niet-openbare weg.");
  } else if (uniek.some((u) => DRUKKE_WEG.test(u.categorie))) {
    c.status = STATUS.INFO;
    c.details.push("Het perceel ligt aan een verbindingsweg met doorgaand verkeer.");
  } else {
    c.status = STATUS.OK;
  }
  const bruikbaar = uniek.filter((u) => !ZWAKKE_TOEGANG.test(u.klasse));
  const perStraat = [];
  for (const u of [...(bruikbaar.length ? bruikbaar : uniek)].sort((a, b) => wegRang(a) - wegRang(b) || a.d - b.d)) {
    if (!perStraat.some((x) => x.straat === u.straat)) perStraat.push(u);
  }
  c.rapportzin = `Het perceel wordt ontsloten via ${opsomming(
    perStraat.slice(0, 3).map((u) => `${u.straat} (${wegOmschrijving(u)}${u.beheerder ? `, beheerd door ${u.beheerder}` : ""})`)
  )}.`;
}

/* ------------------------------------------------------------------ */
/* Check 8 — Mobiscore (per hectare, Departement Omgeving)             */
/* ------------------------------------------------------------------ */

async function checkMobiscore(P, c, opts) {
  const [lon, lat] = P.centrum;
  const d = 0.0005;
  const url =
    `${MERC}ows?service=WMS&version=1.3.0&request=GetFeatureInfo` +
    `&LAYERS=ni:ni_mobiscore_ha&QUERY_LAYERS=ni:ni_mobiscore_ha&STYLES=&CRS=EPSG:4326` +
    `&BBOX=${lat - d},${lon - d},${lat + d},${lon + d}&WIDTH=101&HEIGHT=101&I=50&J=50` +
    `&INFO_FORMAT=application/json&FEATURE_COUNT=1`;
  const j = await haalJSON(url, opts);
  const props = (j.features && j.features[0] && j.features[0].properties) || {};
  const waarde = Object.values(props).find((v) => typeof v === "number" && isFinite(v));
  if (waarde == null) throw new Error("Geen Mobiscore voor deze locatie");
  const score = Math.round(waarde * 10) / 10;
  c.status = STATUS.INFO;
  c.samenvatting = `Mobiscore ${getal(score)}/10`;
  c.details.push(
    `Mobiscore ${getal(score)} op 10 voor de hectare-cel van het perceel. De score geeft aan hoe goed winkels, scholen, zorg, sport en cultuur en het openbaar vervoer te voet, met de fiets en met het openbaar vervoer bereikbaar zijn.`
  );
  c.rapportzin = `De Mobiscore van de locatie bedraagt ${getal(score)} op 10 (Departement Omgeving).`;
  c.links.push({ label: "Mobiscore", url: "https://mobiscore.omgeving.vlaanderen.be/" });
  c.ruw = { score };
}

/* ------------------------------------------------------------------ */
/* Check 9 — Bodem (OVAM)                                              */
/* ------------------------------------------------------------------ */

async function checkBodem(P, c, opts) {
  const feats = await wfs(OVAM, "ovam:uitspraak_bodemonderzoeken", vergroot(P.kader, 1), opts, 50);
  const treffers = feats.filter((f) => {
    const id = normCapakey(f.properties && f.properties.kadaster_id);
    return id === P.capakey || aandeelVanPerceel(f.geometry, P) > 0;
  });
  const fiche = `https://bodemverontreiniging.dov.vlaanderen.be/?capakey=${P.capakey}`;
  if (!treffers.length) {
    c.status = STATUS.OK;
    c.samenvatting = "Geen bodemonderzoek gekend";
    c.details.push("Bij OVAM is voor dit perceel geen bodemonderzoek of uitspraak gekend.");
    c.rapportzin = "Bij OVAM is voor het perceel geen bodemonderzoek of uitspraak gekend.";
  } else {
    let zwaar = false;
    let risicogrond = false;
    for (const f of treffers) {
      const p = f.properties || {};
      const u = p.uitspraak || "uitspraak onbekend";
      c.details.push(`Uitspraak OVAM: ${u}${p.onder_voorbehoud ? " (onder voorbehoud)" : ""}.`);
      if (p.risico_inrichting) risicogrond = true;
      if (!/geen verder/i.test(u) && /sanering|onderzoek nodig|verder onderzoek/i.test(u)) zwaar = true;
    }
    if (risicogrond) {
      zwaar = true;
      c.details.push(
        "Volgens OVAM is op het perceel een risico-inrichting gekend (risicogrond). Bij overdracht van een risicogrond gelden bijkomende verplichtingen, zoals een oriënterend bodemonderzoek."
      );
    }
    c.status = zwaar ? STATUS.AANDACHT : STATUS.INFO;
    c.samenvatting = zwaar ? "Bodemdossier met aandachtspunten" : "Bodemonderzoek gekend";
    c.rapportzin =
      `Bij OVAM is voor het perceel een bodemdossier gekend (${opsomming(
        [...new Set(treffers.map((f) => ((f.properties && f.properties.uitspraak) || "").toLowerCase()).filter(Boolean))]
      )}).` + (risicogrond ? " Volgens OVAM gaat het om een risicogrond." : "");
  }
  c.details.push("Het bodemattest blijft bij verkoop de officiële en verplichte bron.");
  c.links.push({ label: "Bodemverontreinigingsverkenner (OVAM)", url: "https://www.dov.vlaanderen.be/portaal/?module=bodemverontreinigingsverkenner" });
  c.links.push({ label: "Bodemverontreinigingsfiche (aanmelden met eID of itsme)", url: fiche });
}

/* ------------------------------------------------------------------ */
/* Check 10 — Natuur (VEN, Natura 2000)                                */
/* ------------------------------------------------------------------ */

const NATUUR = [
  ["ps:ps_ven", "Vlaams Ecologisch Netwerk (VEN)", "het Vlaams Ecologisch Netwerk (VEN)"],
  ["ps:ps_hbtrl", "Habitatrichtlijngebied (Natura 2000)", "een habitatrichtlijngebied (Natura 2000)"],
  ["ps:ps_vglrl", "Vogelrichtlijngebied (Natura 2000)", "een vogelrichtlijngebied (Natura 2000)"],
];

async function checkNatuur(P, c, opts) {
  const bb = vergroot(P.kader, 1);
  const resultaten = await Promise.all(NATUUR.map(([laag]) => wfs(MERC, laag, bb, opts, 20)));
  const treffers = [];
  resultaten.forEach((feats, i) => {
    const raak = feats.filter((f) => aandeelVanPerceel(f.geometry, P) > 0);
    if (!raak.length) return;
    const aandeel = Math.min(1, raak.reduce((s, f) => s + aandeelVanPerceel(f.geometry, P), 0));
    const namen = [...new Set(raak.map((f) => naamVan(f.properties)).filter(Boolean))];
    treffers.push({ type: NATUUR[i][1], zin: NATUUR[i][2], aandeel, namen });
  });
  if (treffers.length) {
    c.status = STATUS.AANDACHT;
    c.samenvatting = opsomming(treffers.map((t) => t.type));
    for (const t of treffers)
      c.details.push(`${t.type}${t.namen.length ? `: ${opsomming(t.namen)}` : ""} — ${procent(t.aandeel)} van het perceel.`);
    c.details.push("In deze gebieden gelden strengere regels voor (ver)bouwen en vergunningen, en vaak een natuurtoets.");
    c.rapportzin = `Het perceel ligt ${treffers.every((t) => t.aandeel >= 0.99) ? "" : "deels "}in ${opsomming(treffers.map((t) => t.zin))}.`;
  } else {
    c.status = STATUS.OK;
    c.samenvatting = "Niet in VEN of Natura 2000";
    c.rapportzin = "Het perceel ligt niet in het Vlaams Ecologisch Netwerk of in een Natura 2000-gebied.";
  }
}

/* ------------------------------------------------------------------ */
/* Luchtfoto's per jaar (Digitaal Vlaanderen, winteropnames)           */
/* ------------------------------------------------------------------ */

let lagenCache = null;

/** Beschikbare jaarlagen, bv. [{ jaar: 2016, laag: "OMWRGB16VL" }, ...]. */
export async function luchtfotoLagen(opts = {}) {
  if (lagenCache) return lagenCache;
  const xml = await haal(`${GEO}OMW/wms?service=WMS&request=GetCapabilities`, opts);
  const jaren = new Set();
  for (const m of xml.matchAll(/<Name>OMWRGB(\d{2})VL<\/Name>/g)) jaren.add(2000 + Number(m[1]));
  lagenCache = [...jaren].sort((a, b) => a - b).map((jaar) => ({ jaar, laag: `OMWRGB${String(jaar).slice(2)}VL` }));
  return lagenCache;
}

/** URL van een luchtfoto. kader = [minLon, minLat, maxLon, maxLat]. */
export function luchtfotoUrl(laag, kader, breedte = 480, hoogte = breedte) {
  const [minLon, minLat, maxLon, maxLat] = kader;
  return (
    `${GEO}OMW/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${laag}&STYLES=` +
    `&CRS=EPSG:4326&BBOX=${minLat},${minLon},${maxLat},${maxLon}` +
    `&WIDTH=${Math.round(breedte)}&HEIGHT=${Math.round(hoogte)}&FORMAT=image/jpeg`
  );
}

/** Perceelcontour als SVG-pad in de pixelruimte van de luchtfoto. */
export function contourPad(geometrie, kader, breedte, hoogte = breedte) {
  const [minLon, minLat, maxLon, maxLat] = kader;
  const px = ([lon, lat]) =>
    `${(((lon - minLon) / (maxLon - minLon)) * breedte).toFixed(1)} ${(((maxLat - lat) / (maxLat - minLat)) * hoogte).toFixed(1)}`;
  return polygonen(geometrie)
    .flatMap((poly) => poly.map((ring) => `M ${ring.map(px).join(" L ")} Z`))
    .join(" ");
}

/** Vierkant kader (in meter) rond het perceel, met marge. */
export function luchtfotoKader(P, marge = 15) {
  const bb = vergroot(P.kader, marge);
  const midLat = (bb[1] + bb[3]) / 2;
  const kx = 111320 * Math.cos(midLat * RAD);
  const ky = 110574;
  const b = (bb[2] - bb[0]) * kx;
  const h = (bb[3] - bb[1]) * ky;
  const zijde = Math.max(b, h);
  const cx = (bb[0] + bb[2]) / 2;
  const cy = (bb[1] + bb[3]) / 2;
  return [cx - zijde / 2 / kx, cy - zijde / 2 / ky, cx + zijde / 2 / kx, cy + zijde / 2 / ky];
}

async function luchtfotoReeks(P, opts = {}) {
  const lagen = await luchtfotoLagen(opts);
  const kader = luchtfotoKader(P);
  const breedte = 360;
  return {
    kader,
    breedte,
    contour: contourPad(P.geometrie, kader, breedte),
    fotos: lagen.map(({ jaar, laag }) => ({ jaar, laag, url: luchtfotoUrl(laag, kader, breedte) })),
  };
}

/* ------------------------------------------------------------------ */
/* Definities en uitvoering                                            */
/* ------------------------------------------------------------------ */

export const RUBRIEKEN = ["Water", "Ruimtelijke ordening", "Ligging", "Bodem en natuur"];

export const CHECKS = [
  {
    key: "overstroming",
    rubriek: "Water",
    titel: "Overstromingsgevoeligheid",
    bron: "VMM – informatieplicht overstromingsgevoeligheid (Waterinfo)",
    run: checkOverstroming,
    reserve: (P) => ({ label: "Overstromingsrapport (Waterinfo)", url: `https://www.waterinfo.be/informatieplicht?capakey=${P.capakey}` }),
  },
  {
    key: "bestemming",
    rubriek: "Ruimtelijke ordening",
    titel: "Bestemming",
    bron: "Departement Omgeving – gewestplan, RUP's en BPA's (DSI)",
    run: checkBestemming,
    reserve: () => ({ label: "Digitale Stedenbouwkundige Informatie (DSI)", url: "https://dsi.omgeving.vlaanderen.be/" }),
  },
  {
    key: "rooilijn",
    rubriek: "Ruimtelijke ordening",
    titel: "Rooilijn en onteigening",
    bron: "Departement Omgeving – rooilijn- en onteigeningsplannen in RUP's en BPA's (DSI)",
    run: checkRooilijn,
    reserve: () => ({ label: "Digitale Stedenbouwkundige Informatie (DSI)", url: "https://dsi.omgeving.vlaanderen.be/" }),
  },
  {
    key: "voorkoop",
    rubriek: "Ruimtelijke ordening",
    titel: "Recht van voorkoop",
    bron: "Digitaal Vlaanderen – Vlaamse voorkooprechten",
    run: checkVoorkoop,
    reserve: (P) => ({ label: "Recht van voorkoop (Geopunt)", url: `https://www.geopunt.be/recht-van-voorkoop?perceel=${P.capakey}` }),
  },
  {
    key: "erfgoed",
    rubriek: "Ruimtelijke ordening",
    titel: "Onroerend erfgoed",
    bron: "Agentschap Onroerend Erfgoed – aanduidingsobjecten en inventaris",
    run: checkErfgoed,
    reserve: () => ({ label: "Geoportaal Onroerend Erfgoed", url: "https://geo.onroerenderfgoed.be/" }),
  },
  {
    key: "geluid",
    rubriek: "Ligging",
    titel: "Geluidsbelasting",
    bron: "Departement Omgeving – strategische geluidsbelastingkaarten 2021",
    run: checkGeluid,
    reserve: (P) => geluidKaartLink(P),
  },
  {
    key: "wegen",
    rubriek: "Ligging",
    titel: "Ontsluiting",
    bron: "Digitaal Vlaanderen – Wegenregister",
    run: checkWegen,
  },
  {
    key: "mobiscore",
    rubriek: "Ligging",
    titel: "Mobiscore",
    bron: "Departement Omgeving – Mobiscore per hectare",
    run: checkMobiscore,
    reserve: () => ({ label: "Mobiscore", url: "https://mobiscore.omgeving.vlaanderen.be/" }),
  },
  {
    key: "bodem",
    rubriek: "Bodem en natuur",
    titel: "Bodem",
    bron: "OVAM – uitspraken bodemonderzoeken",
    run: checkBodem,
    reserve: () => ({ label: "Bodemverontreinigingsverkenner (OVAM)", url: "https://www.dov.vlaanderen.be/portaal/?module=bodemverontreinigingsverkenner" }),
  },
  {
    key: "natuur",
    rubriek: "Bodem en natuur",
    titel: "Natuurgebieden",
    bron: "Agentschap Natuur en Bos – VEN en Natura 2000",
    run: checkNatuur,
  },
];

function nieuweCheck(def) {
  return {
    key: def.key,
    rubriek: def.rubriek,
    titel: def.titel,
    bron: def.bron,
    status: STATUS.ONBEKEND,
    samenvatting: "",
    details: [],
    links: [],
    rapportzin: "",
    inRapport: true,
  };
}

function tel(checks) {
  const t = { ok: 0, info: 0, aandacht: 0, onbekend: 0 };
  for (const c of checks) t[c.status] = (t[c.status] || 0) + 1;
  return t;
}

/**
 * Voert alle checks uit voor één perceel.
 * @param {{capakey?: string, adres?: string, lat?: number, lon?: number}} invoer
 * @param {{signal?: AbortSignal, onProgress?: (check) => void, alleen?: string[]}} opties
 */
export async function runOmgevingscheck(invoer, opties = {}) {
  const P = await zoekPerceel(invoer, opties);
  const defs = opties.alleen ? CHECKS.filter((d) => opties.alleen.includes(d.key)) : CHECKS;

  const fotosBelofte = luchtfotoReeks(P, opties).catch(() => null);
  const checks = await Promise.all(
    defs.map(async (def) => {
      const c = nieuweCheck(def);
      try {
        await def.run(P, c, opties);
      } catch (e) {
        if (opties.signal && opties.signal.aborted) throw e;
        c.status = STATUS.ONBEKEND;
        c.samenvatting = "Bron niet bereikbaar";
        c.details = [`De bron gaf geen bruikbaar antwoord (${(e && e.message) || e}). Controleer manueel via de officiële bron.`];
        c.links = def.reserve ? [def.reserve(P)] : [];
        c.rapportzin = "";
        c.inRapport = false;
        c.fout = String((e && e.message) || e);
      }
      c.links = uniekeLinks(c.links || []);
      if (opties.onProgress) opties.onProgress(c);
      return c;
    })
  );

  return {
    versie: OMGEVINGSCHECK_VERSIE,
    uitgevoerdOp: new Date().toISOString(),
    perceel: {
      capakey: P.capakey,
      adressen: P.adressen,
      zoekadres: P.zoekadres || null,
      gemeente: P.gemeente,
      niscode: P.niscode,
      afdeling: P.afdeling,
      sectie: P.sectie,
      perceelnummer: P.perceelnummer,
      oppervlakte: P.oppervlakte,
      centrum: P.centrum,
      kader: P.kader,
      geometrie: P.geometrie,
    },
    checks,
    telling: tel(checks),
    luchtfotos: await fotosBelofte,
  };
}
