// ----------------------------------------------------------------------------
// stappen/StepWaardering.jsx — wizardtabblad "Waardering"
// ----------------------------------------------------------------------------
// Uit App.jsx gehaald (opsplitsing in kleinere modules, stap 10) zonder de logica/opmaak zelf te
// wijzigen.
import { isResidentieelType, isGarage, isGrond, isLandbouwgrond } from "../domein/vastgoedtypes.js";
import React from "react";
import { Calculator, Grid3x3, Trash2, Plus, Check, AlertTriangle } from "lucide-react";
import {
  OPTS, KLASSEN, ABEX_INDEX_1998, GEVEL_FACTOR, STAMP, STAMP_SOFT, ACCENT, ACCENT_SOFT,
  INK, INK_SOFT, LINE, DANGER, PAPER, PAPER_RAISED, SANS, OK,
} from "../constants.js";
import { num, eur, pct, epcRichtwaardePct } from "../lib/format.js";
import { berekenParkeerplaatsenTotaal } from "../domein/waardering.js";
import { bouwPrijstabel } from "../domein/prijstabel.js";
import { Section, Field, TextInput, Select, Checkbox, Slider, Row, inputStyle, QuickChips, GetalInput } from "../ui/velden.jsx";
import { Geavanceerd } from "../ui/Weergave.jsx";
import { GEMIDDELDE_HINTS, ouderdomVoorstellen } from "../domein/vetusteit.js";
import {
  KAVEX_BRON, KAVEX_TYPERING, KAVEX_E40, KAVEX_RENOVATIE, KAVEX_DRIEFACTOREN, KAVEX_LEVENSDUUR, KAVEX_LEVENSDUUR_OPGELET,
  KAVEX_DIVERSEN, typeringVoorKlasse, naarIndex,
} from "../domein/kavex.js";
import { Uitleg } from "../ui/Uitleg.jsx";

// ---------- waardering ----------
// Slider verhuisde naar src/ui/velden.jsx (opsplitsing stap 7).

// Types voor de parkeerplaatsen/garages-lijst (StepWaardering hieronder) — een vaste lijst i.p.v.
// vrije tekst, consistent met de rest van de app, maar met "Andere" als vangnet.
const PARKEER_TYPES = ["Autostaanplaats (buiten)", "Autostaanplaats (ondergronds/binnen)", "Garage (afgesloten box)", "Carport", "Fietsenberging", "Andere"];

// Klassieke Abex-tabel (Klasse/1998/2-3-4-gevel) — hergebruikt voor zowel de woningen-tabel als de
// klassieke-Abex-tabel bij appartementen (zie StepWaardering hieronder), die nu telkens apart
// getoond worden i.p.v. samengevoegd in één tabel.
function AbexTabel({ rows, d, set }) {
  return (
    <div className="rounded-lg overflow-hidden" style={{ border: `1px solid ${LINE}` }}>
      <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ background: "rgba(0,0,0,0.02)" }}>
            <th className="text-left px-3 py-2" style={{ fontSize: 12, color: INK_SOFT, fontWeight: 500, borderBottom: `1px solid ${LINE}` }}>Klasse</th>
            <th className="text-right px-3 py-2" style={{ fontSize: 12, color: INK_SOFT, fontWeight: 500, borderBottom: `1px solid ${LINE}` }}>1998</th>
            {[2, 3, 4].map((g) => (
              <th key={g} className="text-right px-3 py-2" style={{ fontSize: 12, color: INK_SOFT, fontWeight: 500, borderBottom: `1px solid ${LINE}` }}>{g}-gevel</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((k) => (
            <tr key={k.key} style={{ borderBottom: `1px solid ${LINE}` }}>
              <td className="px-3 py-1.5" style={{ color: INK_SOFT }}>{k.label}</td>
              <td className="px-3 py-1.5 text-right font-mono" style={{ color: INK_SOFT }}>{k.basis1998.toFixed(2)}</td>
              {[2, 3, 4].map((g) => {
                // sommige klassen (bv. "Bungalow (comfortabel)") bieden in de KAVEX-bron geen
                // gesloten bouwvorm aan (zie constants.js/KLASSEN) — toon dan een niet-klikbaar
                // streepje i.p.v. een cijfer te tonen dat de bron zelf niet geeft.
                if (g === 2 && k.geenGesloten) {
                  return (
                    <td key={g} className="px-3 py-1.5 text-right font-mono" style={{ color: INK_SOFT, opacity: 0.4 }}
                      title="Deze klasse biedt geen gesloten bouwvorm aan">—</td>
                  );
                }
                const val = (k.basis1998 * GEVEL_FACTOR[g]) / ABEX_INDEX_1998 * num(d.abexIndexHuidig);
                const active = k.label === d.klasse && String(g) === d.gevel.charAt(0);
                return (
                  <td key={g} className="px-3 py-1.5 text-right font-mono"
                    onClick={() => { set("klasse")(k.label); set("gevel")(`${g}-gevel`); }}
                    style={{ color: active ? STAMP : INK_SOFT, background: active ? STAMP_SOFT : "transparent", fontWeight: active ? 500 : 400, cursor: "pointer" }}
                    title="Klik om deze Abex-waarde te gebruiken">
                    {val.toFixed(2)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Prijsvork als balk: het gevulde stuk is de vork (minimum – maximum), het streepje de venale
// waarde. De balk loopt iets breder dan de vork zodat een venale waarde net op de rand ook nog
// zichtbaar blijft. Puur weergave — de cijfers komen uit domein/prijsvork.js.
function PrijsvorkBalk({ minimum, maximum, waarde, compact = false }) {
  if (!(maximum > minimum)) return null;
  const marge = (maximum - minimum) * 0.25;
  const van = Math.min(minimum, waarde || minimum) - marge;
  const tot = Math.max(maximum, waarde || maximum) + marge;
  const pos = (x) => `${((x - van) / (tot - van)) * 100}%`;
  return (
    <div aria-label={`Prijsvork ${eur(minimum)} tot ${eur(maximum)}, venale waarde ${eur(waarde)}`} role="img"
      style={{ margin: compact ? "4px 0 12px" : "18px 0 2px" }}>
      <div style={{ position: "relative", height: compact ? 5 : 6, borderRadius: 3, background: LINE }}>
        <div style={{ position: "absolute", top: 0, bottom: 0, left: pos(minimum), width: `calc(${pos(maximum)} - ${pos(minimum)})`, borderRadius: 3, background: ACCENT }} />
        {waarde > 0 && (
          <div style={{ position: "absolute", top: -4, left: pos(waarde), width: 2, height: compact ? 13 : 14, marginLeft: -1, background: INK }} />
        )}
      </div>
      <div className="font-mono" style={{ position: "relative", height: 16, marginTop: 6, fontSize: 11, color: INK_SOFT }}>
        <span style={{ position: "absolute", left: pos(minimum), transform: "translateX(-50%)", whiteSpace: "nowrap" }}>{eur(minimum)}</span>
        <span style={{ position: "absolute", left: pos(maximum), transform: "translateX(-50%)", whiteSpace: "nowrap" }}>{eur(maximum)}</span>
      </div>
    </div>
  );
}

export function StepWaardering({ d, set, calc, parkeerplaatsenGarages, addParkeerplaats, removeParkeerplaats, updateParkeerplaats, portefeuille }) {
  // de ABEX-woningindex/vetusiteitscalculator hieronder is opgemaakt voor residentieel vastgoed
  // (de KLASSEN-tabel = woning-/appartementstypes) — bij KMO-vastgoed/Bedrijfsvastgoed wordt de
  // vervangingswaarde in de plaats daarvan manueel ingeschat op het tabblad "Bedrijfskenmerken"
  // (zie berekenWaardering), dus tonen we hier enkel een doorverwijzing i.p.v. een niet-relevante
  // rekentool.
  const isResidentieel = isResidentieelType(d);
  const isGarageStaanplaats = isGarage(d);
  // grond zonder gebouw: geen Abex, vetusteit of bedrijfsmatige vervangingswaarde
  const grondDossier = isGrond(d);
  // voor de klasse-mix hieronder: de "tweede klasse" moet binnen dezelfde groep (Woningen/
  // Appartementen) blijven als de eerste — een woning mengen met een appartementsklasse levert
  // geen zinvolle tussenwaarde op. Valt d.klasse (nog) niet op een KLASSEN-rij (nieuw dossier vóór
  // enige keuze), dan valt dit terug op "Woningen" als standaardgroep.
  const klasseObj1 = KLASSEN.find((k) => k.label === d.klasse);
  const klasseGroep = klasseObj1 ? klasseObj1.type : "Woningen";
  // een klasse uit de nieuwbouwprijzen-tabel (appartementen) mag enkel gemengd worden met een
  // andere klasse uit diezelfde tabel, nooit met een klassieke Abex-klasse (andere grootorde/
  // rekenwijze, zie berekenWaardering) — vandaar dit tweede filtercriterium naast klasseGroep.
  const klasseObj1IsNieuwbouwtabel = klasseObj1 ? typeof klasseObj1.waardePerM2Nieuwbouw === "number" : false;
  // De vetusiteitsregelaars gelden zowel voor de Abex-weg (woningen/appartementen) als voor de
  // nieuwbouwprijs per m² bij bedrijfsmatig vastgoed — één keer opgebouwd en in beide takken
  // getoond, zodat ze niet uit elkaar kunnen gaan lopen. Bij een garage/staanplaats blijft de
  // sectie bewust weg: die waardering werkt met een rechtstreekse prijs, zonder sleetberekening.
  // Een nieuw dossier start met de vetusteit op 0% en "nog niet bepaald" (vetusteitBepaald: false,
  // zie handleNew): de waardering krijgt dan een open punt tot de schatter een factor instelt of de
  // waarden bevestigt. Oudere dossiers hebben dit veld niet en blijven ongewijzigd.
  const vetNietBepaald = d.vetusteitBepaald === false;
  const gemiddeldeMethode = (d.vetusteitMethode || "Optellen") === "Gemiddelde";
  const voorstellenOuderdom = ouderdomVoorstellen(d.bouwjaar, d.renovatiejaar, d.referentiedatum);
  const zetVet = (k) => (e) => {
    set(k)(e);
    if (vetNietBepaald) set("vetusteitBepaald")(true);
  };
  const vetusiteitSectie = (
  <Section title="Vetusiteit" icon={Calculator}>
    {vetNietBepaald && (
      <div className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs px-3 py-2.5 rounded-lg" style={{ background: "#FBEAEA", color: DANGER }}>
        <AlertTriangle size={13} />
        <span className="flex-1">De vetusteit is nog niet bepaald. Stel de vier factoren hieronder in (de richtwaarden staan onder elke regelaar), of bevestig de huidige waarden.</span>
        <button type="button" onClick={() => set("vetusteitBepaald")(true)}
          className="px-2.5 py-1 rounded-md" style={{ border: `1px solid ${DANGER}`, color: DANGER, fontWeight: 500 }}>
          Huidige waarden bevestigen
        </button>
      </div>
    )}
    <Field label="Berekeningsmethode" full hint="Zelf te kiezen, per dossier verschillend — Optellen is de klassieke Belgische/Vlaamse schattingspraktijk">
      <Select zonderOnbekend options={OPTS.vetusteitMethode} value={d.vetusteitMethode || "Optellen"} onChange={set("vetusteitMethode")} />
    </Field>
    {/* bij "Gemiddelde" gelden de richtwaarden van domein/vetusteit.js, en stelt de app voor de
        ouderdom een trede voor op basis van het bouwjaar; bij "Optellen" blijft alles zoals voorheen */}
    <div className="col-span-2 grid grid-cols-2 gap-5">
      <div>
        <Slider label="Ouderdom" value={d.vetOuderdom} onChange={zetVet("vetOuderdom")}
          hint={gemiddeldeMethode ? `Richtwaarden gemiddelde methode: ${GEMIDDELDE_HINTS.ouderdom}` : "KAVEX-richtwaarden: 5j 0% · 10j 2% · 15j 4% · 20j 6% · 30j 10% · 50j 15% · 75j 25% · 100j 40%"} />
        {gemiddeldeMethode && voorstellenOuderdom.map((v) => (
          <div key={v.soort} className="flex flex-wrap items-center gap-2 text-xs mt-1.5" style={{ color: INK_SOFT }}>
            <span>{v.soort === "bouwjaar" ? "Voorstel uit het bouwjaar" : v.label}: {v.jaren} jaar → {v.trede} = {v.pct}%</span>
            {Number(d.vetOuderdom) !== v.pct && (
              <button type="button" onClick={() => zetVet("vetOuderdom")(String(v.pct))}
                className="px-2 py-0.5 rounded-md" style={{ border: `1px solid ${ACCENT}`, color: ACCENT, background: ACCENT_SOFT, fontWeight: 500 }}>
                Overnemen
              </button>
            )}
          </div>
        ))}
      </div>
      <Slider label="Frequentie van onderhoud" value={d.vetFrequentie} onChange={zetVet("vetFrequentie")}
        hint={gemiddeldeMethode ? `Richtwaarden gemiddelde methode: ${GEMIDDELDE_HINTS.frequentie}` : "KAVEX-richtwaarden: nieuwe staat 0% · zeer goed 4% · goed 8% · onregelmatig 14% · slecht 20%"} />
      <Slider label="Gebruik" value={d.vetGebruik} onChange={zetVet("vetGebruik")}
        hint={gemiddeldeMethode ? `Richtwaarden gemiddelde methode: ${GEMIDDELDE_HINTS.gebruik}` : "KAVEX-richtwaarden: weinig 0% · normaal 2% · druk 4% · intensief 8%"} />
      <Slider label="Kwaliteit van onderhoud" value={d.vetKwaliteit} onChange={zetVet("vetKwaliteit")}
        hint={gemiddeldeMethode ? `Richtwaarden gemiddelde methode: ${GEMIDDELDE_HINTS.kwaliteit}` : "KAVEX-richtwaarden: perfect 10% · normaal 20% · middelmatig 30% · nihil 40%"} />
    </div>
    {/* informatief: de praktische regel uit de KAVEX-basistabellen — stuurt de berekening niet */}
    <div className="col-span-2 -mb-4">
      <Uitleg toon="neutraal" titel="Praktische regel van KAVEX" kort={<>Ter info, volgens KAVEX: {KAVEX_DRIEFACTOREN.charAt(0).toLowerCase() + KAVEX_DRIEFACTOREN.slice(1)}</>}>
        <p className="text-xs" style={{ color: INK }}>{KAVEX_RENOVATIE}</p>
        <p className="text-xs mt-1.5" style={{ color: INK }}>De tabel geeft enkel de materiële sleet weer; de economische sleet (bv. een verouderde indeling of een gebouw dat enkel voor één doel geschikt is) moet nog afzonderlijk bepaald worden.</p>
        <p className="text-xs mt-1.5" style={{ color: INK_SOFT }}>Bron: {KAVEX_BRON}. Informatief — de app rekent met de factoren die je zelf instelt.</p>
      </Uitleg>
    </div>
    <div className="col-span-2 text-sm mt-1" style={{ color: STAMP }}>
      {calc.vetusteitMethode === "Gemiddelde"
        ? <>Gemiddelde vetusiteit (som van de vier factoren ÷ 4): <span className="font-mono font-medium">{pct(calc.totaalVetusiteit)}</span></>
        : <>Totale vetusiteit (som van de vier factoren, max. 100%): <span className="font-mono font-medium">{pct(calc.totaalVetusiteit)}</span></>}
    </div>
    {(() => {
      const bouwjaarOnbekend = !String(d.bouwjaar || "").trim() || d.bouwjaar === "Onbekend";
      const verplicht = bouwjaarOnbekend && calc.totaalVetusiteit > 0 && !String(d.vetusteitMotivering || "").trim();
      return (
        <>
        <Field label="Motivering van de vetusteit (komt in het verslag)" full
          hint={verplicht ? "Het bouwjaar is onbekend: verantwoord de vetusteit, bij voorkeur per bouwdeel (schil, technieken, afwerking)" : "Optioneel — bv. per bouwdeel: wat werd gerenoveerd en wat niet"}>
          <textarea value={d.vetusteitMotivering || ""} onChange={set("vetusteitMotivering")} rows={2}
            placeholder="Bv. schil en gelijkvloers gerenoveerd in 2021; technieken (gas-CV) en verdieping origineel"
            style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit", ...(verplicht ? { border: `1px solid ${DANGER}` } : {}) }} />
        </Field>
          {/* informatief: hulp bij een motivering per bouwdeel */}
          <div className="col-span-2 -mt-2">
            <Uitleg toon="neutraal" titel="Levensduur van materialen (KAVEX)" kort="Hulp bij een motivering per bouwdeel: hoe lang materialen meegaan bij goed en regelmatig onderhoud.">
              <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
                <tbody>
                  {KAVEX_LEVENSDUUR.map(([m, duur]) => (
                    <tr key={m} style={{ borderBottom: `1px dotted ${LINE}` }}>
                      <td className="py-1 pr-3 align-top" style={{ color: INK, whiteSpace: "nowrap" }}>{m}</td>
                      <td className="py-1" style={{ color: INK_SOFT }}>{duur}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs mt-2" style={{ color: INK_SOFT }}>{KAVEX_LEVENSDUUR_OPGELET}</p>
            </Uitleg>
          </div>
        </>
      );
    })()}
    {!isResidentieel && (
      <div className="col-span-2 text-xs" style={{ color: INK_SOFT, opacity: 0.85 }}>
        Wordt toegepast op de nieuwbouwwaarde uit de prijs per m² hierboven. Werk je met de
        reeds-afgeschreven vervangingswaarde van "Bedrijfskenmerken", dan zit de sleet daar per
        definitie al in verrekend en blijven deze regelaars dus zonder effect op de waardering.
      </div>
    )}
  </Section>
  );

  const openPunten = calc.controlePunten || [];
  return (
    <div>
      {/* de uitkomst blijft altijd in beeld terwijl je bijstuurt — het volledige overzicht staat onderaan */}
      <div className="waarde-balk no-print flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 mb-6 rounded-lg"
        style={{ background: PAPER_RAISED, border: `1px solid ${LINE}` }}>
        <span className="text-xs" style={{ color: INK_SOFT }}>Venale waarde</span>
        <span className="font-mono text-base" style={{ color: INK, fontWeight: 600 }}>{eur(calc.venaleWaarde)}</span>
        {openPunten.length > 0 ? (
          <span className="flex items-center gap-1 text-xs" style={{ color: DANGER }} title={openPunten.join(" · ")}>
            <AlertTriangle size={13} /> {openPunten.length === 1 ? `Berekening nog niet volledig: ${openPunten[0]}` : `Berekening: ${openPunten.length} punten open — ${openPunten.slice(0, 2).join(" · ")}${openPunten.length > 2 ? " …" : ""}`}
          </span>
        ) : (
          <span className="flex items-center gap-1 text-xs" style={{ color: STAMP }}><Check size={13} /> Berekening volledig</span>
        )}
      </div>
      {grondDossier ? (
        <Section title={isLandbouwgrond(d) ? "Waarde van de landbouwgrond" : "Waarde van de grond"} icon={Calculator}>
          <div className="col-span-2 text-xs mb-2" style={{ color: INK_SOFT, lineHeight: 1.55 }}>
            Er is geen gebouw: de Abex-index, de vetusteit en de bedrijfsmatige vervangingswaarde zijn niet van toepassing. De waarde
            is de grondwaarde per schijf (oppervlakte × prijs per m²) van het tabblad Perceel & grondwaarde, plus eventuele aanhorigheden.
          </div>
          <Field label="Grondwaarde per schijf">
            <div className="font-mono text-sm py-2" style={{ color: INK_SOFT }}>
              {calc.totaleGrondopp.toLocaleString("nl-BE", { maximumFractionDigits: 1 })} m² — {eur(calc.grondwaardeVoorPacht)}
            </div>
          </Field>
          {calc.isVerpacht && (
            <>
              <Field label="Pachtcorrectie (%)" hint="Optioneel — minwaarde omdat de grond verpacht is; zelf te bepalen, bv. uit verkopen van verpachte grond. Leeg = geen correctie.">
                <TextInput type="number" step="1" value={d.pachtcorrectiePct || ""} onChange={set("pachtcorrectiePct")} style={{ color: ACCENT }} />
              </Field>
              <Field label="Grondwaarde na pachtcorrectie">
                <div className="font-mono text-sm py-2" style={{ color: STAMP, fontWeight: 500 }}>{eur(calc.grondwaarde)}</div>
              </Field>
            </>
          )}
          {isLandbouwgrond(d) && !calc.isVerpacht && (
            <div className="col-span-2 text-xs" style={{ color: INK_SOFT }}>
              Is de grond verpacht? Kies dan op het tabblad Type, staat & kadaster bij "Pachtsituatie" voor "Verpacht" — dan kan je hier een pachtcorrectie toepassen.
            </div>
          )}
        </Section>
      ) : isGarageStaanplaats ? (
        <Section title="Waarde garage/staanplaats" icon={Calculator}>
          <div className="col-span-2 text-xs mb-2" style={{ color: INK_SOFT }}>
            De ABEX-woningindex en de bedrijfsmatige vervangingswaarde zijn niet van toepassing op een
            garage/staanplaats. Kies hieronder de methode die het best bij dit dossier past.
          </div>
          <Field label="Waarderingsmethode" full hint="Zelf te kiezen, per dossier verschillend">
            <Select zonderOnbekend options={OPTS.garageWaarderingsMethode} value={d.garageWaarderingsMethode} onChange={set("garageWaarderingsMethode")} />
          </Field>
          {calc.garageMethodeM2 ? (
            <>
              <Field label="Prijs per m² (€)">
                <TextInput type="number" value={d.garagePrijsPerM2} onChange={set("garagePrijsPerM2")} style={{ color: ACCENT }} />
              </Field>
              <Field label="Oppervlakte" hint="Uit de tabel 'Oppervlakte per bouweenheid' op het tabblad Afmetingen">
                <div className="font-mono text-sm py-2" style={{ color: INK_SOFT }}>{calc.totOppNaCoeff.toFixed(1)} m²</div>
              </Field>
            </>
          ) : (
            <>
              <Field label="Aantal">
                <TextInput type="number" min="1" value={d.garageAantal} onChange={set("garageAantal")} style={{ color: ACCENT }} />
              </Field>
              <Field label="Prijs per stuk (€)">
                <TextInput type="number" value={d.garagePrijsPerStuk} onChange={set("garagePrijsPerStuk")} style={{ color: ACCENT }} />
              </Field>
            </>
          )}
          <Field label="Waarde garage/staanplaats (berekend)" full>
            <div className="font-mono text-sm py-2" style={{ color: STAMP, fontWeight: 500 }}>{eur(calc.garageWaarde)}</div>
          </Field>
        </Section>
      ) : isResidentieel ? (
        <>
          <Section title="Vervangingswaarde (Abex)" icon={Calculator}>
            <Field label="Abex-index vandaag" hint="Periodiek te updaten">
              <TextInput type="number" value={d.abexIndexHuidig} onChange={set("abexIndexHuidig")} style={{ color: ACCENT }} />
            </Field>
            <Field label={klasseObj1IsNieuwbouwtabel ? "Prijs / m² (geselecteerd)" : "Abex-waarde / m² (geselecteerd)"}
              hint="Klik een cel in de tabel hieronder, combineer met een tweede klasse, of vul rechts een eigen waarde in">
              <div className="font-mono text-sm py-2" style={{ color: STAMP, fontWeight: 500 }}>{eur(calc.abexPerM2)} / m²</div>
            </Field>
            <Field label={klasseObj1IsNieuwbouwtabel ? "Eigen prijs / m² (optioneel)" : "Eigen Abex-waarde / m² (optioneel)"}
              hint={String(d.abexPerM2Override ?? "").trim() !== "" && !(num(d.abexPerM2Override) > 0)
                ? "0 telt niet als eigen waarde — de tabel wordt gebruikt. Maak het veld leeg."
                : "Overschrijft de tabel/mix hieronder volledig — vetusiteit blijft wel verrekend"}>
              <TextInput type="number" value={d.abexPerM2Override} onChange={set("abexPerM2Override")} placeholder="Leeg = uit de tabel/mix hieronder" style={{ color: ACCENT }} />
            </Field>
            <Field label="Basis van de eenheidsprijs (komt in het verslag)" hint={!d.bouwprijsBasis ? "Nog te kiezen — een lezer moet weten of btw en erelonen inbegrepen zijn" : undefined}>
              <Select options={OPTS.bouwprijsBasis} leeg="— kies —" value={d.bouwprijsBasis || ""} onChange={set("bouwprijsBasis")}
                style={!d.bouwprijsBasis ? { border: `1px solid ${DANGER}` } : undefined} />
            </Field>
            <Field label="Nieuwbouwwaarde (oppervlakte × eenheidsprijs)">
              <div className="font-mono text-sm py-2" style={{ color: INK_SOFT }}>{String(Math.round(calc.totOppNaCoeff * 10) / 10).replace(".", ",")} m² × {eur(calc.abexPerM2)} = {eur(calc.nieuwbouwwaarde)}</div>
            </Field>
          </Section>

          {/* Referentietabel(len): woningen en appartementen tonen elkaars tabel niet — een woning
              heeft niets aan de appartementen-tabellen en omgekeerd. Bij een appartement staan de
              nieuwbouwprijzen (geen gevel-uitsplitsing, zie berekenWaardering: gevelfactor = 1 voor
              die klassen) en de klassieke Abex-tabel bewust in twee aparte tabellen naast elkaar,
              i.p.v. samengevoegd — dat maakt duidelijker dat het om twee verschillende, niet onderling
              te vergelijken rekenwijzen gaat. */}
          {d.pandType !== "Appartement" ? (
            <div className="col-span-2 mb-8">
              <div className="text-xs mb-2" style={{ color: INK_SOFT }}>
                Abex-referentietabel — klik een cel om die waarde te gebruiken (herberekend op basis van Abex-index {d.abexIndexHuidig})
              </div>
              <AbexTabel rows={KLASSEN.filter((k) => k.type === "Woningen")} d={d} set={set} />
            </div>
          ) : (
            <div className="col-span-2 mb-8">
              <div className="text-xs mb-2" style={{ color: INK_SOFT }}>
                Nieuwbouwprijzen — klik een cel om die waarde te gebruiken. Dit zijn al actuele prijzen per m² (herrekend uit reële verkooppublicaties); een gevel-uitsplitsing is hier niet van toepassing.
              </div>
              <div className="rounded-lg overflow-hidden mb-6" style={{ border: `1px solid ${LINE}` }}>
                <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: "rgba(0,0,0,0.02)" }}>
                      <th className="text-left px-3 py-2" style={{ fontSize: 12, color: INK_SOFT, fontWeight: 500, borderBottom: `1px solid ${LINE}` }}>Klasse</th>
                      <th className="text-right px-3 py-2" style={{ fontSize: 12, color: INK_SOFT, fontWeight: 500, borderBottom: `1px solid ${LINE}` }}>€ / m²</th>
                    </tr>
                  </thead>
                  <tbody>
                    {KLASSEN.filter((k) => k.type === "Appartementen" && typeof k.waardePerM2Nieuwbouw === "number").map((k) => {
                      const active = k.label === d.klasse;
                      return (
                        <tr key={k.key} style={{ borderBottom: `1px solid ${LINE}` }}>
                          <td className="px-3 py-1.5" style={{ color: INK_SOFT }}>{k.label}</td>
                          <td className="px-3 py-1.5 text-right font-mono"
                            onClick={() => set("klasse")(k.label)}
                            style={{ color: active ? STAMP : INK_SOFT, background: active ? STAMP_SOFT : "transparent", fontWeight: active ? 500 : 400, cursor: "pointer" }}
                            title="Klik om deze prijs te gebruiken">
                            {k.waardePerM2Nieuwbouw.toFixed(2)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="text-xs mb-2" style={{ color: INK_SOFT }}>
                Klassieke Abex-tabel — klik een cel om die waarde te gebruiken (herberekend op basis van Abex-index {d.abexIndexHuidig})
              </div>
              <AbexTabel rows={KLASSEN.filter((k) => k.type === "Appartementen" && typeof k.waardePerM2Nieuwbouw !== "number")} d={d} set={set} />
            </div>
          )}

          {/* informatief: de typering van de klassen volgens KAVEX, als hulp bij de keuze */}
          {(() => {
            const huidig = typeringVoorKlasse(klasseObj1 && klasseObj1.key);
            const nieuwbouw = (d.staat || []).includes("Nieuw");
            const luxueus = /luxueus/i.test(String(d.klasse || ""));
            return (
              <div className="col-span-2 -mt-4">
                <Uitleg toon="neutraal" titel="Typering van alle klassen (KAVEX)" kort={huidig
                  ? <><strong>{huidig.titel}</strong> volgens KAVEX: {huidig.omschrijving.join("; ")}. {huidig.voorzien}</>
                  : <>Welke klasse past? Bekijk de typering volgens KAVEX.</>}>
                  {KAVEX_TYPERING.map((t) => (
                    <div key={t.titel} className="text-xs mb-2.5" style={{ color: INK }}>
                      <div style={{ fontWeight: 600 }}>{t.titel}</div>
                      <ul className="list-disc pl-5" style={{ color: INK_SOFT }}>{t.omschrijving.map((r) => <li key={r}>{r}</li>)}</ul>
                      <div style={{ color: INK_SOFT }}>{t.voorzien}</div>
                    </div>
                  ))}
                  <p className="text-xs" style={{ color: INK }}><strong>Opgelet:</strong> {KAVEX_E40}</p>
                  <p className="text-xs mt-1.5" style={{ color: INK_SOFT }}>Bron: {KAVEX_BRON}. Informatief — de klasse kies je zelf.</p>
                </Uitleg>
                {nieuwbouw && !luxueus && (
                  <div className="text-xs -mt-4 mb-6 px-3 py-2 rounded-lg" style={{ background: ACCENT_SOFT, color: INK }}>
                    Ter info: dit pand staat op "Nieuw". Volgens KAVEX vallen alle nieuwbouwwoningen en -appartementen met een E-peil onder E40 onder "luxueus".
                  </div>
                )}
              </div>
            );
          })()}

          <Geavanceerd titel="tweede klasse (mengen van twee Abex-klassen)" actief={!!d.klasse2}>
          <div className="col-span-2 mb-8">
            <div className="text-xs mb-2" style={{ color: INK_SOFT }}>
              Valt de afwerking van dit pand tussen twee klassen in? Combineer de geselecteerde klasse hierboven met een tweede klasse uit dezelfde groep ({klasseGroep}) — de twee basiswaarden worden dan naar verhouding gemengd i.p.v. dat je verplicht één van de twee moet kiezen.
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Tweede klasse (optioneel)" hint="Leeg = geen mix, enkel de geselecteerde klasse hierboven telt">
                <select value={d.klasse2} onChange={(e) => set("klasse2")(e.target.value)} style={inputStyle}>
                  <option value="">— geen (enkel de klasse hierboven) —</option>
                  {KLASSEN.filter((k) => k.type === klasseGroep && k.label !== d.klasse
                    && (typeof k.waardePerM2Nieuwbouw === "number") === klasseObj1IsNieuwbouwtabel).map((k) => (
                    <option key={k.key} value={k.label}>{k.label}</option>
                  ))}
                </select>
              </Field>
              {d.klasse2 && (
                <Field label="Mengverhouding" hint={`${100 - (num(d.klasseMixPct) || 0)}% "${d.klasse}" / ${num(d.klasseMixPct) || 0}% "${d.klasse2}"`}>
                  <Slider label={`Gewicht "${d.klasse2}"`} value={d.klasseMixPct} onChange={set("klasseMixPct")} />
                </Field>
              )}
            </div>
          </div>
          </Geavanceerd>

          {vetusiteitSectie}
        </>
      ) : (
        <>
          <Section title="Nieuwbouwwaarde (bedrijfsmatig)" icon={Calculator}>
            {calc.gebruiktZonesBouwprijs && (
              <div className="col-span-2 rounded-md p-3 text-sm" style={{ border: `1px solid ${LINE}`, background: PAPER_RAISED }}>
                <div style={{ fontWeight: 600, color: INK }}>Kostenbenadering per functie</div>
                <div className="text-xs mt-1" style={{ color: INK_SOFT }}>
                  Uit de oppervlakte per functie op het tabblad Afmetingen: nieuwbouwwaarde <span className="font-mono">{eur(calc.nieuwbouwwaarde)}</span>,
                  na vetusiteit <span className="font-mono" style={{ color: INK, fontWeight: 600 }}>{eur(calc.actueleWaardeGebouw)}</span>.
                  Dit krijgt voorrang op de prijs per m² en de vervangingswaarde hieronder.
                </div>
              </div>
            )}
            <div className="col-span-2 text-xs mb-2" style={{ color: INK_SOFT }}>
              De ABEX-woningindex is opgemaakt voor woningen en appartementen, en dus niet van toepassing hier.
              Er zijn twee wegen: ofwel geef je hieronder zelf een nieuwbouwprijs per m² in — dan wordt de
              nieuwbouwwaarde berekend en brengt de vetusiteit hieronder ze naar de actuele waarde, net zoals
              bij een woning — ofwel vul je op het tabblad "Bedrijfskenmerken" één reeds-afgeschreven
              vervangingswaarde in. Een ingevulde prijs per m² krijgt voorrang.
            </div>
            <Field label="Nieuwbouwprijs per m² (€)" hint="Zelf in te schatten, bv. op basis van recente bouwkosten voor dit type bedrijfsgebouw">
              <TextInput type="number" value={d.bedrijfsPrijsPerM2} onChange={set("bedrijfsPrijsPerM2")} style={{ color: ACCENT }} />
            </Field>
            <Field label="Oppervlakte" hint="Uit de tabel 'Oppervlakte per bouweenheid' op het tabblad Afmetingen">
              <div className="font-mono text-sm py-2" style={{ color: INK_SOFT }}>{calc.totOppNaCoeff.toFixed(1)} m²</div>
            </Field>
            {calc.gebruiktBedrijfsPrijsPerM2 && (
              <>
                <Field label="Nieuwbouwwaarde (berekend)">
                  <div className="font-mono text-sm py-2" style={{ color: INK_SOFT }}>{eur(calc.nieuwbouwwaarde)}</div>
                </Field>
                <Field label="Actuele waarde gebouw (na vetusiteit)">
                  <div className="font-mono text-sm py-2" style={{ color: STAMP, fontWeight: 500 }}>{eur(calc.actueleWaardeGebouw)}</div>
                </Field>
              </>
            )}
            <Field label="Vervangingswaarde (ingevuld op 'Bedrijfskenmerken')" full
              hint={calc.gebruiktBedrijfsPrijsPerM2 ? "Wordt nu niet gebruikt: de prijs per m² hierboven krijgt voorrang" : undefined}>
              <div className="font-mono text-sm py-2"
                style={{ color: calc.gebruiktBedrijfsVervangingswaarde ? STAMP : INK_SOFT, fontWeight: 500, opacity: calc.gebruiktBedrijfsPrijsPerM2 ? 0.5 : 1 }}>
                {d.bedrijfsVervangingswaarde ? eur(num(d.bedrijfsVervangingswaarde)) : "Nog niet ingevuld"}
              </div>
            </Field>
            {!calc.gebruiktBedrijfsPrijsPerM2 && !calc.gebruiktBedrijfsVervangingswaarde && (
              <div className="col-span-2 text-xs" style={{ color: DANGER }}>
                Geen van beide is ingevuld — de waardering valt daardoor voorlopig terug op de ABEX-woningindex,
                die voor dit vastgoedtype niet gekalibreerd is.
              </div>
            )}
          </Section>
          {vetusiteitSectie}
        </>
      )}

      {/* huurwaardebenadering (bedrijfsvastgoed): markthuur per functie (tabblad Afmetingen),
          gekapitaliseerd met het aanvangsrendement — zie berekenHuurwaarde in domein/zones.js */}
      {!isResidentieel && !isGarageStaanplaats && !grondDossier && (
        <Section title="Huurwaardebenadering" icon={Calculator}>
          {!calc.zonesCalc.metMarkthuur ? (
            <div className="col-span-2 text-xs" style={{ color: INK_SOFT }}>
              Vul op het tabblad Afmetingen een markthuur per functie in (€/m² per jaar) — dan wordt die hier gekapitaliseerd en
              vervangt ze in de venale waarde de directe kapitalisatie van één maandhuur.
            </div>
          ) : (
            <>
              <Field label="Markthuur (som per functie)"><div className="font-mono text-sm py-2" style={{ color: INK }}>{eur(calc.zonesCalc.markthuurJaar)} per jaar</div></Field>
              <Field label="Aanvangsrendement (%)" hint="Bruto aanvangsrendement voor dit type, deze ligging en dit huurprofiel">
                <TextInput type="number" step="0.05" value={d.huurwaardeYieldPct} onChange={set("huurwaardeYieldPct")} style={{ color: ACCENT }} />
              </Field>
              <Field label="Structurele leegstand (%)" hint="Optioneel — bv. voor een moeilijk verhuurbare zone">
                <TextInput type="number" step="0.5" value={d.huurwaardeLeegstandPct} onChange={set("huurwaardeLeegstandPct")} />
              </Field>
              <Field label="Niet-recupereerbare kosten (%)" hint="Optioneel — eigenaarslasten die niet op de huurder verhaald worden">
                <TextInput type="number" step="0.5" value={d.huurwaardeKostenPct} onChange={set("huurwaardeKostenPct")} />
              </Field>
              <Field label="Kosten koper (%)" hint="Registratierechten + notaris (± 12,5%); bij institutionele transacties boven € 2,5 miljoen wordt vaak 2,5% gehanteerd">
                <TextInput type="number" step="0.5" value={d.huurwaardeKostenKoperPct} onChange={set("huurwaardeKostenKoperPct")} />
                <QuickChips options={["12.5", "10", "2.5"]} onPick={(v) => set("huurwaardeKostenKoperPct")(v)} />
              </Field>
              {calc.huurwaarde && calc.huurwaarde.beschikbaar && (
                <div className="col-span-2 rounded-md p-3 text-sm" style={{ border: `1px solid ${LINE}`, background: PAPER_RAISED, fontVariantNumeric: "tabular-nums" }}>
                  {[
                    ["Netto huurwaarde", `${eur(calc.huurwaarde.nettoHuur)} per jaar`],
                    ["Investeringswaarde (kosten koper inbegrepen)", eur(calc.huurwaarde.investeringswaarde)],
                    ["Waarde na kosten koper", eur(calc.huurwaarde.waarde)],
                    ...(calc.huurwaarde.effectieveJaarhuur > 0 ? [["Effectieve huur (maandhuur × 12)", `${eur(calc.huurwaarde.effectieveJaarhuur)} per jaar`]] : []),
                  ].map(([k, v], i) => (
                    <div key={k} className="flex justify-between gap-3" style={{ padding: "3px 0", fontWeight: i === 2 ? 600 : 400, color: i === 2 ? INK : INK_SOFT }}>
                      <span>{k}</span><span className="font-mono">{v}</span>
                    </div>
                  ))}
                </div>
              )}
              {calc.huurwaarde && calc.huurwaarde.waarschuwingen.map((w) => (
                <div key={w} className="col-span-2 flex items-start gap-1.5 text-xs" style={{ color: DANGER }}>
                  <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: 1 }} /> <span>{w}</span>
                </div>
              ))}
              <Field label="Toelichting bij de huurwaarde (optioneel, komt in het verslag)" full>
                <textarea value={d.huurwaardeMotivering || ""} onChange={set("huurwaardeMotivering")} rows={2}
                  placeholder="Bv. referentiehuren in de zone, huurprofiel, looptijd en opzegmogelijkheden"
                  style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
              </Field>
            </>
          )}
        </Section>
      )}

      <Section title={calc.huurwaardeActief ? "Effectieve huur en directe kapitalisatie" : "Rendementsbenadering (directe kapitalisatie)"} icon={Calculator}>
        {calc.huurwaardeActief && (
          <div className="col-span-2 text-xs" style={{ color: INK_SOFT }}>
            De huurwaardebenadering hierboven vervangt in de venale waarde de directe kapitalisatie van de maandhuur hieronder;
            de maandhuur dient als effectieve huur ter vergelijking met de markthuur.
          </div>
        )}
        <Field label="Maandelijkse huurprijs (€)"><TextInput type="number" value={d.huurMaand} onChange={set("huurMaand")} style={{ color: ACCENT }} /></Field>
        <Field label="Yield van (%)"><TextInput type="number" step="0.05" value={d.yieldVan} onChange={set("yieldVan")} aria-invalid={calc.yieldFout ? true : undefined} style={{ color: ACCENT, ...(calc.yieldFout ? { border: `1px solid ${DANGER}` } : {}) }} /></Field>
        <Field label="Yield tot (%)"><TextInput type="number" step="0.05" value={d.yieldTot} onChange={set("yieldTot")} aria-invalid={calc.yieldFout ? true : undefined} style={{ color: ACCENT, ...(calc.yieldFout ? { border: `1px solid ${DANGER}` } : {}) }} /></Field>
        {calc.yieldFout && (
          // een verkeerd yieldbereik gaf voorheen stil een rendementswaarde van 0 (zie yieldFout in domein/waardering.js)
          <div role="alert" className="md:col-span-2 flex items-start gap-2 text-sm rounded px-3 py-2"
            style={{ color: DANGER, border: `1px solid ${DANGER}`, background: PAPER_RAISED }}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} /> <span>{calc.yieldFout}</span>
          </div>
        )}
        <Field label="Yield stap (%)"><TextInput type="number" step="0.05" min="0.05" value={d.yieldStap} onChange={set("yieldStap")} style={{ color: ACCENT }} /></Field>
        <Field label={`Jaarhuur (${calc.huurMaandenPerJaar} maanden, berekend)`} hint={calc.huurMaandenPerJaar === 12 ? "Bedrijfsmatig vastgoed rekent met de volle 12 maanden" : "Woningen: klassieke conventie van 10 maanden (leegstand, wanbetaling en kosten)"}><div className="font-mono text-sm py-2" style={{ color: INK_SOFT }}>{eur(calc.jaarhuur)}</div></Field>
        {calc.huurMaandenPerJaar === 12 && calc.jaarhuur > 0 && calc.totOppNaCoeff > 0 && (
          <Field label="Huur per m² per jaar (berekend)" hint="Ter controle tegenover de markthuur van vergelijkbare panden; komt ook in het verslag">
            <div className="font-mono text-sm py-2" style={{ color: INK_SOFT }}>{eur(calc.jaarhuur / calc.totOppNaCoeff)}/m²</div>
          </Field>
        )}
      </Section>

      <Geavanceerd titel="kosten koper en meerjaren-DCF bij de rendementsbenadering" actief={!!(d.dcfTransactiekostenActief || d.dcfMeerjarenActief)}>
      <Section title="Kosten koper bij de rendementsbenadering (optioneel)" icon={Calculator}>
        <div className="col-span-2">
          <Checkbox label="Kosten koper verrekenen op de gekapitaliseerde huurwaarde hierboven"
            checked={d.dcfTransactiekostenActief} onChange={set("dcfTransactiekostenActief")} />
          <div className="text-xs mt-1" style={{ color: INK_SOFT, opacity: 0.85 }}>
            Optionele extra, staat standaard uit. Richtwaarde: 12%-14% registratierechten en notariskosten — zelf te bepalen. Verrekend als minwaarde op de gekapitaliseerde huurwaarde hierboven. Gebruik binnen één dossier voor alle panden hetzelfde percentage, tenzij je het verschil motiveert. Telt, samen met een eventuele meerjaren-DCF, mee in de voorgestelde venale waarde bij "Eindconclusie" hieronder.
          </div>
        </div>
        {d.dcfTransactiekostenActief && (
          <>
            <Field label="Kosten koper (%)" hint="Richtwaarde: 12%-14% registratierechten en notariskosten">
              <TextInput type="number" step="0.5" value={d.dcfTransactiekostenPct} onChange={set("dcfTransactiekostenPct")} style={{ color: ACCENT }} />
            </Field>
            <Field label="Kosten koper (bedrag, berekend)">
              <div className="font-mono text-sm py-2" style={{ color: DANGER, fontWeight: 500 }}>
                {calc.dcfTransactiekostenBedrag ? `-${eur(calc.dcfTransactiekostenBedrag)}` : eur(0)}
              </div>
            </Field>
            <Field label="Rendementswaarde na kosten koper (berekend)">
              <div className="font-mono text-sm py-2" style={{ color: STAMP, fontWeight: 500 }}>{eur(calc.dcfWaardeNaTransactiekosten)}</div>
            </Field>
            <Field label="Motivering / toelichting" full>
              <textarea value={d.dcfTransactiekostenMotivering} onChange={set("dcfTransactiekostenMotivering")} rows={2}
                style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
            </Field>
          </>
        )}
      </Section>

      <Section title="Meerjaren-DCF (optioneel)" icon={Calculator}>
        <div className="col-span-2">
          <Checkbox label="Meerjaren-DCF berekenen — naast (niet in plaats van) de directe kapitalisatie hierboven"
            checked={d.dcfMeerjarenActief} onChange={set("dcfMeerjarenActief")} />
          <div className="text-xs mt-1" style={{ color: INK_SOFT, opacity: 0.85 }}>
            Optionele extra, staat standaard uit. Rekent met een reeks jaarlijkse huurinkomsten (met groei en eventuele leegstand) verdisconteerd tegen een zelf te kiezen discontovoet, plus een eindwaarde na het laatste jaar — rigoureuzer dan de directe kapitalisatie bij een pand met een reëel verhuurluik. Telt, samen met de rendementsbenadering hierboven, mee in de voorgestelde venale waarde bij "Eindconclusie" hieronder.
          </div>
        </div>
        {d.dcfMeerjarenActief && (
          <>
            <Field label="Aantal jaren"><TextInput type="number" value={d.dcfJaren} onChange={set("dcfJaren")} style={{ color: ACCENT }} /></Field>
            <Field label="Jaarlijkse huurgroei (%)"><TextInput type="number" inputMode="text" step="0.5" value={d.dcfHuurgroeiPct} onChange={set("dcfHuurgroeiPct")} style={{ color: ACCENT }} /></Field>
            <Field label="Leegstand (%)"><TextInput type="number" step="0.5" value={d.dcfLeegstandPct} onChange={set("dcfLeegstandPct")} style={{ color: ACCENT }} /></Field>
            <Field label="Discontovoet (%)"><TextInput type="number" step="0.5" value={d.dcfDiscontovoetPct} onChange={set("dcfDiscontovoetPct")} style={{ color: ACCENT }} /></Field>
            <Field label="Exit-yield bij eindwaarde (%)" hint="Leeg = gemiddelde van yield van/tot hierboven">
              <TextInput type="number" step="0.05" value={d.dcfExitYieldPct} onChange={set("dcfExitYieldPct")} placeholder={calc.dcfExitYieldPct ? calc.dcfExitYieldPct.toFixed(2) : ""} style={{ color: ACCENT }} />
            </Field>
            <Field label="Meerjaren-DCF-waarde (berekend)">
              <div className="font-mono text-sm py-2" style={{ color: STAMP, fontWeight: 500 }}>{calc.dcfMeerjarenWaarde ? eur(calc.dcfMeerjarenWaarde) : "n.v.t."}</div>
            </Field>
            <Field label="Motivering / toelichting" full>
              <textarea value={d.dcfMotivering} onChange={set("dcfMotivering")} rows={2}
                style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
            </Field>
          </>
        )}
      </Section>
      </Geavanceerd>

      {/* aanhorigheden: apart gewaardeerd en apart zichtbaar in het verslag (zie berekenWaardering) */}
      {!isGarageStaanplaats && (() => {
        const lijst = d.aanhorigheden || [];
        const zet = (nieuw) => set("aanhorigheden")(nieuw);
        return (
          <Section title="Aanhorigheden" icon={Calculator}>
            <div className="col-span-2 text-xs" style={{ color: INK_SOFT, lineHeight: 1.55 }}>
              Zwemvijver, poolhouse, zonnepanelen, thuisbatterij, laadpaal, … — elk met hun actuele waarde. Ze tellen op bij de
              intrinsieke waarde en staan apart in het verslag, zodat ze niet ongemerkt in de eenheidsprijs van het hoofdgebouw zitten.
            </div>
            {lijst.map((a) => (
              <div key={a.id} className="col-span-2 flex items-center gap-2">
                <input value={a.omschrijving || ""} placeholder="Omschrijving (bv. Zonnepanelen 6 kWp, 2022)" style={{ ...inputStyle, flex: 1 }}
                  onChange={(e) => zet(lijst.map((x) => (x.id === a.id ? { ...x, omschrijving: e.target.value } : x)))} />
                <GetalInput value={a.waarde || ""} placeholder="Actuele waarde (€)" style={{ ...inputStyle, width: 170, textAlign: "right" }}
                  onChange={(e) => zet(lijst.map((x) => (x.id === a.id ? { ...x, waarde: e.target.value } : x)))} />
                <button type="button" title="Verwijderen" onClick={() => zet(lijst.filter((x) => x.id !== a.id))}><Trash2 size={14} style={{ color: DANGER }} /></button>
              </div>
            ))}
            <div className="col-span-2 flex items-center justify-between">
              <button type="button" onClick={() => zet([...lijst, { id: `a${Date.now()}`, omschrijving: "", waarde: "" }])}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg" style={{ border: `1px solid ${LINE}`, color: INK }}>
                <Plus size={13} /> Aanhorigheid toevoegen
              </button>
              {calc.aanhorighedenTotaal > 0 && <span className="font-mono text-sm" style={{ color: STAMP }}>Totaal {eur(calc.aanhorighedenTotaal)}</span>}
            </div>
            {/* informatief: KAVEX-richtprijzen voor bijgebouwen, veranda's, kelder en zolder */}
            <div className="col-span-2">
              <Uitleg toon="neutraal" titel="KAVEX-richtprijzen per m²" kort={<>Hulp bij de waarde van een bijgebouw, garage, veranda, kelder of zolder: richtprijzen van KAVEX per m² bruto vloeroppervlakte, omgerekend naar Abex-index {d.abexIndexHuidig}.</>}>
                <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      <th className="text-left py-1 pr-3" style={{ color: INK_SOFT, fontWeight: 500 }}>Soort</th>
                      <th className="text-right py-1 pr-3" style={{ color: INK_SOFT, fontWeight: 500 }}>Abex 954</th>
                      <th className="text-right py-1" style={{ color: INK_SOFT, fontWeight: 500 }}>Abex {d.abexIndexHuidig}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {KAVEX_DIVERSEN.map(([soort, prijs]) => (
                      <tr key={soort} style={{ borderTop: `1px dotted ${LINE}` }}>
                        <td className="py-1 pr-3" style={{ color: INK }}>{soort}</td>
                        <td className="py-1 pr-3 text-right font-mono" style={{ color: INK_SOFT }}>{eur(prijs)}/m²</td>
                        <td className="py-1 text-right font-mono" style={{ color: INK }}>{eur(naarIndex(prijs, d.abexIndexHuidig))}/m²</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-xs mt-2" style={{ color: INK_SOFT }}>Nieuwbouwprijzen: trek de vetusteit er nog af en vul de actuele waarde in. Bruto vloeroppervlakte = buitenmuurse oppervlakte. Bron: {KAVEX_BRON}. Informatief — de app rekent enkel met de waarde die je zelf invult.</p>
              </Uitleg>
            </div>
          </Section>
        );
      })()}

      <Geavanceerd titel="marktmarge, gedwongen verkoop en energiecorrectie"
        actief={String(d.marktMargeOnderPct) !== "5" || String(d.marktMargeBovenPct) !== "5" || !!d.gedwongenVerkoopTonen || String(d.gedwongenFactor) !== "0.88" || !!d.energiecorrectieActief}>
      <Section title="Marktwaardebandbreedte" icon={Calculator}>
        <Field label="Ondergrens t.o.v. intrinsieke waarde (%)" hint="Standaard 5% — naar wens aan te passen">
          <TextInput type="number" step="0.5" value={d.marktMargeOnderPct} onChange={set("marktMargeOnderPct")} style={{ color: ACCENT }} />
        </Field>
        <Field label="Bovengrens t.o.v. intrinsieke waarde (%)" hint="Standaard 5% — naar wens aan te passen">
          <TextInput type="number" step="0.5" value={d.marktMargeBovenPct} onChange={set("marktMargeBovenPct")} style={{ color: ACCENT }} />
        </Field>
        {calc.marktMargeOnderPct !== calc.marktMargeBovenPct && (
          <Field label="Waarom een asymmetrische marge? (komt in het verslag)" full
            hint={!String(d.marktMargeMotivering || "").trim() ? "Nog in te vullen — een lezer vraagt zich anders af waarom de marge naar boven kleiner/groter is" : undefined}>
            <textarea value={d.marktMargeMotivering || ""} onChange={set("marktMargeMotivering")} rows={2}
              placeholder="Bv. beperkt opwaarts potentieel door het platte dak en de gasverwarming"
              style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit", ...(!String(d.marktMargeMotivering || "").trim() ? { border: `1px solid ${DANGER}` } : {}) }} />
          </Field>
        )}
      </Section>

      <Section title="Gedwongen verkoop" icon={Calculator}>
        <Field label="Gedwongen verkoopwaarde in het verslag"
          hint={`Automatisch = enkel bij hypothecair krediet of gerechtelijk. Nu: ${calc.toonGedwongenVerkoop ? "wordt vermeld" : "wordt niet vermeld"}${d.reden === "Echtscheiding" ? " — bij een echtscheiding geeft ze de overnemende partij een gratis, lager ankerpunt" : ""}`}>
          <Select zonderOnbekend options={["Automatisch (volgens de reden)", "Ja", "Nee"]} value={d.gedwongenVerkoopTonen || "Automatisch (volgens de reden)"}
            onChange={(e) => set("gedwongenVerkoopTonen")(e.target.value.startsWith("Automatisch") ? "" : e.target.value)} />
        </Field>
        {calc.toonGedwongenVerkoop !== false && (
          <Field label="Gedwongen-verkoopfactor" hint="Toegepast op de venale waarde, los van de rendementsbenadering — telt niet mee in de prijsvork">
            <TextInput type="number" step="0.01" value={d.gedwongenFactor} onChange={set("gedwongenFactor")} style={{ color: ACCENT }} />
          </Field>
        )}
      </Section>

      {/* geen EPC bij grond zonder gebouw */}
      {!grondDossier && (
        <Section title="Energiecorrectie (optioneel)" icon={Calculator}>
          <div className="col-span-2">
            <Checkbox label="Energiecorrectie toepassen op de waardering"
              checked={d.energiecorrectieActief} onChange={set("energiecorrectieActief")} />
            <div className="text-xs mt-1" style={{ color: INK_SOFT, opacity: 0.85 }}>
              Optionele extra, staat standaard uit. Bepaalt u hier een percentage, dan telt dat mee in de VOORGESTELDE venale waarde bij "Eindconclusie" hieronder — dat veld blijft evenwel altijd manueel overschrijfbaar, dus u houdt zelf het laatste woord.{d.epcStatus === "Aanwezig" && d.epcWaarde ? ` Ter info, louter indicatief: EPC ${d.epcWaarde} kWh/m² → richtwaarde ${pct(epcRichtwaardePct(d.epcWaarde))}.` : ""}
            </div>
          </div>
          {d.energiecorrectieActief && (
            <>
              <Field label="Correctie (%)" hint="Negatief bij een ongunstig energielabel, positief bij een gunstig label — zelf te bepalen">
                <TextInput type="number" inputMode="text" step="0.5" value={d.energiecorrectiePct} onChange={set("energiecorrectiePct")} style={{ color: ACCENT }} />
              </Field>
              <Field label="Correctiebedrag (berekend)">
                <div className="font-mono text-sm py-2" style={{ color: STAMP, fontWeight: 500 }}>{eur(calc.energiecorrectieBedrag)}</div>
              </Field>
              <Field label="Motivering / toelichting" full>
                <textarea value={d.energiecorrectieMotivering} onChange={set("energiecorrectieMotivering")} rows={2}
                  style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
              </Field>
            </>
          )}
        </Section>
      )}
      </Geavanceerd>

      <Section title="Eindconclusie" icon={Calculator}>
        <Field label="Venale waarde" full hint={
          calc.dcfSamengesteld > 0
            ? `Standaard voorgesteld als gemiddelde van de intrinsieke waarde${calc.energiecorrectieBedrag ? " + energiecorrectie" : ""} (${eur(calc.intrinsiek + calc.energiecorrectieBedrag)}) en de rendementswaarde (${eur(calc.dcfSamengesteld)}) — manueel te overschrijven`
            : `Standaard voorgesteld gelijk aan de intrinsieke waarde${calc.energiecorrectieBedrag ? " + energiecorrectie" : ""} — manueel te overschrijven`
        }>
          <TextInput type="number" value={d.venaleWaarde} onChange={set("venaleWaarde")} placeholder={calc.voorgesteldeVenaleWaarde.toFixed(0)} style={{ color: ACCENT, fontWeight: 500 }} />
        </Field>
        {/* prijsvork rond de venale waarde — berekend uit alle methode-uitkomsten (zie
            domein/prijsvork.js), manueel te overschrijven */}
        {calc.prijsvork && calc.prijsvork.beschikbaar && (
          <div className="md:col-span-2 rounded-md p-4 text-sm" style={{ border: `1px solid ${LINE}`, background: PAPER_RAISED, fontVariantNumeric: "tabular-nums" }}>
            <div className="flex items-baseline justify-between gap-2 mb-2">
              <span style={{ fontWeight: 500, color: INK }}>Prijsvork{calc.prijsvork.manueel ? " (manueel)" : ""}</span>
              <span className="font-mono" style={{ color: ACCENT, fontWeight: 500 }}>{eur(calc.prijsvork.minimum)} – {eur(calc.prijsvork.maximum)}</span>
            </div>
            <PrijsvorkBalk minimum={calc.prijsvork.minimum} maximum={calc.prijsvork.maximum} waarde={calc.venaleWaarde} compact />
            {calc.prijsvork.methodes.map((m) => (
              <div key={m.sleutel} className="flex justify-between gap-3 text-xs" style={{ color: INK_SOFT }}>
                <span>{m.label} <span style={{ opacity: 0.8 }}>({m.toelichting})</span></span>
                <span>{Math.round(m.onder) === Math.round(m.boven) ? eur(m.centrum) : `${eur(m.onder)} – ${eur(m.boven)}`}</span>
              </div>
            ))}
            {calc.prijsvork.manueel && (
              <div className="text-xs mt-1" style={{ color: INK_SOFT }}>Berekend zou zijn: {eur(calc.prijsvork.berekendOnder)} – {eur(calc.prijsvork.berekendBoven)}</div>
            )}
            <div className="text-xs mt-2" style={{ color: INK_SOFT, lineHeight: 1.5 }}>{calc.prijsvork.motivering}</div>
            {calc.prijsvork.waarschuwingen.map((w) => (
              <div key={w} className="flex items-start gap-1.5 text-xs mt-2" style={{ color: DANGER }}>
                <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: 1 }} /> <span>{w}</span>
              </div>
            ))}
          </div>
        )}
        <Field label="Prijsvork minimum (manueel)" hint="Leeg = berekend">
          <TextInput type="number" value={d.prijsvorkMin || ""} onChange={set("prijsvorkMin")} placeholder={calc.prijsvork ? String(calc.prijsvork.berekendOnder || "") : ""} />
        </Field>
        <Field label="Prijsvork maximum (manueel)" hint="Leeg = berekend">
          <TextInput type="number" value={d.prijsvorkMax || ""} onChange={set("prijsvorkMax")} placeholder={calc.prijsvork ? String(calc.prijsvork.berekendBoven || "") : ""} />
        </Field>
        <Field label="Toelichting bij de prijsvork (optioneel, komt in het verslag)" full>
          <textarea value={d.prijsvorkMotivering || ""} onChange={set("prijsvorkMotivering")} rows={2}
            placeholder="Bv. welke methode het zwaarst doorweegt, of waarom de vork smaller/breder gekozen werd"
            style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
        </Field>
      </Section>

      {/* Parkeerplaatsen & garages: dossierbreed (niet per pand, zie initialData.parkeerplaatsenGarages)
          — elk item telt afzonderlijk mee bovenop de venale waarde(n) hierboven, zie
          berekenParkeerplaatsenTotaal en het "Totale venale waarde"-veld in het rapport zelf. */}
      {parkeerplaatsenGarages && (
        <Section title="Parkeerplaatsen & garages" icon={Grid3x3}>
          <div className="col-span-2">
            <p className="text-xs mb-3" style={{ color: INK_SOFT }}>
              Apart te verkopen/verhuren parkeerplaatsen, garages of bergingen die bij deze opdracht horen — bv. een garagebox met een eigen kadastraal perceel. Geldt voor het hele dossier (niet per pand hierboven).
              {portefeuille && " Dit dossier heeft meerdere panden: deze tellen dus niet mee bij de venale waarde van dit pand, enkel bij het totaal in de prijstabel hieronder."}
            </p>
            {parkeerplaatsenGarages.length > 0 && (
              <div className="rounded-lg overflow-hidden mb-3" style={{ border: `1px solid ${LINE}` }}>
                <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: "rgba(0,0,0,0.02)" }}>
                      {["Type", "Aantal", "Waarde/stuk", "Omschrijving (optioneel)", "Subtotaal", ""].map((h) => (
                        <th key={h} className="text-left px-3 py-2" style={{ fontSize: 12, color: INK_SOFT, fontWeight: 500, borderBottom: `1px solid ${LINE}` }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {parkeerplaatsenGarages.map((p) => (
                      <tr key={p.id} style={{ borderBottom: `1px solid ${LINE}` }}>
                        <td className="px-2 py-1.5" style={{ width: 220 }}>
                          <select value={p.type} onChange={(e) => updateParkeerplaats(p.id, "type", e.target.value)} style={{ ...inputStyle, padding: "5px 8px", fontSize: 13 }}>
                            {PARKEER_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </td>
                        <td className="px-2 py-1.5" style={{ width: 80 }}>
                          <GetalInput min="1" value={p.aantal} onChange={(e) => updateParkeerplaats(p.id, "aantal", e.target.value)}
                            style={{ ...inputStyle, padding: "5px 8px", fontSize: 13 }} />
                        </td>
                        <td className="px-2 py-1.5" style={{ width: 130 }}>
                          <GetalInput placeholder="€" value={p.waardePerStuk} onChange={(e) => updateParkeerplaats(p.id, "waardePerStuk", e.target.value)}
                            style={{ ...inputStyle, padding: "5px 8px", fontSize: 13, color: ACCENT }} />
                        </td>
                        <td className="px-2 py-1.5">
                          <input type="text" value={p.omschrijving} onChange={(e) => updateParkeerplaats(p.id, "omschrijving", e.target.value)}
                            style={{ ...inputStyle, padding: "5px 8px", fontSize: 13 }} />
                        </td>
                        <td className="px-3 py-1.5 font-mono" style={{ fontSize: 13, color: INK_SOFT, whiteSpace: "nowrap" }}>{eur(num(p.aantal) * num(p.waardePerStuk))}</td>
                        <td className="px-2 py-1.5"><button onClick={() => removeParkeerplaats(p.id)}><Trash2 size={14} style={{ color: DANGER }} /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <button onClick={addParkeerplaats} className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg"
              style={{ border: `1px solid ${LINE}`, color: INK_SOFT, fontWeight: 500 }}>
              <Plus size={13} /> Parkeerplaats/garage toevoegen
            </button>
            {parkeerplaatsenGarages.length > 0 && (
              <div className="mt-3 flex justify-between items-center px-3 py-2 rounded-lg" style={{ background: "rgba(0,0,0,0.02)" }}>
                <span className="text-xs" style={{ color: INK_SOFT }}>Subtotaal parkeerplaatsen/garages</span>
                <span className="font-mono text-sm" style={{ fontWeight: 500 }}>{eur(berekenParkeerplaatsenTotaal(parkeerplaatsenGarages))}</span>
              </div>
            )}
          </div>
        </Section>
      )}

      {/* waarderingsoverzicht als grafiet kader (zie .schil in index.css) — het eindresultaat van
          dit tabblad, met de venale waarde en de prijsvork onderaan */}
      <div className="schil mt-8 rounded-lg p-6" style={{ background: PAPER }}>
        <div className="flex items-center justify-between mb-4 pb-3" style={{ borderBottom: `1px solid ${LINE}` }}>
          <span style={{ fontFamily: SANS, fontSize: 15, fontWeight: 600 }}>Waarderingsoverzicht</span>
          {calc.oppCheck
            ? <span className="flex items-center gap-1 text-xs" style={{ color: OK }}><Check size={13} /> gegevens volledig</span>
            : <span className="flex items-center gap-1 text-xs" style={{ color: "var(--waarschuwing)" }} title={(calc.controlePunten || []).join(" · ")}>
                <AlertTriangle size={13} /> {(calc.controlePunten || []).length === 1 ? (calc.controlePunten || [])[0] : `${(calc.controlePunten || []).length} punten onvolledig`}
              </span>}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-y-3 gap-x-8 font-mono text-sm">
          {grondDossier ? (
            calc.pachtcorrectieBedrag > 0 ? <Row label={`Pachtcorrectie (−${pct(calc.pachtcorrectiePct)})`} v={`−${eur(calc.pachtcorrectieBedrag)}`} /> : null
          ) : isGarageStaanplaats ? (
            // bij een garage/staanplaats zijn "Nieuwbouwwaarde"/"Actuele waarde" hetzelfde bedrag
            // (geen vetusiteit-afschrijving in die berekening, zie berekenWaardering) — één rij
            // i.p.v. twee identieke rijen is dan duidelijker.
            <Row label="Waarde garage/staanplaats" v={eur(calc.garageWaarde)} />
          ) : (
            <>
              <Row label="Nieuwbouwwaarde gebouw" v={eur(calc.nieuwbouwwaarde)} />
              <Row label="Actuele waarde gebouw" v={eur(calc.actueleWaardeGebouw)} />
            </>
          )}
          {d.pandType === "Appartement" && calc.effectiefGrondaandeel > 0 && (
            <Row label="Effectief grondaandeel" v={`${calc.effectiefGrondaandeel.toFixed(2)} m²`} />
          )}
          <Row label={
            calc.grondwaardeMeetellen === false
              ? "Grondwaarde (niet meegeteld — zie nieuwbouwprijzen-tabel)"
              : (d.grondAandeelGemeenschapActief ? "Grondwaarde (incl. aandeel gemeenschap +12%)" : "Grondwaarde")
          } v={eur(calc.grondwaarde)} />
          <Row label="Intrinsieke waarde" v={eur(calc.intrinsiek)} />
          <Row label={`Marktwaarde -${pct(calc.marktMargeOnderPct)}`} v={eur(calc.marktOnder)} />
          <Row label={`Marktwaarde +${pct(calc.marktMargeBovenPct)}`} v={eur(calc.marktBoven)} />
          <Row label="Gekapitaliseerde huurwaarde" v={calc.dcfWaarde ? eur(calc.dcfWaarde) : calc.yieldFout ? <span style={{ color: DANGER }}>fout in de yields</span> : "n.v.t."} />
          {d.dcfTransactiekostenActief && calc.dcfWaarde > 0 && (
            <Row label="Rendementswaarde na kosten koper (optioneel)" v={eur(calc.dcfWaardeNaTransactiekosten)} />
          )}
          {d.dcfMeerjarenActief && (
            <Row label="Meerjaren-DCF (optioneel)" v={calc.dcfMeerjarenWaarde ? eur(calc.dcfMeerjarenWaarde) : "n.v.t."} />
          )}
          {d.residueelActief && (
            <Row label="Residuele grondwaarde (optioneel)" v={eur(calc.residueleGrondwaarde)} />
          )}
          {calc.parkeerTotaal > 0 && (
            <Row label="Parkeerplaatsen/garages" v={eur(calc.parkeerTotaal)} />
          )}
          {calc.toonGedwongenVerkoop !== false && <Row label="Gedwongen verkoopwaarde" v={eur(calc.gedwongenVerkoop)} />}
          {d.energiecorrectieActief && calc.energiecorrectiePct !== 0 && (
            <Row label={`Energiecorrectie (${pct(calc.energiecorrectiePct)})`} v={eur(calc.energiecorrectieBedrag)} />
          )}
        </div>
        <div className="mt-5 pt-4 flex flex-wrap items-end justify-between gap-2" style={{ borderTop: `1px solid ${LINE}` }}>
          <span style={{ fontFamily: SANS, fontSize: 13, color: ACCENT, fontWeight: 600, letterSpacing: "0.04em", textTransform: "uppercase" }}>Venale waarde</span>
          <span className="font-mono" style={{ fontSize: 28, color: INK, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.1, borderBottom: `2px solid ${ACCENT}`, paddingBottom: 2 }}>{eur(calc.venaleWaarde)}</span>
        </div>
        {calc.prijsvork && calc.prijsvork.beschikbaar && (
          <PrijsvorkBalk minimum={calc.prijsvork.minimum} maximum={calc.prijsvork.maximum} waarde={calc.venaleWaarde} />
        )}
      </div>

      {/* Portefeuille-overzicht: enkel zichtbaar zodra dit dossier meer dan één pand bevat (zie
          extraPanden/StepPanden) — het bovenstaande "Waarderingsoverzicht" blijft altijd tonen wat
          het ACTIEVE pand alleen waard is; dit kader eronder telt alle panden (+ eventuele
          parkeerplaatsen/garages hierboven) samen, exact zoals dat straks ook in het
          samengevoegde rapport verschijnt (zie buildMultiPandReportData). */}
      {portefeuille && (() => {
        // prijstabel zoals bij een nieuwbouwproject: per lot verdieping, gewogen oppervlakte,
        // slaapkamers, terras/tuin, venale waarde en prijsvork, met het totaal — zie
        // domein/prijstabel.js (exact dezelfde tabel als in het verslag)
        const pt = bouwPrijstabel(portefeuille.panden.map((p) => ({ pd: p.pd || {}, calc: p.calc })), { parkeerTotaal: portefeuille.parkeerTotaal });
        const tv = pt.totaleVork;
        const th = { textAlign: "left", padding: "8px 10px", fontSize: 11, fontWeight: 600, color: INK_SOFT, textTransform: "uppercase", letterSpacing: 0.4, whiteSpace: "nowrap", borderBottom: `1px solid ${LINE}` };
        const td = { padding: "8px 10px", borderBottom: `1px solid ${LINE}`, whiteSpace: "nowrap", verticalAlign: "top" };
        const getalTd = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" };
        const m2 = (v) => (v > 0 ? `${v.toLocaleString("nl-BE", { maximumFractionDigits: 1 })} m²` : "—");
        return (
          <div className="mt-6 rounded-lg p-5" style={{ background: PAPER_RAISED, border: `1px solid ${LINE}` }}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <span style={{ fontFamily: SANS, fontSize: 15, fontWeight: 600 }}>{portefeuille.panden.every((p) => p.pd && p.pd.pandNaam) ? "Prijstabel — alle loten" : "Portefeuille-overzicht — alle panden"}</span>
              <span className="text-xs" style={{ color: INK_SOFT }}>Lot en verdieping vul je in op het tabblad Panden</span>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 720 }}>
                <thead><tr>
                  <th style={th}>Lot</th><th style={th}>Verdieping</th>
                  <th style={{ ...th, textAlign: "right" }}>{pt.oppLabel || "Gewogen opp."}</th><th style={{ ...th, textAlign: "right" }}>Slpk.</th>
                  <th style={{ ...th, textAlign: "right" }}>Terras/tuin</th><th style={{ ...th, textAlign: "right" }}>Venale waarde</th>
                  <th style={{ ...th, textAlign: "right" }}>€/m²</th><th style={{ ...th, textAlign: "right" }}>Prijsvork</th>
                </tr></thead>
                <tbody>
                  {pt.rijen.map((r, i) => (
                    <tr key={i}>
                      <td style={td}><div style={{ fontWeight: 600 }}>{r.lot}</div>{r.adres && <div className="text-xs" style={{ color: INK_SOFT }}>{r.adres}</div>}</td>
                      <td style={{ ...td, color: r.verdieping ? INK : INK_SOFT }}>{r.verdieping || "—"}</td>
                      <td style={getalTd}>{m2(r.gewogenOpp)}</td>
                      <td style={getalTd}>{r.slaapkamers || "—"}</td>
                      <td style={getalTd}>{m2(r.buitenOpp)}</td>
                      <td style={{ ...getalTd, fontWeight: 600 }}>{eur(r.venaleWaarde)}</td>
                      <td style={{ ...getalTd, color: INK_SOFT }}>{r.perM2 ? eur(r.perM2) : "—"}</td>
                      <td style={{ ...getalTd, color: INK_SOFT }}>{r.prijsvork ? `${eur(r.prijsvork.minimum)} – ${eur(r.prijsvork.maximum)}` : "—"}</td>
                    </tr>
                  ))}
                  {pt.parkeerTotaal > 0 && (
                    <tr>
                      <td style={td} colSpan={5}>Parkeerplaatsen & garages</td>
                      <td style={{ ...getalTd, fontWeight: 600 }}>{eur(pt.parkeerTotaal)}</td>
                      <td style={td} /><td style={td} />
                    </tr>
                  )}
                </tbody>
                <tfoot><tr>
                  <td style={{ ...td, fontWeight: 700, borderBottom: "none" }} colSpan={2}>Totaal ({pt.rijen.length} {pt.rijen.length === 1 ? "lot" : "loten"})</td>
                  <td style={{ ...getalTd, fontWeight: 700, borderBottom: "none" }}>{m2(pt.totaalOpp)}</td>
                  <td style={{ ...td, borderBottom: "none" }} colSpan={2} />
                  <td style={{ ...getalTd, fontWeight: 700, borderBottom: "none", color: OK }}>{eur(pt.totaal)}</td>
                  <td style={{ ...td, borderBottom: "none" }} />
                  <td style={{ ...getalTd, fontWeight: 700, borderBottom: "none" }}>{tv.minimum || tv.maximum ? `${eur(tv.minimum)} – ${eur(tv.maximum)}` : "—"}</td>
                </tr></tfoot>
              </table>
            </div>
            {(tv.minimum > 0 || tv.maximum > 0) && (
              <>
                <PrijsvorkBalk minimum={tv.minimum} maximum={tv.maximum} waarde={pt.totaal} />
                <div className="text-xs mt-1" style={{ color: INK_SOFT, lineHeight: 1.5 }}>{tv.motivering}</div>
                {tv.waarschuwingen.map((w) => (
                  <div key={w} className="flex items-start gap-1.5 text-xs mt-2" style={{ color: DANGER }}>
                    <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: 1 }} /> <span>{w}</span>
                  </div>
                ))}
              </>
            )}
          </div>
        );
      })()}
    </div>
  );
}
