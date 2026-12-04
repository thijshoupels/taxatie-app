// ----------------------------------------------------------------------------
// rapport/pdfOmvang.js — het verslag klein genoeg maken voor de PDF-functie op de server
// ----------------------------------------------------------------------------
// Vercel aanvaardt voor een serverless-functie hoogstens 4,5MB per aanvraag (vast, niet in te
// stellen). Het verslag gaat als HTML naar /api/generate-pdf, met elke foto als base64 erin.
// Vroeger werden bij een te grote HTML enkel de foto's van het HOOFDpand en de voorbladfoto
// tijdelijk naar Storage opgeladen. Bij een dossier met meerdere panden bleven de foto's van de
// andere panden erin zitten: "Server-PDF mislukt (status 413)" (Kouterwegel 7, december 2026 —
// 20 foto's in het hoofdpand en 16 in het tweede pand).
//
// Nu gebeurt het op het niveau van de HTML zelf: elke grote ingebedde afbeelding (data:image/…)
// komt in aanmerking, ongeacht van welk pand of onderdeel ze komt. De grootste eerst, en enkel
// zoveel als nodig om onder de grens te komen. Dezelfde afbeelding die twee keer voorkomt (bv.
// voorblad en fotobijlage) wordt één keer opgeladen. "upload" krijgt de data-URL en geeft
// { url, pad } terug (zie uploadFotoVoorPdf in data/ai.js: een tijdelijke, ondertekende link).
const DATA_AFBEELDING = /data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi;

export const PDF_GRENS = 3.5 * 1024 * 1024;

// de grote ingebedde afbeeldingen, uniek, de grootste eerst
export function groteAfbeeldingen(html, minGrootte = 30 * 1024) {
  const gezien = new Set();
  const lijst = [];
  for (const m of String(html).matchAll(DATA_AFBEELDING)) {
    const uri = m[0];
    if (uri.length < minGrootte || gezien.has(uri)) continue;
    gezien.add(uri);
    lijst.push(uri);
  }
  return lijst.sort((a, b) => b.length - a.length);
}

// een url veilig in een HTML-attribuut (de ondertekende link kan een "&" bevatten)
const alsAttribuut = (url) => String(url).replace(/&/g, "&amp;").replace(/"/g, "&quot;");

const telVoorkomens = (html, stuk) => html.split(stuk).length - 1;

export async function zetGroteAfbeeldingenOpOpslag(html, upload, { grens = PDF_GRENS, minGrootte = 30 * 1024, tegelijk = 6 } = {}) {
  let omvang = html.length;
  if (omvang <= grens) return { html, paden: [], klein: true };
  // kies de afbeeldingen: de grootste eerst, tot de verwachte omvang onder de grens zakt
  const gekozen = [];
  for (const uri of groteAfbeeldingen(html, minGrootte)) {
    if (omvang <= grens) break;
    gekozen.push(uri);
    omvang -= (uri.length - 200) * telVoorkomens(html, uri); // ~200 tekens voor de link
  }
  // opladen, een paar tegelijk
  const resultaten = new Array(gekozen.length);
  let volgende = 0;
  const werker = async () => {
    while (volgende < gekozen.length) {
      const i = volgende++;
      resultaten[i] = await upload(gekozen[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(tegelijk, gekozen.length) }, werker));
  let nieuw = html;
  gekozen.forEach((uri, i) => { nieuw = nieuw.split(uri).join(alsAttribuut(resultaten[i].url)); });
  return { html: nieuw, paden: resultaten.map((r) => r.pad), klein: nieuw.length <= grens };
}
