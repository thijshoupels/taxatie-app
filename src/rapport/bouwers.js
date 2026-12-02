// ----------------------------------------------------------------------------
// rapport/bouwers.js — bouwt het volledige verslag (PDF/Word) op uit een dossier + berekening
// ----------------------------------------------------------------------------
// Uit App.jsx gehaald (opsplitsing in kleinere modules, stap 8) zonder de logica zelf te wijzigen.
import { typeVan, isResidentieelType, isGarage, isGrond } from "../domein/vastgoedtypes.js";
import { adresVoorVerslag, kaartLocatie } from "../domein/locatie.js";
import { kenmerkRapportGroepen } from "../domein/bedrijfskenmerken.js";
import { zonesRapportTabel } from "../domein/zones.js";
import { epcRapportRijen, renovatieplicht } from "../domein/epc.js";
import { HUISSTIJLEN, RUIMTE_CHECKLISTS, VERDIEPINGEN } from "../constants.js";
import { num, eur, nlDate, wEsc, nlDecimaal } from "../lib/format.js";
import { veiligeAfbeeldingSrc } from "../lib/afbeeldingen.js";
import { GOOGLE_MAPS_API_KEY, buildStaticMapUrl, buildCadgisKaartHtml } from "../kaarten.jsx";
import {
  berekenWaardering, berekenParkeerplaatsenTotaal,
  rapportVergelijkingspuntRijen, rapportWaarderingsBlokken, rapportVenaleWaardeZin, rapportVglMelding,
  rapportGrondTypeRijen, rapportPerceelRijen,
} from "../domein/waardering.js";
import {
  wTable, wH, wPara, wSimpleTable, wList, chunkArray, wPhotoPage, voorafgaandeOpmerkingen, documentSoort, wOpsommingTabel,
  wKop, wCijferTabel, wWaardeConclusie, wVoorblad, wPrijstabel, RAPPORT_LETTER, RAPPORT_INKT, paginaTotaalTekst,
} from "./html.js";
import { bouwPrijstabel } from "../domein/prijstabel.js";
import { liggingRubrieken } from "../domein/ligging.js";
import { omgevingVerslagHtml } from "../omgevingscheck/rapport.js";
import { checkHoortBijPerceel } from "../domein/omgevingVoorstellen.js";

// Bouwt enkel de pand-specifieke inhoud (secties 1..N + adres) op basis van één "eenpand-vormig"
// dossierobject — d.i. een dossier zoals het er al sinds jaar en dag uitziet (alle pand-velden op
// het hoogste niveau). Voor een gewoon dossier zonder extra panden is dit exact de volledige
// rapportinhoud; bij een multi-pand dossier (zie extraPanden/maakLeegPand) wordt deze functie
// hieronder eenmaal per pand aangeroepen — telkens op een tijdelijk samengesteld object dat het
// dossier overlapt met de eigen velden van dát pand (zie buildMultiPandReportData) — zodat elk
// pand exact dezelfde, al geteste sectie-opbouw krijgt zonder dat deze functie zelf iets over
// meerdere panden moet weten.
// ---------- waardering: blokken en conclusie ----------
// Gedeeld door de PDF (buildPandSections hieronder) en het rapportvoorbeeld in de app
// (StepRapport), zodat beide exact hetzelfde tonen. Cijfers rechts uitgelijnd en uitkomsten vet
// (wCijferTabel); het prijsvork-blok hoort bij de conclusie (zelfde pagina), de rest komt ervoor.
const VORK_TITEL = "Prijsvork venale waarde";
// echtscheiding: andere partij, eigendomstoestand, vraagstelling en (bij een eigen goed) de waarde
// zonder de werken met de meerwaarde — rijen gedeeld met de voorvertoning (echtscheidingRijen)
export function echtscheidingRijen(d) {
  if (d.reden !== "Echtscheiding") return null;
  const zonder = num(d.echtWaardeZonderWerken);
  return {
    rijen: [
      ["Andere partij", d.echtAnderePartij], ["Eigendomstoestand", d.echtEigendom],
      ...(zonder > 0 ? [["Waarde zonder de werken", eur(zonder)]] : []),
    ],
    vraagstelling: d.echtVraagstelling || "",
    toelichting: zonder > 0 ? (d.echtWaardeZonderWerkenToelichting || "") : "",
  };
}
const echtscheidingHtml = (d, wH) => {
  const e = echtscheidingRijen(d);
  if (!e) return "";
  const t = wTable(e.rijen);
  const inhoud = t + wPara("Vraagstelling", e.vraagstelling) + wPara("Waarde zonder de werken", e.toelichting);
  return inhoud ? wH("Echtscheiding") + inhoud : "";
};
// het geschatte aantal bladzijden in de voorafgaande opmerkingen markeren, zodat de PDF-server het
// vervangt door het opgemeten aantal (zie paginaTotaalTekst in rapport/html.js en api/generate-pdf.js);
// zonder server (HTML-download) blijft gewoon de schatting staan
const metPaginaMerker = (li, n) => li.replace(`${wEsc(paginaTotaalTekst(n))} bladzijden`, `<span data-paginatotaal="1">${wEsc(paginaTotaalTekst(n))}</span> bladzijden`);
const waarderingBlokHtml = (blok, hs) =>
  wKop(blok.titel, hs.kleur) + wCijferTabel(blok.rijen) +
  (blok.motivering ? `<p style="font-size:11px;line-height:1.5;color:#4B5160;margin:-4px 0 10px 0;">${wEsc(blok.motivering)}</p>` : "");
export function waarderingBlokkenHtml(d, calc, huisstijl) {
  const hs = huisstijl || HUISSTIJLEN.houpels;
  return rapportWaarderingsBlokken(d, calc).filter((b) => b.titel !== VORK_TITEL).map((b) => waarderingBlokHtml(b, hs)).join("");
}
// conclusie als één geheel dat nooit over twee pagina's breekt: het prijsvork-blok, de venale
// waarde groot met de prijsvork als balk (zie wWaardeConclusie), en de toelichting eronder
export function waarderingConclusieHtml(d, calc, huisstijl) {
  const hs = huisstijl || HUISSTIJLEN.houpels;
  const vorkBlok = rapportWaarderingsBlokken(d, calc).find((b) => b.titel === VORK_TITEL);
  return `<div style="break-inside:avoid;page-break-inside:avoid;">` +
    (vorkBlok ? waarderingBlokHtml(vorkBlok, hs) : "") +
    wWaardeConclusie({
      waarde: calc.venaleWaarde,
      onderschrift: d.referentiedatum ? `Referentiedatum ${nlDate(d.referentiedatum)}` : "",
      prijsvork: calc.prijsvork && calc.prijsvork.beschikbaar ? calc.prijsvork : null,
    }) +
    `<p style="font-size:11px;line-height:1.5;color:#4B5160;margin:8px 0 8px 0;">${wEsc(rapportVenaleWaardeZin(d, calc))}</p>` +
    `</div>`;
}

export function buildPandSections(d, calc, huisstijl, opts = {}) {
  const hs = huisstijl || HUISSTIJLEN.houpels;
  // overschaduwt de module-brede wH(): sectiekopjes in de geëxporteerde PDF volgen zo de kleur
  // van de actieve huisstijl (Houpels brass of Huyzen blauw) i.p.v. altijd brass te zijn.
  const wH = (text) => wKop(text, hs.kleur);
  // tussenkop enkel als er onder die kop ook iets staat: een kop zonder inhoud (bv. "Verwarming"
  // of "Warm water" bij een loods waar daar niets over ingevuld werd) oogt in het verslag als een
  // vergeten onderdeel
  const metKop = (kop, inhoud) => (inhoud ? wH(kop) + inhoud : "");
  // dossierbreedApart: enkel true bij een gebundeld meerdere-panden-verslag (zie
  // buildMultiPandReportData) — schatter-identificatie, opdracht, nalatenschap, verkoper en
  // eigenaars/zakelijke rechten zijn dossierbrede velden (bestaan niet per pand in maakLeegPand(),
  // zie constants.js) en dus sowieso voor elk pand identiek; die worden dan NIET hier, maar één
  // keer voor het hele dossier opgebouwd door de aanroeper, i.p.v. hier per pand herhaald. Enkel de
  // Huurder-gegevens verschillen wél écht per pand (huurderNaam e.d. bestaan wél in maakLeegPand) en
  // blijven daarom bij het pand zelf — ze verhuizen dan naar de "Markt & stedenbouwkundige
  // gegevens"-sectie van dit pand i.p.v. naar een grotendeels lege "Opdracht & partijen". Bij een
  // gewoon éénpand-dossier (opts leeg) blijft dit allemaal exact zoals voorheen: alles samen in 1
  // sectie "Opdracht & partijen", ongewijzigd.
  const dossierbreedApart = !!opts.dossierbreedApart;
  const eig = d.eigenschappen;
  // vastgoedType (zie StepType) bepaalt hier welke secties in het verslag komen — zie de
  // toelichting bij de steps-array in DossierWizard voor dezelfde conditie in de wizard zelf.
  const isResidentieel = isResidentieelType(d);
  // "Garage / Staanplaats": dezelfde ingekorte sectie-set als de ingekorte wizard (zie de steps-
  // array in DossierWizard) — Constructie & isolatie, Verwarming & technische installaties en de
  // Interieur/Exterieur-/Bedrijfskenmerken-sectie vervallen dan volledig, i.p.v. er als (grotendeels
  // lege) secties toch nog in te staan. Markt & stedenbouwkundige gegevens en SWOT-analyse blijven
  // wél staan (zie hieronder).
  const isGarageStaanplaats = isGarage(d);
  // grond zonder gebouw (Bouwgrond / grond, Landbouwgrond): dezelfde ingekorte set als een garage,
  // met een eigen "Type onroerend goed" en enkel de afmetingen van het perceel
  const grondDossier = isGrond(d);
  // zonder adres (bv. een grond): postcode en gemeente met "perceel zonder adres" (zie domein/locatie.js)
  const adres = adresVoorVerslag(d);
  // de liggingskaart volgt het adres, of anders het perceel van de CaPaKey
  const kaartPlek = kaartLocatie(d);
  const bullets = (text) => text.split("\n").map((l) => l.trim()).filter(Boolean);
  const roomText = (room, cfg) => {
    if (!room) return "";
    const parts = [];
    if (room.type?.length) parts.push(`Type: ${room.type.join(", ")}`);
    if (room.vloer) parts.push(`Vloer: ${room.vloer}`);
    if (room.aantal) parts.push(`Aantal: ${room.aantal}`);
    if (room.orientatie) parts.push(`Oriëntatie: ${room.orientatie}`);
    if (room.items.length) {
      if (cfg?.optGroups) {
        cfg.optGroups.forEach((g) => {
          const sel = room.items.filter((it) => g.opts.includes(it));
          if (sel.length) parts.push(`${g.label}: ${sel.join(", ")}`);
        });
        const overig = room.items.filter((it) => !cfg.optGroups.some((g) => g.opts.includes(it)));
        if (overig.length) parts.push(overig.join(", "));
      } else {
        parts.push(room.items.join(", "));
      }
    }
    if (room.merken) parts.push(`Merken: ${room.merken}`);
    if (room.andere) parts.push(`Andere: ${room.andere}`);
    return parts.join(" — ");
  };
  const wRoomBlock = (label, room, cfg) => wPara(label, roomText(room, cfg));

  const sections = [];

  // Huurder-gegevens los berekend (i.p.v. rechtstreeks inline hieronder in "Opdracht & partijen"):
  // bij dossierbreedApart verhuist dit blok naar de "Markt & stedenbouwkundige gegevens"-sectie van
  // dit pand hieronder — zie de toelichting bij dossierbreedApart hierboven.
  const huurderHtml = d.gebruik === "Verhuurd" ? wH("Huurder") + wTable([
    ["Naam", d.huurderNaam], ["Telefoon", d.huurderTelefoon], ["E-mail", d.huurderEmail],
    ["Huurprijs", nlDecimaal(d.huurderHuurprijs)], ["Type huurcontract", d.huurderContractType], ["Duurtijd", d.huurderDuurtijd],
    // Handelshuurwet-gegevens: enkel relevant/ingevuld bij een niet-residentieel verhuurd pand —
    // zie de toelichting bij de uitbreiding van de Huurder-sectie in StepMarkt.
    ...(!isResidentieel ? [
      ["Aanvangsdatum huurovereenkomst", nlDate(d.huurderAanvangsdatum)],
      ["Eerstvolgende opzegmogelijkheid", d.huurderEersteOpzegmogelijkheid],
      ["Hernieuwingsrecht", d.huurderHernieuwingsrecht !== "Onbekend" ? d.huurderHernieuwingsrecht : ""],
      ["Indexatie", d.huurderIndexatie], ["Huurwaarborg", d.huurderWaarborg],
      ["Bijzonderheden opzegtermijn/-beding", d.huurderOpzegtermijnBijzonderheden],
    ] : []),
  ]) : "";

  if (!dossierbreedApart) {
    sections.push({ title: "Opdracht & partijen", html:
      wH("Identificatie schatter-expert") +
      wTable([["Naam", d.schatterNaam], ["Titel", d.schatterTitel], ["BIV-nummer", d.schatterBivNummer], ["Vlabel-identificatienummer", d.schatterVlabelNummer], ["Telefoon", d.schatterTelefoon]]) +
      wH("Opdracht") +
      wTable([
        ["Opdrachtgever", d.opdrachtgeverNaam], ["Adres opdrachtgever", d.opdrachtgeverAdres],
        ["Rijksregister-/ondernemingsnummer", d.opdrachtgeverIdNummer],
        ["Wettelijke vertegenwoordiger", d.opdrachtgeverVertegenwoordiger],
        ["Reden van waardering", d.reden], ["Opdrachtgever aanwezig", d.opdrachtgeverAanwezig],
        ["Datum plaatsbezoek", nlDate(d.datumBezoek)], ["Datum verslag", nlDate(d.datumVerslag)],
        [d.reden === "Nalatenschap" ? "Referentiedatum (overlijden)" : "Referentiedatum schatting", nlDate(d.referentiedatum)],
      ]) +
      (d.reden === "Nalatenschap" ? wH("Nalatenschap — overleden persoon") + wTable([
        ["Naam overleden persoon", d.overledenNaam],
        ["Rijksregisternummer overleden persoon", d.overledenRijksregisternummer],
        ["Dossiernummer Vlabel", d.vlabelDossiernummer],
        ["Datum overlijden", nlDate(d.referentiedatum)],
      ]) : "") +
      // lege rubriek = geen kop; bij een echtscheiding de positie van de andere partij en de vraagstelling
      (() => { const t = wTable([["Naam", d.verkoperNaam], ["Adres", d.verkoperAdres], ["Telefoon", d.verkoperTelefoon], ["E-mail", d.verkoperEmail]]); return t ? wH("Contactgegevens verkoper") + t : ""; })() +
      echtscheidingHtml(d, wH) +
      huurderHtml });
  }

  sections.push({ title: "Aard en ligging", html:
    wH("Adres & kadaster") +
    wTable([
      ["Adres", adres], ["Dorp/gehucht", d.dorpGehucht], ["CaPaKey", d.capakey],
      ["Kadastrale afdeling", d.kadAfdeling], ["Kadastrale sectie", d.kadSectie],
      ["Perceelnummer", d.kadPerceelnummer], ["Partitienummer", d.kadPartitienummer],
      ["Kadastrale oppervlakte", d.kadastraleOpp ? `${nlDecimaal(d.kadastraleOpp)} m²` : ""],
      ["KI", d.ki], ["Onroerende voorheffing", d.onroerendeVoorheffing],
      ["Detail privatieve eigendom", d.kadDetailPrivatief],
    ]) +
    // liggingskaart — enkel als er een adres én een Google Maps API-sleutel is (zie
    // GOOGLE_MAPS_API_KEY hierboven); ontbreekt de sleutel, dan laten we de kaart gewoon weg
    // i.p.v. een gebroken afbeelding in het verslag te tonen.
    ((kaartPlek && GOOGLE_MAPS_API_KEY) ?
      `<img src="${wEsc(buildStaticMapUrl(kaartPlek))}" alt="Liggingskaart" style="width:100%;max-width:520px;display:block;border:1px solid #DDD8CA;border-radius:4px;margin:0 0 16px 0;" />` : "") +
    // kadasterkaart (CadGIS), met het opgezochte perceel zelf gemarkeerd — enkel als de bbox al
    // vooraf opgelost is (zie fetchCadgisPerceel/cadgisBbox hierboven), wat gebeurt zodra een
    // geldige CaPaKey werd ingevuld
    buildCadgisKaartHtml(d.cadgisBbox, d.cadgisRingen) +
    // leeg gelaten velden/secties worden helemaal weggelaten uit het verslag i.p.v. "niet ingevuld"
    // of een misleidende schijnwaarde (zoals "0%") te tonen — vandaar de expliciete lege-checks
    // hieronder in plaats van de wTable/wRow-waarde gewoon altijd door te geven.
    (dossierbreedApart || d.eigenaars.filter((e) => e.naam).length === 0 ? "" :
      wH("Eigendomstoestand — zakelijke rechten") +
      wTable(d.eigenaars.filter((e) => e.naam).map((e) => [e.naam, `${e.recht}${e.aandeel ? " — " + e.aandeel : ""}`]))) +
    wH("Type onroerend goed") +
    wTable(grondDossier ? rapportGrondTypeRijen(d) : [
      ["Vastgoedtype", typeVan(d)],
      ["Pand", d.pandType], ["Aard", d.aardWoning], ["Bouwtype", d.bouwtype], ["Verdieping(en)", d.verdiepingen],
      ["Lift", d.lift], ["Bouwjaar", d.bouwjaar], ["Renovatiejaar", d.renovatiejaar],
      ["Jaar van aankoop", d.jaarVanAankoop], ["Staat", d.staat.join(", ")],
    ]) });

  // "Ligging in de omgeving": per rubriek een korte opsomming (label links, bullets rechts) i.p.v.
  // de vroegere lopende alinea's waarin chips en AI-tekst met komma's aan elkaar geplakt stonden —
  // zie domein/ligging.js. De stedenbouwkundige voorschriften (BPA/RUP/verkaveling) staan niet
  // meer hier maar bij de "Stedenbouwkundige gegevens" (sectie Markt & stedenbouwkundige
  // gegevens), waar ze inhoudelijk thuishoren; de mobiscore verhuisde omgekeerd van daar naar hier.
  const liggingRijen = liggingRubrieken(d);
  sections.push({ title: "Ligging, omgeving & terrein", html:
    (liggingRijen.length ? wH("Ligging in de omgeving") + wOpsommingTabel(liggingRijen) : "") +
    metKop("Terrein & inplanting", wTable([
      ["Vorm van het perceel", d.vormPerceel], ["Rooilijnbreedte", d.rooilijnbreedte ? `${nlDecimaal(d.rooilijnbreedte)} m` : ""],
      // "0%" is voor bodemoccupatie in de praktijk nooit een echt ingevulde waarde, enkel het
      // resultaat van een leeggelaten veld — daarom hier ook expliciet als leeg behandeld
      ["Relatieve hoogteligging", d.hoogteligging],
      ["Bodemoccupatie", (d.bodemoccupatie && Number(d.bodemoccupatie) !== 0) ? `${nlDecimaal(d.bodemoccupatie)}%` : ""],
      ["Aantal bijgebouwen", d.aantalBijgebouwen], ["Inplanting op het terrein", d.inplanting],
    ])) });

  if (grondDossier) {
    sections.push({ title: "Afmetingen van het perceel", html: wH("Perceel") + wTable(rapportPerceelRijen(d, calc)) });
  } else sections.push({ title: "Afmetingen & indeling", html:
    wH("Afmetingen") +
    wTable([
      ["Gevelbreedte", d.breedteGevel ? `${nlDecimaal(d.breedteGevel)} m` : ""], ["Perceelbreedte", d.breedtePerceel ? `${nlDecimaal(d.breedtePerceel)} m` : ""],
      ["Grondoppervlakte", d.grondopp ? `${nlDecimaal(d.grondopp)} m²` : ""], ["Bebouwde oppervlakte", d.bebouwdeOpp ? `${nlDecimaal(d.bebouwdeOpp)} m²` : ""],
      [`${isGarageStaanplaats ? "Oppervlakte" : isResidentieel ? "Bewoonbare oppervlakte" : "Nuttige vloer oppervlakte"} (eerste schatting, indicatief)`, d.bewoonbareOppSchatting ? `${nlDecimaal(d.bewoonbareOppSchatting)} m²` : ""],
      [`${isGarageStaanplaats ? "Oppervlakte" : isResidentieel ? "Bewoonbare oppervlakte" : "Nuttige vloer oppervlakte"} (berekend — basis van de waardering)`, `${nlDecimaal(calc.totOppNaCoeff, 1)} m²`],
      ["Oriëntatie", d.orientatie],
      ...(d.pandType === "Appartement" ? [
        ["Aandeel gemeenschappelijke delen", d.gemeenschappelijkeDelenOpp ? `${nlDecimaal(d.gemeenschappelijkeDelenOpp)} m²` : ""],
        ["Aandeel in de gemeenschap", d.aandeelDuizendsten ? `${nlDecimaal(d.aandeelDuizendsten)}/1000` : ""],
        ["Effectief grondaandeel", calc.effectiefGrondaandeel > 0 ? `${nlDecimaal(calc.effectiefGrondaandeel, 2)} m²` : ""],
      ] : []),
    ]) +
    // Coëfficiënt en oppervlakte ná coëfficiënt horen hier expliciet bij: die coëfficiënt (zolder
    // 0,5; terras 0,9; ...) stuurt de volledige ABEX-waarde, en zonder die twee kolommen kan een
    // lezer de "berekende bewoonbare oppervlakte" onmogelijk narekenen.
    // bedrijfsvastgoed met zones: oppervlakte per functie (kantoor, magazijn, ...) met de
    // nieuwbouwprijs en markthuur per eenheid — zie zonesRapportTabel in domein/zones.js
    (calc.metZones ? (() => {
      const zt = zonesRapportTabel(calc.zonesCalc);
      return wH("Oppervlakte per functie") + wSimpleTable(zt.koppen, zt.rijen) + wTable(zt.totaal);
    })() :
    wH("Bouwlaag") +
    wSimpleTable(["Verdieping", "Opp. (m²)", "Coëff.", "Na coëff. (m²)"], d.ruimtes.map((r) => {
      const v = VERDIEPINGEN.find((x) => x.key === r.verdieping);
      const opp = num(r.opp), coeff = num(r.coeff);
      return [v ? v.label : r.verdieping, nlDecimaal(r.opp) || "—", nlDecimaal(r.coeff ?? "") || "—", opp && coeff ? nlDecimaal(opp * coeff, 1) : "—"];
    })) +
    wTable([
      ["Totale oppervlakte", calc.totOpp > 0 ? `${nlDecimaal(calc.totOpp, 1)} m²` : ""],
      ["Berekende oppervlakte na coëfficiënten", calc.totOppNaCoeff > 0 ? `${nlDecimaal(calc.totOppNaCoeff, 1)} m²` : ""],
    ])) });

  if (!isGarageStaanplaats && !grondDossier) {
    sections.push({ title: "Constructie & isolatie", html:
      metKop("Ruwbouw, gevels & dak", wTable([
        ["Ruwbouw", d.ruwbouw === "Andere" ? d.ruwbouwAndere : d.ruwbouw],
        ["Voorgevel", d.voorgevel], ["Zijgevel", d.zijgevel], ["Achtergevel", d.achtergevel],
        ["Materiaalkwaliteit muren & plafonds", d.materiaalkwaliteitOmschrijving],
        ["Hoofddak", d.hoofddakType], ["Materiaal hoofddak", d.hoofddakMateriaal],
        ["Bijgebouw", d.bijgebouwConstructie],
      ])) +
      metKop("Isolatie",
      // het residentiële EPC (kWh/m²) hieronder is enkel zinvol/ingevuld bij Residentieel — het
      // niet-residentiële EPC-regime (kNR/NR) staat in de Bedrijfskenmerken-sectie hierboven
      wTable([
        // EPC: label, score, datum, geldigheid — zie epcRapportRijen in domein/epc.js
        ...(isResidentieel ? epcRapportRijen(d) : []),
        ["Isolatie", d.isolatie.join(", ")],
      ]) +
      (isResidentieel && renovatieplicht(d).tekst ? wPara("", renovatieplicht(d).tekst) : "")) +
      metKop("Buitenschrijnwerk", wPara("", d.buitenschrijnwerk.join(", "))) });

    sections.push({ title: "Verwarming & technische installaties", html:
      metKop("Verwarming", wTable([
        ["Soort", d.verwarmingSoort.join(", ")], ["Grondstof", d.verwarmingGrondstof.join(", ")],
        ["Verwarmingselementen", d.verwarmingElementen.join(", ")], ["Merk/type ketel", d.ketelMerkType],
      ])) +
      metKop("Warm water", wTable([["Warm water", d.warmWater.join(", ")], ["Merk/type ketel", d.warmWaterKetelMerkType]])) +
      metKop("Technische installaties", wTable([["Elektrische keuring", d.keuringStatus], ["Dag + nacht teller", d.dagNachtTeller]])) +
      wPara("Allerlei", d.allerlei.join(", ")) });
  }

  // de residentiële ruimte-eigenschappen (hall/woonkamer/keuken, slaapkamers/badkamer,
  // berging/kelder/garage/tuin) komen uit de checklists van StepRuimteEigenschappen, die bij
  // KMO-vastgoed/Bedrijfsvastgoed vervangen is door StepBedrijfskenmerken en bij Garage/Staanplaats
  // volledig vervalt (zie de steps-array in DossierWizard) — dus verschijnen ze hier ook enkel bij
  // Residentieel, en komt daarvoor bij KMO-vastgoed/Bedrijfsvastgoed één "Bedrijfskenmerken"-sectie
  // in de plaats (bij Garage/Staanplaats komt er niets voor in de plaats). Interieur (hall/
  // woonkamer/keuken, slaapkamers/badkamer) en exterieur (berging/kelder/garage/tuin) staan bewust
  // SAMEN in één sectie i.p.v. verspreid over drie: elke sectie hier begint op een eigen pagina
  // (zie de "Word-safe HTML"-opmaak/@page-regels), dus drie aparte, vaak maar half-gevulde secties
  // gaven drie aparte, nodeloze bladzijden — één doorlopende pagina met duidelijke subkopjes, in
  // een logische leesvolgorde (leefruimtes → slaapkamers/badkamer → berging/garage/tuin), leest
  // veel natuurlijker.
  if (isResidentieel) {
    const extraRuimtesText = (d.extraRuimtes || []).filter((r) => r.naam)
      .map((r) => `${r.naam}${r.vloer ? " — vloer: " + r.vloer : ""}${r.kenmerken ? " — " + r.kenmerken : ""}`).join("; ");

    sections.push({ title: "Interieur & exterieur", html:
      metKop("Hall, woonkamer & keuken", wRoomBlock("Hall", eig.hall) + wRoomBlock("Woonkamer", eig.woonkamer) + wRoomBlock("Keuken", eig.keuken)) +
      metKop("Slaapkamers & badkamer",
        wSimpleTable(["Naam", "Vloer", "Verdieping", "Ingemaakte kasten", "Verwarming"], d.slaapkamers.map((s) => [s.naam, s.vloer || "—", s.verdieping || "—", s.ingemaaktKasten, s.radiator || "—"])) +
        wRoomBlock("Badkamer", eig.badkamer)) +
      metKop("Berging, kelder, garage & tuin",
        wRoomBlock("Berging", eig.berging) + wRoomBlock("Kelder", eig.kelder) +
        wRoomBlock("Garage / box / carport / oprit / staanplaats", eig.garage, RUIMTE_CHECKLISTS.find((c) => c.key === "garage")) + wRoomBlock("Tuin / terras", eig.tuinTerras) +
        wPara("Andere ruimtes", extraRuimtesText)) +
      (d.verbouwingen ? wH("Verbouwingen / renovaties") + wPara("", d.verbouwingen) : "") });
  } else if (!isGarageStaanplaats && !grondDossier) {
    sections.push({ title: "Bedrijfskenmerken", html:
      metKop("Algemene bedrijfskenmerken", wTable([
        // enkel als de berekening deze manuele vervangingswaarde effectief gebruikt: met een
        // nieuwbouwprijs per m² of per functie telt ze niet mee, en dan stond hier voordien toch een
        // (vaak als prijs per m² bedoeld) bedrag onder een label dat een totaalwaarde suggereerde
        ["Vervangingswaarde (manueel ingeschat, na veroudering)", calc.gebruiktBedrijfsVervangingswaarde ? eur(num(d.bedrijfsVervangingswaarde)) : ""],
        ["Bestemmingszone", d.bedrijfsBestemmingszone], ["Omgevingsvergunning milieu", d.bedrijfsVergunningMilieu],
        ["Aantal parkeerplaatsen", d.bedrijfsParkeerplaatsen], ["Aantal laadkades", d.bedrijfsLaadkades],
      ])) +
      wPara("Omschrijving indeling & functionaliteit", d.bedrijfsOmschrijvingIndeling) +
      // kenmerken van het bedrijfstype + technische installaties — zie domein/bedrijfskenmerken.js
      kenmerkRapportGroepen(d).map((g) => wH(g.titel) + wTable(g.rijen)).join("") +
      // EPC niet-residentieel (NR/kNR) + renovatieplicht — zie domein/epc.js
      metKop("Energieprestatie (EPC)", wTable(epcRapportRijen(d)) + (renovatieplicht(d).tekst ? wPara("", renovatieplicht(d).tekst) : "")) +
      metKop("Interne afwerking", wTable([
        ["Vloerafwerking", d.bedrijfsVloerafwerking], ["Wandafwerking", d.bedrijfsWandafwerking], ["Plafondafwerking", d.bedrijfsPlafondafwerking],
      ])) +
      (d.verbouwingen ? wH("Verbouwingen / renovaties") + wPara("", d.verbouwingen) : "") });
  }

  // Markt/stedenbouwkundige gegevens en SWOT-analyse blijven ook bij Garage/Staanplaats staan
  // (expliciet gevraagd, i.t.t. de secties hierboven) — ook een garage/staanplaats kan te maken
  // hebben met bv. een erfdienstbaarheid, voorkooprecht of stedenbouwkundige beperking die de
  // schatter wil vermelden. Zie ook de steps-array in DossierWizard, waar dezelfde twee tabbladen
  // om dezelfde reden aanwezig blijven.
  sections.push({ title: "Markt & stedenbouwkundige gegevens", html:
    metKop("Markt & algemeen gebruik", wTable([
      ["Gebruik", d.gebruik], [isResidentieel ? "Bewoonbaarheid" : "Functionele geschiktheid", d.bewoonbaarheid],
      ["Aanbod te koop", d.aanbodTeKoop], ["Aanbod te huur", d.aanbodTeHuur],
      ["Verkoopbaarheid", d.verkoopbaarheid], ["Uitzicht", d.uitzicht],
      ["Onderhoud", d.onderhoud], ["Inrichting", d.inrichting],
    ])) +
    (dossierbreedApart ? huurderHtml : "") +
    wH("Stedenbouwkundige gegevens") +
    wTable([
      // "Andere" alleen zegt de lezer niets: met de omschrijving erbij
      ["Gewestplan hoofdbestemming", d.gewestplan === "Andere" && String(d.gewestplanAndere || "").trim() ? `Andere — ${String(d.gewestplanAndere).trim()}` : d.gewestplan],
      ["Stedenbouwkundige voorschriften (BPA/RUP/verkaveling)", d.bpaRupVerkaveling],
      ["Erfgoed", d.erfgoed],
      ["Voorkooprecht", d.voorkooprecht], ["Bouwmisdrijven", d.bouwmisdrijven],
      ["Vergunning", d.vergunning], ["Verkaveling", d.verkaveling],
      ["Overstromingsgevoeligheid perceel (watertoets)", d.watertoetsP], ["Overstromingsgevoeligheid gebouw (watertoets)", d.watertoetsG],
      ["Zonevreemd", d.zonevreemd],
    ]) +
    (d.zonevreemd === "Ja" ? wPara("Gevolgen van de zonevreemde ligging", d.zonevreemdToelichting) : "") +
    // Omgevingscheck (zie omgevingscheck/OmgevingscheckPaneel.jsx): enkel de aangevinkte checks, en
    // enkel als het resultaat bij dit pand en deze CaPaKey hoort
    (checkHoortBijPerceel(d.omgevingscheck, d) ? metKop("Omgevingscheck — openbare databanken", omgevingVerslagHtml(d.omgevingscheck, { kleur: hs.kleur })) : "") +
    // asbest- en bodemattest (zie StepMarkt) — enkel wat ingevuld is
    metKop("Attesten", wTable([["Asbestattest", d.asbestattest], ["Bodemattest", d.bodemattest]])) +
    // lege rubriek = geen kop (een kop zonder inhoud oogt als een vergeten onderdeel)
    (() => {
      const t = wTable([
        ["Type verwervingsakte", d.aankoopAkteType], ["Datum verwervingsakte", nlDate(d.aankoopAkteDatum)],
        ["Datum basisakte", nlDate(d.basisAkteDatum)], ["Erfdienstbaarheden", d.erfdienstbaarheden],
        ["Overige zakelijke rechten", d.zakelijkeRechten],
      ]);
      return t ? wH("Juridische gegevens") + t : "";
    })() });

  sections.push({ title: "SWOT-analyse", html:
    wList("Sterktes", bullets(d.sterktes)) + wList("Zwaktes", bullets(d.zwaktes)) +
    wList("Kansen", bullets(d.kansen)) + wList("Bedreigingen", bullets(d.bedreigingen)) +
    (d.conclusie ? wH("Conclusie") + `<p style="font-size:12px;line-height:1.5;">${wEsc(d.conclusie)}</p>` : "") });

  // vergelijkingspunten in het verslag zelf tonen — enkel bij "Nalatenschap": de Vlabel-
  // kwaliteitseisen (schattingsverslagen in het kader van een aangifte van nalatenschap) vereisen
  // net dat deze gegevens (adres, kadaster, transactiegegevens, afweging) wél in het verslag
  // staan (punt 2.3.b) — voor elke andere reden (bv. een gewone verkoopschatting) blijft de
  // bestaande GDPR-vermelding gelden.
  const vglPuntenHtml = (() => {
    if (d.wijzeVanWaardering !== "Vergelijkende methode") return "";
    if (d.reden !== "Nalatenschap") {
      const melding = rapportVglMelding(d);
      return melding ? `<p style="font-size:12px;font-style:italic;color:#4B5160;margin:0 0 10px 0;">${wEsc(melding)}</p>` : "";
    }
    if (d.vergelijkingspunten.length === 0) return "";
    // rijen komen uit rapportVergelijkingspuntRijen (zie "GEDEELD RAPPORTMODEL" hierboven) — exact
    // dezelfde functie die ook de scherm-voorvertoning in StepRapport voedt.
    return d.vergelijkingspunten.map((v, i) => wH(`Vergelijkingspunt ${i + 1}`) + wTable(rapportVergelijkingspuntRijen(v))).join("");
  })();

  const methodeLine = `${d.wijzeVanWaardering}${d.wijzeVanWaarderingMotivering ? " — " + d.wijzeVanWaarderingMotivering : ""}`;
  // waarderingsblokken komen uit rapportWaarderingsBlokken (zie "GEDEELD RAPPORTMODEL" hierboven)
  // — exact dezelfde volgorde, voorwaarden en cijfers als de scherm-voorvertoning in StepRapport.
  const waarderingsBlokkenHtml = waarderingBlokkenHtml(d, calc, hs);
  sections.push({ title: "Waardering", html:
    wH("Wijze van waardering") +
    `<p style="font-size:12px;margin:0 0 8px 0;">${wEsc(methodeLine)}</p>` +
    vglPuntenHtml +
    waarderingsBlokkenHtml +
    waarderingConclusieHtml(d, calc, hs) });

  const eedLine = d.eedPlaats && d.datumVerslag ? `Gedaan te ${d.eedPlaats} op ${nlDate(d.datumVerslag)}`
    : d.eedPlaats ? `Gedaan te ${d.eedPlaats}` : d.datumVerslag ? `Gedaan op ${nlDate(d.datumVerslag)}` : "";
  sections.push({ title: "Eedformule", html:
    `<div style="text-align:center;padding:40px 0;">
      <p style="font-style:italic;font-size:15px;margin-bottom:40px;">"Ik zweer dat ik mijn opdracht in eer en geweten getrouw heb vervuld."</p>
      ${eedLine ? `<p style="font-size:12px;color:#4B5160;">${wEsc(eedLine)}</p>` : ""}
      ${d.handtekening ? `<img src="${veiligeAfbeeldingSrc(d.handtekening)}" style="height:70px;display:block;margin:24px auto 0;" />` : ""}
      ${d.schatterNaam ? `<p style="font-size:12px;margin-top:${d.handtekening ? 8 : 30}px;">${wEsc(d.schatterNaam)}</p>` : ""}
      ${d.schatterTitel ? `<p style="font-size:11px;color:#4B5160;">${wEsc(d.schatterTitel)}</p>` : ""}
    </div>` });

  // "Notities" staat in de wizard uitdrukkelijk als INTERN veld ("Notities (intern)") en hoort dus
  // niet in het afgeleverde verslag: wat een schatter daar voor zichzelf noteert (over een eigenaar,
  // een gebrek, een afspraak) ging voordien gewoon mee naar de opdrachtgever, de notaris of Vlabel.
  sections.push({ title: "Bijlagen", html:
    // "0 foto's" niet vermelden: een verslag zonder foto's meldt de kwaliteitscontrole al
    (d.fotos.length ? `<p style="font-size:12px;margin:0 0 6px 0;">${d.fotos.length} foto${d.fotos.length === 1 ? "" : "'s"}</p>` : "") +
    // Geraadpleegde stukken: de opgeladen documenten (bodemattest, EPC, akte, kadastraal uittreksel)
    // kwamen voordien nergens in het verslag voor, terwijl een bank of notaris net wil zien waarop
    // de schatting steunt.
    ((d.documenten || []).length > 0
      ? wH("Geraadpleegde stukken") + wSimpleTable(["Document", "Soort"],
          // de omschrijving ("Kadastraal plan") zegt de lezer meer dan een bestandsnaam ("download-17931.pdf")
          d.documenten.map((doc) => [String(doc.omschrijving || "").trim() || doc.naam || "—", documentSoort(doc)]))
      : "") });

  // een sectie zonder enige inhoud (bv. een lege SWOT, of bijlagen zonder foto's en stukken) valt
  // weg i.p.v. als lege pagina met enkel een titel in het verslag te staan
  return { sections: sections.filter((s) => String(s.html || "").trim() !== ""), adres };
}

// Ongewijzigd t.o.v. vóór de invoering van buildPandSections hierboven (zie audit-toelichting
// daarbij): een gewoon éénpand-dossier doorloopt exact dezelfde stappen als voorheen, dus levert
// dit voor elk bestaand dossier (en elk nieuw dossier zonder extra panden) een identiek verslag op.
export function buildReportData(d, calc, huisstijl) {
  const hs = huisstijl || HUISSTIJLEN.houpels;
  const { sections, adres } = buildPandSections(d, calc, huisstijl);
  // Parkeerplaatsen & garages staan niet langer als aparte sectie/pagina hier: ze zitten nu
  // rechtstreeks verwerkt in de venale waarde (berekenWaardering) en verschijnen als onderdeel van
  // de gewone "Waardering"-sectie hierboven (via rapportWaarderingsBlokken in buildPandSections) —
  // exact zoals ze ook op het scherm (StepRapport/StepWaardering) getoond worden.
  const fotoChunks = chunkArray(d.fotos.filter((f) => f.base64), 6);
  // enkel gebruikt voor de openingszin "dit verslag telt N bladzijden" — een ruwe schatting
  // volstaat daar, want dat is louter een tekstuele vermelding. De écht-kloppende paginanummers
  // (voettekst + inhoudstafel hieronder) hangen hier NIET van af: die worden op de server exact
  // opgemeten na een eerste render, zie /api/generate-pdf. Het voorblad telt hier wél mee (3 =
  // voorblad + voorafgaande opmerkingen + inhoudstafel): de voettekst in de PDF (zie
  // buildFooterTemplate in api/generate-pdf.js) telt het voorblad voortaan gewoon als pagina 1 mee —
  // Chromium biedt geen werkende manier om dat ná het invullen nog te corrigeren (een eerdere poging
  // via een <script> in de voettekst werd stilzwijgend nooit uitgevoerd, zie de toelichting in dat
  // bestand), dus moet deze schatting daarmee overeenkomen — anders klopt "dit verslag telt N
  // bladzijden" straks niet meer met het echte totaal onderaan elke pagina.
  const totalPagesEstimate = 3 + sections.length + fotoChunks.length;
  const opmerkingen = voorafgaandeOpmerkingen(d, totalPagesEstimate);

  // voorblad: zie wVoorblad in rapport/html.js (dezelfde opbouw als het voorbeeld in de app)
  const coverHtml = wVoorblad({
    hs, d,
    titel: d.straat ? `${d.straat} ${d.nummer}${d.bus ? "/" + d.bus : ""}` : d.capakey ? `Perceel ${d.capakey}` : "Adres niet ingevuld",
    subtitel: `${d.postcode || ""} ${d.gemeente || ""}`.trim(),
    fotoSrc: d.voorpaginaFoto?.base64 || "",
    fotoUitsnede: d.voorpaginaUitsnede,
  });

  // ---- inhoudstafel met écht kloppende paginanummers ----
  // elk onderdeel dat een eigen regel in de inhoudstafel krijgt, staat hier op volgorde met een
  // vast volgnummer (tocIndex). Vlak vóór dat onderdeel plaatsen we een onzichtbare tekstmerker
  // (tocMark) — de server rendert de pagina één keer, zoekt op welke fysieke bladzijde elke
  // merker terechtkwam, en vult pas dán het bijhorende TOCPAGE_i-plaatshoudertje in de
  // inhoudstafel in met het echte nummer, vóór de definitieve PDF gegenereerd wordt. Zo klopt de
  // inhoudstafel altijd, ongeacht hoe de secties zich natuurlijk over de pagina's verdelen.
  const tocTitles = ["Voorafgaande opmerkingen", "Inhoud",
    ...sections.map((s, i) => `${i + 1}. ${s.title}`),
    ...fotoChunks.map((_, i) => fotoChunks.length > 1 ? `Bijlagen — foto's (${i + 1}/${fotoChunks.length})` : "Bijlagen — foto's")];
  // let op het dubbele vierkante-haakjesformaat "[[TOCMARK:i]]" (i.p.v. simpelweg "TOCMARK_i"):
  // deze merker staat vlak vóór een sectietitel die zelf met een cijfer begint (bv. "1. Aard en
  // ligging" door de sectienummering hieronder) — bij het uitlezen van de PDF-tekstlaag kunnen
  // twee opeenvolgende tekstelementen zonder tussenruimte aan elkaar geplakt worden, waardoor
  // bv. "TOCMARK_2" gevolgd door "1. Aard..." zou lezen als "TOCMARK_21" (verkeerd nummer!). De
  // afsluitende "]]" bakent de merker ondubbelzinnig af, ongeacht wat erna volgt.
  const tocMark = (i) => `<span class="tocmark">[[TOCMARK:${i}]]</span>`;

  const opmerkingenBlockHtml = `<section class="opm-block">
    ${tocMark(0)}
    <h2 style="font-size:12px;letter-spacing:0.5px;margin-bottom:10px;">VOORAFGAANDE OPMERKINGEN</h2>
    <ul style="font-size:9px;line-height:1.4;margin:0;padding-left:14px;">
      ${opmerkingen.map((o) => `<li style="margin-bottom:4px;">${metPaginaMerker(wEsc(o), totalPagesEstimate)}</li>`).join("")}
    </ul>
  </section>`;

  const tocBlockHtml = `<section class="toc-block">
    ${tocMark(1)}
    <h2 style="font-size:14px;letter-spacing:0.5px;margin-bottom:14px;">INHOUD</h2>
    <table style="width:100%;border-collapse:collapse;">
      ${tocTitles.map((t, i) => `<tr><td style="padding:5px 0;font-size:12px;border-bottom:1px dotted #DDD8CA;">${wEsc(t)}</td><td style="padding:5px 0;font-size:12px;text-align:right;white-space:nowrap;border-bottom:1px dotted #DDD8CA;">TOCPAGE_${i}</td></tr>`).join("")}
    </table>
  </section>`;

  const sectionsBlockHtml = sections.map((s, i) => `<section class="rsec">
    ${tocMark(2 + i)}
    <h2 class="rsec-title">${i + 1}. ${wEsc(s.title)}</h2>
    ${s.html}
  </section>`).join("");

  const fotoBlockHtml = fotoChunks.map((chunk, i) => `<section class="foto-block">
    ${tocMark(2 + sections.length + i)}
    <h2 class="rsec-title">Bijlagen — foto's${fotoChunks.length > 1 ? ` (${i + 1}/${fotoChunks.length})` : ""}</h2>
    ${wPhotoPage(chunk)}
  </section>`).join("");

  return { coverHtml, opmerkingenBlockHtml, tocBlockHtml, sectionsBlockHtml, fotoBlockHtml, adres };
}

// ---------- PDF-export: meerdere panden in één verslag (zie StepPanden/extraPanden) ----------
// Wordt enkel gebruikt zodra d.extraPanden minstens één pand bevat (zie buildPrintHtml hieronder)
// — elk gewoon dossier zonder extra panden blijft het bestaande, volledig ongewijzigde
// buildReportData-pad volgen. Deze functie hergebruikt buildPandSections() voor élk pand
// afzonderlijk (dus exact dezelfde, allang bestaande sectie-opbouw per pand — inclusief foto's,
// SWOT, waardering enz.) en voegt er vooraan één "Portefeuille — overzicht en totaalwaarde"-sectie
// aan toe met de samenvattende tabel + totaalsom die hiervoor expliciet gekozen werd. Er is precies
// één voorblad, één blok "voorafgaande opmerkingen" en één inhoudstafel voor het hele verslag —
// géén aparte kaftpagina per pand — zodat het resultaat leest als één samenhangend rapport i.p.v.
// een aantal aan elkaar geplakte, op zichzelf staande documenten.
export function buildMultiPandReportData(d, calc, huisstijl) {
  const hs = huisstijl || HUISSTIJLEN.houpels;

  // pand 0 = het hoofdpand, d.w.z. de bestaande vlakke velden op het dossier zelf (calc is hier al
  // berekend, zie useCalc(d) in DossierWizard) — elk pand uit extraPanden krijgt zijn eigen,
  // opnieuw berekende calc, via hetzelfde berekenWaardering() dat ook voor een gewoon dossier
  // gebruikt wordt (geen aparte/parallelle rekenlogica dus).
  const alleP = [
    { pd: d, pcalc: calc },
    ...d.extraPanden.map((pand) => {
      // De samenvoeging met het dossier vult velden aan die enkel dossierbreed bestaan (schatter,
      // opdrachtgever, datums, ...) — dat hoort zo. Maar een deel daarvan is juridisch aan één
      // welbepaald pand gebonden en mag dus NIET van het hoofdpand overgenomen worden: in een
      // nalatenschap met twee panden kreeg pand 2 op die manier de erfdienstbaarheden, de
      // verwervingsakte en de basisakte van pand 1 in zijn verslag, zonder dat dat ergens zichtbaar
      // was. Voor deze velden heeft een pand geen eigen invoerveld (zie maakLeegPand), dus blijven
      // ze hier bewust leeg: het verslag toont dan "—" in plaats van een gegeven dat feitelijk over
      // een ander pand gaat. De eigenaars blijven wél dossierbreed — die worden één keer per
      // dossier ingevuld (zie de sectie Opdracht) en horen bij de opdracht, niet bij één pand.
      // Geen van deze velden telt mee in berekenWaardering, dus aan de bedragen verandert niets.
      const pd = {
        ...d, ...pand, extraPanden: [], parkeerplaatsenGarages: [],
        aankoopAkteType: "", aankoopAkteDatum: "", basisAkteDatum: "",
        erfdienstbaarheden: "", zakelijkeRechten: "",
      };
      return { pd, pcalc: berekenWaardering(pd) };
    }),
  ];
  // lotModus: elk pand heeft een lot (bv. een blok appartementen: GLV A, GLV B, 1ste A, …). Dan
  // staat het lot vóór het adres in hoofdstuktitels, inhoudstafel en bijlagen — de loten van één
  // gebouw delen meestal hetzelfde adres. Anders (bv. woning + garage) blijft enkel het adres staan,
  // zoals voorheen.
  const lotModus = alleP.every(({ pd }) => pd.pandNaam);
  const opgebouwd = alleP.map(({ pd, pcalc }) => ({ pd, pcalc, ...buildPandSections(pd, pcalc, huisstijl, { dossierbreedApart: true }) }));
  const pandenData = opgebouwd.map((p, i) => ({ ...p, naam: lotModus ? `${p.pd.pandNaam} — ${p.adres}` : pandTitelZonderLot(opgebouwd, i) }));

  // De dossierbrede parkeerplaatsen/garages zitten bij meerdere panden in GEEN enkel pand (ook niet
  // in het hoofdpand, zie berekenWaardering) — ze tellen enkel mee in het totaal hieronder, als
  // aparte regel in de prijstabel en als vast bedrag in de totale prijsvork.
  const parkeerTotaal = berekenParkeerplaatsenTotaal(d.parkeerplaatsenGarages);
  // prijstabel per lot + totaal (zie domein/prijstabel.js) — dezelfde tabel als op het tabblad Waardering
  const prijstabel = bouwPrijstabel(pandenData.map((p) => ({ pd: p.pd, calc: p.pcalc })), { parkeerTotaal });
  const totaalVenaleWaarde = prijstabel.totaal;
  const totaleVork = prijstabel.totaleVork;
  const heeftParkeer = (d.parkeerplaatsenGarages || []).length > 0;
  const portefeuilleHtml =
    wH(lotModus ? "Prijstabel" : "Panden in dit dossier") +
    wPrijstabel(prijstabel) +
    (heeftParkeer ? wH("Parkeerplaatsen & garages") + wSimpleTable(
      ["Type", "Aantal", "Waarde/stuk", "Subtotaal"],
      d.parkeerplaatsenGarages.map((p) => [
        p.type, p.aantal || "—", p.waardePerStuk ? eur(num(p.waardePerStuk)) : "—", eur(num(p.aantal) * num(p.waardePerStuk)),
      ])
    ) : "") +
    // totaal van alle panden als conclusiekader, met de totale prijsvork (som van de vorken per pand,
    // zie berekenTotaalPrijsvork) — dezelfde vorm als de venale waarde per pand
    wWaardeConclusie({
      label: `Totale venale waarde (${lotModus ? `${pandenData.length} loten` : "alle panden"}${heeftParkeer ? " + parkeerplaatsen/garages" : ""})`,
      waarde: totaalVenaleWaarde,
      prijsvork: totaleVork.beschikbaar ? totaleVork : null,
      prijsvorkLabel: "Totale prijsvork",
    });

  // samengevoegde sectielijst: eerst het overzicht, dan per pand zijn inhoudelijke secties (Aard en
  // ligging t.e.m. Waardering — "Opdracht & partijen" hoort er hier NIET meer bij, zie
  // opdrachtPartijenHtml hieronder, die daarvoor eenmalig voor het hele dossier wordt opgebouwd).
  // Eedformule en Bijlagen horen om dezelfde reden ook NIET meer per pand in deze lijst thuis — zie
  // eedformuleHtml/bijlagenHtml hieronder, die daarvoor elk één keer voor het hele verslag worden
  // opgebouwd. Elke overblijvende sectietitel krijgt hier wél het ADRES van dat pand als voorvoegsel
  // (i.p.v. het abstracte "Pand N —"): die titel verschijnt ook als paginakop bovenaan de sectie zelf
  // (zie sectionsBlockHtml verderop), en moet dus op zichzelf duidelijk maken bij welk pand ze hoort
  // — het adres is daarvoor herkenbaarder dan een volgnummer, ook als je niet via de inhoudstafel
  // maar gewoon bladerend bij die pagina uitkomt. `tocLabel` (zonder dat voorvoegsel) en `pandIndex`
  // dienen enkel om in de inhoudstafel hieronder een eigen tussentitel per pand te tonen i.p.v. het
  // voorvoegsel op elke regel te herhalen.
  const pandContentSecties = pandenData.map((p) =>
    p.sections.filter((s) => s.title !== "Eedformule" && s.title !== "Bijlagen")
  );

  // Eén eedformule voor het hele verslag i.p.v. één identieke kopie per pand: eedplaats, datum,
  // schatternaam en handtekening zijn dossierbrede velden (zie constants.js) en dus sowieso voor
  // elk pand exact hetzelfde — pandenData[0] (het hoofdpand) volstaat om ze op te halen.
  const eedformuleHtml = (pandenData[0].sections.find((s) => s.title === "Eedformule") || {}).html || "";

  // Alle geraadpleegde stukken van elk pand samen, in één sectie achteraan i.p.v. tussen de secties
  // van elk pand door — dat las voorheen als een aaneenschakeling van los van elkaar staande
  // deelverslagen. Documenten blijven, net als foto's, wél per pand ingevuld (zie StepDocumenten/
  // maakLeegPand), dus krijgt elk pand hier zijn eigen kopje; een pand zonder documenten krijgt geen
  // leeg tabelletje.
  const bijlagenHtml = pandenData.map((p, i) => {
    const fotoAantal = p.pd.fotos.filter((f) => f.base64).length;
    const documenten = p.pd.documenten || [];
    // een pand zonder foto's en zonder stukken krijgt geen kopje met "0 foto's"
    if (!fotoAantal && !documenten.length) return "";
    return wH(p.naam) +
      (fotoAantal ? `<p style="font-size:12px;margin:0 0 6px 0;">${fotoAantal} foto${fotoAantal === 1 ? "" : "'s"}</p>` : "") +
      (documenten.length > 0
        // zelfde kolom als bij één pand: de omschrijving zegt de lezer meer dan een bestandsnaam
        ? wSimpleTable(["Document", "Soort"], documenten.map((doc) => [String(doc.omschrijving || "").trim() || doc.naam || "—", documentSoort(doc)]))
        : "");
  }).join("");

  // Eén gedeelde "Opdracht & partijen"-sectie voor het hele dossier i.p.v. één identieke kopie per
  // pand: schatter-identificatie, opdracht, nalatenschap, verkoper en eigenaars/zakelijke rechten
  // zijn dossierbrede velden (geen ervan bestaat per pand in maakLeegPand(), zie constants.js) en
  // dus sowieso voor elk pand exact hetzelfde — vandaar hier opgebouwd uit `d` (het dossier zelf,
  // identiek aan pandenData[0].pd) i.p.v. herhaald per pand. Enkel de Huurder-gegevens verschillen
  // wél écht per pand; die staan nu bij "Markt & stedenbouwkundige gegevens" van elk pand zelf (zie
  // dossierbreedApart in buildPandSections hierboven).
  const opdrachtPartijenHtml =
    wH("Identificatie schatter-expert") +
    wTable([["Naam", d.schatterNaam], ["Titel", d.schatterTitel], ["BIV-nummer", d.schatterBivNummer], ["Vlabel-identificatienummer", d.schatterVlabelNummer], ["Telefoon", d.schatterTelefoon]]) +
    wH("Opdracht") +
    wTable([
      ["Opdrachtgever", d.opdrachtgeverNaam], ["Adres opdrachtgever", d.opdrachtgeverAdres],
      ["Rijksregister-/ondernemingsnummer", d.opdrachtgeverIdNummer],
      ["Wettelijke vertegenwoordiger", d.opdrachtgeverVertegenwoordiger],
      ["Reden van waardering", d.reden], ["Opdrachtgever aanwezig", d.opdrachtgeverAanwezig],
      ["Datum plaatsbezoek", nlDate(d.datumBezoek)], ["Datum verslag", nlDate(d.datumVerslag)],
      [d.reden === "Nalatenschap" ? "Referentiedatum (overlijden)" : "Referentiedatum schatting", nlDate(d.referentiedatum)],
    ]) +
    (d.reden === "Nalatenschap" ? wH("Nalatenschap — overleden persoon") + wTable([
      ["Naam overleden persoon", d.overledenNaam],
      ["Rijksregisternummer overleden persoon", d.overledenRijksregisternummer],
      ["Dossiernummer Vlabel", d.vlabelDossiernummer],
      ["Datum overlijden", nlDate(d.referentiedatum)],
    ]) : "") +
    (() => { const t = wTable([["Naam", d.verkoperNaam], ["Adres", d.verkoperAdres], ["Telefoon", d.verkoperTelefoon], ["E-mail", d.verkoperEmail]]); return t ? wH("Contactgegevens verkoper") + t : ""; })() +
    echtscheidingHtml(d, wH) +
    (d.eigenaars.filter((e) => e.naam).length === 0 ? "" :
      wH("Eigendomstoestand — zakelijke rechten") +
      wTable(d.eigenaars.filter((e) => e.naam).map((e) => [e.naam, `${e.recht}${e.aandeel ? " — " + e.aandeel : ""}`])));

  const sections = [
    { title: "Opdracht & partijen", html: opdrachtPartijenHtml },
    { title: lotModus ? "Prijstabel en totale waarde" : "Portefeuille — overzicht en totaalwaarde", html: portefeuilleHtml },
    // paginakop per sectie toont het ADRES van het pand i.p.v. "Pand N —" (zie tocRows hierboven
    // voor dezelfde reden) — tocLabel blijft wel gewoon de sectienaam zonder voorvoegsel.
    ...pandContentSecties.flatMap((secties, i) =>
      secties.map((s) => ({ title: `${pandenData[i].naam} — ${s.title}`, tocLabel: s.title, pandIndex: i, html: s.html }))
    ),
    { title: "Eedformule", html: eedformuleHtml },
    ...(bijlagenHtml ? [{ title: "Bijlagen — geraadpleegde stukken", html: bijlagenHtml }] : []),
  ];

  // foto's blijven helemaal achteraan (na de bijlagenlijst hierboven), maar nu gestructureerd per
  // pand i.p.v. gewoon alle foto's van alle panden samen per 6 in te delen: elk pand start op zijn
  // eigen foto-pagina('s), nooit vermengd met een ander pand in dezelfde tabel, met een paginakop die
  // het pand + adres vermeldt. Het onderschrift bij elke afzonderlijke foto hoeft dat pand dan niet
  // nog eens te herhalen (dat stond voorheen op ELKE foto), de paginakop maakt dat al duidelijk.
  const fotoBlokken = pandenData.flatMap((p, i) => {
    const fotos = p.pd.fotos.filter((f) => f.base64);
    const chunks = chunkArray(fotos, 6);
    return chunks.map((chunk, j) => ({
      titel: `Foto's — ${p.naam}${chunks.length > 1 ? ` (${j + 1}/${chunks.length})` : ""}`,
      chunk,
    }));
  });

  // zelfde telling (voorblad telt mee als pagina 1) als in buildReportData hierboven — zie de
  // toelichting daar en in api/generate-pdf.js.
  const totalPagesEstimate = 3 + sections.length + fotoBlokken.length;
  const opmerkingen = voorafgaandeOpmerkingen(d, totalPagesEstimate, { meerderePanden: true });

  const overigeAantal = pandenData.length - 1;
  const titelAdres = `${pandenData[0].adres} (+ ${overigeAantal} ${overigeAantal === 1 ? "ander pand" : "andere panden"})`;

  // voorblad: zie wVoorblad in rapport/html.js — als titel het eerste pand, met het aantal
  // andere panden als ondertitel
  const eerste = pandenData[0].pd;
  const coverHtml = wVoorblad({
    hs, d, soort: lotModus ? "Taxatieverslag" : "Taxatieverslag — meerdere panden",
    // bij loten (bv. een blok appartementen) het gebouw als titel, zonder het busnummer van het eerste lot
    titel: eerste.straat ? `${eerste.straat} ${eerste.nummer}${eerste.bus && !lotModus ? "/" + eerste.bus : ""}` : eerste.capakey ? `Perceel ${eerste.capakey}` : "Adres niet ingevuld",
    // hebben alle panden een lot (bv. een blok appartementen), dan het aantal loten
    subtitel: [`${eerste.postcode || ""} ${eerste.gemeente || ""}`.trim(),
      lotModus ? `${pandenData.length} loten` : `+ ${overigeAantal} ${overigeAantal === 1 ? "ander pand" : "andere panden"}`,
    ].filter(Boolean).join(" — "),
    fotoSrc: d.voorpaginaFoto?.base64 || "",
    fotoUitsnede: d.voorpaginaUitsnede,
  });

  const tocMark = (i) => `<span class="tocmark">[[TOCMARK:${i}]]</span>`;

  // inhoudstafel-rijen: doorlopende nummering (1, 2, 3, ...) op alle secties, exact zoals de
  // paginakoppen in het verslag zelf (zie sectionsBlockHtml) — enkel de WEERGAVE hier verschilt: vóór
  // de eerste sectie van elk pand komt een eigen, vetgedrukte tussentitel-rij met het ADRES van dat
  // pand (i.p.v. het abstracte "Pand N —"-voorvoegsel op elke afzonderlijke regel te herhalen) — het
  // adres identificeert een pand duidelijker dan een volgnummer, zeker in een lijvig verslag. Zo'n
  // tussentitel-rij krijgt bewust geen eigen paginanummer (de eerstvolgende rij toont dat al) — het
  // is een zuiver visuele groepering, geen aparte, apart aan te klikken/op te zoeken sectie.
  const tocRows = [
    { label: "Voorafgaande opmerkingen", page: 0 },
    { label: "Inhoud", page: 1 },
  ];
  let vorigTocPandIndex = null;
  sections.forEach((s, i) => {
    if (s.pandIndex !== undefined && s.pandIndex !== vorigTocPandIndex) {
      tocRows.push({ header: pandenData[s.pandIndex].naam });
    }
    vorigTocPandIndex = s.pandIndex !== undefined ? s.pandIndex : null;
    tocRows.push({ label: `${i + 1}. ${s.tocLabel || s.title}`, page: 2 + i });
  });
  fotoBlokken.forEach((f, i) => {
    tocRows.push({ label: f.titel, page: 2 + sections.length + i });
  });

  const opmerkingenBlockHtml = `<section class="opm-block">
    ${tocMark(0)}
    <h2 style="font-size:12px;letter-spacing:0.5px;margin-bottom:10px;">VOORAFGAANDE OPMERKINGEN</h2>
    <ul style="font-size:9px;line-height:1.4;margin:0;padding-left:14px;">
      ${opmerkingen.map((o) => `<li style="margin-bottom:4px;">${metPaginaMerker(wEsc(o), totalPagesEstimate)}</li>`).join("")}
    </ul>
  </section>`;

  const tocBlockHtml = `<section class="toc-block">
    ${tocMark(1)}
    <h2 style="font-size:14px;letter-spacing:0.5px;margin-bottom:14px;">INHOUD</h2>
    <table style="width:100%;border-collapse:collapse;">
      ${tocRows.map((r) => (r.header
        ? `<tr><td colspan="2" style="padding:12px 0 4px 0;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:${hs.kleur};">${wEsc(r.header)}</td></tr>`
        : `<tr><td style="padding:5px 0;font-size:12px;border-bottom:1px dotted #DDD8CA;">${wEsc(r.label)}</td><td style="padding:5px 0;font-size:12px;text-align:right;white-space:nowrap;border-bottom:1px dotted #DDD8CA;">TOCPAGE_${r.page}</td></tr>`
      )).join("")}
    </table>
  </section>`;

  const sectionsBlockHtml = sections.map((s, i) => `<section class="rsec">
    ${tocMark(2 + i)}
    <h2 class="rsec-title">${i + 1}. ${wEsc(s.title)}</h2>
    ${s.html}
  </section>`).join("");

  const fotoBlockHtml = fotoBlokken.map((f, i) => `<section class="foto-block">
    ${tocMark(2 + sections.length + i)}
    <h2 class="rsec-title">${wEsc(f.titel)}</h2>
    ${wPhotoPage(f.chunk)}
  </section>`).join("");

  return { coverHtml, opmerkingenBlockHtml, tocBlockHtml, sectionsBlockHtml, fotoBlockHtml, adres: titelAdres };
}

// ---------- PDF-export: doorlopende opmaak, échte automatische paginering ----------
// Geen vaste "1 pagina per sectie" meer: secties vloeien natuurlijk door (break-inside: avoid
// voorkomt enkel een lelijke afbreking mid-sectie), en de fysieke marges + paginanummers worden
// op de server door Puppeteer zelf toegepast op de uiteindelijke, écht gerenderde pagina's — zie
// /api/generate-pdf. Dat garandeert correcte marges en nummering ongeacht hoeveel er precies op
// elke pagina past, in plaats van dat hier vooraf te moeten raden.
// opties.lettertypeCss: @font-face-regels met het ingesloten lettertype (zie rapport/lettertypes.js)
// — leeg = geen ingesloten letter, dan geldt de terugval in RAPPORT_LETTER (Open Sans op de server)
// Titel van een pand in een verslag met meerdere panden (zonder lotnummers). Meestal volstaat het
// adres. Delen twee panden hetzelfde adres (bv. een woning met een apart perceel bouwgrond op
// hetzelfde huisnummer), dan kreeg elk hoofdstuk voordien exact dezelfde titel en was niet te zien
// welk deel over welk pand ging. Dan komt de soort pand achter het adres ("(woning)",
// "(bouwgrond)"), en is ook dat gelijk, daarbij de naam van het pand of "pand 2".
export function pandTitelZonderLot(panden, i) {
  const { adres, pd } = panden[i];
  const zelfdeAdres = panden.filter((p) => p.adres === adres);
  if (zelfdeAdres.length < 2) return adres;
  const soort = (x) => String(x.pd.pandType || x.pd.vastgoedType || "").trim().replace(/^./, (c) => c.toLowerCase());
  const eigen = soort(panden[i]) || `pand ${i + 1}`;
  if (zelfdeAdres.filter((p) => soort(p) === soort(panden[i])).length < 2) return `${adres} (${eigen})`;
  const naam = String(pd.pandNaam || "").trim();
  return `${adres} (${eigen}, ${naam && naam !== adres ? naam : `pand ${i + 1}`})`;
}

// Het voorbeeld in de app heeft geen pagina's: de plaatshouders voor de paginanummers in de
// inhoudstafel (TOCPAGE_i) en de onzichtbare merkers ([[TOCMARK:i]]) die de PDF-server gebruikt om
// die nummers op te meten (api/generate-pdf.js), horen er niet in. Voordien stond er in het
// voorbeeld letterlijk "TOCPAGE_3" in de inhoudstafel.
export function zonderPaginaMerkers(html) {
  return String(html || "").replace(/TOCPAGE_\d+/g, "").replace(/\[\[TOCMARK:\d+\]\]/g, "");
}

export function buildPrintHtml(d, calc, huisstijl, opties = {}) {
  // een dossier zonder extra panden (verreweg de meeste — en elk dossier van vóór deze
  // functionaliteit) doorloopt exact het bestaande, ongewijzigde pad; enkel zodra er via de
  // Panden-lijst effectief extra panden zijn toegevoegd, wordt het gecombineerde portefeuille-pad
  // gebruikt (zie buildMultiPandReportData hierboven).
  const { coverHtml, opmerkingenBlockHtml, tocBlockHtml, sectionsBlockHtml, fotoBlockHtml, adres } =
    (d.extraPanden && d.extraPanden.length > 0)
      ? buildMultiPandReportData(d, calc, huisstijl)
      : buildReportData(d, calc, huisstijl);

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Taxatieverslag ${wEsc(adres)}</title>
<style>
  /* BELANGRIJK — geen "margin" in deze @page-regel zetten (ook niet margin:0): getest en
     bevestigd dat een expliciete @page-marge (zelfs @page{margin:0}) in deze Chromium-versie
     stilzwijgend Puppeteer's eigen page.pdf({margin}) (zie /api/generate-pdf) buiten werking
     zet — de fysieke afdrukmarge viel daardoor helemaal weg (links/rechts/boven zo goed als 0),
     wat de "afdrukmarges links/rechts zijn helemaal niet goed"-klacht verklaarde. Zonder een
     margin-eigenschap op @page (enkel het papierformaat) past Chromium Puppeteer's eigen
     marge-optie wél correct toe — dát is nu de enige plek die de marge bepaalt. Open je dit
     bestand zelf rechtstreeks in je browser (terugvaloptie zonder server), dan gebruikt de
     browser bij het afdrukken zijn eigen standaardmarges. */
  @page { size: A4; }
  ${opties.lettertypeCss || ""}
  * { box-sizing: border-box; }
  body { margin: 0; font-family: ${RAPPORT_LETTER}; color: ${RAPPORT_INKT}; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  table { border-collapse: collapse; }
  /* De merker staat absoluut gepositioneerd bovenaan zijn blok en neemt dus GEEN ruimte in.
     Vroeger stond hij als gewone tekst vóór de titel: hij vormde dan een eigen regel (de hoogte
     van een tekstregel van het blok, ook met line-height:0 op de merker zelf). In de meetronde
     (pass 1) stond die regel er wél, in de definitieve PDF (pass 2) niet meer — een sectie die net
     een volle pagina besloeg liep in de meting over op een tweede pagina en in de PDF niet.
     Gevolg: de inhoudstafel stond vanaf die sectie één pagina te ver en "dit verslag telt N
     bladzijden" klopte niet meer met de voettekst. Uit de flow = beide passes identiek. */
  .opm-block, .toc-block, .rsec, .foto-block { position: relative; }
  .tocmark { position: absolute; top: 0; left: 0; font-size: 1px; line-height: 1px; color: #ffffff; white-space: nowrap; }
  /* voorblad: drie blokken — kantoornaam en foto + adres + kerngegevens bovenaan, de
     schatter-expert onderaan de pagina (margin-top: auto) — zie wVoorblad in rapport/html.js */
  .cover-page { min-height: 255mm; display: flex; flex-direction: column; justify-content: flex-start; gap: 12mm; text-align: left; break-after: page; }
  .cover-page > div:last-child { margin-top: auto; }
  .opm-block, .toc-block { break-after: page; }
  /* elke sectie en elke foto-pagina begint bewust op een eigen, verse pagina (break-before) i.p.v.
     tegen elkaar aan te schuiven wanneer ze toevallig samen op een bladzijde passen — dat gaf een
     rommelig, "niet ordelijk" ogend resultaat. break-inside:avoid blijft daarnaast bestaan voor
     het (zeldzame) geval dat een sectie net iets te lang is en toch over twee pagina's zou vallen. */
  .rsec, .foto-block { break-inside: avoid; break-before: page; margin: 0 0 22px 0; }
  .rsec-title { font-family: ${RAPPORT_LETTER}; font-size: 19px; font-weight: 700; letter-spacing: -0.2px; color: ${RAPPORT_INKT}; margin: 0 0 12px 0; }
  @media screen {
    body { background: #E5E5E5; padding: 20px 0; }
    .sheet { max-width: 210mm; margin: 0 auto 20px auto; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,0.15); padding: 20mm 16mm; }
  }
  /* Watermerk zolang het dossier op "concept" staat. Een element met position:fixed herhaalt
     Chromium bij het afdrukken op ELKE pagina — precies wat hier nodig is, zodat een ontwerp
     nooit als afgewerkt verslag kan circuleren. Zodra de status op "afgewerkt" staat, wordt dit
     blok niet meegegeven en is de PDF volledig schoon. */
  .ontwerp-merk {
    position: fixed; top: 44%; left: 0; right: 0; text-align: center;
    font-family: ${RAPPORT_LETTER}; font-size: 90px; letter-spacing: 14px; font-weight: bold;
    color: rgba(150, 35, 28, 0.13); transform: rotate(-24deg); pointer-events: none; z-index: 999;
  }
</style>
</head>
<body>
${d.status !== "afgewerkt" ? `<div class="ontwerp-merk">ONTWERP</div>` : ""}
<div class="sheet">
  <div class="cover-page">${coverHtml}</div>
  ${opmerkingenBlockHtml}
  ${tocBlockHtml}
  ${sectionsBlockHtml}
  ${fotoBlockHtml}
</div>
<script>window.onload = function () { setTimeout(function () { window.print(); }, 250); };</script>
</body>
</html>`;
}
