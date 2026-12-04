// ----------------------------------------------------------------------------
// schermen/DossierWizard.jsx — de volledige taxatiewizard (alle tabbladen + opslaglogica)
// ----------------------------------------------------------------------------
// Uit App.jsx gehaald (opsplitsing in kleinere modules, stap 12 — de laatste stap van deze
// opsplitsing) zonder de logica/opmaak zelf te wijzigen.
import { pandNaamKort } from "../domein/locatie.js";
import { isResidentieelType, isZonderGebouw, isGrond } from "../domein/vastgoedtypes.js";
import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  Home, MapPin, Building2, Layers, Flame, Sofa, LineChart, ClipboardList,
  Grid3x3, Ruler, Calculator, Image as ImageIcon, FileText, Paperclip, Users, KeyRound,
  ChevronLeft, ChevronRight, AlertTriangle, Trash2, Plus, WifiOff, Copy,
} from "lucide-react";
import {
  INK, INK_SOFT, PAPER, PAPER_RAISED, LINE, ACCENT, ACCENT_SOFT, ACCENT_CONTRAST, STAMP, STAMP_SOFT, SANS,
  VERDIEPINGEN, maakLeegPand,
} from "../constants.js";
import { uid } from "../lib/format.js";
import { isJpegFile, resizeImageBlob, resizeImageBlobBinnenBudget } from "../lib/afbeeldingen.js";
import { berekenParkeerplaatsenTotaal, berekenWaardering, useCalc } from "../domein/waardering.js";
import { dupliceerPand } from "../domein/prijstabel.js";
import { supabase } from "../data/supabase.js";
import { uploadDocumentNaarStorage } from "../data/ai.js";
import { Field, TextInput } from "../ui/velden.jsx";
import { HandleidingKnop } from "../ui/HandleidingKnop.jsx";
import { KwaliteitsBadge, KwaliteitsPaneel } from "../ui/Kwaliteit.jsx";
import { berekenKwaliteit } from "../domein/kwaliteit.js";
import { voortgangPerTab, voortgangTekst } from "../domein/voortgang.js";
import { WeergaveProvider, WeergaveSchakelaar } from "../ui/Weergave.jsx";
import { StartScherm, startTonen } from "./StartScherm.jsx";
import { magAiConclusie } from "../data/aiConclusie.js";
import { naStatusWissel } from "../domein/status.js";
import { valideerDossier } from "../App.jsx";
import { StepRapport } from "../rapport/StepRapport.jsx";
import { StepOpdracht } from "../stappen/StepOpdracht.jsx";
import { StepLigging } from "../stappen/StepLigging.jsx";
import { maakOpslagWachtrij } from "../lib/opslagWachtrij.js";
import { StepType } from "../stappen/StepType.jsx";
import { StepConstructie } from "../stappen/StepConstructie.jsx";
import { StepInstallaties } from "../stappen/StepInstallaties.jsx";
import { StepRuimteEigenschappen } from "../stappen/StepRuimteEigenschappen.jsx";
import { StepBedrijfskenmerken } from "../stappen/StepBedrijfskenmerken.jsx";
import { StepMarkt } from "../stappen/StepMarkt.jsx";
import { StepVerhuring } from "../stappen/StepVerhuring.jsx";
import { StepDocumenten } from "../stappen/StepDocumenten.jsx";
import { StepFotos } from "../stappen/StepFotos.jsx";
import { StepSwot } from "../stappen/StepSwot.jsx";
import { StepAfmetingen } from "../stappen/StepAfmetingen.jsx";
import { StepVergelijkingspunten } from "../stappen/StepVergelijkingspunten.jsx";
import { StepWaardering } from "../stappen/StepWaardering.jsx";

// ---------- meerdere panden in één dossier ----------
// Label voor één pand in de lijsten hieronder — een ingevuld adres krijgt voorrang op het
// (optionele) label dat bij het toevoegen werd meegegeven, zodat de lijst na verloop van tijd
// vanzelf betekenisvoller wordt naarmate de gegevens ingevuld raken.
// met een lot (bv. "GLV A") eerst het lot: de loten van één gebouw delen meestal hetzelfde adres
function pandLabel(pand, fallback) {
  // zonder adres (bv. een grond): "Perceel <CaPaKey>" — zie domein/locatie.js
  const adres = pandNaamKort(pand);
  if (pand.pandNaam) return adres ? `${pand.pandNaam} · ${adres}` : pand.pandNaam;
  return adres || fallback;
}

// Dunne, altijd-zichtbare balk boven elk pand-gebonden tabblad (Ligging t/m Foto's) — toont welk
// pand er precies bewerkt wordt en laat toe snel te wisselen, zonder terug naar het tabblad
// "Panden" te moeten gaan. Blijft volledig verborgen zolang er geen enkel extra pand is (d.i. elk
// gewoon, bestaand dossier) — dan is er ook niets om tussen te kiezen.
function PandenBalk({ d, veiligePandIndex, setActievePandIndex }) {
  if (!d.extraPanden || d.extraPanden.length === 0) return null;
  const namen = [pandLabel(d, "Hoofdpand"), ...d.extraPanden.map((p, i) => pandLabel(p, `Pand ${i + 2}`))];
  return (
    <div className="no-print flex items-center gap-1.5 flex-wrap mb-5 pb-4" style={{ borderBottom: `1px solid ${LINE}` }}>
      <span style={{ fontSize: 11, color: INK_SOFT, marginRight: 2 }}>Je bewerkt nu:</span>
      {namen.map((naam, i) => (
        <button key={i} type="button" onClick={() => setActievePandIndex(i)}
          className="text-xs px-2.5 py-1 rounded-full"
          style={{
            background: i === veiligePandIndex ? ACCENT : "transparent",
            color: i === veiligePandIndex ? ACCENT_CONTRAST : INK_SOFT,
            border: `1px solid ${i === veiligePandIndex ? ACCENT : LINE}`, fontWeight: 500,
          }}>
          {i === 0 ? "Hoofdpand" : `Pand ${i + 1}`}{naam ? ` — ${naam}` : ""}
        </button>
      ))}
    </div>
  );
}

// Beheer-tabblad: panden toevoegen/verwijderen/kiezen. De eigenlijke gegevens van elk pand (type,
// ligging, constructie, waardering, foto's...) worden NIET hier ingevuld, maar via de andere
// tabbladen — telkens voor het pand dat via de knoppen hieronder (of via PandenBalk hierboven)
// als actief gekozen is. Zie de toelichting bij bindPand() in DossierWizard.
function StepPanden({ d, veiligePandIndex, setActievePandIndex, addPand, removePand, dupliceer, zetPandVeld }) {
  const [nieuweNaam, setNieuweNaam] = useState("");
  const rijen = [
    { naam: pandLabel(d, "Hoofdpand — nog geen adres ingevuld"), vastgoedType: d.vastgoedType, isHoofdpand: true, lot: d.pandNaam || "", verdieping: d.lotVerdieping || "" },
    ...d.extraPanden.map((p, i) => ({ naam: pandLabel(p, `Pand ${i + 2} — nog geen adres ingevuld`), vastgoedType: p.vastgoedType, isHoofdpand: false, lot: p.pandNaam || "", verdieping: p.lotVerdieping || "" })),
  ];
  return (
    <div>
      <div className="mb-5">
        <div style={{ fontFamily: SANS, fontSize: 16, fontWeight: 500, marginBottom: 6 }}>Panden in dit dossier</div>
        <p style={{ fontSize: 13, color: INK_SOFT, lineHeight: 1.6, maxWidth: 640 }}>
          Bestaat deze opdracht uit meerdere eigendommen — bv. een woning én een apart kadastraal
          perceel, of meerdere appartementen — die samen in één taxatieverslag moeten komen? Voeg ze
          hieronder toe als afzonderlijke panden. Elk pand krijgt via de andere tabbladen hierboven
          zijn eigen volledige gegevens (type, ligging, constructie, waardering, foto's, …) — kies
          met "Bewerk dit pand" welk pand je op dat moment invult. Opdrachtgever, reden van
          waardering en schatter-expert (tabblad "Opdracht & partijen") gelden voor het hele dossier
          en hoef je maar één keer in te vullen. Het verslag toont straks elk pand afzonderlijk, plus
          een samenvattende tabel met de totale waarde van het hele dossier.
        </p>
        <p style={{ fontSize: 13, color: INK_SOFT, lineHeight: 1.6, maxWidth: 640, marginTop: 8 }}>
          <strong style={{ color: INK, fontWeight: 600 }}>Gelijkaardige loten</strong> (bv. een blok appartementen): werk
          eerst één lot volledig uit en klik dan op "Dupliceren" — het nieuwe lot krijgt al zijn
          gegevens (ruimtes, constructie, waardering, vergelijkingspunten, …), zonder foto's en
          documenten, en zonder een manueel ingevulde venale waarde of prijsvork. Pas daarna enkel aan
          wat verschilt. Geef elk pand een lot (bv. GLV A, 1ste B) en een verdieping: Waardering en het
          verslag tonen dan een prijstabel met de waarde per lot en de totaalprijs.
        </p>
      </div>
      <div className="flex flex-col gap-2 mb-6">
        {rijen.map((p, i) => (
          <div key={i} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg"
            style={{ border: `1px solid ${i === veiligePandIndex ? ACCENT : LINE}`, background: i === veiligePandIndex ? ACCENT_SOFT : PAPER_RAISED }}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div>
                <div style={{ fontSize: 14, fontWeight: 500 }}>{p.isHoofdpand ? "Hoofdpand" : `Pand ${i + 1}`} — {p.naam}</div>
                <div style={{ fontSize: 12, color: INK_SOFT }}>{p.vastgoedType}</div>
              </div>
              {/* lot + verdieping voor de prijstabel (zie domein/prijstabel.js) */}
              <label className="flex items-center gap-1.5" style={{ fontSize: 12, color: INK_SOFT }}>
                Lot
                <TextInput value={p.lot} onChange={(e) => zetPandVeld(i, "pandNaam", e.target.value)} placeholder="bv. GLV A" style={{ width: 96, padding: "5px 8px", fontSize: 13 }} />
              </label>
              <label className="flex items-center gap-1.5" style={{ fontSize: 12, color: INK_SOFT }}>
                Verdieping
                <TextInput value={p.verdieping} onChange={(e) => zetPandVeld(i, "lotVerdieping", e.target.value)} placeholder="bv. gelijkvloers" style={{ width: 120, padding: "5px 8px", fontSize: 13 }} />
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => dupliceer(i)} title="Nieuw pand met dezelfde gegevens (zonder foto's en documenten)"
                className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg" style={{ border: `1px solid ${LINE}`, color: INK, fontWeight: 500 }}>
                <Copy size={13} /> Dupliceren
              </button>
              <button type="button" onClick={() => setActievePandIndex(i)}
                className="text-xs px-3 py-1.5 rounded-lg" style={{ border: `1px solid ${LINE}`, color: INK, fontWeight: 500 }}>
                {i === veiligePandIndex ? "Actief" : "Bewerk dit pand"}
              </button>
              {!p.isHoofdpand && (
                <button type="button" title="Pand verwijderen"
                  onClick={() => { if (confirm(`Pand "${p.naam}" en al zijn ingevulde gegevens verwijderen uit dit dossier?`)) removePand(i - 1); }}
                  className="text-xs p-1.5 rounded-lg" style={{ color: "#991b1b" }}>
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="flex items-end gap-2">
        <Field label="Naam/label voor het nieuwe pand (optioneel)" hint='bv. "Garage", "Appartement 2" — mag ook leeg blijven'>
          <TextInput placeholder="Bv. Garage" value={nieuweNaam} onChange={(e) => setNieuweNaam(e.target.value)} />
        </Field>
        <button type="button" onClick={() => { addPand(nieuweNaam); setNieuweNaam(""); }}
          className="flex items-center gap-1.5 text-sm px-4 py-2 rounded-lg whitespace-nowrap"
          style={{ background: ACCENT, color: ACCENT_CONTRAST, fontWeight: 500 }}>
          <Plus size={14} /> Pand toevoegen
        </button>
      </div>
    </div>
  );
}

// enkel een gewoon object met veldwaarden telt als "vooraf ingevuld" — geen React-klik-event
const alsVooraf = (x) => (x && typeof x === "object" && !Array.isArray(x) && !("nativeEvent" in x) && !("target" in x) ? x : {});

export function DossierWizard({ initialDossier, onBack, onSave, huisstijl, user, onBewaarVoorkeuren, nieuw = false, onStartAfgerond }) {
  const [d, setD] = useState(initialDossier);
  const [step, setStep] = useState(0);
  // een nieuw dossier opent met het startscherm (vastgoedtype, adres, reden) — zie StartScherm.jsx
  const [toonStart, setToonStart] = useState(() => startTonen(nieuw, initialDossier));
  const calc = useCalc(d);
  // opslagstatus, zichtbaar gemaakt zodat een mislukte opslag (bv. door een te grote bijlage of
  // een netwerkprobleem) niet langer stilzwijgend verdwijnt — voorheen zag de gebruiker dit
  // nergens en verscheen het document/de eruit gehaalde gegevens later gewoon niet meer
  const [opslaanStatus, setOpslaanStatus] = useState("opgeslagen"); // "opgeslagen" | "bezig" | "fout" | "offline"
  const [opslaanFout, setOpslaanFout] = useState("");

  // Opslagacties mogen elkaar niet overlappen: op een trage verbinding duurt één opslagactie van een
  // dossier met foto's makkelijk 10 tot 30 seconden, terwijl de gebruiker verder typt. Voorheen
  // wachtte elke nieuwe opslagactie in een lus op de vorige, maar na 30 s liepen ze toch tegelijk —
  // en dan blokkeerden ze elkaar in de databank (zie lib/opslagWachtrij.js voor de volledige
  // uitleg en de vaststelling in de logboeken). Nu regelt een wachtrij dat er hooguit één
  // opslagactie tegelijk loopt en dat enkel de recentste wachtende toestand nog vertrekt.
  // De volgnummer-teller blijft: enkel het antwoord van de meest recente opslagactie mag de
  // status bijwerken.
  const opslaanVolgnrRef = useRef(0);
  // Staat er een wijziging klaar die de wachttijd hieronder nog niet gehaald heeft? En zo ja, met
  // welke gegevens? Beide als ref, zodat het verlaten van het dossier die laatste wijziging alsnog
  // kan wegschrijven zonder van een extra tekenbeurt af te hangen.
  const nietBewaardRef = useRef(false);
  const laatsteDRef = useRef(d);
  // Het dossier zoals het net ingeladen werd, staat per definitie al bewaard — enkel een échte
  // wijziging erna telt als "nog niet bewaard". Zonder dit zou het openen van een dossier alleen al
  // als openstaande wijziging gelden.
  const eersteWijzigingRef = useRef(true);

  // De eigenlijke opslagbeurt (één enkele aanroep van onSave), via een ref zodat ook een aanroep van
  // buiten de tekenbeurt altijd de meest recente onSave/props gebruikt.
  const bewaarNuRef = useRef(null);
  bewaarNuRef.current = async (teBewaren) => {
    const volgnr = ++opslaanVolgnrRef.current;
    setOpslaanStatus("bezig");
    let res;
    try {
      res = await onSave(teBewaren);
    } catch (e) {
      // saveDossier vangt zelf alle fouten op; dit is enkel een vangnet zodat de status nooit
      // eeuwig op "bezig" blijft staan
      res = { ok: false, error: `Opslaan mislukt: ${e?.message || e}` };
    }
    if (volgnr !== opslaanVolgnrRef.current) return res; // een nieuwere opslagactie is intussen gestart
    // staat er al een recentere toestand klaar in de wachtrij, dan blijft de status op "bezig" en
    // geldt de wijziging nog als niet bewaard — die volgende opslagactie beslist
    if (wachtrijRef.current && wachtrijRef.current.heeftWachtende()) return res;
    if (res && res.ok === false) {
      setOpslaanStatus("fout");
      setOpslaanFout(res.error || "Opslaan mislukt.");
    } else if (res && res.offline) {
      // geen fout: het dossier staat al veilig lokaal op dit toestel (zie data/dossiers.js/
      // saveDossier) en wordt automatisch naar de server geschreven zodra er weer verbinding is
      // — dit toont dus een kalmere, informatieve status i.p.v. de rode foutmelding.
      setOpslaanStatus("offline");
      setOpslaanFout("");
      nietBewaardRef.current = false;
    } else {
      setOpslaanStatus("opgeslagen");
      setOpslaanFout("");
      nietBewaardRef.current = false;
    }
    return res;
  };
  // één wachtrij per geopend dossier (blijft bestaan over de tekenbeurten heen)
  const wachtrijRef = useRef(null);
  if (!wachtrijRef.current) wachtrijRef.current = maakOpslagWachtrij((teBewaren) => bewaarNuRef.current(teBewaren));
  // élke weg naar het opslaan — de debounce hieronder, de knop "Overzicht" en het opruimen bij het
  // verlaten van de wizard — loopt via dezelfde wachtrij
  const bewaarRef = useRef(null);
  bewaarRef.current = (teBewaren) => wachtrijRef.current(teBewaren);

  // debounced auto-opslaan bij elke wijziging
  useEffect(() => {
    // meteen (synchroon) vastleggen dát er iets te bewaren valt en wát: de wachttijd hieronder is
    // precies het venster waarin een wijziging nog nergens staat
    laatsteDRef.current = d;
    // Het net ingeladen dossier NIET meteen opnieuw wegschrijven: dat gebeurde voorheen bij élke
    // keer openen (vastgesteld 13/11/2026 in de logboeken), waardoor "laatst bewerkt" verschoof en
    // een dossier dat je enkel bekeek bovenaan het overzicht sprong — zo leek een leeg duplicaat
    // het pas bewerkte, volledige dossier. Lokaal wachtende wijzigingen gaan via de synchronisatie
    // (synchroniseerWachtendeDossiers) naar de server, niet via het openen.
    if (eersteWijzigingRef.current) { eersteWijzigingRef.current = false; return undefined; }
    nietBewaardRef.current = true;
    const t = setTimeout(() => { bewaarRef.current(d); }, 900);
    return () => clearTimeout(t);
  }, [d]);

  // Verlaat de gebruiker de wizard op een andere manier dan via de knop "Overzicht" (bv. doordat de
  // app naar een ander scherm schakelt), dan mag die laatste wijziging evenmin verdwijnen. Lege
  // dependency-lijst: dit ruimt enkel op bij het écht verlaten van de wizard, niet bij elke
  // wijziging van d.
  useEffect(() => () => {
    if (nietBewaardRef.current) bewaarRef.current(laatsteDRef.current);
  }, []);

  // Waarschuwing bij het sluiten/herladen van het venster zolang er niet-bewaarde wijzigingen zijn.
  // Er was al een bevestiging bij de knop "Overzicht", maar niets bij het wegklikken van het tabblad
  // — en bij een geïnstalleerde app in een eigen venster is per ongeluk sluiten net waarschijnlijker.
  useEffect(() => {
    // "offline" hoort hier bewust ook bij "veilig, geen waarschuwing nodig": de wijzigingen staan
    // al op dit toestel bewaard (zie data/lokaleOpslag.js), dus sluiten van het venster kan hier,
    // anders dan bij een echte "fout", niets nog verliezen.
    if (opslaanStatus === "opgeslagen" || opslaanStatus === "offline") return;
    const waarschuw = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", waarschuw);
    return () => window.removeEventListener("beforeunload", waarschuw);
  }, [opslaanStatus]);

  const set = (key) => (e) => {
    const val = e && e.target ? e.target.value : e;
    setD((prev) => ({ ...prev, [key]: val }));
  };
  const setEig = (roomKey, field, val) => setD((p) => ({
    ...p, eigenschappen: { ...p.eigenschappen, [roomKey]: { ...p.eigenschappen[roomKey], [field]: val } },
  }));

  const addRuimte = () => setD((p) => ({
    ...p, ruimtes: [...p.ruimtes, { id: uid(), verdieping: "gelijkvloers", naam: "", opp: "", coeff: 1, vloer: "" }],
  }));
  // bulk-variant van addRuimte hierboven — voegt in één keer meerdere ruimtes tegelijk toe met een
  // reeds gekende naam/verdieping/oppervlakte (i.p.v. telkens een lege rij + een aparte
  // updateRuimte-aanroep per veld); gebruikt voor "Oppervlaktes uit plannen halen" in
  // StepDocumenten hieronder. Bestaande ruimtes blijven altijd ongemoeid — dit VOEGT enkel toe.
  const addRuimtesBulk = (rijen) => setD((p) => ({
    ...p, ruimtes: [...p.ruimtes, ...rijen.map((r) => {
      const v = VERDIEPINGEN.find((x) => x.key === r.verdieping) || VERDIEPINGEN[0];
      return { id: uid(), verdieping: v.key, naam: r.naam || "", opp: r.opp || "", coeff: v.defCoeff, vloer: "" };
    })],
  }));
  const removeRuimte = (id) => setD((p) => ({ ...p, ruimtes: p.ruimtes.filter((r) => r.id !== id) }));
  const updateRuimte = (id, key, val) => setD((p) => ({
    ...p, ruimtes: p.ruimtes.map((r) => r.id === id ? { ...r, [key]: val } : r),
  }));

  const addSchijf = (naam = "", opp = "") => setD((p) => ({
    ...p, schijven: [...p.schijven, { id: uid(), naam, opp, prijs: "" }],
  }));
  const removeSchijf = (id) => setD((p) => ({ ...p, schijven: p.schijven.filter((s) => s.id !== id) }));
  const updateSchijf = (id, key, val) => setD((p) => ({
    ...p, schijven: p.schijven.map((s) => s.id === id ? { ...s, [key]: val } : s),
  }));

  const addSlaapkamer = () => setD((p) => ({
    ...p, slaapkamers: [...p.slaapkamers, { id: uid(), naam: `Slaapkamer ${p.slaapkamers.length + 1}`, vloer: "", verdieping: "", ingemaaktKasten: "Nee", radiator: "" }],
  }));
  const removeSlaapkamer = (id) => setD((p) => ({ ...p, slaapkamers: p.slaapkamers.filter((s) => s.id !== id) }));
  const updateSlaapkamer = (id, key, val) => setD((p) => ({
    ...p, slaapkamers: p.slaapkamers.map((s) => s.id === id ? { ...s, [key]: val } : s),
  }));

  const addExtraRuimte = () => setD((p) => ({
    ...p, extraRuimtes: [...p.extraRuimtes, { id: uid(), naam: "", vloer: "", kenmerken: "" }],
  }));
  const removeExtraRuimte = (id) => setD((p) => ({ ...p, extraRuimtes: p.extraRuimtes.filter((r) => r.id !== id) }));
  const updateExtraRuimte = (id, key, val) => setD((p) => ({
    ...p, extraRuimtes: p.extraRuimtes.map((r) => r.id === id ? { ...r, [key]: val } : r),
  }));

  // vanaf hier duren de twee volledige Chromium-renderbeurten per PDF-aanvraag (zie de pijplijn in
  // de audit) merkbaar langer, en loopt een dossier dichter naar de 60-secondentijdslimiet van
  // /api/generate-pdf toe — louter een waarschuwing, geen harde grens: de schatter-expert beslist
  // zelf of alle foto's relevant zijn (zie audit, punt H2).
  const FOTO_WAARSCHUWING_AANTAL = 40;
  const addFotos = (files, onGeweigerd) => {
    const teAccepteren = [];
    const geweigerd = [];
    Array.from(files).forEach((f) => (isJpegFile(f) ? teAccepteren : geweigerd).push(f));
    if (geweigerd.length && onGeweigerd) onGeweigerd(geweigerd.map((f) => f.name));

    const vorigAantal = d.fotos.length;
    const nieuwAantal = vorigAantal + teAccepteren.length;
    if (teAccepteren.length && vorigAantal < FOTO_WAARSCHUWING_AANTAL && nieuwAantal >= FOTO_WAARSCHUWING_AANTAL) {
      alert(`Dit dossier bevat nu ${nieuwAantal} foto's. Vanaf ongeveer ${FOTO_WAARSCHUWING_AANTAL} foto's kan het genereren van de PDF trager verlopen of, in een uitzonderlijk geval, de tijdslimiet overschrijden. Overweeg enkel de meest relevante foto's te behouden.`);
    }

    // meteen een directe, snelle voorbeeldweergave tonen (los van de verkleining hieronder) —
    // zo is er altijd onmiddellijk een echte preview, ook als de verkleiningsstap traag is of faalt.
    const nieuw = teAccepteren.map((f) => ({ id: uid(), naam: f.name, url: URL.createObjectURL(f), base64: "", categorie: "Andere" }));
    setD((p) => ({ ...p, fotos: [...p.fotos, ...nieuw] }));

    const leesAlsData = (blob, id) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        setD((p) => ({ ...p, fotos: p.fotos.map((foto) => foto.id === id ? { ...foto, base64: String(e.target.result) } : foto) }));
      };
      reader.readAsDataURL(blob);
    };
    // verkleint op de achtergrond tot een voor het rapport ruim voldoende formaat (voor de export) —
    // dit beïnvloedt de preview hierboven niet meer, enkel de uiteindelijke bestandsgrootte.
    teAccepteren.forEach((f, i) => {
      const id = nieuw[i].id;
      resizeImageBlob(f)
        .then((klein) => leesAlsData(klein, id))
        .catch(() => leesAlsData(f, id)); // verkleinen mislukt: toch het origineel gebruiken voor de export
    });
  };
  const removeFoto = (id) => setD((p) => ({ ...p, fotos: p.fotos.filter((f) => f.id !== id) }));
  const updateFoto = (id, key, val) => setD((p) => ({
    ...p, fotos: p.fotos.map((f) => f.id === id ? { ...f, [key]: val } : f),
  }));

  // optionele voorpagina-foto (bv. een Street View-schermafbeelding of een eigen foto ter plaatse)
  // — apart van de bijlage-foto's hierboven, dus ook andere beeldformaten (zoals PNG van een
  // schermafbeelding) toegelaten, niet enkel JPEG.
  const setVoorpaginaFoto = (file) => {
    if (!file) return;
    const id = uid();
    // een nieuwe foto begint met de standaarduitsnede (gecentreerd) — een verschuiving van de
    // vorige foto slaat op die foto, niet op deze
    setD((p) => ({ ...p, voorpaginaFoto: { id, naam: file.name, url: URL.createObjectURL(file), base64: "" }, voorpaginaUitsnede: null }));
    const leesAlsData = (blob) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        setD((p) => (p.voorpaginaFoto && p.voorpaginaFoto.id === id
          ? { ...p, voorpaginaFoto: { ...p.voorpaginaFoto, base64: String(e.target.result) } } : p));
      };
      reader.readAsDataURL(blob);
    };
    resizeImageBlob(file).then(leesAlsData).catch(() => leesAlsData(file));
  };
  const removeVoorpaginaFoto = () => setD((p) => ({ ...p, voorpaginaFoto: null, voorpaginaUitsnede: null }));
  // uitsnede van de voorbladfoto (zie domein/voorbladFoto.js) — dossierbreed, net als de foto zelf
  const zetVoorpaginaUitsnede = (u) => setD((p) => ({ ...p, voorpaginaUitsnede: u }));

  const addEigenaar = () => setD((p) => ({
    ...p, eigenaars: [...p.eigenaars, { id: uid(), naam: "", recht: "Volle eigendom", aandeel: "" }],
  }));
  const removeEigenaar = (id) => setD((p) => ({ ...p, eigenaars: p.eigenaars.filter((e) => e.id !== id) }));
  const updateEigenaar = (id, key, val) => setD((p) => ({
    ...p, eigenaars: p.eigenaars.map((e) => e.id === id ? { ...e, [key]: val } : e),
  }));

  // "vooraf": optioneel al ingevulde velden (bv. een punt overgenomen uit de Vlabel-lijst, zie
  // VlabelVglPaneel) — een klik-event dat per ongeluk meekomt, wordt genegeerd
  const addVergelijkingspunt = (vooraf) => setD((p) => ({
    ...p, vergelijkingspunten: [...p.vergelijkingspunten, {
      id: uid(), adres: "", kadastraleGegevens: "", bouwjaar: "", aardTransactie: "Verkoop uit de hand",
      datumTransactie: "", belastbareGrondslag: "", ligging: "", bestemming: "", oriëntatie: "",
      externeAfwerking: "", onderhoud: "", rooilijnbreedte: "", gevelbreedte: "", bebouwdeOpp: "", afweging: "",
      // waar het punt vandaan komt (notariële akte, eigen verkoop, Statbel, ...) — een verslag
      // zonder bronvermelding bij de vergelijkingspunten is voor een bank of notaris niet toetsbaar
      bron: "",
      ...alsVooraf(vooraf),
    }],
  }));
  const removeVergelijkingspunt = (id) => {
    // een vergelijkingspunt is handmatig opgezocht werk (akte, transactiegegevens, afweging) —
    // per ongeluk wissen betekent dat het volledig opnieuw opgezocht moet worden
    const v = d.vergelijkingspunten.find((x) => x.id === id);
    if (!window.confirm(`Vergelijkingspunt${v?.adres ? ` "${v.adres}"` : ""} verwijderen?`)) return;
    setD((p) => ({ ...p, vergelijkingspunten: p.vergelijkingspunten.filter((x) => x.id !== id) }));
  };
  const updateVergelijkingspunt = (id, key, val) => setD((p) => ({
    ...p, vergelijkingspunten: p.vergelijkingspunten.map((v) => v.id === id ? { ...v, [key]: val } : v),
  }));

  // boven GROOT_DOCUMENT_MB weigeren we een PDF/foto niet, maar waarschuwen we vooraf dat het
  // opladen even kan duren — een PDF/foto wordt sinds uploadDocumentNaarStorage hierboven apart
  // naar Storage opgeladen (niet meer als base64 in het dossier zelf bewaard), dus dit raakt de
  // opslag van het dossier zelf niet meer, enkel de duur van het opladen zelf op een trage
  // verbinding. Boven MAX_DOCUMENT_MB wordt het bestand wél geweigerd (blokkerend, niet enkel een
  // waarschuwing) — die grens ligt gelijk aan de file_size_limit van de "dossier-bijlagen"-
  // Storage-bucket en aan MAX_DOC_BYTES in api/claude.js, waar een groter document sowieso al
  // door de server geweigerd wordt bij een AI-documentanalyse (zie audit, punt H5).
  const GROOT_DOCUMENT_MB = 8;
  const MAX_DOCUMENT_MB = 30;
  const addDocumenten = (files) => {
    Array.from(files).forEach((f) => {
      if (f.size > MAX_DOCUMENT_MB * 1024 * 1024) {
        alert(`"${f.name}" is ${(f.size / (1024 * 1024)).toFixed(1)} MB — dat overschrijdt de toegelaten grens van ${MAX_DOCUMENT_MB} MB per document en wordt niet toegevoegd. Verklein het bestand (bv. via een online PDF-compressor) en probeer opnieuw.`);
        return;
      }
      const entry = { id: uid(), naam: f.name, type: f.type || "onbekend", grootte: f.size, notities: "" };
      if (f.size > GROOT_DOCUMENT_MB * 1024 * 1024) {
        alert(`"${f.name}" is ${(f.size / (1024 * 1024)).toFixed(1)} MB — dat is vrij groot. Het wordt wel toegevoegd (grote PDF's/foto's worden apart opgeladen, niet in het dossier zelf bewaard), maar dat opladen kan op een trage verbinding even duren — wacht tot "Bezig met opladen…" naast het document verdwijnt vóór je verder werkt.`);
      }
      if (f.type === "text/plain") {
        const reader = new FileReader();
        reader.onload = (e) => {
          setD((p) => ({ ...p, documenten: [...p.documenten, { ...entry, notities: String(e.target.result).slice(0, 4000) }] }));
        };
        reader.readAsText(f);
      } else if (f.type === "application/pdf" || f.type.startsWith("image/")) {
        // Een PDF of foto (bv. van een grondplan) wordt voortaan PERMANENT naar Storage opgeladen
        // (zie uploadDocumentNaarStorage) i.p.v. als base64 in het dossier zelf bewaard — zo blijft
        // de dossier-opslag zelf klein, ongeacht hoe groot het document is (zie ook
        // GROOT_DOCUMENT_MB/MAX_DOCUMENT_MB hierboven en _saveDossierPoging). Een foto wordt, net
        // als voorheen, eerst verkleind voor de leesbaarheid/omvang; een PDF gaat ongewijzigd door.
        setD((p) => ({ ...p, documenten: [...p.documenten, { ...entry, opladen: true }] }));
        const teUploaden = f.type.startsWith("image/")
          ? resizeImageBlobBinnenBudget(f).then((klein) => new File([klein], f.name, { type: "image/jpeg" })).catch(() => f)
          : Promise.resolve(f);
        teUploaden
          .then((bestand) => uploadDocumentNaarStorage(bestand, d.id, entry.id).then((pad) => {
            setD((p) => ({ ...p, documenten: p.documenten.map((doc) => doc.id === entry.id ? { ...doc, pad, mediaType: bestand.type || f.type, grootte: bestand.size, opladen: false } : doc) }));
          }))
          .catch((err) => {
            // terugvalscenario: bij een mislukte upload (bv. tijdelijk geen netwerk) toch als
            // base64 inline bewaren, zodat het document niet gewoon verloren gaat — enkel zinvol
            // als het bestand niet te groot is om alsnog inline te bewaren.
            console.error("Document opladen mislukt, val terug op inline opslag:", err.message);
            if (f.size > GROOT_DOCUMENT_MB * 1024 * 1024) {
              setD((p) => ({ ...p, documenten: p.documenten.filter((doc) => doc.id !== entry.id) }));
              alert(`"${f.name}" kon niet opgeladen worden (${err.message}). Probeer het opnieuw met een stabiele internetverbinding.`);
              return;
            }
            const reader = new FileReader();
            reader.onload = (e) => {
              const base64 = String(e.target.result).split(",")[1] || "";
              setD((p) => ({ ...p, documenten: p.documenten.map((doc) => doc.id === entry.id ? { ...doc, base64, mediaType: f.type, opladen: false } : doc) }));
            };
            reader.readAsDataURL(f);
          });
      } else {
        setD((p) => ({ ...p, documenten: [...p.documenten, entry] }));
      }
    });
  };
  const removeDocument = (id) => {
    const doc = d.documenten.find((x) => x.id === id);
    // bevestiging: dit wist meteen ook het bestand zelf uit Storage — het duurst te herstellen van
    // alle verwijderacties in de wizard (het document moet dan opnieuw opgezocht en opgeladen worden)
    if (!window.confirm(`"${doc?.naam || "Dit document"}" verwijderen? Het opgeladen bestand wordt daarbij definitief gewist.`)) return;
    // ook het permanent opgeslagen bestand zelf opruimen (best effort — een mislukte verwijdering
    // hier laat enkel een ongebruikt bestand achter in Storage, geen zichtbaar probleem voor de
    // gebruiker) zodat verwijderde documenten niet blijven meetellen voor de opslagruimte.
    if (doc?.pad) supabase.storage.from("dossier-bijlagen").remove([doc.pad]).catch(() => {});
    setD((p) => ({ ...p, documenten: p.documenten.filter((x) => x.id !== id) }));
  };
  const updateDocument = (id, key, val) => setD((p) => ({
    ...p, documenten: p.documenten.map((doc) => doc.id === id ? { ...doc, [key]: val } : doc),
  }));

  // ---------- meerdere panden in één dossier (zie extraPanden/maakLeegPand hierboven) ----------
  // actievePandIndex: 0 = het hoofdpand (de bestaande vlakke dossiervelden hierboven, ongewijzigd),
  // > 0 = extraPanden[index-1]. De schatter-expert schakelt hiertussen via de Panden-balk (zie
  // StepPandenBalk hieronder) — welk pand actief is bepaalt enkel wélke gegevens de stappen
  // "Ligging" t/m "Foto's" tonen/bewerken; "Documenten", "Opdracht & partijen" en "Rapport" blijven
  // altijd dossierbreed (zie de render-switch verderop).
  const [actievePandIndex, setActievePandIndex] = useState(0);
  // veilige index: valt terug op het hoofdpand als het net-actieve pand ondertussen verwijderd werd
  const veiligePandIndex = actievePandIndex > 0 && actievePandIndex > d.extraPanden.length ? 0 : actievePandIndex;

  const addPand = (naam = "") => {
    // index binnen het actievePandIndex-schema (0 = hoofdpand, i+1 = extraPanden[i]) — d.extraPanden.length
    // vóór het toevoegen is exact de index waarop het nieuwe pand terechtkomt, dus dit kan hier al
    // synchroon bepaald worden i.p.v. te moeten wachten tot ná de (asynchrone) setD hieronder.
    const nieuweIndex = d.extraPanden.length + 1;
    setD((p) => ({ ...p, extraPanden: [...p.extraPanden, maakLeegPand(naam)] }));
    // meteen naar het nieuwe pand schakelen — vermijdt dat de gebruiker een pand toevoegt en zich
    // dan afvraagt waarom er ogenschijnlijk niets veranderde
    setActievePandIndex(nieuweIndex);
  };
  // nieuw pand met alle gegevens van pand i (0 = hoofdpand) — zie dupliceerPand in
  // domein/prijstabel.js voor wat wel en niet meegaat
  const dupliceer = (i) => {
    const nieuweIndex = d.extraPanden.length + 1;
    setD((p) => {
      const bron = i === 0 ? p : p.extraPanden[i - 1];
      if (!bron) return p;
      return { ...p, extraPanden: [...p.extraPanden, dupliceerPand(bron, maakLeegPand("", { neutraal: false }))] };
    });
    setActievePandIndex(nieuweIndex);
  };
  // één veld van pand i (0 = hoofdpand) aanpassen — gebruikt voor lot en verdieping in StepPanden
  const zetPandVeld = (i, sleutel, waarde) => {
    if (i === 0) { setD((p) => ({ ...p, [sleutel]: waarde })); return; }
    const pand = d.extraPanden[i - 1];
    if (pand) updatePandSlice(pand.pandId, (prev) => ({ ...prev, [sleutel]: waarde }));
  };
  const removePand = (i) => {
    setD((p) => ({ ...p, extraPanden: p.extraPanden.filter((_, pi) => pi !== i) }));
    // De actieve keuze mee laten opschuiven i.p.v. altijd naar het hoofdpand terug te springen:
    // verwijder je pand 2 terwijl je in pand 4 aan het werken bent, dan hoor je in dát pand te
    // blijven (dat voortaan pand 3 heet). Enkel wanneer je het pand verwijdert waar je zelf in
    // staat, is terugvallen op het hoofdpand de juiste keuze.
    setActievePandIndex((huidig) => {
      const verwijderdeTab = i + 1; // tabblad 0 = hoofdpand, tabblad n = extraPanden[n - 1]
      if (huidig === verwijderdeTab) return 0;
      return huidig > verwijderdeTab ? huidig - 1 : huidig;
    });
  };

  // Adresseert het pand op zijn eigen pandId (zie maakLeegPand) i.p.v. op zijn positie in de lijst.
  // Een positie is niet stabiel: bewerkingen die pas later terugkeren — het inlezen van een foto,
  // het opladen van een document naar Storage — hielden de index vast die gold op het moment dat ze
  // startten. Werd er ondertussen een pand vóór dat pand verwijderd, dan belandde het resultaat op
  // het verkeerde pand (of buiten de lijst). Een pandId blijft hoe dan ook bij hetzelfde pand horen.
  const updatePandSlice = (pandId, updater) => setD((p) => ({
    ...p, extraPanden: p.extraPanden.map((pand) => (pand.pandId === pandId ? updater(pand) : pand)),
  }));

  // Levert voor een gegeven pand-index precies dezelfde soort d/set/mutator-set als de wizard al
  // sinds jaar en dag gebruikt (zie hierboven) — voor index 0 zijn dat gewoon de bestaande
  // closures zelf (geen enkele wijziging aan het bestaande, eenpand-gedrag), voor index > 0 gaat
  // elke bewerking via updatePandSlice() naar d.extraPanden[index-1] i.p.v. naar d zelf. Zo kunnen
  // alle bestaande Step-componenten (die toch al generieke {d, set, ...}-props verwachten)
  // ongewijzigd hergebruikt worden voor élk pand.
  function bindPand(idx) {
    if (idx === 0) {
      return {
        pd: d, pcalc: calc, setPd: setD,
        set, setEig,
        addRuimte, addRuimtesBulk, removeRuimte, updateRuimte,
        addSchijf, removeSchijf, updateSchijf,
        addSlaapkamer, removeSlaapkamer, updateSlaapkamer,
        addExtraRuimte, removeExtraRuimte, updateExtraRuimte,
        addFotos, removeFoto, updateFoto,
        addDocumenten, removeDocument, updateDocument,
        addVergelijkingspunt, removeVergelijkingspunt, updateVergelijkingspunt,
      };
    }
    const i = idx - 1;
    // "id" (het databaserij-id van het dossier) bestaat enkel op het dossier zelf, niet op een
    // pand-snede (zie maakLeegPand) — sommige stappen (bv. de AI-analyse in StepSwot) hebben dit
    // wél nodig (louter om tijdelijke Storage-bestanden een naam te geven), vandaar hier expliciet
    // meegegeven vanuit het dossier.
    // pandRecord kan in een tussentijdse tekenbeurt ontbreken (bv. net nadat een pand verwijderd
    // is en de actieve keuze nog niet mee verschoven is) — spreiden van undefined gaf voorheen
    // gewoon een leeg object, en dat verdraagzame gedrag houden we hier bewust aan.
    const pandRecord = d.extraPanden[i];
    const pd = { ...pandRecord, id: d.id };
    // Voor de BEREKENING dezelfde samenstelling gebruiken als de portefeuilletabel verderop en de
    // PDF-opbouw (rapport/bouwers.js): het pand bovenop het dossier, zodat een veld dat enkel
    // dossierbreed bestaat overal dezelfde waarde krijgt. Voorheen rekende dit tabblad met enkel
    // de pand-velden en de rest met de samenvoeging, wat voor hetzelfde pand twee verschillende
    // venale waarden op het scherm kon zetten. "pd" zelf blijft bewust ongemengd: dát object is
    // wat de invoervelden tonen en bewerken, en mag dus niets van het hoofdpand bevatten — anders
    // zou een bewerking daar ongemerkt dossierbrede gegevens in het pand kopiëren.
    const pcalc = berekenWaardering({ ...d, ...pd, extraPanden: [], parkeerplaatsenGarages: [] });
    const upd = (updater) => updatePandSlice(pandRecord?.pandId, updater);
    const pSet = (key) => (e) => { const val = e && e.target ? e.target.value : e; upd((prev) => ({ ...prev, [key]: val })); };
    const pSetEig = (roomKey, field, val) => upd((prev) => ({
      ...prev, eigenschappen: { ...prev.eigenschappen, [roomKey]: { ...prev.eigenschappen[roomKey], [field]: val } },
    }));

    const pAddRuimte = () => upd((prev) => ({
      ...prev, ruimtes: [...prev.ruimtes, { id: uid(), verdieping: "gelijkvloers", naam: "", opp: "", coeff: 1, vloer: "" }],
    }));
    const pAddRuimtesBulk = (rijen) => upd((prev) => ({
      ...prev, ruimtes: [...prev.ruimtes, ...rijen.map((r) => {
        const v = VERDIEPINGEN.find((x) => x.key === r.verdieping) || VERDIEPINGEN[0];
        return { id: uid(), verdieping: v.key, naam: r.naam || "", opp: r.opp || "", coeff: v.defCoeff, vloer: "" };
      })],
    }));
    const pRemoveRuimte = (id) => upd((prev) => ({ ...prev, ruimtes: prev.ruimtes.filter((r) => r.id !== id) }));
    const pUpdateRuimte = (id, key, val) => upd((prev) => ({
      ...prev, ruimtes: prev.ruimtes.map((r) => r.id === id ? { ...r, [key]: val } : r),
    }));

    const pAddSchijf = (naam = "", opp = "") => upd((prev) => ({
      ...prev, schijven: [...prev.schijven, { id: uid(), naam, opp, prijs: "" }],
    }));
    const pRemoveSchijf = (id) => upd((prev) => ({ ...prev, schijven: prev.schijven.filter((s) => s.id !== id) }));
    const pUpdateSchijf = (id, key, val) => upd((prev) => ({
      ...prev, schijven: prev.schijven.map((s) => s.id === id ? { ...s, [key]: val } : s),
    }));

    const pAddSlaapkamer = () => upd((prev) => ({
      ...prev, slaapkamers: [...prev.slaapkamers, { id: uid(), naam: `Slaapkamer ${prev.slaapkamers.length + 1}`, vloer: "", verdieping: "", ingemaaktKasten: "Nee", radiator: "" }],
    }));
    const pRemoveSlaapkamer = (id) => upd((prev) => ({ ...prev, slaapkamers: prev.slaapkamers.filter((s) => s.id !== id) }));
    const pUpdateSlaapkamer = (id, key, val) => upd((prev) => ({
      ...prev, slaapkamers: prev.slaapkamers.map((s) => s.id === id ? { ...s, [key]: val } : s),
    }));

    const pAddExtraRuimte = () => upd((prev) => ({
      ...prev, extraRuimtes: [...prev.extraRuimtes, { id: uid(), naam: "", vloer: "", kenmerken: "" }],
    }));
    const pRemoveExtraRuimte = (id) => upd((prev) => ({ ...prev, extraRuimtes: prev.extraRuimtes.filter((r) => r.id !== id) }));
    const pUpdateExtraRuimte = (id, key, val) => upd((prev) => ({
      ...prev, extraRuimtes: prev.extraRuimtes.map((r) => r.id === id ? { ...r, [key]: val } : r),
    }));

    // pand-variant van addFotos: zelfde stappen (JPEG-filter, waarschuwing vanaf
    // FOTO_WAARSCHUWING_AANTAL, meteen een blob-voorbeeld tonen, nadien op de achtergrond
    // verkleinen) maar gericht op upd() i.p.v. rechtstreeks op setD().
    const pAddFotos = (files, onGeweigerd) => {
      const teAccepteren = [];
      const geweigerd = [];
      Array.from(files).forEach((f) => (isJpegFile(f) ? teAccepteren : geweigerd).push(f));
      if (geweigerd.length && onGeweigerd) onGeweigerd(geweigerd.map((f) => f.name));

      const vorigAantal = pd.fotos.length;
      const nieuwAantal = vorigAantal + teAccepteren.length;
      if (teAccepteren.length && vorigAantal < FOTO_WAARSCHUWING_AANTAL && nieuwAantal >= FOTO_WAARSCHUWING_AANTAL) {
        alert(`Dit pand bevat nu ${nieuwAantal} foto's. Vanaf ongeveer ${FOTO_WAARSCHUWING_AANTAL} foto's kan het genereren van de PDF trager verlopen of, in een uitzonderlijk geval, de tijdslimiet overschrijden. Overweeg enkel de meest relevante foto's te behouden.`);
      }

      const nieuw = teAccepteren.map((f) => ({ id: uid(), naam: f.name, url: URL.createObjectURL(f), base64: "", categorie: "Andere" }));
      upd((prev) => ({ ...prev, fotos: [...prev.fotos, ...nieuw] }));

      const leesAlsData = (blob, id) => {
        const reader = new FileReader();
        reader.onload = (e) => {
          upd((prev) => ({ ...prev, fotos: prev.fotos.map((foto) => foto.id === id ? { ...foto, base64: String(e.target.result) } : foto) }));
        };
        reader.readAsDataURL(blob);
      };
      teAccepteren.forEach((f, fi) => {
        const id = nieuw[fi].id;
        resizeImageBlob(f).then((klein) => leesAlsData(klein, id)).catch(() => leesAlsData(f, id));
      });
    };
    const pRemoveFoto = (id) => upd((prev) => ({ ...prev, fotos: prev.fotos.filter((f) => f.id !== id) }));
    const pUpdateFoto = (id, key, val) => upd((prev) => ({ ...prev, fotos: prev.fotos.map((f) => f.id === id ? { ...f, [key]: val } : f) }));

    const pAddDocumenten = (files) => {
      Array.from(files).forEach((f) => {
        if (f.size > MAX_DOCUMENT_MB * 1024 * 1024) {
          alert(`"${f.name}" is ${(f.size / (1024 * 1024)).toFixed(1)} MB — dat overschrijdt de toegelaten grens van ${MAX_DOCUMENT_MB} MB per document en wordt niet toegevoegd. Verklein het bestand (bv. via een online PDF-compressor) en probeer opnieuw.`);
          return;
        }
        const entry = { id: uid(), naam: f.name, type: f.type || "onbekend", grootte: f.size, notities: "" };
        if (f.size > GROOT_DOCUMENT_MB * 1024 * 1024) {
          alert(`"${f.name}" is ${(f.size / (1024 * 1024)).toFixed(1)} MB — dat is vrij groot. Het wordt wel toegevoegd (grote PDF's/foto's worden apart opgeladen, niet in het dossier zelf bewaard), maar dat opladen kan op een trage verbinding even duren — wacht tot "Bezig met opladen…" naast het document verdwijnt vóór je verder werkt.`);
        }
        if (f.type === "text/plain") {
          const reader = new FileReader();
          reader.onload = (e) => {
            upd((prev) => ({ ...prev, documenten: [...prev.documenten, { ...entry, notities: String(e.target.result).slice(0, 4000) }] }));
          };
          reader.readAsText(f);
        } else if (f.type === "application/pdf" || f.type.startsWith("image/")) {
          // zie addDocumenten hierboven voor de toelichting bij deze permanente Storage-opslag
          upd((prev) => ({ ...prev, documenten: [...prev.documenten, { ...entry, opladen: true }] }));
          const teUploaden = f.type.startsWith("image/")
            ? resizeImageBlobBinnenBudget(f).then((klein) => new File([klein], f.name, { type: "image/jpeg" })).catch(() => f)
            : Promise.resolve(f);
          teUploaden
            .then((bestand) => uploadDocumentNaarStorage(bestand, pd.id, entry.id).then((pad) => {
              upd((prev) => ({ ...prev, documenten: prev.documenten.map((doc) => doc.id === entry.id ? { ...doc, pad, mediaType: bestand.type || f.type, grootte: bestand.size, opladen: false } : doc) }));
            }))
            .catch((err) => {
              console.error("Document opladen mislukt, val terug op inline opslag:", err.message);
              if (f.size > GROOT_DOCUMENT_MB * 1024 * 1024) {
                upd((prev) => ({ ...prev, documenten: prev.documenten.filter((doc) => doc.id !== entry.id) }));
                alert(`"${f.name}" kon niet opgeladen worden (${err.message}). Probeer het opnieuw met een stabiele internetverbinding.`);
                return;
              }
              const reader = new FileReader();
              reader.onload = (e) => {
                const base64 = String(e.target.result).split(",")[1] || "";
                upd((prev) => ({ ...prev, documenten: prev.documenten.map((doc) => doc.id === entry.id ? { ...doc, base64, mediaType: f.type, opladen: false } : doc) }));
              };
              reader.readAsDataURL(f);
            });
        } else {
          upd((prev) => ({ ...prev, documenten: [...prev.documenten, entry] }));
        }
      });
    };
    const pRemoveDocument = (id) => {
      const doc = pd.documenten.find((x) => x.id === id);
      if (doc?.pad) supabase.storage.from("dossier-bijlagen").remove([doc.pad]).catch(() => {});
      upd((prev) => ({ ...prev, documenten: prev.documenten.filter((x) => x.id !== id) }));
    };
    const pUpdateDocument = (id, key, val) => upd((prev) => ({ ...prev, documenten: prev.documenten.map((doc) => doc.id === id ? { ...doc, [key]: val } : doc) }));

    const pAddVergelijkingspunt = (vooraf) => upd((prev) => ({
      ...prev, vergelijkingspunten: [...prev.vergelijkingspunten, {
        id: uid(), adres: "", kadastraleGegevens: "", bouwjaar: "", aardTransactie: "Verkoop uit de hand",
        datumTransactie: "", belastbareGrondslag: "", ligging: "", bestemming: "", oriëntatie: "",
        externeAfwerking: "", onderhoud: "", rooilijnbreedte: "", gevelbreedte: "", bebouwdeOpp: "", afweging: "",
        bron: "",
        ...alsVooraf(vooraf),
      }],
    }));
    const pRemoveVergelijkingspunt = (id) => upd((prev) => ({ ...prev, vergelijkingspunten: prev.vergelijkingspunten.filter((v) => v.id !== id) }));
    const pUpdateVergelijkingspunt = (id, key, val) => upd((prev) => ({
      ...prev, vergelijkingspunten: prev.vergelijkingspunten.map((v) => v.id === id ? { ...v, [key]: val } : v),
    }));

    return {
      pd, pcalc, setPd: upd,
      set: pSet, setEig: pSetEig,
      addRuimte: pAddRuimte, addRuimtesBulk: pAddRuimtesBulk, removeRuimte: pRemoveRuimte, updateRuimte: pUpdateRuimte,
      addSchijf: pAddSchijf, removeSchijf: pRemoveSchijf, updateSchijf: pUpdateSchijf,
      addSlaapkamer: pAddSlaapkamer, removeSlaapkamer: pRemoveSlaapkamer, updateSlaapkamer: pUpdateSlaapkamer,
      addExtraRuimte: pAddExtraRuimte, removeExtraRuimte: pRemoveExtraRuimte, updateExtraRuimte: pUpdateExtraRuimte,
      addFotos: pAddFotos, removeFoto: pRemoveFoto, updateFoto: pUpdateFoto,
      addDocumenten: pAddDocumenten, removeDocument: pRemoveDocument, updateDocument: pUpdateDocument,
      addVergelijkingspunt: pAddVergelijkingspunt, removeVergelijkingspunt: pRemoveVergelijkingspunt, updateVergelijkingspunt: pUpdateVergelijkingspunt,
    };
  }
  const actief = bindPand(veiligePandIndex);
  // de andere panden van het dossier, voor "Ligging overnemen" op het tabblad Ligging & omgeving
  // (zie StepLigging): een extra pand zonder eigen gemeente neemt die van het hoofdpand
  const anderePandenVoorLigging = [d, ...d.extraPanden]
    .map((p, i) => ({ i, p, naam: i === 0 ? pandLabel(d, "Hoofdpand") : pandLabel(p, `Pand ${i + 1}`) }))
    .filter(({ i }) => i !== veiligePandIndex)
    .map(({ p, naam }) => ({
      naam, straat: p.straat || "", gemeente: p.gemeente || d.gemeente || "",
      adres: p.straat ? `${p.straat} ${p.nummer || ""}`.trim() : "",
      omgevingsvoorzieningen: p.omgevingsvoorzieningen || "", bereikbaarheid: p.bereikbaarheid || "",
      straatuitrusting: p.straatuitrusting || "", mobiscore: p.mobiscore ?? "",
    }));

  // vastgoedType (zie StepType) bepaalt hier welk tabblad op de 7e plaats staat: de residentiële
  // "Ruimte-eigenschappen" (hall/woonkamer/keuken/badkamer/... checklists) heeft geen zinvolle
  // invulling bij een magazijn of kantoorgebouw — dat tabblad wordt dan vervangen (niet louter
  // verborgen) door "Bedrijfskenmerken". De rest van de wizard (aantal/volgorde van de andere
  // tabbladen) blijft ongewijzigd voor elk vastgoedtype. Sinds de invoering van meerdere panden
  // per dossier geldt dit per ACTIEF pand (actief.pd), niet meer voor het dossier als geheel — twee
  // panden in hetzelfde dossier kunnen dus best een verschillend vastgoedtype hebben en elk hun
  // eigen 7e tabblad tonen zodra ze als actief gekozen worden.
  const isResidentieel = isResidentieelType(actief.pd);
  // vastgoedType "Garage / Staanplaats" (zie StepType) krijgt een ingekorte wizard: een kale
  // garagebox/staanplaats/carport/berging heeft niets aan Constructie & isolatie, Verwarming &
  // installaties of Ruimte-eigenschappen/Bedrijfskenmerken — die tabbladen vervallen dan volledig
  // i.p.v. enkel leeg te blijven staan. Markt/stedenbouw & juridisch en SWOT-analyse blijven wél
  // staan (expliciet gevraagd) — ook een garage/staanplaats kan bv. te maken hebben met een
  // erfdienstbaarheid, voorkooprecht of stedenbouwkundige beperking die de schatter wil vermelden.
  // De resterende tabbladen (incl. hun onderlinge volgorde) blijven ongewijzigd t.o.v. de volledige
  // wizard. Zie ook buildPandSections/StepRapport, waar de overeenkomstige verslagsecties dezelfde
  // set volgen.
  // Bouwgrond / grond en Landbouwgrond krijgen dezelfde ingekorte wizard: er is geen gebouw.
  const isGarageStaanplaats = isZonderGebouw(actief.pd);
  const grondDossier = isGrond(actief.pd);
  // Het tabblad "Verhuring" (huurder, huurcontract, kosten & voorwaarden — zie StepVerhuring.jsx)
  // verschijnt enkel zodra het ACTIEVE pand op "Gebruik: Verhuurd" staat (ingevuld op het tabblad
  // "Markt, stedenbouw & juridisch") — net zoals hierboven "Ruimte-eigenschappen"/"Bedrijfskenmerken"
  // al wisselden op basis van vastgoedType. Zonder "Verhuurd" blijft dit tabblad gewoon weg i.p.v.
  // een grotendeels lege pagina te tonen; de veiligheidsklem verderop (useEffect) vangt op dat de
  // "step"-index dan kan verschuiven.
  const toontVerhuring = actief.pd.gebruik === "Verhuurd";
  // één lijst voor alle vastgoedtypes; zonder gebouw (garage, grond) vallen de gebouwtabbladen weg
  const metGebouw = !isGarageStaanplaats;
  const steps = [
    { key: "documenten", label: "Documenten (start hier)", icon: Paperclip },
    { key: "opdracht", label: "Opdracht & partijen", icon: Users },
    { key: "panden", label: "Panden", icon: Home },
    // eerst type en adres, dan de ligging: de AI-opzoeking van de omgeving en de kaarten hebben
    // het adres nodig
    { key: "type", label: "Type, staat & kadaster", icon: Building2 },
    { key: "ligging", label: "Ligging & omgeving", icon: MapPin },
    ...(metGebouw ? [
      { key: "constructie", label: "Constructie & isolatie", icon: Layers },
      { key: "installaties", label: "Verwarming & installaties", icon: Flame },
      isResidentieel
        ? { key: "ruimtes-eig", label: "Ruimte-eigenschappen", icon: Sofa }
        : { key: "bedrijfskenmerken", label: "Bedrijfskenmerken", icon: Building2 },
    ] : []),
    { key: "markt", label: "Markt, stedenbouw & juridisch", icon: LineChart },
    ...(toontVerhuring ? [{ key: "verhuring", label: "Verhuring", icon: KeyRound }] : []),
    { key: "afmetingen", label: grondDossier ? "Perceel & grondwaarde" : "Afmetingen & indeling", icon: Grid3x3 },
    { key: "vergelijkingspunten", label: "Vergelijkingspunten", icon: Ruler },
    { key: "waardering", label: "Waardering", icon: Calculator },
    { key: "fotos", label: "Foto's (bijlage)", icon: ImageIcon },
    // de SWOT komt als laatste vóór het rapport: ze kan pas opgemaakt worden als de waarde vastligt
    // (zie waardeLigtVast in domein/waardering.js en StepSwot)
    { key: "swot", label: "SWOT-analyse", icon: ClipboardList },
    { key: "rapport", label: "Rapport", icon: FileText },
  ];
  // veiligheidsklem: wisselt het actieve pand van/naar vastgoedType "Garage / Staanplaats" terwijl
  // "step" al verder in de (langere) volledige wizard stond, dan bestaat die tabbladpositie niet
  // meer in de nieuw ingekorte "steps" hierboven — zonder deze klem bleef het scherm dan gewoon
  // leeg staan (steps[step] is dan undefined) tot de gebruiker zelf terug naar een geldig tabblad
  // klikte in de zijbalk. Enkel relevant bij deze ene overgang: elk ander vastgoedtype deelt nog
  // steeds dezelfde array-lengte (15).
  useEffect(() => {
    if (step > steps.length - 1) setStep(steps.length - 1);
  }, [steps.length, step]);

  // kwaliteitsscore van het verslag (hoofdpand + dossier) — zie domein/kwaliteit.js; de badge in de
  // kopbalk en het paneel op het tabblad Rapport tonen ze. Zolang valideerDossier blokkerende
  // punten meldt, blijft de score onder 50%.
  const blokkerend = useMemo(() => valideerDossier(d, calc).blokkerend, [d, calc]);
  const kwaliteit = useMemo(
    () => berekenKwaliteit(d, calc, { blokkerend }),
    [d, calc, blokkerend],
  );
  // voortgang per tabblad in de zijbalk (domein/voortgang.js)
  const voortgang = useMemo(() => voortgangPerTab(kwaliteit, blokkerend), [kwaliteit, blokkerend]);
  // op een telefoon schuift de tabbladenbalk mee naar het actieve tabblad
  const stappenBalkRef = useRef(null);
  // een ander tabblad begint bovenaan (voordien bleef de scrollpositie van het vorige tabblad staan)
  const inhoudRef = useRef(null);
  useEffect(() => {
    const vak = inhoudRef.current;
    if (vak && vak.scrollTop > 0) vak.scrollTop = 0;
    if (vak && typeof window !== "undefined" && vak.getBoundingClientRect().top < 0 && typeof vak.scrollIntoView === "function") vak.scrollIntoView({ block: "start" });
  }, [step]);
  useEffect(() => {
    const balk = stappenBalkRef.current;
    const knop = balk && balk.querySelector('[aria-current="step"]');
    if (knop && balk.scrollWidth > balk.clientWidth && typeof knop.scrollIntoView === "function") {
      knop.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
    }
  }, [step]);
  const gaNaarTab = (sleutel) => {
    const i = steps.findIndex((s) => s.key === sleutel);
    if (i >= 0) setStep(i);
  };

  // parkeerplaatsen & garages (dossierbreed, zie initialData.parkeerplaatsenGarages — bewust niet
  // per pand: één gedeelde lijst voor het hele dossier, met een eigen totaal dat bovenop de som van
  // alle panden geteld wordt, zie berekenParkeerplaatsenTotaal en StepWaardering hieronder)
  const addParkeerplaats = () => setD((p) => ({
    ...p, parkeerplaatsenGarages: [...p.parkeerplaatsenGarages, { id: uid(), type: "Autostaanplaats (buiten)", aantal: 1, waardePerStuk: "", omschrijving: "" }],
  }));
  const removeParkeerplaats = (id) => setD((p) => ({ ...p, parkeerplaatsenGarages: p.parkeerplaatsenGarages.filter((pp) => pp.id !== id) }));
  const updateParkeerplaats = (id, key, val) => setD((p) => ({
    ...p, parkeerplaatsenGarages: p.parkeerplaatsenGarages.map((pp) => pp.id === id ? { ...pp, [key]: val } : pp),
  }));

  // Portefeuille-overzicht voor StepWaardering hieronder: enkel berekend zodra er effectief extra
  // panden zijn (anders blijft dit gewoon "null" en verandert er niets aan het scherm van een
  // gewoon éénpand-dossier). Zelfde optelling als buildMultiPandReportData gebruikt voor het
  // rapport zelf, zodat het scherm hier en het uiteindelijke verslag nooit uit elkaar kunnen lopen.
  const portefeuille = d.extraPanden.length === 0 ? null : (() => {
    const panden = [
      { label: pandLabel(d, "Hoofdpand"), calc, pd: d },
      ...d.extraPanden.map((p, i) => {
        const pd = { ...d, ...p, extraPanden: [], parkeerplaatsenGarages: [] };
        return { label: pandLabel(p, `Pand ${i + 2}`), calc: berekenWaardering(pd), pd };
      }),
    ];
    // De dossierbrede parkeerplaatsen/garages zitten bij meerdere panden in geen enkel pand (ook
    // niet in het hoofdpand, zie berekenWaardering) — ze komen hier apart bij het totaal, net als in
    // de prijstabel (bouwPrijstabel) en het verslag.
    const parkeerTotaal = berekenParkeerplaatsenTotaal(d.parkeerplaatsenGarages);
    const totaal = panden.reduce((som, p) => som + (p.calc.venaleWaarde || 0), 0) + parkeerTotaal;
    return { panden, parkeerTotaal, totaal };
  })();

  return (
    <WeergaveProvider userId={user && user.id}>
    <div style={{ background: PAPER, color: INK, fontFamily: "var(--font-sans)", minHeight: "100vh", display: "flex", flexDirection: "column" }}
      className="wizard-schil w-full rounded-xl overflow-hidden">
      <style>{`
        @page { size: A4; margin: 18mm 16mm; }
        @media print {
          .no-print { display: none !important; }
          .report-scroll-area { max-height: none !important; overflow: visible !important; }
          .report-page { box-shadow: none !important; border: none !important; border-radius: 0 !important;
            margin: 0 !important; page-break-after: always; break-after: page; }
          .report-page:last-of-type { page-break-after: auto; break-after: auto; }
          body, html { background: #fff !important; }
        }
      `}</style>
      {/* kopbalk in grafiet (zie .schil in index.css): de tokens binnen dit vlak schakelen vanzelf
          naar de donkere variant, dus knoppen en chips hieronder hoeven niets aparts */}
      <div className="schil no-print flex flex-wrap items-center justify-between gap-y-2 px-4 md:px-6 py-3 md:py-4" style={{ background: PAPER, borderBottom: `1px solid ${LINE}` }}>
        <div className="flex items-center gap-3">
          <button
            onClick={async () => {
              // waarschuwt vóór het verlaten van het dossier als de laatste wijziging nog niet
              // (of nog niet bevestigd) bewaard is, zodat een makelaar niet per ongeluk het
              // scherm verlaat terwijl er net iets mislukte of nog aan het opslaan is
              if (opslaanStatus === "fout" && !confirm("Er is een fout bij het opslaan (" + opslaanFout + "). Toch teruggaan naar het overzicht? Niet-opgeslagen wijzigingen gaan dan verloren.")) return;
              if (opslaanStatus === "bezig" && !confirm("Er wordt nog opgeslagen. Toch al teruggaan naar het overzicht?")) return;
              // Klik je binnen de wachttijd van 900 ms na je laatste toetsaanslag, dan stond die
              // wijziging nog nergens: de status hierboven stond op dat moment nog op "opgeslagen"
              // van de vorige beurt, dus sloeg ook geen van beide vragen hierboven aan en ging net
              // dat laatste veld stil verloren. Daarom hier eerst alsnog wegschrijven.
              if (nietBewaardRef.current) await bewaarRef.current(laatsteDRef.current);
              onBack();
            }}
            className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg"
            style={{ border: `1px solid ${LINE}`, color: INK_SOFT }}>
            <ChevronLeft size={13} /> Overzicht
          </button>
          <Home size={16} className="verberg-gsm" style={{ color: ACCENT }} />
          <div>
            <div style={{ fontFamily: SANS, fontSize: 17, fontWeight: 600, letterSpacing: "-0.01em" }}>
              {pandNaamKort(d) || "Nieuw dossier"}
            </div>
            <div style={{ fontSize: 12, color: INK_SOFT }}>
              {d.postcode || d.gemeente ? `${d.postcode} ${d.gemeente}` : "Adres nog niet ingevuld"}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          {opslaanStatus === "bezig" && (
            <span className="text-xs" style={{ color: INK_SOFT }}>Bezig met opslaan…</span>
          )}
          {opslaanStatus === "fout" && (
            <span className="text-xs px-2.5 py-1 rounded-full flex items-center gap-1.5" style={{ background: "#fee2e2", color: "#991b1b", fontWeight: 500 }}>
              <AlertTriangle size={12} /> Niet opgeslagen
            </span>
          )}
          {opslaanStatus === "offline" && (
            <span className="text-xs px-2.5 py-1 rounded-full flex items-center gap-1.5" style={{ background: ACCENT_SOFT, color: ACCENT, fontWeight: 500 }}>
              <WifiOff size={12} /> Offline — lokaal bewaard
            </span>
          )}
          <button onClick={() => setD((p) => naStatusWissel(p))}
            className="text-xs px-3 py-1 rounded-full" style={{
              background: d.status === "afgewerkt" ? STAMP : ACCENT_SOFT,
              color: d.status === "afgewerkt" ? "#fff" : ACCENT, fontWeight: 500,
              border: `1px solid ${d.status === "afgewerkt" ? STAMP : "var(--accent-soft-line)"}`,
            }}>
            {d.status === "afgewerkt" ? "Afgewerkt" : "Concept"}<span className="verberg-gsm"> · wordt automatisch bewaard</span>
          </button>
          {/* kwaliteitsscore van het verslag (domein/kwaliteit.js) — een klik toont op het tabblad
              Rapport wat er nog ontbreekt */}
          <KwaliteitsBadge kwaliteit={kwaliteit} onClick={() => gaNaarTab("rapport")} />
          <WeergaveSchakelaar />
          {/* altijd bereikbaar, ook midden in een dossier — opent in een nieuw tabblad */}
          <HandleidingKnop />
        </div>
      </div>
      {opslaanStatus === "fout" && (
        <div className="no-print flex items-center justify-between gap-3 px-6 py-2.5" style={{ background: "#fee2e2", borderBottom: "1px solid #fecaca" }}>
          <span className="text-xs" style={{ color: "#991b1b" }}>{opslaanFout}</span>
          <button
            onClick={async () => {
              // via dezelfde weg als de automatische opslag, zodat deze poging netjes achter een
              // eventueel nog lopende beurt aansluit i.p.v. er parallel naast te lopen — voorheen
              // kon deze knop een nieuwere automatische opslag overschrijven
              await bewaarRef.current(d);
            }}
            className="text-xs px-3 py-1 rounded-lg flex-shrink-0"
            style={{ background: "#991b1b", color: "#fff", fontWeight: 500 }}>
            Probeer opnieuw
          </button>
          {/* Bij een botsing (iemand anders wijzigde dit dossier intussen) helpt "probeer opnieuw"
              niet: dan moet de recentste versie eerst opgehaald worden. Zie de botsingscontrole in
              _saveDossierPoging. */}
          {/botsing|iemand anders gewijzigd/i.test(opslaanFout) && (
            <button onClick={() => window.location.reload()}
              className="text-xs px-3 py-1 rounded-lg flex-shrink-0"
              style={{ background: "#fff", color: "#991b1b", fontWeight: 500, border: "1px solid #991b1b" }}>
              Pagina herladen
            </button>
          )}
        </div>
      )}
      {opslaanStatus === "offline" && (
        // rustige, informatieve variant van de foutbanner hierboven — dit is bewust GEEN fout: het
        // dossier (inclusief eventuele foto's/documenten) staat al veilig op dit toestel (zie
        // data/lokaleOpslag.js) en wordt automatisch alsnog naar de server geschreven zodra er weer
        // verbinding is (zie het "online"-event in App.jsx), zonder dat de makelaar hier zelf iets
        // voor moet doen.
        <div className="no-print flex items-center gap-2 px-6 py-2.5" style={{ background: ACCENT_SOFT, borderBottom: `1px solid ${LINE}` }}>
          <WifiOff size={13} style={{ color: ACCENT, flexShrink: 0 }} />
          <span className="text-xs" style={{ color: ACCENT }}>
            Geen internetverbinding — je wijzigingen (ook foto's) blijven bewaard op dit toestel en worden automatisch verzonden zodra er weer verbinding is.
          </span>
        </div>
      )}

      {/* Op een telefoon staat de stappenlijst als horizontaal schuivende balk bovenaan, vanaf een
          tablet als vaste zijbalk links. Voordien was ze altijd een kolom van 220px, wat op een
          klein scherm nauwelijks ruimte overliet voor de inhoud zelf. */}
      <div className="flex flex-col md:flex-row" style={{ minHeight: 560, flex: 1 }}>
        {/* stappenbalk in grafiet (zie .schil): de actieve stap krijgt een iets lichter vlak en een
            messing streepje links */}
        <div ref={stappenBalkRef} className="schil stappen-balk no-print py-3 px-3 md:py-4 flex md:block gap-1 overflow-x-auto md:overflow-visible md:flex-shrink-0 md:w-[228px]"
          style={{ borderBottom: `1px solid ${LINE}`, background: PAPER, ...(toonStart ? { opacity: 0.6, pointerEvents: "none" } : {}) }}
          aria-hidden={toonStart || undefined}>
          {steps.map((s, i) => {
            const active = i === step;
            const Icon = s.icon;
            const v = voortgang[s.key];
            const vTekst = voortgangTekst(v);
            return (
              <button key={s.key} onClick={() => setStep(i)} title={vTekst ? `${s.label}: ${vTekst}` : s.label}
                className="flex items-center gap-2.5 text-left px-3 py-2.5 rounded mb-0 md:mb-0.5 md:w-full flex-shrink-0 transition-colors"
                aria-current={active ? "step" : undefined}
                style={{
                  background: active ? PAPER_RAISED : "transparent",
                  boxShadow: active ? `inset 2px 0 0 ${ACCENT}` : "none",
                  color: active ? INK : INK_SOFT,
                }}>
                {/* voortgang als teken op het icoon: groen = volledig, messing bolletje = nog iets open,
                    rood bolletje = nodig om het verslag te kunnen maken */}
                <span className="stap-icoon">
                  <Icon size={14} style={{ color: v && v.status === "klaar" ? "var(--stap-klaar)" : active ? ACCENT : INK_SOFT, flexShrink: 0, opacity: active || (v && v.status === "klaar") ? 1 : 0.8 }} />
                  {v && v.status && v.status !== "klaar" && <span className={`stap-status stap-status-${v.status}`} />}
                </span>
                <span className="stap-label" style={{ fontSize: 13, fontWeight: active ? 500 : 400 }}>{s.label}</span>
                {vTekst && <span className="sr-only">({vTekst})</span>}
              </button>
            );
          })}
        </div>

        {/* de vaste maxHeight geldt enkel vanaf md: op een telefoon scrollt de pagina zelf, een
            scrollvak-in-een-scrollvak is daar onwerkbaar */}
        <div ref={inhoudRef} className="report-scroll-area wizard-inhoud flex-1 px-4 md:px-8 py-5 md:py-6 overflow-visible md:overflow-auto md:max-h-[700px]">
          {toonStart ? (
            <StartScherm d={d} set={set} onStart={() => { setToonStart(false); setStep(0); if (onStartAfgerond) onStartAfgerond(); }} onOverslaan={() => { setToonStart(false); if (onStartAfgerond) onStartAfgerond(); }} />
          ) : (<>
          {/* waar sta je: stap x van n, en wat er op dit tabblad nog open staat */}
          <div className="stap-teller no-print flex flex-wrap items-center text-xs mb-4" style={{ color: INK_SOFT, columnGap: 6 }}>
            <span>Stap {step + 1} van {steps.length}</span>
            {voortgang[steps[step]?.key]?.status && voortgang[steps[step]?.key].status !== "klaar" && (
              <>
                <span aria-hidden="true">·</span>
                <button type="button" onClick={() => gaNaarTab("rapport")} className="underline" title="Toon op het tabblad Rapport wat er nog ontbreekt"
                  style={{ color: voortgang[steps[step]?.key].status === "blokkeert" ? "var(--waarschuwing)" : ACCENT, background: "none" }}>
                  {voortgangTekst(voortgang[steps[step]?.key])}
                </button>
              </>
            )}
          </div>
          {/* sleutel-gebaseerd i.p.v. een vaste numerieke step===N: zo blijft dit correct ook al
              verschuift de 7e plaats hierboven tussen "ruimtes-eig" en "bedrijfskenmerken" — zie
              de toelichting bij de steps-array hierboven. */}
          {steps[step]?.key === "opdracht" && (
            <StepOpdracht d={d} set={set} addEigenaar={addEigenaar} removeEigenaar={removeEigenaar} updateEigenaar={updateEigenaar}
              voorkeuren={user && user.voorkeuren} onBewaarHandtekening={onBewaarVoorkeuren ? (h) => onBewaarVoorkeuren({ handtekening: h }) : null} />
          )}
          {steps[step]?.key === "panden" && (
            <StepPanden d={d} veiligePandIndex={veiligePandIndex} setActievePandIndex={setActievePandIndex} addPand={addPand} removePand={removePand} dupliceer={dupliceer} zetPandVeld={zetPandVeld} />
          )}

          {/* Alle stappen hieronder (Documenten t/m Foto's) werken op het ACTIEVE pand (actief.pd/
              actief.set/...) i.p.v. rechtstreeks op het dossier d/set — ook "Documenten" is
              bewust per pand (zie maakLeegPand): elk pand kan zijn eigen brondocumenten
              (grondplannen, kadastraal uittreksel...) hebben voor de AI-analyse. Voor een dossier
              zonder extra panden is actief.pd exact d zelf (zie bindPand hierboven), dus verandert
              hier niets aan het gedrag van een gewoon, bestaand dossier. PandenBalk hierboven
              blijft om diezelfde reden ook onzichtbaar zolang er geen extra panden zijn. */}
          {["documenten", "ligging", "type", "constructie", "installaties", "ruimtes-eig", "bedrijfskenmerken", "markt", "verhuring", "swot", "afmetingen", "vergelijkingspunten", "waardering", "fotos"].includes(steps[step]?.key) && (
            <PandenBalk d={d} veiligePandIndex={veiligePandIndex} setActievePandIndex={setActievePandIndex} />
          )}
          {steps[step]?.key === "documenten" && (
            <StepDocumenten d={actief.pd} set={actief.set} addDocumenten={actief.addDocumenten} removeDocument={actief.removeDocument} updateDocument={actief.updateDocument} addRuimtesBulk={actief.addRuimtesBulk} />
          )}
          {steps[step]?.key === "ligging" && <StepLigging d={actief.pd} set={actief.set} anderePanden={anderePandenVoorLigging} />}
          {steps[step]?.key === "type" && <StepType d={actief.pd} set={actief.set} />}
          {steps[step]?.key === "constructie" && <StepConstructie d={actief.pd} set={actief.set} />}
          {steps[step]?.key === "installaties" && <StepInstallaties d={actief.pd} set={actief.set} />}
          {steps[step]?.key === "ruimtes-eig" && (
            <StepRuimteEigenschappen d={actief.pd} set={actief.set} setEig={actief.setEig}
              addSlaapkamer={actief.addSlaapkamer} removeSlaapkamer={actief.removeSlaapkamer} updateSlaapkamer={actief.updateSlaapkamer}
              addExtraRuimte={actief.addExtraRuimte} removeExtraRuimte={actief.removeExtraRuimte} updateExtraRuimte={actief.updateExtraRuimte} />
          )}
          {steps[step]?.key === "bedrijfskenmerken" && <StepBedrijfskenmerken d={actief.pd} set={actief.set} />}
          {steps[step]?.key === "markt" && <StepMarkt d={actief.pd} set={actief.set} />}
          {steps[step]?.key === "verhuring" && <StepVerhuring d={actief.pd} set={actief.set} />}
          {steps[step]?.key === "swot" && <StepSwot d={actief.pd} set={actief.set} setD={actief.setPd} calc={actief.pcalc} aiConclusie={magAiConclusie(user)} naarWaardering={() => gaNaarTab("waardering")} />}
          {steps[step]?.key === "afmetingen" && (
            <StepAfmetingen d={actief.pd} set={actief.set} calc={actief.pcalc}
              addRuimte={actief.addRuimte} removeRuimte={actief.removeRuimte} updateRuimte={actief.updateRuimte}
              addSchijf={actief.addSchijf} removeSchijf={actief.removeSchijf} updateSchijf={actief.updateSchijf} />
          )}
          {steps[step]?.key === "vergelijkingspunten" && (
            <StepVergelijkingspunten d={actief.pd} calc={actief.pcalc} set={actief.set} referentiedatum={d.referentiedatum} aiTekst={magAiConclusie(user)}
              addVergelijkingspunt={actief.addVergelijkingspunt} removeVergelijkingspunt={actief.removeVergelijkingspunt} updateVergelijkingspunt={actief.updateVergelijkingspunt} />
          )}
          {steps[step]?.key === "waardering" && (
            <StepWaardering d={actief.pd} set={actief.set} calc={actief.pcalc}
              parkeerplaatsenGarages={d.parkeerplaatsenGarages}
              addParkeerplaats={addParkeerplaats} removeParkeerplaats={removeParkeerplaats} updateParkeerplaats={updateParkeerplaats}
              portefeuille={portefeuille} />
          )}
          {/* voorpaginaFoto is dossierbreed (één covers-foto voor het hele verslag, ongeacht welk
              pand actief is — zie initialData/maakLeegPand), en bestaat dus niet op actief.pd zelf
              zodra dat een extra pand is; hier expliciet vanuit het dossier bijgevoegd zodat het
              scherm dat correct blijft tonen ongeacht welk pand net actief is. */}
          {steps[step]?.key === "fotos" && <StepFotos d={{ ...actief.pd, voorpaginaFoto: d.voorpaginaFoto, voorpaginaUitsnede: d.voorpaginaUitsnede }} addFotos={actief.addFotos} removeFoto={actief.removeFoto} updateFoto={actief.updateFoto}
            setVoorpaginaFoto={setVoorpaginaFoto} removeVoorpaginaFoto={removeVoorpaginaFoto} zetVoorpaginaUitsnede={zetVoorpaginaUitsnede} />}
          {steps[step]?.key === "rapport" && (
            <>
              <KwaliteitsPaneel kwaliteit={kwaliteit} onGaNaar={gaNaarTab} beschikbareTabs={steps.map((s) => s.key)} />
              <StepRapport d={d} calc={calc} huisstijl={huisstijl} />
            </>
          )}

          <div className="stap-nav no-print flex justify-between mt-10 pt-5" style={{ borderTop: `1px solid ${LINE}` }}>
            <button onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}
              className="flex items-center gap-1.5 text-sm px-4 py-2 rounded-lg"
              style={{ color: step === 0 ? "var(--ink-faint)" : INK_SOFT, border: `1px solid ${LINE}`, background: PAPER_RAISED }}>
              <ChevronLeft size={14} /> Vorige
            </button>
            <button onClick={() => setStep((s) => Math.min(steps.length - 1, s + 1))} disabled={step === steps.length - 1}
              className="flex items-center gap-1.5 text-sm px-4 py-2 rounded-lg"
              style={{ background: step === steps.length - 1 ? "var(--ink-faint)" : INK, color: step === steps.length - 1 ? "#fff" : PAPER }}>
              Volgende <ChevronRight size={14} />
            </button>
          </div>
          </>)}
        </div>
      </div>
    </div>
    </WeergaveProvider>
  );
}
