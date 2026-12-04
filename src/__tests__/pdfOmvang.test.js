// "Server-PDF mislukt (status 413)" bij een dossier met meerdere panden en veel foto's
// (Kouterwegel 7, december 2026): enkel de foto's van het hoofdpand werden tijdelijk opgeladen.
//
// Draai met: npm test (of "npx vitest" tijdens het ontwikkelen, voor een watch-modus).
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { initialData, maakLeegPand, HUISSTIJLEN } from "../constants.js";
import { berekenWaardering } from "../domein/waardering.js";
import { buildPrintHtml } from "../rapport/bouwers.js";
import { zetGroteAfbeeldingenOpOpslag, groteAfbeeldingen, PDF_GRENS } from "../rapport/pdfOmvang.js";

// een "foto" van ongeveer n kB als data-URL (geen echte jpeg nodig: het gaat om de omvang)
const foto = (kb, teken = "A") => `data:image/jpeg;base64,${teken.repeat(kb * 1024)}`;

describe("het verslag klein genoeg maken voor de PDF-functie", () => {
  it("laat een klein verslag ongemoeid", async () => {
    let opgeladen = 0;
    const r = await zetGroteAfbeeldingenOpOpslag(`<img src="${foto(50)}">`, async () => { opgeladen++; return { url: "x", pad: "p" }; });
    expect(opgeladen).toBe(0);
    expect(r.paden).toEqual([]);
  });

  it("laadt de grootste afbeeldingen op tot het onder de grens zit, en elke afbeelding maar één keer", async () => {
    const groot = foto(900, "B");
    const html = `<img src="${groot}"><p>tekst</p><img src="${groot}">` + [1, 2, 3, 4, 5].map((i) => `<img src="${foto(400, String.fromCharCode(66 + i))}">`).join("") + `<img src="${foto(5, "Z")}">`;
    expect(html.length).toBeGreaterThan(3.5 * 1024 * 1024);
    const opgeladen = [];
    const r = await zetGroteAfbeeldingenOpOpslag(html, async (uri) => { opgeladen.push(uri.length); return { url: `https://opslag.test/f${opgeladen.length}?token=a&b=1`, pad: `p${opgeladen.length}` }; });
    expect(r.klein).toBe(true);
    expect(r.html.length).toBeLessThan(PDF_GRENS);
    expect(opgeladen[0]).toBe(groot.length); // de grootste eerst
    expect(new Set(opgeladen).size).toBe(opgeladen.length); // geen dubbele uploads
    expect(r.html).not.toContain(groot);
    expect(r.html).toContain("https://opslag.test/f1?token=a&amp;b=1"); // veilig in het attribuut
    expect(r.html).toContain(foto(5, "Z")); // kleine afbeeldingen blijven ingebed
  });

  it("ook de foto's van een tweede pand komen in aanmerking", async () => {
    const fotos = (n, teken) => Array.from({ length: n }, (_, i) => ({ id: `${teken}${i}`, naam: `f${i}.jpg`, categorie: "Andere", base64: foto(150, teken) }));
    const pand2 = { ...maakLeegPand("Achterhuis", { neutraal: false }), fotos: fotos(16, "Q") };
    const d = { ...initialData, straat: "Kouterwegel", nummer: "7", postcode: "9100", gemeente: "Sint-Niklaas", fotos: fotos(20, "P"), extraPanden: [pand2] };
    const html = buildPrintHtml(d, berekenWaardering(d), HUISSTIJLEN.houpels);
    expect(groteAfbeeldingen(html).some((u) => u.includes("QQQQ"))).toBe(true);
    const r = await zetGroteAfbeeldingenOpOpslag(html, async () => ({ url: "https://opslag.test/x", pad: "p" }));
    expect(r.html.length).toBeLessThan(PDF_GRENS);
  });

  it("StepRapport gebruikt de algemene aanpak", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "src/rapport/StepRapport.jsx"), "utf8");
    expect(src).toContain("zetGroteAfbeeldingenOpOpslag(htmlVolledig");
    expect(src).not.toContain("fotosMetBase64");
  });
});
