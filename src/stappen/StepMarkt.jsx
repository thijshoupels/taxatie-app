// ----------------------------------------------------------------------------
// stappen/StepMarkt.jsx — wizardtabblad "Markt, stedenbouw & juridisch"
// ----------------------------------------------------------------------------
// Uit App.jsx gehaald (opsplitsing in kleinere modules, stap 10) zonder de logica/opmaak zelf te
// wijzigen.
import { isResidentieelType } from "../domein/vastgoedtypes.js";
import React from "react";
import { LineChart, ClipboardList } from "lucide-react";
import { OPTS, KLASSEN, DANGER, INK_SOFT } from "../constants.js";
import { GEVELS_PER_BOUWTYPE } from "../domein/controles.js";
import { Field, inputStyle, TextInput, Select, Section } from "../ui/velden.jsx";
import { OmgevingscheckPaneel } from "../omgevingscheck/OmgevingscheckPaneel.jsx";

// ---------- step 5: markt & stedenbouw ----------
export function StepMarkt({ d, set }) {
  return (
    <div>
      {/* openbare gegevens per perceel, met voorstellen voor de stedenbouwkundige velden hieronder
          (en de Mobiscore op het tabblad Ligging) — zie omgevingscheck/OmgevingscheckPaneel.jsx */}
      <OmgevingscheckPaneel d={d} set={set} />

      <Section title="Markt & algemeen gebruik" icon={LineChart}>
        <Field label="Gebruik">
          <Select options={["Normaal", "Verhuurd", "Leegstaand"]} value={d.gebruik} onChange={set("gebruik")} />
        </Field>
        <Field label={isResidentieelType(d) ? "Bewoonbaarheid" : "Functionele geschiktheid"}
          hint={isResidentieelType(d) ? undefined : "Geschiktheid van het pand voor het beoogde bedrijfsmatige gebruik"}>
          <Select options={OPTS.kwaliteit} value={d.bewoonbaarheid} onChange={set("bewoonbaarheid")} />
        </Field>
        <Field label="Aanbod te koop"><Select options={OPTS.aanbod} value={d.aanbodTeKoop} onChange={set("aanbodTeKoop")} /></Field>
        <Field label="Aanbod te huur"><Select options={OPTS.aanbod} value={d.aanbodTeHuur} onChange={set("aanbodTeHuur")} /></Field>
        <Field label="Verkoopbaarheid"><Select options={OPTS.kwaliteit} value={d.verkoopbaarheid} onChange={set("verkoopbaarheid")} /></Field>
        <Field label="Uitzicht"><Select options={OPTS.kwaliteit} value={d.uitzicht} onChange={set("uitzicht")} /></Field>
        <Field label="Onderhoud"><Select options={OPTS.kwaliteit} value={d.onderhoud} onChange={set("onderhoud")} /></Field>
        <Field label="Inrichting"><Select options={OPTS.kwaliteit} value={d.inrichting} onChange={set("inrichting")} /></Field>
        {/* Klasse/Gevel sturen de ABEX-woningindex in de waarderingsmodule (zie berekenWaardering)
            — enkel zinvol bij Residentieel; bij KMO-/Bedrijfsvastgoed wordt de vervangingswaarde
            manueel ingeschat op het tabblad "Bedrijfskenmerken" (bedrijfsVervangingswaarde) */}
        {isResidentieelType(d) && (
          <>
            <Field label="Klasse" hint="Stuurt de Abex-waarde/m² in de waarderingsmodule">
              <select value={d.klasse} onChange={set("klasse")} style={inputStyle}>
                {["Woningen", "Appartementen"].map((groep) => (
                  <optgroup key={groep} label={groep}>
                    {KLASSEN.filter((k) => k.type === groep).map((k) => <option key={k.key} value={k.label}>{k.label}</option>)}
                  </optgroup>
                ))}
              </select>
              {/* een appartement met een woningklasse (of omgekeerd) rekent met de verkeerde prijs per m² */}
              {(() => {
                const k = KLASSEN.find((x) => x.label === d.klasse);
                const isApp = d.pandType === "Appartement";
                const fout = !k ? `Klasse "${d.klasse}" bestaat niet meer — kies opnieuw.`
                  : isApp && k.type !== "Appartementen" ? "Dit is een woningklasse, maar het pand is een appartement — kies een appartementsklasse."
                  : !isApp && (d.pandType || "Woning") === "Woning" && k.type === "Appartementen" ? "Dit is een appartementsklasse, maar het pand is een woning." : "";
                return fout ? <div className="text-xs mt-1.5" style={{ color: DANGER }}>{fout}</div> : null;
              })()}
            </Field>
            <Field label="Gevel">
              <Select zonderOnbekend options={["2-gevel", "3-gevel", "4-gevel"]} value={d.gevel} onChange={set("gevel")} />
              {/* het bouwtype (tabblad Type) en de gevels moeten overeenstemmen — anders staat er in het
                  verslag "halfopen" terwijl de berekening met 4 gevels rekent */}
              {(d.pandType || "Woning") === "Woning" && GEVELS_PER_BOUWTYPE[d.bouwtype] && GEVELS_PER_BOUWTYPE[d.bouwtype] !== d.gevel && (
                <div className="text-xs mt-1.5" style={{ color: DANGER }}>
                  Bouwtype "{d.bouwtype}" hoort bij {GEVELS_PER_BOUWTYPE[d.bouwtype]}.{" "}
                  <button type="button" className="underline" onClick={() => set("gevel")(GEVELS_PER_BOUWTYPE[d.bouwtype])}>Gelijkzetten</button>
                </div>
              )}
            </Field>
          </>
        )}
      </Section>

      {/* De huurgegevens (huurder, huurcontract, kosten & voorwaarden) staan sinds kort op een eigen
          tabblad "Verhuring" i.p.v. hier als sectie tussen de andere markt-velden — zie
          stappen/StepVerhuring.jsx. Dat tabblad verschijnt in de wizard zodra "Gebruik" hierboven op
          "Verhuurd" staat (zie de steps-array in DossierWizard), net zoals dit "Gebruik"-veld dat
          altijd al bepaalde. */}

      <Section title="Attesten" icon={ClipboardList}>
        <Field label="Asbestattest" hint={/^\d{4}$/.test(String(d.bouwjaar || "").trim()) && Number(d.bouwjaar) < 2001 ? "Gebouwd vóór 2001: bij een verkoop is een asbestattest verplicht" : "Verplicht bij de verkoop van een gebouw van vóór 2001"}>
          <Select options={OPTS.asbestattest} leeg="— niet vermelden —" value={d.asbestattest || ""} onChange={set("asbestattest")} />
        </Field>
        <Field label="Bodemattest" hint="Verplicht bij de verkoop van een grond of gebouw">
          <Select options={OPTS.bodemattest} leeg="— niet vermelden —" value={d.bodemattest || ""} onChange={set("bodemattest")} />
        </Field>
      </Section>

      <Section title="Juridische gegevens" icon={ClipboardList}>
        <Field label="Type verwervingsakte"><TextInput value={d.aankoopAkteType} onChange={set("aankoopAkteType")} placeholder="bv. akte van aankoop, schenking, erfenis" /></Field>
        <Field label="Datum verwervingsakte"><TextInput type="date" value={d.aankoopAkteDatum} onChange={set("aankoopAkteDatum")} /></Field>
        <Field label="Datum basisakte" hint="Bij mede-eigendom / appartementen"><TextInput type="date" value={d.basisAkteDatum} onChange={set("basisAkteDatum")} /></Field>
        <Field label="Erfdienstbaarheden"><TextInput value={d.erfdienstbaarheden} onChange={set("erfdienstbaarheden")} placeholder="wettelijk of conventioneel" /></Field>
        <Field label="Overige zakelijke rechten" full><TextInput value={d.zakelijkeRechten} onChange={set("zakelijkeRechten")} /></Field>
      </Section>

      <Section title="Stedenbouwkundige gegevens" icon={ClipboardList}>
        <Field label="Gewestplan hoofdbestemming"><Select options={OPTS.gewestplan} value={d.gewestplan} onChange={set("gewestplan")} /></Field>
        {d.gewestplan === "Andere" && (
          <Field label="Welke bestemming? (komt in het verslag)">
            <TextInput value={d.gewestplanAndere || ""} onChange={set("gewestplanAndere")} placeholder="bv. zone voor ambachtelijke bedrijven, gemengd woon- en bedrijvengebied"
              style={!String(d.gewestplanAndere || "").trim() ? { border: `1px solid ${DANGER}` } : undefined} />
          </Field>
        )}
        <Field label="Zonevreemd" hint={isResidentieelType(d) && ["Agrarisch gebied", "Industriegebied"].includes(d.gewestplan) && !d.zonevreemd ? "Woning in een niet-woonzone: geef aan of ze zonevreemd is" : "Gebruik in strijd met de bestemming (bv. woning in agrarisch gebied)"}>
          <Select options={OPTS.jaNee} leeg="— kies —" value={d.zonevreemd || ""} onChange={set("zonevreemd")} />
        </Field>
        {d.zonevreemd === "Ja" && (
          <Field label="Gevolgen van de zonevreemdheid (komt in het verslag)" full>
            <textarea value={d.zonevreemdToelichting || ""} onChange={set("zonevreemdToelichting")} rows={3}
              placeholder="Bv. basisrechten zonevreemde woningen: uitbreiding tot 1.000 m³, herbouw op dezelfde plaats; vergunningstoestand poolhouse en zwemvijver nagekeken"
              style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit", ...(!String(d.zonevreemdToelichting || "").trim() ? { border: `1px solid ${DANGER}` } : {}) }} />
          </Field>
        )}
        <Field label="Erfgoed"><Select options={OPTS.jaNee} value={d.erfgoed} onChange={set("erfgoed")} /></Field>
        <Field label="Voorkooprecht"><Select options={OPTS.jaNee} value={d.voorkooprecht} onChange={set("voorkooprecht")} /></Field>
        <Field label="Bouwmisdrijven"><Select options={OPTS.jaNee} value={d.bouwmisdrijven} onChange={set("bouwmisdrijven")} /></Field>
        <Field label="Vergunning"><Select options={OPTS.jaNee} value={d.vergunning} onChange={set("vergunning")} /></Field>
        <Field label="Verkaveling"><Select options={OPTS.jaNee} value={d.verkaveling} onChange={set("verkaveling")} /></Field>
        <Field label="Overstromingsgevoeligheid perceel (watertoets P-score)"><Select options={OPTS.score} value={d.watertoetsP} onChange={set("watertoetsP")} /></Field>
        <Field label="Overstromingsgevoeligheid gebouw (watertoets G-score)"><Select options={OPTS.score} value={d.watertoetsG} onChange={set("watertoetsG")} /></Field>
      </Section>
    </div>
  );
}
