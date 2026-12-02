/*
 * rapport.js — zet het resultaat van de Omgevingscheck om naar rapportinhoud.
 *
 * - rapportRijen(res): rijen voor een tabel (rubriek, onderwerp, resultaat, toelichting, bron)
 * - rapportTekst(res): doorlopende tekst in paragrafen, klaar voor het taxatieverslag
 * - rapportHTML(res):  een HTML-tabel met inleiding en voorbehoud, voor HTML→Word/PDF-export
 *
 * Alleen checks met inRapport !== false komen in het rapport. Checks waarvan de bron
 * niet bereikbaar was ("onbekend") worden standaard weggelaten.
 */

import { STATUS, RUBRIEKEN, datumNL, luchtfotoUrl } from "./omgevingscheck.js";
import { kaartVoorCheck, kaartInRapport, lagenVoorVerslag, schaalbalk } from "./kaarten.js";

export const STATUS_LABEL = {
  [STATUS.AANDACHT]: "Aandachtspunt",
  [STATUS.INFO]: "Ter info",
  [STATUS.OK]: "In orde",
  [STATUS.ONBEKEND]: "Niet gecontroleerd",
};

export const VOORBEHOUD =
  "Deze gegevens komen uit openbare databanken van de Vlaamse overheid en werden niet ter plaatse of bij de gemeente gecontroleerd. " +
  "Ze vervangen de vastgoedinlichtingen, het bodemattest, het EPC en andere verplichte attesten niet. " +
  "Bij tegenstrijdigheid hebben de officiële documenten voorrang.";

export function rapportRijen(res, { metOnbekend = false } = {}) {
  if (!res || !Array.isArray(res.checks)) return [];
  return res.checks
    .filter((c) => c.inRapport !== false && (metOnbekend || c.status !== STATUS.ONBEKEND))
    .map((c) => ({
      key: c.key,
      rubriek: c.rubriek,
      onderwerp: c.titel,
      status: c.status,
      statusLabel: STATUS_LABEL[c.status] || c.status,
      resultaat: c.samenvatting,
      toelichting: c.rapportzin || c.samenvatting,
      bron: c.bron,
    }));
}

export function rapportTekst(res, opties = {}) {
  const rijen = rapportRijen(res, opties);
  if (!rijen.length) return "";
  const p = res.perceel || {};
  const adres = (p.adressen && p.adressen[0]) || p.zoekadres || "";
  const delen = [
    `Op ${datumNL(res.uitgevoerdOp)} werden voor het perceel ${p.capakey}${adres ? ` (${adres})` : ""} de openbare databanken van de Vlaamse overheid geraadpleegd.`,
  ];
  const aandacht = rijen.filter((r) => r.status === STATUS.AANDACHT);
  if (aandacht.length) {
    delen.push(`Aandachtspunten: ${aandacht.map((r) => r.onderwerp.toLowerCase()).join(", ")}.`);
  }
  delen.push(...rijen.map((r) => r.toelichting).filter(Boolean));
  delen.push(VOORBEHOUD);
  return delen.join("\n\n");
}

const esc = (s) =>
  String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export function rapportHTML(res, opties = {}) {
  const rijen = rapportRijen(res, opties);
  if (!rijen.length) return "";
  const p = res.perceel || {};
  const adres = (p.adressen && p.adressen[0]) || p.zoekadres || "";
  const kop = `<p>Op ${esc(datumNL(res.uitgevoerdOp))} werden voor het perceel ${esc(p.capakey)}${
    adres ? ` (${esc(adres)})` : ""
  } de volgende openbare databanken van de Vlaamse overheid geraadpleegd.</p>`;
  const tabel =
    `<table style="width:100%;border-collapse:collapse;font-size:10pt">` +
    `<thead><tr>` +
    ["Onderwerp", "Resultaat", "Toelichting", "Bron"]
      .map((h) => `<th style="text-align:left;border-bottom:1px solid #999;padding:4px">${h}</th>`)
      .join("") +
    `</tr></thead><tbody>` +
    rijen
      .map(
        (r) =>
          `<tr>` +
          `<td style="vertical-align:top;padding:4px;border-bottom:1px solid #ddd"><strong>${esc(r.onderwerp)}</strong><br>${esc(r.statusLabel)}</td>` +
          `<td style="vertical-align:top;padding:4px;border-bottom:1px solid #ddd">${esc(r.resultaat)}</td>` +
          `<td style="vertical-align:top;padding:4px;border-bottom:1px solid #ddd">${esc(r.toelichting)}</td>` +
          `<td style="vertical-align:top;padding:4px;border-bottom:1px solid #ddd;color:#555">${esc(r.bron)}</td>` +
          `</tr>`
      )
      .join("") +
    `</tbody></table>`;
  return `${kop}${tabel}<p style="font-size:9pt;color:#555">${esc(VOORBEHOUD)}</p>`;
}

/* ------------------------------------------------------------------ */
/* Voor het verslag van de app (rapport/bouwers.js)                    */
/* ------------------------------------------------------------------ */
// Toegevoegd bij de inbouw in de app en in december 2026 herwerkt voor een verzorgder beeld:
//   - een korte samenvatting (aantal per status, de aandachtspunten bij naam);
//   - een tabel per rubriek met een statuslabel per onderwerp en de bron onder de bevinding;
//   - genummerde figuren, twee per rij: de aangevinkte themakaarten en de recentste luchtfoto,
//     elk met de perceelgrens, een schaalbalk en een noordpijl;
//   - het voorbehoud in een kader.
// Afbeeldingen komen van de kaartdiensten van de overheid (zoals de kadasterkaart van CadGIS). Van
// een themakaart gaan enkel de lagen mee die in de app effectief laadden (lagenVoorVerslag), zodat
// er nooit een gebroken afbeelding in de PDF staat. Laag, kader en contour komen uit het dossier en
// worden gecontroleerd voor ze in een src- of d-attribuut belanden.
const geldigeLaag = (laag) => /^OMWRGB\d{2}VL$/.test(String(laag || ""));
const geldigKader = (k) => Array.isArray(k) && k.length === 4 && k.every((x) => typeof x === "number" && Number.isFinite(x));
const geldigeContour = (c) => typeof c === "string" && /^[MLZ0-9.\s-]*$/.test(c);
const geldigeKleur = (k) => (/^#[0-9a-f]{3,8}$/i.test(String(k || "")) ? k : "#8C6A2F");

// statuskleuren voor papier (los van het thema van de app)
const STATUS_DRUK = {
  [STATUS.AANDACHT]: { kleur: "#9A3B2E", achtergrond: "#F7E9E6" },
  [STATUS.INFO]: { kleur: "#7A5C25", achtergrond: "#F3EDE0" },
  [STATUS.OK]: { kleur: "#2F5B4F", achtergrond: "#E4EEEB" },
  [STATUS.ONBEKEND]: { kleur: "#5F5D57", achtergrond: "#EEEDE9" },
};
const INKT = "#1A1C1E";
const ZACHT = "#5F636B";
const LIJN = "#DDD8CA";

export function luchtfotoVoorVerslag(res) {
  if (!res || res.luchtfotoInRapport === false) return null;
  const lf = res.luchtfotos;
  if (!lf || !Array.isArray(lf.fotos) || !lf.fotos.length || !geldigKader(lf.kader)) return null;
  const foto = lf.fotos.reduce((a, b) => (b.jaar > a.jaar ? b : a));
  if (!geldigeLaag(foto.laag)) return null;
  const breedte = Number(lf.breedte) > 0 ? Number(lf.breedte) : 360;
  return { jaar: Number(foto.jaar), url: luchtfotoUrl(foto.laag, lf.kader, 720), breedte, kader: lf.kader, contour: geldigeContour(lf.contour) ? lf.contour : "" };
}

const statusLabelHtml = (status) => {
  const s = STATUS_DRUK[status] || STATUS_DRUK[STATUS.ONBEKEND];
  return `<span style="display:inline-block;padding:2px 8px;border-radius:10px;font-size:10.5px;font-weight:600;letter-spacing:.02em;white-space:nowrap;color:${s.kleur};background:${s.achtergrond};">${esc(STATUS_LABEL[status] || status)}</span>`;
};

// schaalbalk en noordpijl als HTML bovenop een figuur
function aanduidingHtml(kader) {
  const schaal = schaalbalk(kader);
  const noord = `<div style="position:absolute;top:6px;right:6px;padding:3px 4px 2px;border-radius:4px;background:rgba(255,255,255,.9);text-align:center;line-height:1;">` +
    `<svg viewBox="0 0 20 26" width="11" height="14" style="display:block;margin:0 auto;"><path d="M10 1 L17 22 L10 17 L3 22 Z" fill="${INKT}"/><path d="M10 1 L10 17 L3 22 Z" fill="#fff"/></svg>` +
    `<div style="font-size:8px;font-weight:700;color:${INKT};">N</div></div>`;
  const balk = schaal
    ? `<div style="position:absolute;left:6px;bottom:6px;width:${schaal.pct}%;padding:3px 5px 2px;border-radius:4px;background:rgba(255,255,255,.9);box-sizing:content-box;">` +
      `<div style="height:4px;border:1.5px solid ${INKT};border-top:none;box-sizing:border-box;"></div>` +
      `<div style="font-size:8.5px;font-weight:600;color:${INKT};line-height:1;margin-top:2px;">${esc(schaal.label)}</div></div>`
    : "";
  return noord + balk;
}

const laagImg = (src, stijl = "") => `<img src="${esc(src)}" alt="" style="position:absolute;top:0;left:0;width:100%;height:100%;display:block;${stijl}" />`;
const contourSvg = (breedte, contour) => (contour
  ? `<svg viewBox="0 0 ${breedte} ${breedte}" preserveAspectRatio="none" style="position:absolute;top:0;left:0;width:100%;height:100%;"><path d="${esc(contour)}" fill="none" stroke="#E0362C" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>`
  : "");

function figuurHtml({ nummer, titel, onderschrift, beeld }) {
  return `<div style="page-break-inside:avoid;break-inside:avoid;">` +
    `<div style="position:relative;width:100%;aspect-ratio:1 / 1;border:1px solid ${LIJN};border-radius:4px;overflow:hidden;background:#F4F3EF;">${beeld}</div>` +
    `<div style="margin-top:5px;font-size:11px;line-height:1.4;color:${INKT};"><strong>Figuur ${nummer}</strong> · ${esc(titel)}</div>` +
    `<div style="font-size:10px;line-height:1.4;color:${ZACHT};">${esc(onderschrift)}</div></div>`;
}

export function omgevingVerslagHtml(res, { kleur } = {}) {
  const rijen = rapportRijen(res);
  if (!rijen.length) return "";
  const accent = geldigeKleur(kleur);
  const p = res.perceel || {};
  const adres = (p.adressen && p.adressen[0]) || p.zoekadres || "";

  const inleiding = `<p style="font-size:13px;line-height:1.55;margin:0 0 10px 0;color:${INKT};">Op ${esc(datumNL(res.uitgevoerdOp))} werden voor het perceel ` +
    `<strong>${esc(p.capakey)}</strong>${adres ? ` (${esc(adres)})` : ""} de openbare databanken van de Vlaamse overheid geraadpleegd. ` +
    `Hieronder volgen de bevindingen per onderwerp${(res.kaarten && Object.values(res.kaarten).some((k) => k && k.inRapport)) || luchtfotoVoorVerslag(res) ? ", met de bijhorende kaarten" : ""}.</p>`;

  // samenvatting: aantal per status en de aandachtspunten bij naam
  const tel = (st) => rijen.filter((r) => r.status === st).length;
  const aandacht = rijen.filter((r) => r.status === STATUS.AANDACHT);
  const cel = (st, label) => {
    const s = STATUS_DRUK[st];
    return `<td style="width:33%;padding:8px 10px;border-left:3px solid ${s.kleur};background:${s.achtergrond};">` +
      `<span style="font-size:17px;font-weight:700;color:${s.kleur};">${tel(st)}</span> <span style="font-size:11.5px;color:${INKT};">${label}</span></td>`;
  };
  const samenvatting = `<table style="width:100%;border-collapse:separate;border-spacing:6px 0;margin:0 -6px 6px -6px;"><tr>` +
    cel(STATUS.AANDACHT, tel(STATUS.AANDACHT) === 1 ? "aandachtspunt" : "aandachtspunten") + cel(STATUS.INFO, "ter info") + cel(STATUS.OK, "in orde") +
    `</tr></table>` +
    (aandacht.length
      ? `<p style="font-size:12px;line-height:1.5;margin:0 0 14px 0;color:${INKT};"><strong>Aandachtspunten:</strong> ${esc(aandacht.map((r) => r.onderwerp.toLowerCase()).join(", "))}.</p>`
      : `<p style="font-size:12px;line-height:1.5;margin:0 0 14px 0;color:${ZACHT};">Geen aandachtspunten in de geraadpleegde bronnen.</p>`);

  // per deeldomein (rubriek): eerst de bevindingen, meteen daaronder de aangevinkte kaarten van
  // dat deeldomein, twee per rij. De luchtfoto hoort bij "Ligging". Figuren doorlopend genummerd.
  const th = (t, extra = "") => `<th style="text-align:left;padding:0 10px 6px 0;font-size:10.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:${ZACHT};border-bottom:1.5px solid ${accent};${extra}">${esc(t)}</th>`;
  const td = `vertical-align:top;padding:8px 10px 8px 0;border-bottom:1px solid #ECE8DF;`;
  const kolommen = `<colgroup><col style="width:27%;"><col><col style="width:15%;"></colgroup>`;
  const rijHtml = (r) => `<tr style="page-break-inside:avoid;break-inside:avoid;">` +
    `<td style="${td}font-size:12.5px;font-weight:600;color:${INKT};">${esc(r.onderwerp)}</td>` +
    `<td style="${td}font-size:12.5px;line-height:1.5;color:${INKT};">${esc(r.toelichting)}<div style="margin-top:3px;font-size:10px;color:${ZACHT};">Bron: ${esc(r.bron)}</div></td>` +
    `<td style="${td}padding-right:0;text-align:right;">${statusLabelHtml(r.status)}</td></tr>`;

  const figuurVoorCheck = (c) => {
    if (c.inRapport === false || c.status === STATUS.ONBEKEND || !kaartInRapport(res, c.key)) return null;
    const k = kaartVoorCheck(res, c, { breedte: 640 });
    if (!k || !geldigeContour(k.contour)) return null;
    const lagen = lagenVoorVerslag(res, k);
    if (!lagen.length) return null;
    return {
      titel: c.titel,
      onderschrift: `${lagen.map((l) => l.titel).join(", ")} (${[...new Set(lagen.map((l) => l.bron).filter(Boolean))].join(", ")}). Rode lijn: perceelgrens.`,
      beeld: (k.ondergrond ? laagImg(k.ondergrond, "filter:grayscale(.55);opacity:.6;") : "") + laagImg(k.percelen) +
        lagen.map((l) => laagImg(l.url, "opacity:.68;")).join("") + contourSvg(k.breedte, k.contour) + aanduidingHtml(k.kader),
    };
  };
  const lf = luchtfotoVoorVerslag(res);
  const luchtfotoFiguur = lf && {
    titel: `Luchtfoto ${lf.jaar}`,
    onderschrift: "Winteropname (Digitaal Vlaanderen). Rode lijn: perceelgrens volgens het kadaster.",
    beeld: `<img src="${esc(lf.url)}" alt="Luchtfoto ${lf.jaar}" style="position:absolute;top:0;left:0;width:100%;height:100%;display:block;" />` +
      contourSvg(lf.breedte, lf.contour) + aanduidingHtml(lf.kader),
  };

  let nummer = 0;
  const figurenRaster = (figuren) => {
    if (!figuren.length) return "";
    const genummerd = figuren.map((f) => figuurHtml({ ...f, nummer: ++nummer }));
    const rijenF = [];
    for (let i = 0; i < genummerd.length; i += 2) rijenF.push(genummerd.slice(i, i + 2));
    return `<table style="width:100%;border-collapse:collapse;table-layout:fixed;margin:12px 0 4px 0;">` +
      rijenF.map((r) => `<tr>${r.map((f, j) => `<td style="width:50%;vertical-align:top;padding:0 ${j === 0 ? "10px" : "0"} 14px ${j === 1 ? "10px" : "0"};">${f}</td>`).join("")}${r.length < 2 ? `<td style="width:50%;"></td>` : ""}</tr>`).join("") +
      `</table>`;
  };

  let luchtfotoGeplaatst = false;
  let kopGetoond = false;
  const deeldomeinen = RUBRIEKEN.map((rub) => {
    const lijst = rijen.filter((r) => r.rubriek === rub);
    if (!lijst.length) return "";
    const figuren = (res.checks || []).filter((c) => c.rubriek === rub).map(figuurVoorCheck).filter(Boolean);
    if (rub === "Ligging" && luchtfotoFiguur) { figuren.push(luchtfotoFiguur); luchtfotoGeplaatst = true; }
    return `<div style="margin:0 0 10px 0;">` +
      `<div style="padding:12px 0 6px 0;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${accent};page-break-after:avoid;break-after:avoid;">${esc(rub)}</div>` +
      `<table style="width:100%;border-collapse:collapse;table-layout:fixed;margin:0;">${kolommen}` +
      // de kolomkoppen enkel boven het eerste deeldomein; daarna lijnen de kolommen gewoon uit
      (kopGetoond ? "" : (kopGetoond = true, `<tr>${th("Onderwerp")}${th("Bevinding")}${th("Status", "text-align:right;padding-right:0;")}</tr>`)) +
      lijst.map(rijHtml).join("") + `</table>` + figurenRaster(figuren) + `</div>`;
  }).join("");
  const restFiguren = !luchtfotoGeplaatst && luchtfotoFiguur ? figurenRaster([luchtfotoFiguur]) : "";

  const voorbehoud = `<div style="margin:2px 0 18px 0;padding:9px 12px;border:1px solid ${LIJN};border-left:3px solid ${accent};border-radius:3px;font-size:10.5px;line-height:1.5;color:${ZACHT};">` +
    `<strong style="color:${INKT};">Voorbehoud.</strong> ${esc(VOORBEHOUD)}</div>`;

  return inleiding + samenvatting + deeldomeinen + restFiguren + voorbehoud;
}
