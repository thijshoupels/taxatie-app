// ----------------------------------------------------------------------------
// domein/vetusteit.js — richtwaarden voor de vetusteit bij de methode "Gemiddelde"
// ----------------------------------------------------------------------------
// Bij de methode "Gemiddelde" (som van de vier factoren ÷ 4, zie berekenWaardering) gelden deze
// percentages per factor. De schatter stelt de factoren zelf in met de regelaars; onder elke
// regelaar staan deze waarden, en voor de ouderdom stelt de app een trede voor op basis van het
// bouwjaar. Bij "Optellen" blijft alles zoals voorheen.
export const VETUSTEIT_GEMIDDELDE = {
  // [vanaf leeftijd in jaren, %, omschrijving]
  ouderdom: [[0, 0, "tot 5 jaar"], [10, 2, "10 jaar"], [15, 4, "15 jaar"], [20, 6, "20 jaar"], [30, 10, "30 jaar"], [50, 15, "50 jaar"], [75, 25, "75 jaar"], [100, 40, "100 jaar"]],
  frequentie: [["Nieuwe staat", 0], ["Zeer goed", 4], ["Goed", 8], ["Onregelmatig", 14], ["Slecht", 20]],
  gebruik: [["Weinig", 0], ["Normaal", 2], ["Druk", 4], ["Intensief", 8]],
  kwaliteit: [["Perfect", 10], ["Normaal", 20], ["Middelmatig", 30], ["Nihil", 40]],
};

const pct = (n) => `${n}%`;
export const GEMIDDELDE_HINTS = {
  ouderdom: VETUSTEIT_GEMIDDELDE.ouderdom.map(([, p, oms]) => `${oms} ${pct(p)}`).join(" · "),
  frequentie: VETUSTEIT_GEMIDDELDE.frequentie.map(([oms, p]) => `${oms.toLowerCase()} ${pct(p)}`).join(" · "),
  gebruik: VETUSTEIT_GEMIDDELDE.gebruik.map(([oms, p]) => `${oms.toLowerCase()} ${pct(p)}`).join(" · "),
  kwaliteit: VETUSTEIT_GEMIDDELDE.kwaliteit.map(([oms, p]) => `${oms.toLowerCase()} ${pct(p)}`).join(" · "),
};

// eerste viercijferig jaartal in een tekst ("1960", "ca. 1960", "1960-1965") — anders null
export function leesJaar(tekst) {
  const m = /(1[5-9]\d\d|20\d\d)/.exec(String(tekst ?? ""));
  return m ? Number(m[1]) : null;
}

// Voorstel voor de ouderdom op basis van het bouwjaar: de leeftijd op de referentiedatum (of
// vandaag), afgerond naar de trede eronder (bv. 66 jaar → "50 jaar" = 15 %). null als het bouwjaar
// onbekend is of in de toekomst ligt.
export function ouderdomVoorstel(bouwjaar, referentiedatum, vandaag = new Date()) {
  const jaar = leesJaar(bouwjaar);
  if (!jaar) return null;
  const refJaar = leesJaar(referentiedatum) || vandaag.getFullYear();
  const jaren = refJaar - jaar;
  if (jaren < 0) return null;
  const trede = [...VETUSTEIT_GEMIDDELDE.ouderdom].reverse().find(([vanaf]) => jaren >= vanaf);
  return { jaren, pct: trede[1], trede: trede[2] };
}
