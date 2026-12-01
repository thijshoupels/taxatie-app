// Tests naar aanleiding van het verslag "Otterstraat 149" (november 2026): een woning en een apart
// perceel bouwgrond op hetzelfde adres. Drie problemen:
//   1. elk hoofdstuk van beide panden had exact dezelfde titel (enkel het adres);
//   2. de inhoudstafel van de PDF had geen paginanummers ("—"): het pakket unpdf, dat de PDF-functie
//      gebruikt om ze op te meten, was per vergissing verwijderd (zie optimalisatie.test.js);
//   3. in het voorbeeld in de app stond letterlijk "TOCPAGE_3" in de inhoudstafel.
// En een bijkomende fout: een bestaand extra pand werd bij het openen aangevuld met de nieuwe,
// neutrale standaardwaarden (o.a. "vetusteit nog niet bepaald").
//
// Draai met: npm test (of "npx vitest" tijdens het ontwikkelen, voor een watch-modus).
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { initialData, maakLeegPand } from "../constants.js";
import { berekenWaardering } from "../domein/waardering.js";
import { dupliceerPand } from "../domein/prijstabel.js";
import { GROND } from "../domein/vastgoedtypes.js";
import { buildPrintHtml, pandTitelZonderLot, zonderPaginaMerkers } from "../rapport/bouwers.js";

const lees = (f) => fs.readFileSync(path.join(process.cwd(), "src", f), "utf8");
const P = (adres, pandType, pandNaam = "") => ({ adres, pd: { pandType, pandNaam } });

describe("titels bij meerdere panden op hetzelfde adres", () => {
  it("de soort pand komt achter het adres, enkel als het adres gedeeld wordt", () => {
    const panden = [P("Otterstraat 149, 9200 Dendermonde", "Woning"), P("Otterstraat 149, 9200 Dendermonde", "Bouwgrond", "Otterstraat 149 +")];
    expect(pandTitelZonderLot(panden, 0)).toBe("Otterstraat 149, 9200 Dendermonde (woning)");
    expect(pandTitelZonderLot(panden, 1)).toBe("Otterstraat 149, 9200 Dendermonde (bouwgrond)");
    // tegenproef: verschillende adressen blijven zoals vroeger
    const anders = [P("Vlyminckshoek 40A", "Woning"), P("Vlyminckshoek 40B", "Bedrijfsloods/magazijn")];
    expect(pandTitelZonderLot(anders, 0)).toBe("Vlyminckshoek 40A");
    expect(pandTitelZonderLot(anders, 1)).toBe("Vlyminckshoek 40B");
    // zelfde adres én zelfde soort: ook de naam (of "pand n")
    const twee = [P("Kerkstraat 1", "Woning"), P("Kerkstraat 1", "Woning", "Achterhuis")];
    expect(pandTitelZonderLot(twee, 0)).toBe("Kerkstraat 1 (woning, pand 1)");
    expect(pandTitelZonderLot(twee, 1)).toBe("Kerkstraat 1 (woning, Achterhuis)");
  });

  it("in het verslag hebben de hoofdstukken van beide panden een eigen titel", () => {
    const grond = { ...maakLeegPand("Otterstraat 149 +", { neutraal: false }), vastgoedType: GROND, pandType: "Bouwgrond",
      straat: "Otterstraat", nummer: "149", postcode: "9200", gemeente: "Sint-Gillis-Bij-Dendermonde", grondopp: "294",
      schijven: [{ id: 1, naam: "Eerste 50 meter", opp: "294", prijs: "350" }] };
    const d = { ...initialData, id: "d1", straat: "Otterstraat", nummer: "149", postcode: "9200", gemeente: "Sint-Gillis-Bij-Dendermonde",
      reden: "Verkoop", pandType: "Woning", ruimtes: [{ id: 1, verdieping: "gelijkvloers", naam: "", opp: "150", coeff: 1 }], extraPanden: [grond] };
    const html = buildPrintHtml(d, berekenWaardering(d), undefined, {});
    expect(html).toContain("Otterstraat 149, 9200 Sint-Gillis-Bij-Dendermonde (woning) — Waardering");
    expect(html).toContain("Otterstraat 149, 9200 Sint-Gillis-Bij-Dendermonde (bouwgrond) — Waardering");
    expect(html).not.toMatch(/Sint-Gillis-Bij-Dendermonde — Waardering/);
  });
});

describe("inhoudstafel", () => {
  it("het voorbeeld in de app toont geen plaatshouders voor paginanummers", () => {
    const ruw = '<td>TOCPAGE_3</td><span class="tocmark">[[TOCMARK:12]]</span>1. Opdracht';
    expect(zonderPaginaMerkers(ruw)).toBe('<td></td><span class="tocmark"></span>1. Opdracht');
    expect(lees("rapport/StepRapport.jsx")).toContain("return zonderPaginaMerkers(buildPrintHtml(d, calc, hs, { lettertypeCss }));");
    // de PDF zelf krijgt de merkers wél (de server meet er de paginanummers mee op)
    expect(lees("rapport/StepRapport.jsx")).toContain("const htmlVolledig = buildPrintHtml(d, calc, hs, { lettertypeCss });");
  });
});

describe("bestaande panden aanvullen bij het openen", () => {
  it("met de vroegere standaardwaarden, niet met de neutrale van een nieuw pand", () => {
    const aanvulling = maakLeegPand("", { neutraal: false });
    expect("vetusteitBepaald" in aanvulling).toBe(false);
    expect(aanvulling.orientatie).toBe(initialData.orientatie);
    expect(aanvulling.vetOuderdom).toBe(initialData.vetOuderdom);
    // tegenproef: een écht nieuw pand blijft neutraal
    expect(maakLeegPand().vetusteitBepaald).toBe(false);
    expect(maakLeegPand().orientatie).toBe("");
    expect(lees("App.jsx")).toContain('normaliseerVastgoedtype({ ...maakLeegPand("", { neutraal: false }), ...pand })');
    expect(lees("schermen/DossierWizard.jsx")).toContain('dupliceerPand(bron, maakLeegPand("", { neutraal: false }))');
  });
  it("een gedupliceerd pand neemt 'vetusteit bepaald' over van het bronpand", () => {
    const leeg = maakLeegPand("", { neutraal: false });
    expect("vetusteitBepaald" in dupliceerPand({ ...initialData }, leeg)).toBe(false);
    expect(dupliceerPand({ ...initialData, vetusteitBepaald: false }, leeg).vetusteitBepaald).toBe(false);
  });
});
