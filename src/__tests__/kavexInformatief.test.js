// Tests voor de informatie uit de KAVEX-basistabellen (domein/kavex.js) op het tabblad Waardering:
// typering per klasse, de regel voor nieuwbouw onder E40, de praktische regel voor de sleet (met
// renovatie), de levensduur van materialen en de richtprijzen voor bijgebouwen, veranda's, kelder
// en zolder. Alles is informatief: niets hiervan stuurt de berekening.
//
// Draai met: npm test (of "npx vitest" tijdens het ontwikkelen, voor een watch-modus).
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { KAVEX_TYPERING, KAVEX_LEVENSDUUR, KAVEX_DIVERSEN, typeringVoorKlasse, naarIndex } from "../domein/kavex.js";
import { ouderdomVoorstellen } from "../domein/vetusteit.js";
import { initialData, KLASSEN } from "../constants.js";
import { berekenWaardering } from "../domein/waardering.js";
import { StepWaardering } from "../stappen/StepWaardering.jsx";

const lees = (f) => fs.readFileSync(path.join(process.cwd(), "src", f), "utf8");

describe("KAVEX-gegevens", () => {
  it("elke woning- en klassieke appartementsklasse heeft een typering", () => {
    for (const k of KLASSEN.filter((x) => typeof x.waardePerM2Nieuwbouw !== "number" && x.key !== "bungalow")) {
      expect(typeringVoorKlasse(k.key)).not.toBeNull();
    }
    expect(typeringVoorKlasse("gewoon").titel).toBe("Gewoon huis / basis");
    expect(typeringVoorKlasse("bungalow")).toBeNull(); // KAVEX typeert geen bungalow apart
    expect(KAVEX_TYPERING.map((t) => t.titel)).toContain("Luxueuze villa (vrijstaand)");
  });
  it("levensduur van materialen en richtprijzen zoals in de basistabellen", () => {
    expect(KAVEX_LEVENSDUUR).toHaveLength(15);
    expect(KAVEX_LEVENSDUUR[0]).toEqual(["Metselwerken, arduin", "200 à 250 jaar"]);
    expect(KAVEX_DIVERSEN.map(([, p]) => p)).toEqual([682, 565, 390, 327, 453, 356, 733, 678, 1326]);
    expect(naarIndex(682, 1071)).toBe(766);
    expect(naarIndex(682, "")).toBe(682);
  });
});

describe("ouderdom bij renovatie", () => {
  it("bouwjaar, volledig gerenoveerd en half gerenoveerd (gemiddelde leeftijd)", () => {
    const v = ouderdomVoorstellen("1960", "2010", "2026-11-25");
    expect(v.map((x) => [x.soort, x.jaren, x.pct])).toEqual([["bouwjaar", 66, 15], ["volledig", 16, 4], ["half", 41, 10]]);
    expect(v[1].label).toBe("Volledig gerenoveerd in 2010");
    // tegenproeven: zonder of met een onmogelijk renovatiejaar enkel het bouwjaar
    expect(ouderdomVoorstellen("1960", "", "2026-11-25")).toHaveLength(1);
    expect(ouderdomVoorstellen("1960", "1950", "2026-11-25")).toHaveLength(1);
    expect(ouderdomVoorstellen("", "2010", "2026-11-25")).toEqual([]);
  });
});

describe("tabblad Waardering", () => {
  const scherm = (extra = {}) => {
    const d = { ...initialData, klasse: "Gewoon huis", bouwjaar: "1960", renovatiejaar: "2010", referentiedatum: "2026-11-25", extraPanden: [], parkeerplaatsenGarages: [], ...extra };
    return renderToStaticMarkup(React.createElement(StepWaardering, {
      d, set: () => () => {}, calc: berekenWaardering(d), parkeerplaatsenGarages: [],
      addParkeerplaats() {}, removeParkeerplaats() {}, updateParkeerplaats() {}, portefeuille: null,
    }));
  };
  it("toont de informatie van KAVEX", () => {
    const html = scherm();
    expect(html).toContain("<strong>Gewoon huis / basis</strong> volgens KAVEX:");
    expect(html).toContain("Typering van alle klassen (KAVEX)");
    expect(html).toContain("Praktische regel van KAVEX");
    expect(html).toContain("driefactorenmethodiek");
    expect(html).toContain("Levensduur van materialen (KAVEX)");
    expect(html).toContain("KAVEX-richtprijzen per m²");
    expect(html).toMatch(/€\s766\/m²/);
  });
  it("de renovatie komt mee in het voorstel voor de ouderdom (gemiddelde methode)", () => {
    const html = scherm({ vetusteitMethode: "Gemiddelde" });
    expect(html).toContain("Volledig gerenoveerd in 2010: 16 jaar → 15 jaar = 4%");
    expect(html).toContain("Half gerenoveerd (gemiddelde leeftijd): 41 jaar → 30 jaar = 10%");
  });
  it("nieuwbouw onder E40: een melding, enkel als de klasse niet luxueus is", () => {
    expect(scherm({ staat: ["Nieuw"] })).toContain("Ter info: dit pand staat op &quot;Nieuw&quot;");
    expect(scherm({ staat: ["Nieuw"], klasse: "Luxueus" })).not.toContain("Ter info: dit pand staat op");
    expect(scherm({ staat: ["Gerenoveerd"] })).not.toContain("Ter info: dit pand staat op");
  });
  it("informatief: de berekening gebruikt niets uit de KAVEX-module", () => {
    expect(lees("domein/waardering.js")).not.toContain("kavex");
    expect(lees("domein/kavex.js")).not.toMatch(/import .*waardering/);
  });
});
