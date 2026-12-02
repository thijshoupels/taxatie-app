// Tests voor de Omgevingscheck (december 2026): de aangeleverde module (omgevingscheck/), de
// voorstellen voor de velden (domein/omgevingVoorstellen.js), het paneel op het tabblad Markt en de
// tabel + luchtfoto in het verslag. De bronnen van de Vlaamse overheid worden hier nagebootst
// (fetch), zodat de tests niet van het internet afhangen.
//
// Draai met: npm test (of "npx vitest" tijdens het ontwikkelen, voor een watch-modus).
import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initialData, HUISSTIJLEN, OPTS } from "../constants.js";
import { berekenWaardering } from "../domein/waardering.js";
import { buildPrintHtml } from "../rapport/bouwers.js";
import { runOmgevingscheck, normCapakey, veiligeUrl, STATUS } from "../omgevingscheck/omgevingscheck.js";
import { omgevingVerslagHtml, luchtfotoVoorVerslag } from "../omgevingscheck/rapport.js";
import { checkHoortBijPerceel, voorstellenUitCheck, voorstelToegepast, wijzigingenVoor, gewestplanOptie } from "../domein/omgevingVoorstellen.js";
import { OmgevingscheckPaneel } from "../omgevingscheck/OmgevingscheckPaneel.jsx";
import { themaLagen, kaartVoorCheck, kaartenVoor, kaartInRapport, getMapUrl } from "../omgevingscheck/kaarten.js";

const KEY = "46026B0581/00C000";
// een perceel van ongeveer 21 × 22 m in Tielrode
const [X0, Y0, X1, Y1] = [4.2100, 51.1200, 4.2103, 51.1202];
const VIERKANT = { type: "Polygon", coordinates: [[[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1], [X0, Y0]]] };
const GROOT = { type: "Polygon", coordinates: [[[X0 - 0.01, Y0 - 0.01], [X1 + 0.01, Y0 - 0.01], [X1 + 0.01, Y1 + 0.01], [X0 - 0.01, Y1 + 0.01], [X0 - 0.01, Y0 - 0.01]]] };
const fc = (features) => JSON.stringify({ type: "FeatureCollection", features });

const echteFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = echteFetch; });

// nagebootste bronnen; "kapot" = lagen die een HTTP-fout geven
function bootsBronnenNa({ kapot = [], linkUrl = "https://www.ruimtelijkeordening.be/voorschriften/1" } = {}) {
  const gevraagd = [];
  globalThis.fetch = async (url) => {
    gevraagd.push(url);
    const ok = (body) => ({ ok: true, status: 200, text: async () => body });
    if (kapot.some((k) => url.includes(k))) return { ok: false, status: 500, text: async () => "" };
    if (url.includes("capakey/v2/parcel/")) {
      return ok(JSON.stringify({ capakey: KEY, adres: ["Oude Heirbaan 27, 9140 Temse"], municipalityName: "Temse", departmentName: "TEMSE 4 AFD/TIELRODE/",
        geometry: { shape: JSON.stringify(VIERKANT), center: JSON.stringify({ type: "Point", coordinates: [(X0 + X1) / 2, (Y0 + Y1) / 2] }) } }));
    }
    if (url.includes("watertoets")) return ok(JSON.stringify({ perceelScore: 1, gebouwScore: 0, perceelScores: { pluviaal: 1 }, gebouwScores: {}, zones: {} }));
    if (url.includes("typeNames=lu:lu_gwp_gv")) {
      return ok(fc([{ type: "Feature", geometry: GROOT, properties: { categorie: "WON", svnaam: "woongebieden met landelijk karakter", fase: "BG",
        naam: "origineel gewestplan Sint-Niklaas-Lokeren", svidlink: linkUrl, algplanid: "GWP1", svid: "1" } }]));
    }
    if (url.includes("typeNames=RVV:Rvvnr")) {
      return ok(fc([{ type: "Feature", geometry: GROOT, properties: { BGUNST: "Natuurpunt", BDRVV: "2019-03-01", EDRVV: "1900-01-01" } }]));
    }
    if (url.includes("Wegenregister")) {
      return ok(fc([{ type: "Feature", geometry: { type: "LineString", coordinates: [[X0 - 0.001, Y0 - 0.00003], [X1 + 0.001, Y0 - 0.00003]] },
        properties: { linkerstraatnaam: "Oude Heirbaan", wegcategorie: "lokale ontsluitingsweg", morfologischeWegklasse: "enkelvoudige rijbaan", labelWegbeheerder: "Temse", wegsegmentstatus: "in gebruik" } }]));
    }
    if (url.includes("ni_mobiscore_ha")) return ok(JSON.stringify({ features: [{ properties: { mobiscore: 7.43 } }] }));
    if (url.includes("OMW/wms?service=WMS&request=GetCapabilities")) {
      return ok("<Layer><Name>OMWRGB21VL</Name></Layer><Layer><Name>OMWRGB24VL</Name></Layer><Layer><Name>OMWRGB23VL</Name></Layer>");
    }
    if (url.includes("wfs?")) return ok(fc([]));
    return { ok: false, status: 404, text: async () => "" };
  };
  return gevraagd;
}

describe("de aangeleverde module", () => {
  it("herkent een CaPaKey in de gangbare schrijfwijzen", () => {
    expect(normCapakey("46026B0581/00C000")).toBe(KEY);
    expect(normCapakey("46026b0581-00c000")).toBe(KEY);
    expect(normCapakey(" 46026B0581 00C000 ")).toBe(KEY);
    expect(normCapakey("Oude Heirbaan 27")).toBe(null);
  });

  it("laat enkel gewone https-links door", () => {
    expect(veiligeUrl("https://dsi.omgeving.vlaanderen.be/")).toBe("https://dsi.omgeving.vlaanderen.be/");
    expect(veiligeUrl("javascript:alert(1)")).toBe(null);
    expect(veiligeUrl("http://voorbeeld.be")).toBe(null);
    expect(veiligeUrl('https://x.be/"><script>')).toBe(null);
  });

  it("voert alle checks uit; een bron die wegvalt geeft 'niet gecontroleerd' en komt niet in het rapport", async () => {
    bootsBronnenNa({ kapot: ["ps:ps_ven"] });
    const res = await runOmgevingscheck({ capakey: "46026B0581-00C000" });
    const s = Object.fromEntries(res.checks.map((c) => [c.key, c.status]));
    expect(res.perceel.capakey).toBe(KEY);
    expect(res.checks).toHaveLength(10);
    expect(s).toMatchObject({ overstroming: "info", bestemming: "ok", voorkoop: "aandacht", erfgoed: "ok", geluid: "ok", wegen: "ok", mobiscore: "info", bodem: "ok", natuur: "onbekend" });
    const natuur = res.checks.find((c) => c.key === "natuur");
    expect(natuur.inRapport).toBe(false);
    expect(res.luchtfotos.fotos.map((f) => f.jaar)).toEqual([2021, 2023, 2024]);
    // het resultaat is gewone JSON (gaat mee in het dossier)
    expect(JSON.parse(JSON.stringify(res)).checks).toHaveLength(10);
  });

  it("een link uit een externe databank die geen https is, wordt geweerd", async () => {
    bootsBronnenNa({ linkUrl: "javascript:alert(document.cookie)" });
    const res = await runOmgevingscheck({ capakey: KEY });
    const alleLinks = res.checks.flatMap((c) => c.links.map((l) => l.url));
    expect(alleLinks.length).toBeGreaterThan(3);
    expect(alleLinks.every((u) => u.startsWith("https://"))).toBe(true);
  });
});

describe("voorstellen voor de velden", () => {
  it("vertaalt het resultaat naar de keuzes van de app", async () => {
    bootsBronnenNa();
    const res = await runOmgevingscheck({ capakey: KEY });
    const v = Object.fromEntries(voorstellenUitCheck(res).map((x) => [x.veld, x.waarde]));
    expect(v).toEqual({ watertoetsP: "B", watertoetsG: "A", gewestplan: "Woongebied met landelijk karakter", voorkooprecht: "Ja", erfgoed: "Nee", mobiscore: "7.4" });
    // elk voorgestelde keuze bestaat in de keuzelijst van het veld
    expect(OPTS.score).toContain(v.watertoetsP);
    expect(OPTS.gewestplan).toContain(v.gewestplan);
    expect(OPTS.jaNee).toContain(v.voorkooprecht);
  });

  it("geen voorstel waar de bron niet antwoordde of het antwoord niet eenduidig is", () => {
    const res = { perceel: { capakey: KEY }, checks: [
      { key: "overstroming", status: STATUS.ONBEKEND },
      { key: "erfgoed", status: STATUS.INFO, samenvatting: "In wetenschappelijke inventaris" },
      { key: "overstroming2", status: STATUS.OK },
    ] };
    expect(voorstellenUitCheck(res)).toEqual([]);
    // geen gebouw op het perceel (gebouwScore -1): wel een P-score, geen G-score
    const zonderGebouw = { perceel: { capakey: KEY }, checks: [{ key: "overstroming", status: STATUS.OK, ruw: { perceelScore: 0, gebouwScore: -1 } }] };
    expect(voorstellenUitCheck(zonderGebouw).map((x) => x.veld)).toEqual(["watertoetsP"]);
  });

  it("gewestplanzones van Mercator naar de keuzelijst", () => {
    expect(gewestplanOptie("woongebieden")).toEqual({ gewestplan: "Woongebied" });
    expect(gewestplanOptie("woongebieden met landelijk karakter")).toEqual({ gewestplan: "Woongebied met landelijk karakter" });
    expect(gewestplanOptie("landschappelijk waardevolle agrarische gebieden")).toEqual({ gewestplan: "Landschappelijk waardevol agrarisch gebied" });
    expect(gewestplanOptie("agrarische gebieden")).toEqual({ gewestplan: "Agrarisch gebied" });
    expect(gewestplanOptie("woonuitbreidingsgebieden")).toEqual({ gewestplan: "Woonuitbreidingsgebied" });
    expect(gewestplanOptie("gebieden voor ambachtelijke bedrijven en kmo's")).toEqual({ gewestplan: "Gebied voor ambachtelijke bedrijven en KMO's" });
    expect(gewestplanOptie("bosgebieden")).toEqual({ gewestplan: "Natuur-, bos- of parkgebied" });
    // wat de keuzelijst niet kent: "Andere" mét de omschrijving (verplicht in de app)
    expect(gewestplanOptie("gebieden voor service-residentie")).toEqual({ gewestplan: "Andere", gewestplanAndere: "Gebieden voor service-residentie" });
    for (const z of ["woongebieden", "agrarische gebieden", "industriegebieden", "recreatiegebieden", "woonparken", "dienstverleningsgebieden"]) {
      expect(OPTS.gewestplan).toContain(gewestplanOptie(z).gewestplan);
    }
  });

  it("toegepast of niet; overnemen zet ook de bijkomende velden", () => {
    const mobi = { veld: "mobiscore", waarde: "7.4" };
    expect(voorstelToegepast({ mobiscore: "7,4" }, mobi)).toBe(true);
    expect(voorstelToegepast({ mobiscore: "" }, mobi)).toBe(false);
    const ander = { veld: "gewestplan", waarde: "Andere", extra: { gewestplanAndere: "Service-residentie" } };
    expect(voorstelToegepast({ gewestplan: "Andere", gewestplanAndere: "" }, ander)).toBe(false);
    expect(wijzigingenVoor([mobi, ander])).toEqual({ mobiscore: "7.4", gewestplan: "Andere", gewestplanAndere: "Service-residentie" });
  });

  it("een resultaat van een ander perceel of pand telt niet mee", () => {
    const res = { perceel: { capakey: KEY }, checks: [] };
    expect(checkHoortBijPerceel(res, { capakey: "46026B0581-00C000" })).toBe(true);
    expect(checkHoortBijPerceel(res, { capakey: "46026B0582/00A000" })).toBe(false);
    expect(checkHoortBijPerceel(res, { capakey: "" })).toBe(true); // opgezocht via het adres
    // een extra pand erft in het verslag de velden van het hoofdpand
    expect(checkHoortBijPerceel(res, { capakey: "", pandId: "p2" })).toBe(false);
    expect(checkHoortBijPerceel({ ...res, voorPand: "p2" }, { capakey: KEY, pandId: "p2" })).toBe(true);
    expect(checkHoortBijPerceel(null, { capakey: KEY })).toBe(false);
  });
});

describe("in het verslag", () => {
  const dossier = (res, extra = {}) => ({ ...initialData, straat: "Oude Heirbaan", nummer: "27", postcode: "9140", gemeente: "Temse", capakey: KEY, omgevingscheck: res, ...extra });

  it("tabel met de aangevinkte checks, voorbehoud en de recentste luchtfoto", async () => {
    bootsBronnenNa({ kapot: ["ps:ps_ven"] });
    const res = await runOmgevingscheck({ capakey: KEY });
    res.checks.find((c) => c.key === "geluid").inRapport = false;
    const html = omgevingVerslagHtml(res);
    expect(html).toContain("Recht van voorkoop");
    expect(html).toContain("Natuurpunt");
    expect(html).not.toContain("Geluidsbelasting"); // uitgevinkt
    expect(html).not.toContain("Natuurgebieden"); // bron niet bereikbaar
    expect(html).toContain("vervangen de vastgoedinlichtingen");
    expect(html).toContain("LAYERS=OMWRGB24VL");
    expect(html).toContain("Luchtfoto 2024");
    expect(omgevingVerslagHtml({ ...res, luchtfotoInRapport: false })).not.toContain("Luchtfoto 2024");

    const d = dossier(res);
    const verslag = buildPrintHtml(d, berekenWaardering(d), HUISSTIJLEN.houpels);
    expect(verslag).toContain("Omgevingscheck — openbare databanken");
    expect(verslag).toContain("OMWRGB24VL");
    // tegenproef: CaPaKey achteraf gewijzigd → niet in het verslag
    const anders = dossier(res, { capakey: "46026B0582/00A000" });
    expect(buildPrintHtml(anders, berekenWaardering(anders), HUISSTIJLEN.houpels)).not.toContain("Omgevingscheck");
    // zonder check: niets
    const zonder = dossier(null);
    expect(buildPrintHtml(zonder, berekenWaardering(zonder), HUISSTIJLEN.houpels)).not.toContain("Omgevingscheck");
  });

  it("gegevens uit het dossier komen niet ongecontroleerd in de HTML", () => {
    const res = {
      uitgevoerdOp: "2026-12-02T10:00:00Z", perceel: { capakey: KEY, adressen: ["<b>x</b>"] },
      checks: [{ key: "voorkoop", titel: "Recht van voorkoop", rubriek: "Ruimtelijke ordening", bron: "b", status: "ok", samenvatting: "s", rapportzin: "<img src=x onerror=alert(1)>", inRapport: true }],
      luchtfotos: { kader: [4.2, 51.1, 4.3, 51.2], breedte: 360, contour: 'M 0 0" onload="alert(1)', fotos: [{ jaar: 2024, laag: 'OMWRGB24VL"><script>' }] },
    };
    const html = omgevingVerslagHtml(res);
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>x</b>");
    expect(html).not.toContain("<script>");
    expect(luchtfotoVoorVerslag(res)).toBe(null); // ongeldige laag
    const zonderContour = luchtfotoVoorVerslag({ ...res, luchtfotos: { ...res.luchtfotos, fotos: [{ jaar: 2024, laag: "OMWRGB24VL" }] } });
    expect(zonderContour.contour).toBe(""); // ongeldige contour valt weg
  });
});

describe("het paneel op het tabblad Markt", () => {
  const set = () => () => {};
  it("toont de voorstellen met een knop Overnemen, en 'Ingevuld' waar het veld al klopt", async () => {
    bootsBronnenNa();
    const res = await runOmgevingscheck({ capakey: KEY });
    const d = { ...initialData, capakey: KEY, watertoetsP: "B", watertoetsG: "", omgevingscheck: res };
    const html = renderToStaticMarkup(React.createElement(OmgevingscheckPaneel, { d, set }));
    expect(html).toContain("Voorstellen voor de velden");
    expect(html).toContain("Overnemen");
    expect(html).toContain("Ingevuld"); // P-score staat al op B
    expect(html).toContain("Mobiscore (tabblad Ligging)");
    expect(html).toContain("Recentste luchtfoto (2024) in het rapport");
    expect(html).toContain(`value="${KEY}"`);
  });

  it("een resultaat van een ander perceel: geen voorstellen, wel de vraag om opnieuw uit te voeren", async () => {
    bootsBronnenNa();
    const res = await runOmgevingscheck({ capakey: KEY });
    const d = { ...initialData, capakey: "46026B0582/00A000", omgevingscheck: res };
    const html = renderToStaticMarkup(React.createElement(OmgevingscheckPaneel, { d, set }));
    expect(html).toContain("Voer de check opnieuw uit");
    expect(html).not.toContain("oc-voorstellen");
    expect(html).not.toContain(">Overnemen<");
  });

  it("zonder CaPaKey staat het adres klaar in het zoekveld", () => {
    const d = { ...initialData, capakey: "", straat: "Oude Heirbaan", nummer: "27", bus: "", postcode: "9140", gemeente: "Temse" };
    const html = renderToStaticMarkup(React.createElement(OmgevingscheckPaneel, { d, set }));
    expect(html).toContain('value="Oude Heirbaan 27, 9140 Temse"');
    expect(html).toContain("Check uitvoeren");
  });
});

describe("kaarten per check", () => {
  it("elke check met een kaartlaag krijgt een kaart; ontsluiting en checks zonder antwoord niet", async () => {
    bootsBronnenNa({ kapot: ["ps:ps_ven"] });
    const res = await runOmgevingscheck({ capakey: KEY });
    const sleutels = kaartenVoor(res).map((k) => k.key);
    expect(sleutels).toEqual(["overstroming", "bestemming", "rooilijn", "voorkoop", "erfgoed", "geluid", "mobiscore", "bodem"]);
    expect(themaLagen({ key: "wegen" })).toEqual([]);
    const k = kaartVoorCheck(res, res.checks.find((c) => c.key === "geluid"));
    // ondergrond = recentste luchtfoto, percelen uit Adpf, en de bbox als breedte,lengte (WMS 1.3.0, EPSG:4326)
    expect(k.ondergrond).toContain("LAYERS=OMWRGB24VL");
    expect(k.percelen).toContain("geo.api.vlaanderen.be/Adpf/wms");
    const bbox = /BBOX=([^&]+)/.exec(k.lagen[0].url)[1].split(",").map(Number);
    expect(bbox[0]).toBeGreaterThan(50); expect(bbox[1]).toBeLessThan(5);
    expect(bbox[0]).toBeLessThan(51.12); expect(bbox[2]).toBeGreaterThan(51.1202); // marge rond het perceel
    expect(k.contour.startsWith("M ")).toBe(true);
    expect(k.lagen[0].legenden[0]).toContain("REQUEST=GetLegendGraphic");
  });

  it("bestemming: naast het gewestplan ook de laag van een RUP of BPA dat er geldt", () => {
    const lagen = themaLagen({ key: "bestemming", ruw: { geldend: [{ plantype: "Gemeentelijk RUP" }, { plantype: "Gewestplan" }] } });
    expect(lagen.map((l) => l.lagen)).toEqual(["lu:lu_gwp_gv", "lu:lu_gemrup_gv"]);
    expect(getMapUrl("https://x/ows", "a,b", [4, 51, 4.1, 51.1], 100)).toContain("STYLES=%2C");
  });

  it("enkel aangevinkte kaarten komen in het verslag", async () => {
    bootsBronnenNa();
    const res = await runOmgevingscheck({ capakey: KEY });
    expect(omgevingVerslagHtml(res)).not.toContain("lu_gwp_gv");
    const met = { ...res, kaarten: { bestemming: { inRapport: true }, geluid: { inRapport: false } } };
    expect(kaartInRapport(met, "bestemming")).toBe(true);
    const html = omgevingVerslagHtml(met);
    expect(html).toContain("lu%3Alu_gwp_gv");
    expect(html).not.toContain("hh_weg_lden");
    // themalagen met alt="": een laag die niet laadt, is onzichtbaar in het verslag
    expect(html).not.toMatch(/<img[^>]*lu%3Alu_gwp_gv[^>]*alt="[^"]+"/);
    // de check zelf uitgevinkt: ook de kaart niet
    const uit = { ...met, checks: met.checks.map((c) => (c.key === "bestemming" ? { ...c, inRapport: false } : c)) };
    expect(omgevingVerslagHtml(uit)).not.toContain("lu_gwp_gv");
  });

  it("het paneel toont de kaarten in de checks en in een galerij; 'Kaart in rapport' pas na het laden", async () => {
    bootsBronnenNa();
    const res = await runOmgevingscheck({ capakey: KEY });
    const d = { ...initialData, capakey: KEY, omgevingscheck: res };
    const html = renderToStaticMarkup(React.createElement(OmgevingscheckPaneel, { d, set: () => () => {} }));
    expect(html).toContain(">Kaarten<");
    expect(html.match(/class="oc-tk"/g).length).toBeGreaterThanOrEqual(8);
    expect(html).toContain("Rvvnr"); // de kaart van de voorkooprechten
    // nog niets geladen: geen vinkje "In rapport" bij de kaarten (enkel bij de checks zelf, 10×)
    expect(html.match(/In rapport</g).length).toBe(10);
  });
});

describe("Content-Security-Policy", () => {
  it("laat de bronnen van de Omgevingscheck toe", () => {
    const csp = JSON.parse(fs.readFileSync(path.join(process.cwd(), "vercel.json"), "utf8"))
      .headers[0].headers.find((h) => h.key === "Content-Security-Policy").value;
    const connect = csp.split(";").find((x) => x.trim().startsWith("connect-src"));
    for (const host of ["https://geo.api.vlaanderen.be", "https://www.mercator.vlaanderen.be", "https://www.dov.vlaanderen.be", "https://waterinfo.vlaanderen.be"]) {
      expect(connect).toContain(host);
    }
    // luchtfoto's en kaarten
    const img = csp.split(";").find((x) => x.trim().startsWith("img-src"));
    for (const host of ["https://geo.api.vlaanderen.be", "https://www.mercator.vlaanderen.be", "https://www.dov.vlaanderen.be", "https://inspirepub.waterinfo.be"]) {
      expect(img).toContain(host);
    }
  });
});
