// ----------------------------------------------------------------------------
// omgevingscheck/kaarten.js — een kaart per check van de Omgevingscheck
// ----------------------------------------------------------------------------
// Per check een kaartbeeld van het perceel en zijn omgeving, opgebouwd uit gestapelde WMS-
// afbeeldingen (allemaal openbare kaartdiensten van de Vlaamse overheid):
//   1. ondergrond: de recentste luchtfoto (Digitaal Vlaanderen, OMW), vaal gemaakt;
//   2. de kadastrale percelen (Adpf, zoals de kadasterkaart elders in de app);
//   3. de themalaag van de check (gewestplan, geluid, VEN, …), half doorzichtig;
//   4. de perceelgrens in het rood (SVG), net als bij de luchtfoto's.
// Grotendeels dezelfde lagen die de check zelf via WFS bevraagt — bij GeoServer heten de lagen
// in WMS en WFS gelijk. De overstromingskaarten komen van de INSPIRE-diensten van Waterinfo
// (laag "0"). Een laag die niet laadt, valt in de app gewoon weg (zie OmgevingscheckPaneel.jsx)
// en is in het verslag onzichtbaar (alt="" op de themalagen).
// Niets hier wordt in het dossier bewaard behalve de keuze "kaart in rapport" per check: de
// url's volgen uit het bewaarde perceel (kader en contour) en de check zelf.
import { luchtfotoKader, contourPad } from "./omgevingscheck.js";

const GEO = "https://geo.api.vlaanderen.be/";
const MERC = "https://www.mercator.vlaanderen.be/raadpleegdienstenmercatorpubliek/ows";
const OVAM = "https://www.dov.vlaanderen.be/geoserver/ovam/wms";
const WATERINFO = "https://inspirepub.waterinfo.be/arcgis/services/informatieplicht/";

const PLAN_LAAG = {
  "Gemeentelijk RUP": "lu:lu_gemrup_gv", "Provinciaal RUP": "lu:lu_prorup_gv", "Gewestelijk RUP": "lu:lu_gewrup_gv", BPA: "lu:lu_bpa_gv",
};
const RVV = ["Rvvnr", "Rvvven", "Rvvrup", "Rvviwb", "Rvvdvw", "Rvvsbz", "Rvvhaven", "RvvRvkUkw", "RvvRvkGiw", "Rvvnir", "Rvvlir", "Rvvcp"];

// themalagen per check: [{ titel, dienst, lagen }]
export function themaLagen(c) {
  if (!c || !c.key) return [];
  switch (c.key) {
    case "overstroming":
      return [
        { titel: "Overstromingsgevoelig door hevige neerslag", dienst: `${WATERINFO}overstromingsgevoelige_gebieden_pluviaal/MapServer/WMSServer`, lagen: "0" },
        { titel: "Overstromingsgevoelig door waterlopen", dienst: `${WATERINFO}overstromingsgevoelige_gebieden_fluviaal/MapServer/WMSServer`, lagen: "0" },
      ];
    case "bestemming": {
      const plannen = [...new Set(((c.ruw && c.ruw.geldend) || []).map((z) => PLAN_LAAG[z.plantype]).filter(Boolean))];
      return [
        { titel: "Gewestplan", dienst: MERC, lagen: "lu:lu_gwp_gv" },
        ...plannen.map((laag) => ({ titel: Object.keys(PLAN_LAAG).find((k) => PLAN_LAAG[k] === laag), dienst: MERC, lagen: laag })),
      ];
    }
    case "rooilijn":
      return [{ titel: "Rooilijnen en onteigeningsplannen (RUP, BPA)", dienst: MERC, lagen: "lu:lu_gemrup_roo_ln,lu:lu_bpa_roo_ln,lu:lu_gemrup_ont_ct,lu:lu_bpa_ont_ct" }];
    case "voorkoop":
      return [{ titel: "Vlaamse voorkooprechten", dienst: `${GEO}RVV/wms`, lagen: RVV.join(",") }];
    case "erfgoed":
      return [{ titel: "Aangeduid onroerend erfgoed", dienst: MERC, lagen: "ps:ps_aandobj" }];
    case "geluid":
      return [{ titel: "Geluidsbelasting Lden 2021 (weg- en spoorverkeer)", dienst: MERC, lagen: "hh:hh_weg_lden_2021_c,hh:hh_spoor_lden_2021_c" }];
    case "mobiscore":
      return [{ titel: "Mobiscore per hectare", dienst: MERC, lagen: "ni:ni_mobiscore_ha" }];
    case "bodem":
      return [{ titel: "Uitspraken bodemonderzoeken (OVAM)", dienst: OVAM, lagen: "ovam:uitspraak_bodemonderzoeken" }];
    case "natuur":
      return [{ titel: "VEN en Natura 2000", dienst: MERC, lagen: "ps:ps_ven,ps:ps_hbtrl,ps:ps_vglrl" }];
    default:
      return [];
  }
}

// WMS 1.3.0 in EPSG:4326: de bbox in de volgorde breedte,lengte (zoals luchtfotoUrl)
export function getMapUrl(dienst, lagen, kader, breedte, { transparant = true, formaat = "image/png" } = {}) {
  const [minLon, minLat, maxLon, maxLat] = kader;
  const stijlen = String(lagen).split(",").map(() => "").join(",");
  return `${dienst}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${encodeURIComponent(lagen)}&STYLES=${encodeURIComponent(stijlen)}` +
    `&CRS=EPSG:4326&BBOX=${minLat},${minLon},${maxLat},${maxLon}&WIDTH=${Math.round(breedte)}&HEIGHT=${Math.round(breedte)}` +
    `&FORMAT=${encodeURIComponent(formaat)}&TRANSPARENT=${transparant ? "TRUE" : "FALSE"}`;
}

// legende van één laag (GeoServer en ArcGIS kennen allebei GetLegendGraphic)
export function legendeUrl(dienst, laag) {
  return `${dienst}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetLegendGraphic&FORMAT=image%2Fpng&SLD_VERSION=1.1.0&LAYER=${encodeURIComponent(laag)}`;
}

const geldigKader = (k) => Array.isArray(k) && k.length === 4 && k.every((x) => typeof x === "number" && Number.isFinite(x));

// Kaart voor één check: null als er geen themalaag is of het perceel geen kader heeft.
// "marge" in meter rond het perceel: genoeg om de zone of contour rondom te zien.
export function kaartVoorCheck(res, c, { breedte = 480, marge = 60 } = {}) {
  const lagen = themaLagen(c);
  const p = res && res.perceel;
  if (!lagen.length || !p || !geldigKader(p.kader)) return null;
  const kader = luchtfotoKader({ kader: p.kader }, marge);
  const fotos = (res.luchtfotos && Array.isArray(res.luchtfotos.fotos)) ? res.luchtfotos.fotos : [];
  const recentst = fotos.filter((f) => /^OMWRGB\d{2}VL$/.test(String(f.laag || ""))).reduce((a, b) => (!a || b.jaar > a.jaar ? b : a), null);
  return {
    key: c.key,
    titel: c.titel,
    kader,
    breedte,
    ondergrond: recentst ? getMapUrl(`${GEO}OMW/wms`, recentst.laag, kader, breedte, { transparant: false, formaat: "image/jpeg" }) : null,
    percelen: getMapUrl(`${GEO}Adpf/wms`, "Adpf", kader, breedte),
    lagen: lagen.map((l) => ({ ...l, url: getMapUrl(l.dienst, l.lagen, kader, breedte), legenden: l.lagen.split(",").map((x) => legendeUrl(l.dienst, x)) })),
    contour: p.geometrie ? contourPad(p.geometrie, kader, breedte) : "",
  };
}

// alle kaarten van een resultaat (checks zonder antwoord van de bron krijgen geen kaart)
export function kaartenVoor(res, opties) {
  if (!res || !Array.isArray(res.checks)) return [];
  return res.checks.filter((c) => c.status !== "onbekend").map((c) => kaartVoorCheck(res, c, opties)).filter(Boolean);
}

// staat de kaart van deze check aangevinkt voor het verslag?
export const kaartInRapport = (res, key) => !!(res && res.kaarten && res.kaarten[key] && res.kaarten[key].inRapport === true);
