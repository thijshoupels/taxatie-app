// ----------------------------------------------------------------------------
// domein/omgevingVoorstellen.js — van het resultaat van de Omgevingscheck naar voorstellen voor
// de velden van het dossier
// ----------------------------------------------------------------------------
// De Omgevingscheck (omgevingscheck/omgevingscheck.js) haalt per perceel openbare gegevens op. Een
// deel daarvan beantwoordt rechtstreeks een veld dat de schatter nu met de hand kiest: watertoets
// P- en G-score, voorkooprecht, erfgoed, de hoofdbestemming van het gewestplan en de Mobiscore.
// Hier staan die vertalingen. Het blijven VOORSTELLEN: het paneel toont ze met een knop
// "Overnemen", niets wordt vanzelf ingevuld. Pure functies, apart testbaar
// (zie __tests__/omgevingscheck.test.js).
import { normCapakey, STATUS } from "../omgevingscheck/omgevingscheck.js";

const SCORE = ["A", "B", "C", "D"];

// Hoort dit resultaat bij dit pand? Een check die op een andere CaPaKey liep (de CaPaKey werd
// achteraf aangepast) of voor een ander pand (een extra pand neemt in het verslag de velden van
// het hoofdpand over waar het zelf niets heeft; een gedupliceerd pand kopieert alles) mag geen
// voorstellen doen en niet in het verslag komen. "voorPand" is het pandId waarvoor de check liep
// (null = hoofdpand). Zonder CaPaKey in het pand (opgezocht via het adres) volstaat het pand.
export function checkHoortBijPerceel(res, d) {
  if (!res || !res.perceel || !Array.isArray(res.checks)) return false;
  if ((res.voorPand || null) !== ((d && d.pandId) || null)) return false;
  const eigen = normCapakey(d && d.capakey);
  if (!eigen) return true;
  return normCapakey(res.perceel.capakey) === eigen;
}

// De zones van het gewestplan zoals Mercator ze noemt ("woongebieden met landelijk karakter",
// "landschappelijk waardevolle agrarische gebieden", …) naar de keuzelijst van de app
// (OPTS.gewestplan). Volgorde telt: de specifiekere omschrijving eerst.
const GEWESTPLAN_REGELS = [
  [/landelijk karakter/i, "Woongebied met landelijk karakter"],
  [/woonuitbreiding/i, "Woonuitbreidingsgebied"],
  [/woonpark/i, "Woonpark"],
  [/landschappelijk waardevol/i, "Landschappelijk waardevol agrarisch gebied"],
  [/agrari/i, "Agrarisch gebied"],
  [/ambacht|kmo/i, "Gebied voor ambachtelijke bedrijven en KMO's"],
  [/industrie/i, "Industriegebied"],
  [/dienstverlening/i, "Dienstverleningsgebied"],
  [/gemeenschapsvoorziening|openbaar nut|openbare nut/i, "Gebied voor gemeenschapsvoorzieningen en openbaar nut"],
  [/recreatie/i, "Recreatiegebied"],
  [/natuur|bos|park/i, "Natuur-, bos- of parkgebied"],
  [/^woongebied|^woongebieden/i, "Woongebied"],
];

export function gewestplanOptie(zone) {
  const z = String(zone || "").trim();
  if (!z) return null;
  const regel = GEWESTPLAN_REGELS.find(([re]) => re.test(z));
  return regel ? { gewestplan: regel[1] } : { gewestplan: "Andere", gewestplanAndere: z.charAt(0).toUpperCase() + z.slice(1) };
}

const checkVan = (res, key) => (res && Array.isArray(res.checks) ? res.checks.find((c) => c.key === key) : null);
const bekend = (c) => c && c.status && c.status !== STATUS.ONBEKEND;

// Lijst van voorstellen: { veld, label, tab, waarde, extra, toelichting }. "extra" zijn bijkomende
// velden die mee overgenomen worden (bv. gewestplanAndere bij "Andere"). Een check zonder bruikbaar
// antwoord levert geen voorstel op.
export function voorstellenUitCheck(res) {
  const uit = [];
  const water = checkVan(res, "overstroming");
  if (bekend(water) && water.ruw) {
    const p = SCORE[water.ruw.perceelScore];
    if (p) uit.push({ veld: "watertoetsP", label: "Watertoets P-score", tab: "markt", waarde: p, toelichting: water.samenvatting });
    const g = typeof water.ruw.gebouwScore === "number" && water.ruw.gebouwScore >= 0 ? SCORE[water.ruw.gebouwScore] : null;
    if (g) uit.push({ veld: "watertoetsG", label: "Watertoets G-score", tab: "markt", waarde: g, toelichting: water.samenvatting });
  }

  const bestemming = checkVan(res, "bestemming");
  if (bekend(bestemming) && bestemming.ruw) {
    // het onderliggende gewestplan, ook als er een RUP of BPA over ligt: het veld heet
    // "Gewestplan hoofdbestemming"
    const gwp = (bestemming.ruw.gewestplan || [])[0]
      || (bestemming.ruw.geldend || []).find((z) => z.plantype === "Gewestplan");
    const optie = gwp && gewestplanOptie(gwp.zone);
    if (optie) {
      const ander = (bestemming.ruw.geldend || []).filter((z) => z.plantype !== "Gewestplan");
      const delen = (bestemming.ruw.gewestplan || []).filter((z) => z.aandeel >= 0.05).length;
      const noten = [];
      if (delen > 1) noten.push("het perceel heeft meerdere bestemmingen");
      if (ander.length) noten.push(`er geldt ook een ${ander[0].plantype}`);
      uit.push({
        veld: "gewestplan", label: "Gewestplan hoofdbestemming", tab: "markt",
        waarde: optie.gewestplan, extra: optie.gewestplanAndere ? { gewestplanAndere: optie.gewestplanAndere } : null,
        toelichting: `${gwp.zone}${noten.length ? ` — ${noten.join("; ")}` : ""}`,
      });
    }
  }

  const voorkoop = checkVan(res, "voorkoop");
  if (bekend(voorkoop)) {
    uit.push({ veld: "voorkooprecht", label: "Voorkooprecht", tab: "markt",
      waarde: voorkoop.status === STATUS.AANDACHT ? "Ja" : "Nee", toelichting: voorkoop.samenvatting });
  }

  // erfgoed: enkel een voorstel bij een duidelijk antwoord — beschermd of vastgesteld ("Ja") of
  // niets gevonden ("Nee"). Een aanduiding zonder rechtsgevolgen of enkel de inventaris laat de
  // keuze aan de schatter.
  const erfgoed = checkVan(res, "erfgoed");
  if (bekend(erfgoed) && erfgoed.status !== STATUS.INFO) {
    uit.push({ veld: "erfgoed", label: "Erfgoed", tab: "markt",
      waarde: erfgoed.status === STATUS.AANDACHT ? "Ja" : "Nee", toelichting: erfgoed.samenvatting });
  }

  const mobi = checkVan(res, "mobiscore");
  if (bekend(mobi) && mobi.ruw && Number.isFinite(mobi.ruw.score)) {
    uit.push({ veld: "mobiscore", label: "Mobiscore", tab: "ligging", waarde: String(mobi.ruw.score), toelichting: "per hectare, Departement Omgeving" });
  }
  return uit;
}

// staat het veld al op de voorgestelde waarde? (Mobiscore: 7.4 en "7,4" zijn gelijk)
export function voorstelToegepast(d, v) {
  const huidig = String((d && d[v.veld]) ?? "").trim().replace(",", ".");
  if (huidig !== String(v.waarde)) return false;
  return !v.extra || Object.entries(v.extra).every(([k, w]) => String((d && d[k]) ?? "").trim() === w);
}

// de waarden om in één keer in het pand te zetten
export function wijzigingenVoor(voorstellen) {
  return voorstellen.reduce((acc, v) => ({ ...acc, [v.veld]: v.waarde, ...(v.extra || {}) }), {});
}

// de recentste luchtfoto (voor het verslag)
export function recentsteLuchtfoto(res) {
  const fotos = res && res.luchtfotos && Array.isArray(res.luchtfotos.fotos) ? res.luchtfotos.fotos : [];
  return fotos.length ? fotos.reduce((a, b) => (b.jaar > a.jaar ? b : a)) : null;
}
