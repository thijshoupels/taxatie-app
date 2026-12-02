// ----------------------------------------------------------------------------
// domein/kavex.js — informatie uit de KAVEX-basistabellen (Kamer van Vastgoedexperten)
// ----------------------------------------------------------------------------
// Bron: KAVEX, "Basistabellen" — referentietabel vloerplaatprijzen per 01/07/2022 aan
// ABEX-indextabel basis 954, met typering, praktische regel voor de sleet en leeftijd van materialen.
// Enkel INFORMATIEF in de app: niets hieruit stuurt de berekening. Het tabblad Waardering toont het
// als hulp bij de keuze van de klasse, de ouderdom, de motivering van de vetusteit en de aanhorigheden.
export const KAVEX_BRON = "KAVEX-basistabellen (vloerplaatprijzen per 01/07/2022, Abex-index 954)";
export const KAVEX_ABEX = 954;

// Typering per klasse (p. 5-6). Sleutel = KLASSEN.key in constants.js; "villa" en "appartement"
// hebben geen eigen klasse in de app en staan enkel in het overzicht.
export const KAVEX_TYPERING = [
  {
    keys: ["bescheiden"], titel: "Bescheiden woning",
    omschrijving: ["veelal halfopen of gesloten bebouwing", "opgetrokken in baksteen",
      "voorgevel: geen andere extra materialen gebruikt in zichtbare, gecementeerde of geschilderde bakstenen",
      "dakbekleding in pannen, kunstleien of roofing op plat dak", "tussenvloer in hout of beton",
      "houten ramen met enkel glas en standaard schrijnwerk"],
    voorzien: "Niet voorzien van: een badkamer, een uitgeruste keuken, centrale verwarming.",
  },
  {
    keys: ["gewoon"], titel: "Gewoon huis / basis",
    omschrijving: ["opgetrokken in baksteen of gelijkwaardig",
      "voorgevel in zichtbare, gecementeerde of geschilderde bakstenen met natuursteen (balkon …) en sierelementen",
      "dakbedekking in pannen, kunstleien of roofing op plat dak", "tussenvloer in hout of beton",
      "houten ramen met enkel of dubbel glas", "eenvoudige afwerking",
      "in oude gebouwen: valse plafonds met omlijstingen, deuren met panelen, eenvoudige sierschouwen"],
    voorzien: "Voorzien van een eenvoudige maar functionele badkamer, uitgeruste keuken en centrale verwarming.",
  },
  {
    keys: ["verzorgd"], titel: "Comfortwoning (burgerwoning) — verzorgd en comfortabel",
    omschrijving: ["opgetrokken in baksteen", "voorgevel met beperkte fantasietjes (witsteenaccenten, siermetselwerken)",
      "dakbedekking in pannen of kunstlei", "tussenvloer in beton", "buitenschrijnwerk in hardhout, pvc"],
    voorzien: "Voorzien van een afwerking met comfortaccenten (geïnstalleerde keuken en badkamer, fineerdeuren, paneeldeuren), centrale verwarming op aardgas, open haard of inbouwcassette, aangelegd terras.",
  },
  {
    keys: ["luxueus"], titel: "Luxueus (herenhuis)",
    omschrijving: ["gebouw tussen twee gemene muren, halfopen of open, opgetrokken in baksteen; vaak meesterwoning genoemd",
      "voorgevel in baksteen en/of natuursteen, vaak met sierelementen", "dakbedekking in pannen, kunstlei of natuurlei",
      "tussenvloer in hout of beton", "luxeafwerking: parket in eik of exotische houtsoort, wollen vast tapijt, marmer of duurzame natuursteen",
      "muurbekleding in tegels of mozaïek; plafonds met omlijstingen",
      "kwaliteitsvol schrijnwerk: hardhout, aluminium, luiken of rolluiken"],
    voorzien: "Voorzien van één of meer badkamers, een (luxueuze) uitgeruste keuken, centrale verwarming en een aangelegde tuin met terras. Omvangrijke herenhuizen (meer dan 1.500 m³) en extreme luxeafwerking moeten in detail getaxeerd worden.",
  },
  {
    keys: [], titel: "Luxueuze villa (vrijstaand)",
    omschrijving: ["geïsoleerd gebouw met vier gevels, of drie gevels bij een dubbele villa",
      "waarde hangt af van de kwaliteit van de ruwbouw en de materialen van de afwerking",
      "dak in natuurlei, stro, platte Engelse of Bourgondische pannen; dure binnenafwerking (parket in eik of exotisch hout, wandbekleding, wollen vast tapijt, gespannen stof, meer dan één badkamer voor twee slaapkamers)"],
    voorzien: "Omvangrijke en luxueuze villa's (meer dan 1.500 m³) moeten in detail getaxeerd worden.",
  },
  {
    keys: ["gewoon_app", "verzorgd_app", "luxueus_app"], titel: "Appartementsgebouw",
    omschrijving: ["gebouw tussen twee gemene muren of apart gelegen, met meerdere wooneenheden",
      "de waarde hangt af van de kwaliteit van de ruwbouw en de materialen van de afwerking"],
    voorzien: "Omvangrijke of bijzonder luxueuze buildings moeten in detail getaxeerd worden.",
  },
];

export const KAVEX_E40 = "Alle nieuwbouwwoningen en -appartementen met een E-peil onder E40 vallen onder \"luxueus\", daar de energienormen inherent zijn aan een hogere comfortstandaard.";

export function typeringVoorKlasse(klasseKey) {
  return KAVEX_TYPERING.find((t) => t.keys.includes(klasseKey)) || null;
}

// Praktische regel voor de sleet (p. 7) — bij renovatie
export const KAVEX_RENOVATIE = "Bij volledige en vakkundige renovatie wordt de ouderdom bepaald in functie van deze renovatie. Is er half gerenoveerd, dan neemt u de gemiddelde leeftijd of past u een forfaitisatie toe.";
export const KAVEX_DRIEFACTOREN = "Meestal wordt de driefactorenmethodiek toegepast (ouderdom, gebruik, frequentie van het onderhoud), daar de kwaliteit van het onderhoud vaak ondergeschikt is aan de frequentie van het onderhoud.";

// Leeftijd van materialen bij goed en regelmatig onderhoud (p. 8)
export const KAVEX_LEVENSDUUR = [
  ["Metselwerken, arduin", "200 à 250 jaar"],
  ["Daktimmerwerk", "rood noords dennenhout 100 jaar · eik e.d. 250 jaar · populier 50 jaar"],
  ["IJzeren dakgebinte", "100 à 150 jaar"],
  ["Dakbedekkingen", "pannen 100 jaar · asbestcement leien en betonpannen 30 à 50 jaar · zink 25 à 30 jaar · roofing 15 à 20 jaar · rubber (EPDM) 25 à 30 jaar"],
  ["Binnenschrijnwerk", "RND of meranti 100 jaar · beuk, es, notelaar, perelaar 250 jaar · eik 300 jaar"],
  ["Buitenschrijnwerk", "RND 100 jaar · rood meranti 100 jaar · eik, afzelia 125 jaar · pvc 75 jaar · aluminium (nieuwe generatie) 100 jaar"],
  ["Cementbezetting", "gewapend beton 25 à 30 jaar"],
  ["Vloeren", "ceramiek in de massa gekleurd 75 à 100 jaar · ceramiek geglazuurd (loopklasse 3) 15 jaar · cement, beton, polierbeton 50 jaar · granito 40 jaar · parket massief 80 à 100 jaar · parket halfmassief 30 à 40 jaar · laminaat 15 à 20 jaar · vinyl, linoleum, kurk 15 jaar · tapijt 10 jaar"],
  ["Muur- en plafondbepleistering", "60 à 80 jaar"],
  ["Glaswerken", "80 à 100 jaar"],
  ["Schilderwerken", "10 à 20 jaar"],
  ["Behang", "5 à 10 jaar"],
  ["Elektriciteit", "20 à 30 jaar"],
  ["Sanitair", "20 à 30 jaar"],
  ["IJzerwaren (sloten, krukken)", "40 à 50 jaar"],
];
export const KAVEX_LEVENSDUUR_OPGELET = "Elk van deze materialen is tijdsgebonden in plaatsingstechnieken, tendensgevoeligheid, onderhoudsmethoden, normeringen, aanpasbaarheid en vervangbaarheid, duurzaamheid, ecologische voetafdruk en beschikbaarheid.";

// Richtprijzen per m² bruto vloeroppervlakte aan Abex 954 (p. 1) — voor aanhorigheden
export const KAVEX_DIVERSEN = [
  ["Bijgebouw / garage — traditioneel, zadeldak pannen", 682],
  ["Bijgebouw / garage — traditioneel, plat dak", 565],
  ["Bijgebouw / garage — betonconstructie, golfplatendak", 390],
  ["Bijgebouw / garage — houtconstructie, golfplatendak", 327],
  ["Veranda (excl. technieken) — dubbele beglazing, verwarmd", 453],
  ["Veranda (excl. technieken) — enkele beglazing, polycarbonaat", 356],
  ["Kelder (bij voorkeur per m³: € 309/m³ aan Abex 954)", 733],
  ["Zolder (vaste trap, nuttige hoogte 1,80 m, geïsoleerd)", 678],
  ["Handelsruimte / kantoor — casco (of meer)", 1326],
];

// omrekenen naar de Abex-index van het dossier
export const naarIndex = (prijs954, index) => {
  const i = Number(String(index ?? "").replace(",", "."));
  return i > 0 ? Math.round((prijs954 * i) / KAVEX_ABEX) : prijs954;
};
