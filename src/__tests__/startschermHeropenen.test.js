// Melding Céleste (december 2026): na "Afgewerkt", terug naar het overzicht en het dossier opnieuw
// openen (om het verslag te downloaden) verscheen opnieuw het startscherm "Nieuw dossier" met alle
// tabbladen grijs. Oorzaak: de app onthield tot het einde van de sessie dat het dossier "nieuw" was.
//
// Draai met: npm test (of "npx vitest" tijdens het ontwikkelen, voor een watch-modus).
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { startTonen } from "../schermen/StartScherm.jsx";

const lees = (f) => fs.readFileSync(path.join(process.cwd(), "src", f), "utf8");

describe("startscherm enkel bij een echt nieuw dossier", () => {
  it("startTonen", () => {
    const leeg = { status: "concept", straat: "", gemeente: "", reden: "" };
    expect(startTonen(true, leeg)).toBe(true);
    expect(startTonen(false, leeg)).toBe(false);
    // al afgewerkt: nooit
    expect(startTonen(true, { ...leeg, status: "afgewerkt" })).toBe(false);
    // basis al ingevuld (adres + reden): nooit
    expect(startTonen(true, { status: "concept", straat: "Kerkstraat", gemeente: "Temse", reden: "Verkoop" })).toBe(false);
    expect(startTonen(true, null)).toBe(false);
  });

  it("de app vergeet 'nieuw' bij het verlaten, heropenen en na het startscherm", () => {
    const app = lees("App.jsx");
    expect(app).toMatch(/const handleBackToDashboard = \(\) => \{[^}]*setNieuwDossierId\(null\)/);
    expect(app).toMatch(/const handleOpen = async \(id\) => \{\s*setNieuwDossierId\(null\)/);
    expect(app).toContain("onStartAfgerond={() => setNieuwDossierId(null)}");
    const wiz = lees("schermen/DossierWizard.jsx");
    expect(wiz).toContain("useState(() => startTonen(nieuw, initialDossier))");
    expect((wiz.match(/onStartAfgerond\(\)/g) || []).length).toBe(2);
  });
});
