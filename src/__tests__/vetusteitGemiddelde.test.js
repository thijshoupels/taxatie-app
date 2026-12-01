// Tests voor de richtwaarden van de vetusteit bij de methode "Gemiddelde" (domein/vetusteit.js en
// het tabblad Waardering): onder de regelaars staan de percentages uit de tabel van de schatter, en
// voor de ouderdom stelt de app een trede voor op basis van het bouwjaar. De berekening zelf
// (som van de vier factoren ÷ 4) verandert niet; bij "Optellen" blijft alles zoals voorheen.
//
// Draai met: npm test (of "npx vitest" tijdens het ontwikkelen, voor een watch-modus).
import { describe, it, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { VETUSTEIT_GEMIDDELDE, GEMIDDELDE_HINTS, ouderdomVoorstel, leesJaar } from "../domein/vetusteit.js";
import { initialData } from "../constants.js";
import { berekenWaardering } from "../domein/waardering.js";
import { StepWaardering } from "../stappen/StepWaardering.jsx";

describe("de tabel", () => {
  it("bevat exact de percentages per factor", () => {
    expect(VETUSTEIT_GEMIDDELDE.ouderdom.map(([, p]) => p)).toEqual([0, 2, 4, 6, 10, 15, 25, 40]);
    expect(VETUSTEIT_GEMIDDELDE.gebruik).toEqual([["Weinig", 0], ["Normaal", 2], ["Druk", 4], ["Intensief", 8]]);
    expect(VETUSTEIT_GEMIDDELDE.frequentie).toEqual([["Nieuwe staat", 0], ["Zeer goed", 4], ["Goed", 8], ["Onregelmatig", 14], ["Slecht", 20]]);
    expect(VETUSTEIT_GEMIDDELDE.kwaliteit).toEqual([["Perfect", 10], ["Normaal", 20], ["Middelmatig", 30], ["Nihil", 40]]);
    expect(GEMIDDELDE_HINTS.ouderdom).toBe("tot 5 jaar 0% · 10 jaar 2% · 15 jaar 4% · 20 jaar 6% · 30 jaar 10% · 50 jaar 15% · 75 jaar 25% · 100 jaar 40%");
    expect(GEMIDDELDE_HINTS.kwaliteit).toBe("perfect 10% · normaal 20% · middelmatig 30% · nihil 40%");
  });
});

describe("voorstel voor de ouderdom", () => {
  it("leeftijd op de referentiedatum, afgerond naar de trede eronder", () => {
    expect(ouderdomVoorstel("1960", "2026-11-25")).toEqual({ jaren: 66, pct: 15, trede: "50 jaar" });
    expect(ouderdomVoorstel("2021", "2026-11-25")).toEqual({ jaren: 5, pct: 0, trede: "tot 5 jaar" });
    expect(ouderdomVoorstel("2016", "2026-11-25")).toEqual({ jaren: 10, pct: 2, trede: "10 jaar" });
    expect(ouderdomVoorstel("1900", "2026-11-25")).toEqual({ jaren: 126, pct: 40, trede: "100 jaar" });
    expect(ouderdomVoorstel("ca. 1975", "2026-01-01").pct).toBe(15); // 51 jaar
    // zonder referentiedatum: vandaag
    expect(ouderdomVoorstel("2000", "", new Date("2026-12-01")).jaren).toBe(26);
    // tegenproeven: onbekend of in de toekomst → geen voorstel
    expect(ouderdomVoorstel("", "2026-11-25")).toBeNull();
    expect(ouderdomVoorstel("Onbekend", "2026-11-25")).toBeNull();
    expect(ouderdomVoorstel("2030", "2026-11-25")).toBeNull();
    expect(leesJaar("1960-1965")).toBe(1960);
  });
});

describe("tabblad Waardering", () => {
  const scherm = (extra) => {
    const d = { ...initialData, bouwjaar: "1960", referentiedatum: "2026-11-25", vetOuderdom: 15, extraPanden: [], parkeerplaatsenGarages: [], ...extra };
    return renderToStaticMarkup(React.createElement(StepWaardering, {
      d, set: () => () => {}, calc: berekenWaardering(d), parkeerplaatsenGarages: [],
      addParkeerplaats() {}, removeParkeerplaats() {}, updateParkeerplaats() {}, portefeuille: null,
    }));
  };
  it("bij Gemiddelde: de richtwaarden van de tabel en het voorstel uit het bouwjaar", () => {
    const html = scherm({ vetusteitMethode: "Gemiddelde", vetOuderdom: 10 });
    expect(html).toContain("Richtwaarden gemiddelde methode: tot 5 jaar 0%");
    expect(html).toContain("Richtwaarden gemiddelde methode: nieuwe staat 0%");
    expect(html).toContain("Voorstel uit het bouwjaar: 66 jaar → 50 jaar = 15%");
    expect(html).toContain(">Overnemen</button>");
    expect(html).not.toContain("KAVEX-richtwaarden");
    // staat de ouderdom al op het voorstel, dan geen knop
    expect(scherm({ vetusteitMethode: "Gemiddelde", vetOuderdom: 15 })).not.toContain(">Overnemen</button>");
  });
  it("bij Optellen: alles zoals voorheen (tegenproef)", () => {
    const html = scherm({ vetusteitMethode: "Optellen" });
    expect(html).toContain("KAVEX-richtwaarden: 5j 0%");
    expect(html).not.toContain("Richtwaarden gemiddelde methode");
    expect(html).not.toContain("Voorstel uit het bouwjaar");
  });
  it("de berekening zelf verandert niet: gemiddelde = som ÷ 4", () => {
    const d = { ...initialData, vetusteitMethode: "Gemiddelde", vetOuderdom: 15, vetFrequentie: 8, vetGebruik: 2, vetKwaliteit: 20 };
    expect(berekenWaardering(d).totaalVetusiteit).toBe(11.25);
  });
});
