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

import { STATUS, datumNL, luchtfotoUrl } from "./omgevingscheck.js";
import { kaartVoorCheck, kaartInRapport } from "./kaarten.js";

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
// Toegevoegd bij de inbouw in de app: dezelfde rijen als rapportRijen, in de opmaak van het
// verslag (lettergroottes en lijnen zoals wSimpleTable in rapport/html.js), met — als de schatter
// dat aanvinkte — de recentste luchtfoto met de perceelgrens. De luchtfoto is een gewone
// afbeelding van de WMS van Digitaal Vlaanderen, net zoals de kadasterkaart een afbeelding van
// CadGIS is. Laag, kader en contour komen uit het dossier en worden streng gecontroleerd voor ze
// in een src- of d-attribuut belanden.

const geldigeLaag = (laag) => /^OMWRGB\d{2}VL$/.test(String(laag || ""));
const geldigKader = (k) => Array.isArray(k) && k.length === 4 && k.every((x) => typeof x === "number" && Number.isFinite(x));
const geldigeContour = (c) => typeof c === "string" && /^[MLZ0-9.\s-]*$/.test(c);

export function luchtfotoVoorVerslag(res) {
  if (!res || res.luchtfotoInRapport === false) return null;
  const lf = res.luchtfotos;
  if (!lf || !Array.isArray(lf.fotos) || !lf.fotos.length || !geldigKader(lf.kader)) return null;
  const foto = lf.fotos.reduce((a, b) => (b.jaar > a.jaar ? b : a));
  if (!geldigeLaag(foto.laag)) return null;
  const breedte = Number(lf.breedte) > 0 ? Number(lf.breedte) : 360;
  return { jaar: Number(foto.jaar), url: luchtfotoUrl(foto.laag, lf.kader, 720), breedte, contour: geldigeContour(lf.contour) ? lf.contour : "" };
}

export function omgevingVerslagHtml(res) {
  const rijen = rapportRijen(res);
  if (!rijen.length) return "";
  const p = res.perceel || {};
  const adres = (p.adressen && p.adressen[0]) || p.zoekadres || "";
  const th = (t, breedte) => `<th style="text-align:left;padding:6px 10px 6px 0;font-size:12px;color:#4B5160;border-bottom:1px solid #DDD8CA;${breedte ? `width:${breedte};` : ""}">${esc(t)}</th>`;
  const td = "vertical-align:top;padding:6px 10px 6px 0;border-bottom:1px dotted #DDD8CA;";
  const inleiding = `<p style="font-size:13px;line-height:1.5;margin:0 0 8px 0;">Op ${esc(datumNL(res.uitgevoerdOp))} werden voor het perceel ${esc(p.capakey)}${adres ? ` (${esc(adres)})` : ""} de volgende openbare databanken van de Vlaamse overheid geraadpleegd.</p>`;
  const tabel = `<table style="width:100%;border-collapse:collapse;margin:0 0 10px 0;"><tr>${th("Onderwerp", "30%")}${th("Resultaat")}</tr>` +
    rijen.map((r) => `<tr style="page-break-inside:avoid;break-inside:avoid;">` +
      `<td style="${td}font-size:13px;"><strong>${esc(r.onderwerp)}</strong><br><span style="font-size:11px;color:#6B6F78;">${esc(r.statusLabel)}</span></td>` +
      `<td style="${td}font-size:13px;line-height:1.5;">${esc(r.toelichting)}<br><span style="font-size:11px;color:#6B6F78;">Bron: ${esc(r.bron)}</span></td>` +
      `</tr>`).join("") + `</table>`;
  const lf = luchtfotoVoorVerslag(res);
  const foto = lf
    ? `<div style="page-break-inside:avoid;break-inside:avoid;margin:4px 0 12px 0;">` +
      `<div style="position:relative;width:100%;max-width:340px;border:1px solid #DDD8CA;border-radius:4px;overflow:hidden;">` +
      `<img src="${esc(lf.url)}" alt="Luchtfoto ${lf.jaar}" style="width:100%;display:block;aspect-ratio:1 / 1;" />` +
      (lf.contour ? `<svg viewBox="0 0 ${lf.breedte} ${lf.breedte}" preserveAspectRatio="none" style="position:absolute;top:0;left:0;width:100%;height:100%;"><path d="${esc(lf.contour)}" fill="none" stroke="#E0362C" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>` : "") +
      `</div><div style="font-size:11px;color:#6B6F78;margin-top:4px;">Luchtfoto ${lf.jaar} (Digitaal Vlaanderen, winteropname) — rode lijn: perceelgrens volgens het kadaster.</div></div>`
    : "";
  // aangevinkte themakaarten, twee per rij; de themalagen hebben alt="" zodat een laag die niet
  // laadt onzichtbaar blijft in plaats van als gebroken afbeelding in het verslag te staan
  const kaarten = (res.checks || [])
    .filter((c) => c.inRapport !== false && c.status !== STATUS.ONBEKEND && kaartInRapport(res, c.key))
    .map((c) => ({ c, k: kaartVoorCheck(res, c, { breedte: 640 }) }))
    .filter((x) => x.k && geldigeContour(x.k.contour));
  const img = (src, stijl) => `<img src="${esc(src)}" alt="" style="position:absolute;top:0;left:0;width:100%;height:100%;display:block;${stijl}" />`;
  const kaartHtml = ({ c, k }) =>
    `<td style="width:50%;vertical-align:top;padding:0 8px 12px 0;"><div style="page-break-inside:avoid;break-inside:avoid;">` +
    `<div style="position:relative;width:100%;aspect-ratio:1 / 1;border:1px solid #DDD8CA;border-radius:4px;overflow:hidden;background:#F4F3EF;">` +
    (k.ondergrond ? img(k.ondergrond, "filter:grayscale(.55);opacity:.6;") : "") + img(k.percelen, "") +
    k.lagen.map((l) => img(l.url, "opacity:.68;")).join("") +
    (k.contour ? `<svg viewBox="0 0 ${k.breedte} ${k.breedte}" preserveAspectRatio="none" style="position:absolute;top:0;left:0;width:100%;height:100%;"><path d="${esc(k.contour)}" fill="none" stroke="#E0362C" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>` : "") +
    `</div><div style="font-size:11px;line-height:1.4;color:#4B5160;margin-top:4px;"><strong>${esc(c.titel)}</strong> — ${esc(k.lagen.map((l) => l.titel).join(", "))}. Rode lijn: perceelgrens.</div></div></td>`;
  const rijen2 = [];
  for (let i = 0; i < kaarten.length; i += 2) rijen2.push(kaarten.slice(i, i + 2));
  const kaartenHtml = kaarten.length
    ? `<table style="width:100%;border-collapse:collapse;margin:4px 0 6px 0;">${rijen2.map((r) => `<tr>${r.map(kaartHtml).join("")}${r.length < 2 ? '<td style="width:50%;"></td>' : ""}</tr>`).join("")}</table>`
    : "";
  return inleiding + tabel + kaartenHtml + foto + `<p style="font-size:11px;line-height:1.5;color:#6B6F78;margin:0 0 16px 0;">${esc(VOORBEHOUD)}</p>`;
}
