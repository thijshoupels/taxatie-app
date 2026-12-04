import React, { useState, useRef, useEffect, useContext, Suspense, lazy } from "react";
import {
  Trees, Hammer,
  AlertTriangle,
} from "lucide-react";
import {
  INK, INK_SOFT, PAPER, PAPER_RAISED, LINE, ACCENT, DANGER,
  HUYZEN_BLAUW, HUYZEN_LOGO_B64, HUISSTIJLEN, HuisstijlContext,
  OPTS,
  emptyRoomState, initialData, maakLeegPand, NOG_TE_KIEZEN, nieuwDossierBasis,
} from "./constants.js";
import { supabase, haalSessieToken } from "./data/supabase.js";
import {
  uitloggen, haalHuidigeGebruiker, haalProfiel, updateProfiel,
} from "./data/auth.js";
import { haalKantoorHuisstijl } from "./data/kantoren.js";
import { SessieVerlopenFout } from "./data/sessieHerstel.js";
import { deelDossier, stopDelen, werkDeelinfoBij } from "./data/delen.js";
import {
  bewaardeAccounts, onthoudAccount, onthoudHuidigAccount, vergeetAccount, wisselNaarAccount, voegAccountToe,
} from "./data/accounts.js";
import { haalWachtendeDossiers } from "./data/lokaleOpslag.js";
import { haalVoorkeuren, bewaarVoorkeuren } from "./data/voorkeuren.js";
import { pasStandaardenToe, schoonStandaarden } from "./domein/standaarden.js";
import { EPC_LABELS_RESIDENTIEEL, EPC_LABELS_NR } from "./domein/epc.js";
import {
  nieuweDossierId, loadIndex, loadDossier, saveDossier, deleteDossier, logDossierEvent,
  synchroniseerWachtendeDossiers,
} from "./data/dossiers.js";
import { isNetwerkFout, isOnline } from "./lib/online.js";
import { bewaarSessieCache, haalSessieCache } from "./data/sessieCache.js";
import { LoginScreen } from "./schermen/LoginScreen.jsx";
import { Dashboard } from "./schermen/Dashboard.jsx";
import { WachtwoordHerstellenScreen } from "./schermen/WachtwoordHerstellenScreen.jsx";
// De wizard (alle tabbladen, de rekenmodule, het verslag) en de instellingsschermen worden pas
// geladen wanneer ze nodig zijn: aanmelden en het dossieroverzicht starten zo met een veel kleiner
// bestand. De wizard wordt wel meteen op de achtergrond voorgeladen zodra het overzicht klaar staat
// (zie useEffect hieronder), zodat een dossier openen even snel blijft als voorheen.
const laadWizard = () => import("./schermen/DossierWizard.jsx");
const DossierWizard = lazy(() => laadWizard().then((m) => ({ default: m.DossierWizard })));
const AccountScherm = lazy(() => import("./schermen/AccountScherm.jsx").then((m) => ({ default: m.AccountScherm })));
const KantoorInstellingen = lazy(() => import("./schermen/KantoorInstellingen.jsx").then((m) => ({ default: m.KantoorInstellingen })));
import { controlesAllePanden } from "./domein/controles.js";
import { normaliseerVastgoedtype, isZonderGebouw, isResidentieelType } from "./domein/vastgoedtypes.js";

// GOOGLE_MAPS_API_KEY, buildStaticMapUrl, fetchCadgisPerceel, fixBboxAspect, buildCadgisMapUrl,
// bboxNaarPixelPunten, cadgisMarkeringSvg, CadgisKaart en buildCadgisKaartHtml verhuisden naar
// src/kaarten.jsx (opsplitsing stap 6).

// ---------- foutgrens (React error boundary) ----------
// Vangt een onverwachte render-fout ergens in de boom op (bv. een ouder dossier waarin een later
// toegevoegd veld nog ontbreekt) en toont een vriendelijke melding + herstelknop in plaats van een
// wit scherm zonder enige uitleg midden in het werk van een makelaar (zie audit, punt H6). Wordt in
// main.jsx rond <AppRoot/> gelegd.
export class FoutGrens extends React.Component {
  constructor(props) {
    super(props);
    this.state = { fout: null };
  }
  static getDerivedStateFromError(fout) {
    return { fout };
  }
  componentDidCatch(fout, info) {
    console.error("Onverwachte fout, opgevangen door FoutGrens:", fout, info?.componentStack);
  }
  render() {
    if (!this.state.fout) return this.props.children;
    return (
      <div style={{
        minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
        background: PAPER, color: INK, fontFamily: "var(--font-sans)", padding: 24,
      }}>
        <div style={{
          maxWidth: 460, background: PAPER_RAISED, border: `1px solid ${LINE}`, borderRadius: 10,
          padding: 32, textAlign: "center",
        }}>
          <AlertTriangle size={32} style={{ color: DANGER, marginBottom: 12 }} />
          <h1 style={{ fontSize: 18, fontWeight: 600, marginBottom: 8 }}>Er is iets misgelopen</h1>
          <p style={{ fontSize: 14, color: INK_SOFT, marginBottom: 20, lineHeight: 1.5 }}>
            Deze schermweergave liep vast op een onverwachte fout. Uw gegevens zijn niet verloren —
            een tussentijdse opslag gebeurt automatisch tijdens het werken. Ga terug naar het
            overzicht en probeer het opnieuw; blijft dit gebeuren, geef dan gerust door wat u net
            deed toen dit verscheen.
          </p>
          <button type="button" onClick={() => { this.setState({ fout: null }); window.location.href = "/"; }}
            style={{
              background: ACCENT, color: "#fff", border: "none", borderRadius: 6,
              padding: "10px 20px", fontSize: 14, fontWeight: 600, cursor: "pointer",
            }}>
            Terug naar overzicht
          </button>
        </div>
      </div>
    );
  }
}




// nieuweDossierId, loadIndex, loadDossier, saveDossier, deleteDossier en logDossierEvent (en
// hun interne helpers: media-/versie-caches, bouwIndexMeta, verwijderDossierBestanden)
// verhuisden naar src/data/dossiers.js (opsplitsing stap 4).

// buildPropertySummary, genereerAutomatischeSwot, callClaudeWithSearch, extractJson,
// duidAiDocFout, uploadDocumentNaarStorage, uploadFotoVoorPdf en callClaudeWithDocs (en hun
// interne helpers fetchClaudeJson/haalDocumentUrl/uploadDocVoorAnalyse) verhuisden naar
// src/data/ai.js (opsplitsing stap 5).
// berekenParkeerplaatsenTotaal, berekenWaardering en useCalc verhuisden naar src/domein/waardering.js (opsplitsing stap 2).

// Field, inputStyle, TextInput, Select, QuickChips, MultiCheck, Checkbox, Section, ChipToggle,
// Slider en Row (de generieke, herbruikbare invoer-/weergavecomponenten) verhuisden naar
// src/ui/velden.jsx (opsplitsing stap 7).

// pandLabel, PandenBalk, StepPanden en DossierWizard verhuisden naar
// src/schermen/DossierWizard.jsx (opsplitsing stap 12 — de laatste stap van deze opsplitsing).

// VOORWAARDEN, PRIVACYVERKLARING, InfoModal, VoorwaardenModal en PrivacyverklaringModal
// verhuisden naar src/schermen/InfoModal.jsx; LoginScreen verhuisde naar
// src/schermen/LoginScreen.jsx (opsplitsing stap 11).

// Dashboard verhuisde naar src/schermen/Dashboard.jsx (opsplitsing stap 11).

// AccountScherm verhuisde naar src/schermen/AccountScherm.jsx (opsplitsing stap 11).

// ---------- app root: authenticatie + navigatie ----------
export default function AppRoot() {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(null);
  const [index, setIndex] = useState([]);
  // dossiers die verwijderd worden of werden — meteen uit het overzicht (zie handleDelete)
  const [verwijderd, setVerwijderd] = useState(() => new Set());
  const [view, setView] = useState("login"); // login | dashboard | wizard
  const [activeDossier, setActiveDossier] = useState(null);
  // id van het dossier dat in deze sessie net via "Nieuw dossier" gemaakt werd: dat opent met het
  // startscherm (schermen/StartScherm.jsx). Een bestaand dossier opent zoals altijd.
  const [nieuwDossierId, setNieuwDossierId] = useState(null);
  // de huisstijl (naam/kleur/logo) van het dossier dat momenteel open staat — bepaald door het
  // KANTOOR van de EIGENAAR van dat dossier, niet van de ingelogde gebruiker (sinds Fase 2 via
  // kantoor_id, zie data/kantoren.js). Voor een gewone makelaar is dat toch altijd hetzelfde (die
  // opent enkel eigen dossiers), maar een beheerder die een dossier van een collega opent, ziet zo
  // de huisstijl van dat kantoor i.p.v. de eigen — zie handleOpen/handleNew hieronder.
  const [activeHuisstijl, setActiveHuisstijl] = useState(null);
  // wordt true zodra de gebruiker op de "wachtwoord vergeten"-link in zijn mailbox klikt — Supabase
  // meldt die gebruiker dan zelf al (tijdelijk) aan en stuurt het "PASSWORD_RECOVERY"-event, zie de
  // listener hieronder. Zolang dit true is, tonen we enkel het "nieuw wachtwoord instellen"-scherm.
  const [herstelModus, setHerstelModus] = useState(false);
  // accounts die op dit toestel aangemeld zijn, om snel te wisselen (zie data/accounts.js)
  const [accounts, setAccounts] = useState(() => bewaardeAccounts());
  // wie er nu aangemeld is volgens het scherm, en of we zelf net van account wisselen — zie de
  // listener hieronder
  const sessieIdRef = useRef(null);
  const wisselRef = useRef(false);
  useEffect(() => { sessieIdRef.current = session ? session.id : null; }, [session?.id]);
  // de wizard voorladen zodra het dossieroverzicht klaar staat (zie laadWizard bovenaan)
  useEffect(() => {
    if (!session || view !== "dashboard") return undefined;
    const laad = () => { laadWizard().catch(() => {}); };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(laad, { timeout: 3000 });
      return () => window.cancelIdleCallback && window.cancelIdleCallback(id);
    }
    const t = setTimeout(laad, 1500);
    return () => clearTimeout(t);
  }, [session?.id, view]);

  useEffect(() => {
    const { data: listener } = supabase.auth.onAuthStateChange((event, sessie) => {
      if (event === "PASSWORD_RECOVERY") setHerstelModus(true);
      if (sessie && sessie.user && ["SIGNED_IN", "TOKEN_REFRESHED", "INITIAL_SESSION", "USER_UPDATED"].includes(event)) {
        // Supabase vervangt het refresh token bij elke vernieuwing: het bewaarde token van dit
        // account moet mee, anders kan je er later niet meer naartoe terugwisselen
        onthoudAccount(sessie);
        setAccounts(bewaardeAccounts());
        // In een ANDER tabblad werd van account gewisseld: dit tabblad toont nog het vorige account
        // maar zou nu met het nieuwe opslaan. Herladen toont meteen het juiste account.
        if (!wisselRef.current && sessieIdRef.current && sessie.user.id !== sessieIdRef.current) window.location.reload();
      }
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  // naam en kantoor bij het bewaarde account zetten (voor de keuzelijst bij het wisselen)
  useEffect(() => {
    if (!session || session.terugval) return;
    onthoudHuidigAccount({ naam: session.naam, kantoorNaam: session.huisstijl && session.huisstijl.naam })
      .then(() => setAccounts(bewaardeAccounts())).catch(() => {});
  }, [session?.id, session?.terugval, session?.naam, session?.huisstijl?.naam]);

  // bouwt het sessie-object dat de rest van de app gebruikt (session.id, session.naam, ...)
  // op basis van de Supabase auth-gebruiker + diens weergavenaam uit de profielen-tabel.
  // "huisstijl" (sinds Fase 2 van de SaaS-uitbreiding) is de huisstijl van het EIGEN kantoor van
  // deze gebruiker (naam/kleur/logo, opgehaald via kantoorId — zie data/kantoren.js) en vervangt
  // de vroegere e-maildomein-gebaseerde kiesHuisstijl().
  const bouwSessie = async (user) => {
    try {
      const profiel = await haalProfiel(user.id, user.email);
      const { naam, isAdmin, telefoon, titel, bivNummer, vlabelNummer, kantoorId, isPlatformBeheerder } = profiel;
      // persoonlijke standaarden + bewaarde handtekening (data/voorkeuren.js) — faalt nooit: zonder
      // tabel of bij een fout gewoon leeg, zoals voorheen
      const [huisstijl, voorkeuren] = await Promise.all([haalKantoorHuisstijl(kantoorId), haalVoorkeuren(user.id)]);
      const sessie = { id: user.id, naam, email: user.email, isAdmin, telefoon, titel, bivNummer, vlabelNummer, kantoorId, isPlatformBeheerder, huisstijl, voorkeuren };
      if (profiel.terugval || huisstijl.terugval) {
        // Profiel of huisstijl kon niet opgehaald worden (een fout, geen echte gegevens): dan NIET
        // als "laatst gekende, correcte" sessie bewaren — anders bleef een Huyzen-gebruiker ook bij
        // een volgende start de Houpels-huisstijl zien. Liever de laatst gekende correcte sessie van
        // dit toestel, en anders deze voorlopige; het dashboard probeert ze kort daarna opnieuw op
        // te bouwen (zie het effect "stille dubbelcheck" hieronder).
        const cache = haalSessieCache(user.id);
        if (cache && !cache.terugval) return { ...cache, terugval: true };
        return { ...sessie, terugval: true };
      }
      // laatst gekende, correcte sessiegegevens bewaren — de terugval hieronder bij een volgende
      // koude start zonder internet (zie data/sessieCache.js)
      bewaarSessieCache(user.id, sessie);
      return sessie;
    } catch (e) {
      // een verlopen aanmelding (ook na vernieuwen van het token) gooien we bewust door: de
      // gebruiker meldt dan opnieuw aan, i.p.v. verder te werken met een verkeerde huisstijl
      if (e instanceof SessieVerlopenFout || !isNetwerkFout(e)) throw e;
      // geen verbinding: haalProfiel/haalKantoorHuisstijl gooien in dat geval bewust een fout door
      // (i.p.v. stil een lege/verkeerde standaardwaarde) — val hier terug op de laatst gekende,
      // ooit succesvol opgehaalde combinatie van profiel + huisstijl, zodat een koude start zonder
      // internet ("volledig geen signaal") toch het dashboard toont i.p.v. de gebruiker
      // onterecht uit te loggen.
      const cache = haalSessieCache(user.id);
      if (cache) return cache;
      throw e; // geen cache beschikbaar (bv. de allereerste keer ooit op dit toestel)
    }
  };

  // houdt de nieuwste index bij in een ref, zodat de "online"-listener hieronder (die maar één
  // keer, bij het aanmelden, geregistreerd wordt) altijd met de actuele lijst werkt i.p.v. de
  // verouderde momentopname van bij de registratie — anders zou een dossier dat ondertussen
  // (terwijl nog offline) bijkwam, bij de synchronisatie weer uit de index kunnen verdwijnen.
  const indexRef = useRef(index);
  useEffect(() => { indexRef.current = index; }, [index]);

  useEffect(() => {
    let actief = true;
    (async () => {
      try {
        const user = await haalHuidigeGebruiker();
        if (!actief) return;
        if (user) {
          const [s, idx] = await Promise.all([bouwSessie(user), loadIndex()]);
          if (!actief) return;
          setSession(s);
          setIndex(idx);
          setView("dashboard");
          // opportunistisch meteen proberen synchroniseren: als er nog dossiers van een vorige
          // offline-periode wachten én er nu wél verbinding is, hoeft de makelaar daar niet apart
          // voor te wachten tot de volgende "online"-gebeurtenis (bv. als de app al online opstart
          // terwijl er nog wachtende dossiers van eerder liggen).
          if (isOnline()) {
            synchroniseerWachtendeDossiers(idx, (nieuw) => { if (actief) setIndex(nieuw); }).catch(() => {});
          }
        }
      } catch (e) {
        // geen actieve sessie, of Supabase (nog) niet bereikbaar — gewoon het aanmeldscherm tonen
      } finally {
        if (actief) setLoading(false);
      }
    })();
    return () => { actief = false; };
  }, []);

  // zodra de browser weer online komt: alle lokaal wachtende dossiers proberen synchroniseren, en
  // daarna de index verversen zodat ook wijzigingen van eventuele collega's weer zichtbaar worden.
  // Dit is het scenario uit de oorspronkelijke vraag: een makelaar werkt zonder internet verder
  // (nieuw dossier aanmaken, foto's toevoegen, AI-knoppen blijven uitgesteld) en zodra hij/zij later
  // weer bereik heeft, verschijnt/synchroniseert alles vanzelf, zonder dat de makelaar dit zelf
  // hoeft te starten.
  useEffect(() => {
    if (!session) return;
    const opOnline = () => {
      synchroniseerWachtendeDossiers(indexRef.current, setIndex).then((resultaat) => {
        if (resultaat.mislukt?.length) {
          console.error("Synchronisatie: niet alle wachtende dossiers konden weggeschreven worden:", resultaat.mislukt);
        }
        loadIndex().then(setIndex);
      }).catch((e) => console.error("Synchronisatie mislukt:", e.message));
    };
    window.addEventListener("online", opOnline);
    return () => window.removeEventListener("online", opOnline);
  }, [session?.id]);

  const handleLogin = async (user) => {
    const [s, idx] = await Promise.all([bouwSessie(user), loadIndex()]);
    setSession(s);
    setIndex(idx);
    setView("dashboard");
    // zelfde opportunistische synchronisatie als bij het opstarten hierboven — bv. wanneer iemand
    // zich pas nu aanmeldt op een toestel waarop eerder al offline gewerkt werd.
    if (isOnline()) {
      synchroniseerWachtendeDossiers(idx, setIndex).catch(() => {});
    }
  };
  const handleRegister = async (user) => { await handleLogin(user); };
  const handleRefresh = async () => { setIndex(await loadIndex()); };
  // stille dubbelcheck kort na het aanmelden: lost een zeldzaam, kortstondig probleem op waarbij
  // een beheerder net na het inloggen niet meteen alle dossiers van alle makelaars te zien krijgt
  // (enkel de eigen) — een paginaherlaad haalt de volledige lijst wél altijd correct op, dus we
  // doen hier automatisch hetzelfde: de lijst gewoon nog eens ophalen, zonder dat de gebruiker
  // daarvoor zelf iets moet doen. Enkel bij het aanmelden zelf (session?.id als dependency), niet
  // bij elke wijziging van de lijst nadien.
  // Ook de sessie zelf (profiel + huisstijl) opnieuw opbouwen als die bij het aanmelden maar
  // voorlopig was (session.terugval, zie bouwSessie) — zo herstelt een tijdelijke fout zich vanzelf
  // i.p.v. tot de volgende aanmelding de verkeerde huisstijl te tonen.
  useEffect(() => {
    if (!session) return;
    const t = setTimeout(() => {
      loadIndex().then(setIndex);
      if (session.terugval) {
        haalHuidigeGebruiker()
          .then((user) => (user && user.id === session.id ? bouwSessie(user) : null))
          .then((s) => { if (s && !s.terugval) setSession(s); })
          .catch(() => {});
      }
    }, 2000);
    return () => clearTimeout(t);
  }, [session?.id, session?.terugval]);
  const handleLogout = async () => {
    const id = session && session.id;
    await uitloggen();
    // afgemeld = ook niet meer bewaard om naartoe te wisselen (andere accounts blijven wel staan)
    if (id) vergeetAccount(id);
    setAccounts(bewaardeAccounts());
    setSession(null); setActiveDossier(null); setActiveHuisstijl(null); setIndex([]); setView("login");
  };

  // ---- snel wisselen tussen accounts op dit toestel (zie data/accounts.js) ----
  // Nog niet verzonden dossiers op dit toestel horen bij het huidige account: eerst verzenden,
  // anders zou de synchronisatie ze met het andere account proberen weg te schrijven.
  const controleerVoorWissel = async () => {
    const wachtend = await haalWachtendeDossiers().catch(() => []);
    if (wachtend.length) {
      throw new Error(`Er ${wachtend.length === 1 ? "staat nog 1 dossier" : `staan nog ${wachtend.length} dossiers`} op dit toestel dat nog niet naar de server verstuurd is. Wacht tot er verbinding is en wissel dan.`);
    }
  };
  const naWissel = async (user) => {
    sessieIdRef.current = user.id;
    setActiveDossier(null); setActiveHuisstijl(null);
    await handleLogin(user);
  };
  const handleWisselAccount = async (id) => {
    await controleerVoorWissel();
    wisselRef.current = true;
    try {
      if (session) await onthoudHuidigAccount({ naam: session.naam, kantoorNaam: session.huisstijl && session.huisstijl.naam });
      await naWissel(await wisselNaarAccount(id));
    } finally {
      wisselRef.current = false;
      setAccounts(bewaardeAccounts());
    }
  };
  const handleAccountToevoegen = async (email, wachtwoord) => {
    await controleerVoorWissel();
    wisselRef.current = true;
    try {
      if (session) await onthoudHuidigAccount({ naam: session.naam, kantoorNaam: session.huisstijl && session.huisstijl.naam });
      await naWissel(await voegAccountToe(email, wachtwoord, session && session.id));
    } finally {
      wisselRef.current = false;
      setAccounts(bewaardeAccounts());
    }
  };
  // aanmeldscherm: verder met een account dat nog op dit toestel bewaard staat
  const handleDoorgaanAls = async (id) => {
    wisselRef.current = true;
    try {
      await naWissel(await wisselNaarAccount(id));
    } finally {
      wisselRef.current = false;
      setAccounts(bewaardeAccounts());
    }
  };
  const handleVergeetAccount = (id) => { vergeetAccount(id); setAccounts(bewaardeAccounts()); };

  // persoonlijke standaarden en/of bewaarde handtekening opslaan (Mijn account, tabblad Opdracht)
  const handleBewaarVoorkeuren = async (wijziging) => {
    const rij = await bewaarVoorkeuren(session.id, wijziging);
    setSession((s) => ({
      ...s,
      voorkeuren: {
        ...(s.voorkeuren || {}), beschikbaar: true,
        ...("standaarden" in rij ? { standaarden: schoonStandaarden(rij.standaarden) } : {}),
        ...("handtekening" in rij ? { handtekening: rij.handtekening } : {}),
      },
    }));
  };

  const handleNew = () => {
    const now = new Date().toISOString();
    // een nieuw dossier is altijd van de ingelogde gebruiker zelf, dus diens eigen huisstijl
    // (van het eigen kantoor — opgehaald in bouwSessie hierboven, zie data/kantoren.js)
    setActiveHuisstijl(session.huisstijl || HUISSTIJLEN.houpels);
    // persoonlijke standaarden (Mijn account > Mijn standaarden, zie domein/standaarden.js) eerst,
    // daarna de vaste gegevens van dit dossier en van de schatter-expert
    const nieuwDossier = {
      // nieuwDossierBasis: initialData zonder stilzwijgende feiten (oriëntatie, watertoets, ...) en
      // met de vetusteit "nog niet bepaald" — zie constants.js
      ...pasStandaardenToe(nieuwDossierBasis(), session.voorkeuren && session.voorkeuren.standaarden),
      id: nieuweDossierId(), ownerId: session.id, status: "concept", aangemaaktOp: now, laatstBewerkt: now,
      // "Naam schatter-expert" (bij Opdracht & partijen) automatisch invullen met de naam van de
      // ingelogde gebruiker zelf i.p.v. steeds de vaste standaardwaarde uit initialData — zo krijgt
      // elke makelaar bij een nieuw dossier meteen zijn/haar eigen naam, niet die van een ander —
      // en de rest van "Identificatie schatter-expert" komt automatisch mee vanuit "Mijn account"
      schatterNaam: session.naam || initialData.schatterNaam,
      schatterTitel: session.titel || initialData.schatterTitel,
      schatterBivNummer: session.bivNummer || "",
      schatterVlabelNummer: session.vlabelNummer || "",
      schatterTelefoon: session.telefoon || "",
    };
    setActiveDossier(nieuwDossier);
    setNieuwDossierId(nieuwDossier.id);
    setView("wizard");
    // meteen (niet afgewacht, om de overgang naar de wizard niet te vertragen) een eerste keer
    // opslaan — dus vóór de gewone gedebouncede autosave. Nodig omdat de tijdelijke-bijlage-
    // uploads (AI-documentanalyse, foto's voor de PDF) via de storage-toegangsregels controleren
    // of er al een dossiers-rij met dit id bestaat die van deze gebruiker is; zonder deze meteen-
    // opslag zou dat, in het onwaarschijnlijke maar mogelijke geval dat iemand binnen de eerste
    // seconde na "Nieuw dossier" al een document uploadt, geweigerd worden.
    saveDossier(nieuwDossier, index, setIndex).catch(() => {});
    logDossierEvent(nieuwDossier.id, session.id, "aangemaakt");
  };
  const handleOpen = async (id) => {
    setNieuwDossierId(null);
    const dossier = await loadDossier(id);
    // samenvoegen met initialData: zo krijgen velden die na het opslaan van dit dossier zijn
    // toegevoegd (zoals extraRuimtes) altijd een geldige standaardwaarde in plaats van undefined
    if (dossier) {
      // eigen dossier: geen extra opzoeking nodig, dat is toch de eigen huisstijl. Enkel voor een
      // dossier van iemand anders (een beheerder die inspringt) zoeken we het KANTOOR van de
      // ÉCHTE eigenaar op, zodat de huisstijl van dát kantoor getoond wordt i.p.v. de huisstijl
      // van de ingelogde beheerder — sinds Fase 2 via kantoor_id i.p.v. het e-maildomein.
      let eigenaarHuisstijl = session.huisstijl;
      const isBeheerder = session.isAdmin || session.isPlatformBeheerder;
      if (dossier.ownerId && dossier.ownerId !== session.id && !isBeheerder) {
        // een gewone makelaar die een dossier van een collega opent, kreeg het gedeeld (zie
        // data/delen.js) — dat kan enkel binnen hetzelfde kantoor, dus de eigen huisstijl is ook die
        // van de eigenaar (het profiel van de collega mag deze makelaar trouwens niet lezen)
        logDossierEvent(id, session.id, "geopend_door_collega");
      } else if (dossier.ownerId && dossier.ownerId !== session.id) {
        const { data: profiel } = await supabase.from("profielen").select("kantoor_id").eq("id", dossier.ownerId).single();
        eigenaarHuisstijl = await haalKantoorHuisstijl(profiel?.kantoor_id);
        // een beheerder die in het dossier van een collega inspringt, wordt gelogd — zie audit, punt H4
        logDossierEvent(id, session.id, "geopend_door_beheerder");
      }
      setActiveHuisstijl(eigenaarHuisstijl || HUISSTIJLEN.houpels);
      // normaliseerVastgoedtype: oudere dossiers ("KMO-vastgoed", "Bedrijfsvastgoed" + subtype)
      // krijgen de huidige typenaam, zodat de keuzelijst en de tabbladen kloppen — zie
      // domein/vastgoedtypes.js (de berekening herkent de oude namen sowieso ook)
      setActiveDossier(normaliseerVastgoedtype({
        ...initialData,
        ...dossier,
        // Elk EXTRA pand krijgt dezelfde behandeling als het hoofdpand hierboven. Zonder dit bleef
        // een pand dat opgeslagen werd vóór een bepaald veld bestond die sleutel missen, met twee
        // gevolgen: (1) de wizard liep vast zodra je zo'n pand opende — berekenWaardering leest
        // meteen d.ruimtes.map(...) — en (2) het tabblad Waardering en de PDF rekenden met
        // verschillende waarden voor hetzelfde pand, omdat het ene pad een ontbrekend veld aanvult
        // met de standaardwaarde en het andere met de waarde van het HOOFDpand.
        extraPanden: (dossier.extraPanden || []).map((pand) => normaliseerVastgoedtype({ ...maakLeegPand("", { neutraal: false }), ...pand })),
      }));
      setView("wizard");
    }
  };
  // Het dossier verdwijnt meteen uit het overzicht; het eigenlijke verwijderen (bijlagen, dan de
  // rij) loopt op de achtergrond. Mislukt het, dan komt het terug met een melding. Een geslaagd
  // verwijderd dossier blijft ook verborgen als een gelijktijdige vernieuwing van de lijst het nog
  // even meebrengt.
  const handleDelete = async (id) => {
    setVerwijderd((s) => new Set(s).add(id));
    const res = await deleteDossier(id, index, setIndex);
    if (res && res.ok === false) {
      setVerwijderd((s) => { const n = new Set(s); n.delete(id); return n; });
      alert(`Verwijderen mislukt: ${res.error || "onbekende fout"}. Het dossier staat nog steeds in de lijst.`);
    } else {
      logDossierEvent(id, session.id, "verwijderd");
    }
  };
  // een dossier delen met een collega (gedeeld = true) of het delen stoppen (false) — vanuit het
  // deelvenster in het dossieroverzicht, zie schermen/DelenVenster.jsx
  const handleDelen = async (dossierId, gebruikerId, gedeeld) => {
    const res = gedeeld ? await deelDossier(dossierId, gebruikerId, session.id) : await stopDelen(dossierId, gebruikerId);
    if (res.ok) {
      setIndex((idx) => werkDeelinfoBij(idx, dossierId, gebruikerId, gedeeld));
      logDossierEvent(dossierId, session.id, gedeeld ? "gedeeld" : "delen_gestopt", { met: gebruikerId });
    }
    return res;
  };
  // "nieuw" geldt enkel voor de eerste opening na handleNew: wie terugkeert naar het overzicht en
  // het dossier later opnieuw opent, krijgt nooit nog het startscherm (zie startTonen in StartScherm.jsx)
  const handleBackToDashboard = () => { setView("dashboard"); setActiveDossier(null); setNieuwDossierId(null); };
  const handleSave = (dossier) => saveDossier(dossier, index, setIndex);
  const handleOpenAccount = () => setView("account");
  // slaat "Mijn account" op in profielen én werkt meteen de lopende sessie bij, zodat een
  // volgend nieuw dossier (handleNew) zonder opnieuw in te loggen al de nieuwe gegevens gebruikt
  const handleSaveAccount = async (gegevens) => {
    await updateProfiel(session.id, gegevens);
    setSession((s) => ({ ...s, ...gegevens }));
  };
  const handleOpenKantoorInstellingen = () => setView("kantoorinstellingen");
  // KantoorInstellingen.jsx slaat zelf op (updateKantoor) en geeft hier enkel de nieuwe huisstijl
  // door — zelfde patroon als handleSaveAccount hierboven: de lopende sessie wordt meteen
  // bijgewerkt, zodat het dashboard en een volgend nieuw dossier niet pas na opnieuw aanmelden de
  // nieuwe huisstijl tonen.
  const handleSaveKantoorInstellingen = (nieuweHuisstijl) => {
    setSession((s) => ({ ...s, huisstijl: nieuweHuisstijl }));
  };
  // nadat het nieuwe wachtwoord is ingesteld: de sessie die de herstellink al aanmaakte is nu een
  // volwaardige sessie, dus meteen doorstromen naar het dashboard zoals na een gewone aanmelding.
  const handleHerstelKlaar = async () => {
    const user = await haalHuidigeGebruiker();
    setHerstelModus(false);
    if (user) await handleLogin(user);
  };

  const laadScherm = <div className="w-full flex items-center justify-center" style={{ minHeight: "100vh", background: PAPER, color: INK_SOFT, fontFamily: "var(--font-sans)" }}>Laden...</div>;
  if (herstelModus) {
    return <WachtwoordHerstellenScreen onDone={handleHerstelKlaar} />;
  }
  if (loading) {
    return laadScherm;
  }
  if (view === "login" || !session) {
    return <LoginScreen onLogin={handleLogin} onRegister={handleRegister}
      bewaardeAccounts={accounts} onDoorgaanAls={handleDoorgaanAls} onVergeetAccount={handleVergeetAccount} />;
  }
  // huisstijl (naam/kleur/logo) van het EIGEN kantoor van de ingelogde gebruiker — opgehaald in
  // bouwSessie hierboven (sinds Fase 2 via kantoor_id, zie data/kantoren.js), met de bestaande
  // Houpels-huisstijl als terugval zolang die nog niet geladen is. Voor het dashboard (overzicht
  // van álle dossiers bij een beheerder) is er geen "eigenaar" van de hele pagina — dat blijft dus
  // de huisstijl van de ingelogde gebruiker zelf.
  const huisstijl = session?.huisstijl || HUISSTIJLEN.houpels;
  if (view === "wizard" && activeDossier) {
    // huisstijl van het GEOPENDE dossier (bepaald in handleOpen/handleNew op basis van de
    // eigenaar) — valt terug op de eigen huisstijl zolang die nog niet gezet is
    return <Suspense fallback={laadScherm}><DossierWizard initialDossier={activeDossier} nieuw={activeDossier.id === nieuwDossierId} onStartAfgerond={() => setNieuwDossierId(null)} onBack={handleBackToDashboard} onSave={handleSave} huisstijl={activeHuisstijl || huisstijl} user={session} onBewaarVoorkeuren={handleBewaarVoorkeuren} /></Suspense>;
  }
  if (view === "account") {
    return <Suspense fallback={laadScherm}><AccountScherm user={session} onSave={handleSaveAccount} onBack={handleBackToDashboard} onBewaarVoorkeuren={handleBewaarVoorkeuren} /></Suspense>;
  }
  if (view === "kantoorinstellingen") {
    return <Suspense fallback={laadScherm}><KantoorInstellingen user={session} onBack={handleBackToDashboard} onSaved={handleSaveKantoorInstellingen} /></Suspense>;
  }
  return <Dashboard user={session} index={verwijderd.size ? index.filter((x) => !verwijderd.has(x.id)) : index} onOpen={handleOpen} onNew={handleNew} onDelete={handleDelete} onDelen={handleDelen} onLogout={handleLogout} onOpenAccount={handleOpenAccount} onOpenKantoorInstellingen={handleOpenKantoorInstellingen} onRefresh={handleRefresh} huisstijl={huisstijl}
    accounts={accounts.filter((a) => a.id !== session.id)} onWisselAccount={handleWisselAccount} onAccountToevoegen={handleAccountToevoegen} onVergeetAccount={handleVergeetAccount} />;
}

// WachtwoordHerstellenScreen verhuisde naar src/schermen/WachtwoordHerstellenScreen.jsx
// (opsplitsing stap 11).

// tekencomponent voor de handtekening bij de eedformule — canvas met muis/touch-ondersteuning,
// slaat het resultaat als base64 PNG op via onChange (hetzelfde patroon als de andere velden:
// een rauwe stringwaarde, geen event, wat de bestaande set()-helper al correct afhandelt)
// SignaturePad verhuisde naar src/ui/SignaturePad.jsx (opsplitsing stap 10).


// StepOpdracht, StepLigging, StepType en StepConstructie verhuisden naar
// src/stappen/StepOpdracht.jsx, StepLigging.jsx, StepType.jsx en StepConstructie.jsx
// (opsplitsing stap 10).

// ChipToggle verhuisde naar src/ui/velden.jsx (opsplitsing stap 7).

// StepInstallaties, StepRuimteEigenschappen (incl. RoomChecklist), StepBedrijfskenmerken en
// StepMarkt verhuisden naar src/stappen/StepInstallaties.jsx, StepRuimteEigenschappen.jsx,
// StepBedrijfskenmerken.jsx en StepMarkt.jsx (opsplitsing stap 10).

// DOC_CROSS_REFERENCE, StepDocumenten, StepFotos en StepSwot verhuisden naar
// src/stappen/StepDocumenten.jsx, StepFotos.jsx en StepSwot.jsx (opsplitsing stap 10).

// StepAfmetingen, StepVergelijkingspunten en StepWaardering (incl. de lokale constante
// PARKEER_TYPES) verhuisden naar src/stappen/StepAfmetingen.jsx, StepVergelijkingspunten.jsx
// en StepWaardering.jsx (opsplitsing stap 10).

// Row verhuisde naar src/ui/velden.jsx (opsplitsing stap 7).

// NL_NUM/nlNumber en REDEN_ZINSNEDE verhuisden naar src/rapport/html.js (opsplitsing stap 8, zie
// voorafgaandeOpmerkingen aldaar).
// rapportVergelijkingspuntRijen, rapportWaarderingsBlokken en rapportVenaleWaardeZin ("GEDEELD RAPPORTMODEL") verhuisden naar src/domein/waardering.js (opsplitsing stap 2).

// ----------------------------------------------------------------------------
// AI-VOORSTELLEN — witte lijst + controle
// ----------------------------------------------------------------------------
// Voordien schreef het uitlezen van documenten ELKE sleutel die het model teruggaf rechtstreeks in
// het dossier: geen beperking tot bestaande velden, geen controle tegen de keuzelijsten, geen
// vergelijking met wat er al stond, en geen weg terug. Een gehallucineerde sleutel, of een waarde
// die niet in de bijhorende keuzelijst voorkomt, belandde zo stil in een verslag dat onder eed
// vertrekt. Hieronder staat wat AI mag invullen, en hoe elke waarde gecontroleerd wordt.
const AI_VELDEN = {
  capakey: { label: "CaPaKey", soort: "tekst", max: 40 },
  kadAfdeling: { label: "Kadastrale afdeling", soort: "tekst", max: 20 },
  kadSectie: { label: "Kadastrale sectie", soort: "tekst", max: 10 },
  kadPerceelnummer: { label: "Perceelnummer", soort: "tekst", max: 30 },
  straat: { label: "Straat", soort: "tekst", max: 80 },
  nummer: { label: "Huisnummer", soort: "tekst", max: 12 },
  postcode: { label: "Postcode", soort: "tekst", max: 10 },
  gemeente: { label: "Gemeente", soort: "tekst", max: 60 },
  gewestplan: { label: "Gewestplan", soort: "keuze", opties: () => OPTS.gewestplan },
  gewestplanAndere: { label: "Gewestplan — andere bestemming", soort: "tekst", max: 120 },
  erfgoed: { label: "Onroerend erfgoed", soort: "keuze", opties: () => OPTS.jaNee },
  voorkooprecht: { label: "Voorkooprecht", soort: "keuze", opties: () => OPTS.jaNee },
  bouwmisdrijven: { label: "Bouwmisdrijven", soort: "keuze", opties: () => OPTS.jaNee },
  watertoetsP: { label: "Watertoets perceelscore", soort: "keuze", opties: () => ["A", "B", "C", "D"] },
  watertoetsG: { label: "Watertoets gebouwscore", soort: "keuze", opties: () => ["A", "B", "C", "D"] },
  mobiscore: { label: "Mobiscore", soort: "getal", min: 0, max: 10 },
  bpaRupVerkaveling: { label: "BPA / RUP / verkaveling", soort: "tekst", max: 500 },
  // kadastrale legger / uittreksel uit het kadasterplan
  ki: { label: "Kadastraal inkomen (KI, niet-geïndexeerd)", soort: "geheel", min: 1, max: 1000000 },
  kadastraleOpp: { label: "Kadastrale oppervlakte (m²)", soort: "geheel", min: 1, max: 10000000 },
  bouwjaar: { label: "Bouwjaar", soort: "geheel", min: 1500, max: new Date().getFullYear() },
  // EPC-attest — residentieel (bij bedrijfsvastgoed: de bedrijfsEpc-velden, zie StepDocumenten)
  epcStatus: { label: "EPC", soort: "keuze", opties: () => OPTS.epcStatus },
  epcLabel: { label: "EPC-label", soort: "keuze", opties: () => EPC_LABELS_RESIDENTIEEL },
  epcWaarde: { label: "EPC-score (kWh/m² per jaar)", soort: "getal", min: 0, max: 3000 },
  epcCertificaatnummer: { label: "EPC-certificaatnummer", soort: "tekst", max: 40 },
  epcDatum: { label: "Datum EPC-attest", soort: "datum" },
  bedrijfsEpcLabel: { label: "EPC-label", soort: "keuze", opties: () => EPC_LABELS_NR },
  bedrijfsEpcWaarde: { label: "EPC-score (kWh/m² per jaar)", soort: "getal", min: 0, max: 3000 },
  bedrijfsEpcCertificaatnummer: { label: "EPC-certificaatnummer", soort: "tekst", max: 40 },
  bedrijfsEpcDatum: { label: "Datum EPC-attest", soort: "datum" },
};

// "1.250" of "1 250" (duizendtallen) → 1250; "1250,40" → 1250 (afgerond) — voor KI en oppervlakte
export function leesGeheelGetal(waarde) {
  let t = String(waarde).replace(/[\s\u00a0\u202f€]/g, "").replace(/m²|m2|eur(o)?/gi, "");
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, "");
  else t = t.replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n) : NaN;
}
// "2023-05-17" of "17/05/2023" of "17-05-2023" → "2023-05-17"; anders ""
export function leesDatum(waarde) {
  const t = String(waarde).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  let iso = m ? `${m[1]}-${m[2]}-${m[3]}` : "";
  if (!iso) { m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t); if (m) iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
  if (!iso) return "";
  const dt = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== iso) return "";
  const jaar = Number(iso.slice(0, 4));
  return jaar >= 2006 && jaar <= new Date().getFullYear() + 1 ? iso : ""; // EPC bestaat sinds 2008
}

// Zet het antwoord van het model om in een lijst voorstellen. Geeft nooit een veld terug dat niet
// in AI_VELDEN staat, en nooit een waarde die de controle niet doorstaat.
export function bouwAiVoorstellen(parsed, huidig) {
  const voorstellen = [];
  const geweigerd = [];
  Object.entries(parsed || {}).forEach(([veld, ruweWaarde]) => {
    const regel = AI_VELDEN[veld];
    if (!regel) { geweigerd.push({ veld, reden: "wordt niet automatisch ingevuld" }); return; }
    if (ruweWaarde === "" || ruweWaarde === null || ruweWaarde === undefined) return;
    let waarde = String(ruweWaarde).trim();
    if (!waarde) return;

    if (regel.soort === "keuze") {
      const opties = regel.opties();
      const treffer = opties.find((o) => o.toLowerCase() === waarde.toLowerCase());
      if (!treffer) { geweigerd.push({ veld, reden: `"${waarde}" staat niet in de keuzelijst` }); return; }
      waarde = treffer; // exacte schrijfwijze uit de lijst, anders klopt het keuzeveld niet meer
    } else if (regel.soort === "getal") {
      const n = parseFloat(waarde.replace(",", "."));
      if (isNaN(n) || n < regel.min || n > regel.max) {
        geweigerd.push({ veld, reden: `"${waarde}" is geen geldig getal tussen ${regel.min} en ${regel.max}` });
        return;
      }
      waarde = String(n);
    } else if (regel.soort === "geheel") {
      const n = leesGeheelGetal(waarde);
      if (isNaN(n) || n < regel.min || n > regel.max) {
        geweigerd.push({ veld, reden: `"${waarde}" is geen geldig getal tussen ${regel.min} en ${regel.max}` });
        return;
      }
      waarde = String(n);
    } else if (regel.soort === "datum") {
      const iso = leesDatum(waarde);
      if (!iso) { geweigerd.push({ veld, reden: `"${waarde}" is geen geldige datum` }); return; }
      waarde = iso;
    } else if (waarde.length > regel.max) {
      geweigerd.push({ veld, reden: "waarde is onwaarschijnlijk lang" });
      return;
    }

    const oud = String(huidig?.[veld] ?? "");
    if (oud === waarde) return; // niets te beslissen
    voorstellen.push({ veld, label: regel.label, oud, nieuw: waarde });
  });
  return { voorstellen, geweigerd };
}

// Controle vóór het afleveren van een verslag. Voordien kon een verslag zonder referentiedatum,
// zonder Vlabel-nummer en zonder handtekening gegenereerd worden zonder één waarschuwing — en
// omdat een leeg veld in de PDF gewoon WEGGELATEN wordt (zie wRow), ziet zo'n verslag er volkomen
// normaal uit: de ontbrekende regels zijn onzichtbaar, ook voor de ontvanger. Vandaar twee
// niveaus: "blokkerend" verhindert de export, "aandachtspunt" laat ze toe maar wordt getoond.
export function valideerDossier(d, calc) {
  const leeg = (v) => !String(v ?? "").trim();
  const blokkerend = [];
  const aandachtspunten = [];
  const isNalatenschap = d.reden === "Nalatenschap";

  // een grond heeft vaak geen adres: dan volstaan de gemeente en de CaPaKey (zie domein/locatie.js)
  const ligging = (!leeg(d.straat) && !leeg(d.gemeente)) || (!leeg(d.gemeente) && !leeg(d.capakey));
  if (!ligging) blokkerend.push("Adres van het pand (straat en gemeente — of, voor een grond zonder adres, gemeente en CaPaKey) — tabblad Type, staat & kadaster");
  if (leeg(d.datumVerslag)) blokkerend.push("Datum van het verslag — tabblad Opdracht & partijen");
  if (leeg(d.referentiedatum)) {
    blokkerend.push(isNalatenschap
      ? "Datum overlijden (referentiedatum) — bepaalt de waarde bij een nalatenschap"
      : "Referentiedatum van de schatting — tabblad Opdracht & partijen");
  }
  if (leeg(d.reden)) blokkerend.push("Reden van waardering — tabblad Opdracht & partijen");
  if (leeg(d.schatterNaam)) blokkerend.push("Naam van de schatter-expert — tabblad Opdracht & partijen");
  if (leeg(d.handtekening)) blokkerend.push("Handtekening bij de eedformule — tabblad Opdracht & partijen");
  if (isNalatenschap && leeg(d.schatterVlabelNummer)) {
    blokkerend.push("Vlabel-identificatienummer van de schatter-expert — vereist bij een nalatenschap");
  }

  if (leeg(d.eedPlaats)) aandachtspunten.push('Plaats bij de eedformule ("Gedaan te …") is niet ingevuld');
  if (leeg(d.opdrachtgeverNaam)) aandachtspunten.push("Opdrachtgever is niet ingevuld");
  if (leeg(d.capakey)) aandachtspunten.push("CaPaKey (kadastrale identificatie) is niet ingevuld");
  if ((d.fotos || []).length === 0) aandachtspunten.push("Er zijn nog geen foto's toegevoegd");
  if (d.wijzeVanWaardering === "Vergelijkende methode" && (d.vergelijkingspunten || []).length === 0) {
    aandachtspunten.push("De vergelijkende methode is gekozen, maar er zijn geen vergelijkingspunten ingevoerd");
  }
  // nieuw dossier: keuzes die nog op "— kies —" staan, vallen anders stil uit het verslag
  const nogTeKiezen = (tab) => NOG_TE_KIEZEN.filter((v) => v.tab === tab && leeg(d[v.k])
    && !(v.metGebouw && isZonderGebouw(d)) && !(v.residentieelMetGebouw && (isZonderGebouw(d) || !isResidentieelType(d))));
  const tabNaam = { markt: "Markt, stedenbouw & juridisch", constructie: "Constructie & isolatie", installaties: "Verwarming & installaties" };
  for (const tab of ["markt", "constructie", "installaties"]) {
    const lijst = nogTeKiezen(tab);
    if (lijst.length) aandachtspunten.push(`Nog niet gekozen: ${lijst.map((v) => v.label).join(", ")} — tabblad ${tabNaam[tab]}`);
  }
  if (isNalatenschap) {
    if (leeg(d.overledenNaam)) aandachtspunten.push("Naam van de overleden persoon is niet ingevuld");
    if (leeg(d.vlabelDossiernummer)) aandachtspunten.push("Vlabel-dossiernummer is niet ingevuld");
  }
  // inhoudelijke tegenstrijdigheden (bouwtype ↔ gevels, twee oppervlaktes, bestemming, SWOT, ...) —
  // zie domein/controles.js; enkel met een berekening bij de hand
  // bij meerdere panden ook die van elk extra pand (met de naam van het pand ervoor), zie controlesAllePanden
  if (calc) aandachtspunten.push(...controlesAllePanden(d, calc));
  if (d.status !== "afgewerkt") aandachtspunten.push('Dit dossier staat nog op "concept" — het verslag krijgt een ONTWERP-watermerk');

  return { blokkerend, aandachtspunten };
}

// voorafgaandeOpmerkingen verhuisde naar src/rapport/html.js (opsplitsing stap 8).

// wRow, wTable, wH, wPara, wSimpleTable, wList, chunkArray en wPhotoPage (de Word-veilige
// HTML-bouwstenen) verhuisden naar src/rapport/html.js (opsplitsing stap 8).

// buildPandSections, buildReportData, buildMultiPandReportData en buildPrintHtml verhuisden naar
// src/rapport/bouwers.js (opsplitsing stap 8).


// ---------- rapport: page chrome ----------
// Page, ReportH, ReportGrid, ReportList, RoomBlock en StepRapport (rapport-voorvertoning +
// PDF-downloadlogica) verhuisden naar src/rapport/StepRapport.jsx (opsplitsing stap 9).
