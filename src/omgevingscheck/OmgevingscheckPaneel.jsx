// ----------------------------------------------------------------------------
// omgevingscheck/OmgevingscheckPaneel.jsx — de Omgevingscheck bovenaan het tabblad
// "Markt, stedenbouw & juridisch"
// ----------------------------------------------------------------------------
// Gebaseerd op het aangeleverde OmgevingscheckTab.jsx (december 2026), aangepast aan de app:
//   - de kleuren volgen het thema van de app (licht en donker) via klassen in index.css;
//   - het resultaat staat in het pand zelf (d.omgevingscheck), zodat elk pand van een dossier met
//     meerdere panden zijn eigen check heeft;
//   - VOORSTELLEN voor de velden die de schatter nu met de hand kiest (watertoets, gewestplan,
//     voorkooprecht, erfgoed, Mobiscore), elk met een knop "Overnemen" — niets wordt vanzelf
//     ingevuld (zie domein/omgevingVoorstellen.js);
//   - een resultaat dat bij een ander perceel of pand hoort, wordt niet gebruikt: geen voorstellen
//     en niet in het verslag, enkel de vraag om opnieuw uit te voeren;
//   - per check een themakaart (kaarten.js), in de check zelf en op het tabblad "Kaarten", met een
//     schakelaar "In rapport" — standaard aan bij een aandachtspunt, zodra de kaart geladen is.
//     Bewaard wordt ook welke kaartlagen effectief laadden: enkel die gaan naar het verslag.
//
// Opbouw (december 2026, herwerkt voor een rustiger, professioneler beeld):
//   kopkaart (perceel + telling per status + opnieuw uitvoeren) → voorstellen (tabel) →
//   tabbladen Resultaten | Kaarten | Luchtfoto's → voorbehoud.
import React, { useEffect, useRef, useState } from "react";
import { MapPin, ExternalLink, Loader2, Check, RefreshCw, ChevronDown, Search, Info } from "lucide-react";
import { runOmgevingscheck, normCapakey, CHECKS, RUBRIEKEN, STATUS, datumNL, luchtfotoUrl, veiligeUrl } from "./omgevingscheck.js";
import { checkHoortBijPerceel, voorstellenUitCheck, voorstelToegepast, wijzigingenVoor } from "../domein/omgevingVoorstellen.js";
import { heeftAdres, adresRegel } from "../domein/locatie.js";
import { kaartenVoor, kaartVoorCheck, kaartInRapport, schaalbalk } from "./kaarten.js";
import { INK, INK_SOFT, ACCENT, LINE, SANS } from "../constants.js";
import { inputStyle } from "../ui/velden.jsx";

const STATUS_INFO = {
  [STATUS.AANDACHT]: { teken: "!", label: "Aandachtspunt", meervoud: "Aandachtspunten" },
  [STATUS.INFO]: { teken: "i", label: "Ter info", meervoud: "Ter info" },
  [STATUS.OK]: { teken: "✓", label: "In orde", meervoud: "In orde" },
  [STATUS.ONBEKEND]: { teken: "?", label: "Niet gecontroleerd", meervoud: "Niet gecontroleerd" },
};
const STATUS_VOLGORDE = [STATUS.AANDACHT, STATUS.INFO, STATUS.OK, STATUS.ONBEKEND];

/** "TEMSE 4 AFD/TIELRODE/" -> "Tielrode"; "SINT-NIKLAAS 1 AFD" -> "Sint-Niklaas 1". */
function afdelingNaam(a) {
  if (!a) return "";
  const deel = (a.includes("AFD/") ? a.split("AFD/")[1] : a.replace(/\s*AFD\.?\s*$/i, "")).replace(/\/+$/, "").trim();
  return deel.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a1, b) => a1 + b.toUpperCase());
}

const Teken = ({ s, vaag, klein }) => (
  <span className="oc-teken" data-s={s || STATUS.ONBEKEND} data-klein={klein ? "ja" : undefined}
    style={vaag ? { opacity: 0.4 } : undefined} title={STATUS_INFO[s]?.label}>{s ? STATUS_INFO[s].teken : "…"}</span>
);

// schakelaar in plaats van een los vinkje: "In rapport" aan/uit
function Schakelaar({ aan, onWissel, label, uit }) {
  return (
    <label className="oc-schakel" data-uit={uit ? "ja" : undefined}>
      <input type="checkbox" role="switch" checked={!!aan} disabled={uit} onChange={(e) => onWissel(e.target.checked)} />
      <span className="oc-schakel-baan" aria-hidden="true"><span /></span>
      <span>{label}</span>
    </label>
  );
}

// schaalbalk en noordpijl over een kaart of luchtfoto
function KaartAanduiding({ kader }) {
  const schaal = schaalbalk(kader);
  return (
    <>
      <span className="oc-noord" aria-hidden="true">
        <svg viewBox="0 0 20 26" width="14" height="18"><path d="M10 1 L17 22 L10 17 L3 22 Z" fill="#1A1C1E" /><path d="M10 1 L10 17 L3 22 Z" fill="#fff" /></svg>
        <span>N</span>
      </span>
      {schaal && (
        <span className="oc-schaal" style={{ width: `${schaal.pct}%` }} aria-label={`Schaal: ${schaal.label}`}>
          <span className="oc-schaal-balk" />
          <span className="oc-schaal-label">{schaal.label}</span>
        </span>
      )}
    </>
  );
}

// Eén themakaart: gestapelde WMS-afbeeldingen + de perceelgrens. Een themalaag die niet laadt
// (dienst tijdelijk weg, laag hernoemd) verdwijnt; elke laag die wél laadt, meldt zich via
// onGeladen(key, laagId) — enkel die lagen kunnen in het verslag.
export function ThemaKaartBeeld({ kaart, onGeladen, aanduiding = true }) {
  const [mislukt, setMislukt] = useState({});
  const [binnen, setBinnen] = useState({});
  const alleMislukt = kaart.lagen.every((l) => mislukt[l.url]);
  return (
    <div className="oc-tk">
      {kaart.ondergrond && <img className="oc-tk-onder" src={kaart.ondergrond} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} />}
      <img src={kaart.percelen} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} />
      {kaart.lagen.map((l) => !mislukt[l.url] && (
        <img key={l.url} className="oc-tk-thema" src={l.url} alt="" loading="lazy"
          onError={() => setMislukt((m) => ({ ...m, [l.url]: true }))}
          onLoad={() => { setBinnen((b) => ({ ...b, [l.url]: true })); if (onGeladen) onGeladen(kaart.key, l.id); }} />
      ))}
      {kaart.contour && (
        <svg viewBox={`0 0 ${kaart.breedte} ${kaart.breedte}`} preserveAspectRatio="none" aria-hidden="true">
          <path d={kaart.contour} fill="none" stroke="#E0362C" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      {aanduiding && <KaartAanduiding kader={kaart.kader} />}
      {alleMislukt && <span className="oc-tk-melding">Kaartlaag niet beschikbaar</span>}
      {!alleMislukt && !Object.keys(binnen).length && <span className="oc-tk-melding" aria-hidden="true">Kaart laden…</span>}
    </div>
  );
}

function Legenden({ kaart }) {
  return (
    <div className="oc-legenden">
      {kaart.lagen.map((l) => (
        <div key={l.url}>
          <div className="oc-legende-titel">{l.titel}</div>
          {l.legenden.map((u) => <img key={u} src={u} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} />)}
        </div>
      ))}
    </div>
  );
}

// detail van één check: links de bevindingen, rechts de kaart
function CheckDetail({ c, kaartProps }) {
  return (
    <div className="oc-detail" data-met-kaart={kaartProps ? "ja" : undefined}>
      <div className="oc-detail-tekst">
        {c.details?.length > 0 && <ul className="oc-lijst">{c.details.map((t, i) => <li key={i}>{t}</li>)}</ul>}
        {c.rapportzin && (
          <div className="oc-rapportzin">
            <div className="oc-label">Tekst in het rapport</div>
            {c.rapportzin}
          </div>
        )}
        {c.links?.length > 0 && (
          <div className="oc-links">
            {c.links.filter((l) => veiligeUrl(l.url)).map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">{l.label} <ExternalLink size={11} /></a>
            ))}
          </div>
        )}
        <div className="oc-bron">Bron: {c.bron}</div>
      </div>
      {kaartProps && (
        <div className="oc-detail-kaart">
          <button type="button" className="oc-tk-knop" onClick={kaartProps.onVergroot} title="Klik om te vergroten met legende">
            <ThemaKaartBeeld kaart={kaartProps.kaart} onGeladen={kaartProps.onGeladen} />
          </button>
          <div className="oc-kaart-onder">
            <span className="oc-klein">{kaartProps.kaart.lagen.map((l) => l.titel).join(" · ")}</span>
            <Schakelaar aan={kaartProps.inRapport} uit={!kaartProps.geladen} onWissel={kaartProps.onRapport}
              label={kaartProps.geladen ? "Kaart in rapport" : "Kaart laden…"} />
          </div>
        </div>
      )}
    </div>
  );
}

function CheckRij({ c, open, onToggle, onRapport, kaartProps }) {
  return (
    <div className="oc-rij" data-s={c.status} data-open={open ? "ja" : undefined}>
      <div className="oc-rij-kop">
        <button type="button" className="oc-rij-knop" onClick={onToggle} aria-expanded={open}>
          <Teken s={c.status} />
          <span className="oc-rij-tekst">
            <span className="oc-rij-titel">{c.titel}</span>
            <span className="oc-rij-sam">{c.samenvatting}</span>
          </span>
          <ChevronDown size={16} className="oc-pijl" aria-hidden="true" />
        </button>
        <Schakelaar aan={c.inRapport !== false} uit={c.status === STATUS.ONBEKEND} onWissel={onRapport} label="In rapport" />
      </div>
      {open && <CheckDetail c={c} kaartProps={kaartProps} />}
    </div>
  );
}

function Luchtfoto({ foto, lf, onClick }) {
  return (
    <button type="button" className="oc-foto" onClick={onClick} title={`Luchtfoto ${foto.jaar} — klik om te vergroten`}>
      <img src={foto.url} alt={`Luchtfoto ${foto.jaar}`} loading="lazy" />
      <svg viewBox={`0 0 ${lf.breedte} ${lf.breedte}`} preserveAspectRatio="none" aria-hidden="true">
        <path d={lf.contour} fill="none" stroke="#E0362C" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="oc-foto-jaar">{foto.jaar}</span>
    </button>
  );
}

function useEscape(onSluit, extra) {
  useEffect(() => {
    const toets = (e) => { if (e.key === "Escape") onSluit(); else if (extra) extra(e); };
    window.addEventListener("keydown", toets);
    return () => window.removeEventListener("keydown", toets);
  }, [onSluit, extra]);
}

function Lightbox({ lf, index, onIndex, onSluit }) {
  const foto = lf.fotos[index];
  useEscape(onSluit, (e) => {
    if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
    if (e.key === "ArrowRight" && index < lf.fotos.length - 1) onIndex(index + 1);
  });
  if (!foto) return null;
  return (
    <div className="oc-lightbox" onClick={onSluit} role="dialog" aria-label={`Luchtfoto ${foto.jaar}`}>
      <div className="oc-groot" onClick={(e) => e.stopPropagation()}>
        <div className="oc-tk">
          <img src={luchtfotoUrl(foto.laag, lf.kader, 1000)} alt={`Luchtfoto ${foto.jaar}`} />
          <svg viewBox={`0 0 ${lf.breedte} ${lf.breedte}`} preserveAspectRatio="none" aria-hidden="true">
            <path d={lf.contour} fill="none" stroke="#E0362C" strokeWidth={3} vectorEffect="non-scaling-stroke" />
          </svg>
          <KaartAanduiding kader={lf.kader} />
        </div>
        <div className="oc-groot-info">
          <div className="oc-groot-kop">
            <strong>Luchtfoto {foto.jaar}</strong>
            <button type="button" className="oc-sluit" onClick={onSluit} aria-label="Sluiten">×</button>
          </div>
          <p className="oc-klein">Digitaal Vlaanderen, winteropname. Rode lijn: perceelgrens volgens het kadaster.</p>
          <div className="oc-groot-nav">
            <button type="button" className="oc-knop-licht" disabled={index === 0} onClick={() => onIndex(index - 1)}>← {index > 0 ? lf.fotos[index - 1].jaar : ""}</button>
            <button type="button" className="oc-knop-licht" disabled={index === lf.fotos.length - 1} onClick={() => onIndex(index + 1)}>{index < lf.fotos.length - 1 ? lf.fotos[index + 1].jaar : ""} →</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function KaartVergroting({ res, check, onSluit }) {
  const kaart = kaartVoorCheck(res, check, { breedte: 1000 });
  useEscape(onSluit);
  if (!kaart) return null;
  return (
    <div className="oc-lightbox" onClick={onSluit} role="dialog" aria-label={`Kaart ${check.titel}`}>
      <div className="oc-groot" onClick={(e) => e.stopPropagation()}>
        <ThemaKaartBeeld kaart={kaart} />
        <div className="oc-groot-info">
          <div className="oc-groot-kop">
            <span className="flex items-center gap-2"><Teken s={check.status} /><strong>{check.titel}</strong></span>
            <button type="button" className="oc-sluit" onClick={onSluit} aria-label="Sluiten">×</button>
          </div>
          <p className="oc-klein">{check.samenvatting}</p>
          <div className="oc-label" style={{ marginTop: 14 }}>Legende</div>
          <Legenden kaart={kaart} />
          <p className="oc-klein" style={{ marginTop: 12 }}>Rode lijn: perceelgrens. Ondergrond: luchtfoto en kadastrale percelen (Digitaal Vlaanderen).</p>
        </div>
      </div>
    </div>
  );
}

// wat er standaard in het zoekveld staat: de CaPaKey van het pand, anders het adres
export function standaardInvoer(d) {
  return normCapakey(d && d.capakey) || (d && d.capakey ? String(d.capakey).trim() : "") || (heeftAdres(d) ? adresRegel(d).replace(/\s+/g, " ").trim() : "");
}

export function OmgevingscheckPaneel({ d, set }) {
  const res = d.omgevingscheck || null;
  const [invoer, setInvoer] = useState(() => standaardInvoer(d));
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState("");
  const [voortgang, setVoortgang] = useState({});
  const [open, setOpen] = useState({});
  const [tab, setTab] = useState("resultaten");
  const [zoekOpen, setZoekOpen] = useState(false);
  const [toonVoorstellen, setToonVoorstellen] = useState(false);
  const [alleFotos, setAlleFotos] = useState(false);
  const [fotoIndex, setFotoIndex] = useState(null);
  const [geladenLagen, setGeladenLagen] = useState({});
  const [vergroot, setVergroot] = useState(null);
  const ctl = useRef(null);
  // de laatste versie van het resultaat: meerdere kaarten kunnen vlak na elkaar laden en elk hun
  // keuze bewaren — zonder deze ref zou de ene de andere overschrijven
  const resRef = useRef(res);
  resRef.current = res;
  const geladenRef = useRef({});

  // CaPaKey of adres pas later ingevuld (of ander pand gekozen): het zoekveld volgt mee
  const standaard = standaardInvoer(d);
  const vorigeStandaard = useRef(standaard);
  useEffect(() => {
    if (!bezig && standaard !== vorigeStandaard.current) setInvoer(standaard);
    vorigeStandaard.current = standaard;
  }, [standaard, bezig]);
  useEffect(() => () => ctl.current && ctl.current.abort(), []);

  async function uitvoeren() {
    if (!invoer.trim()) return;
    if (ctl.current) ctl.current.abort();
    const ac = new AbortController();
    ctl.current = ac;
    setBezig(true); setFout(""); setVoortgang({}); setOpen({});
    const key = normCapakey(invoer);
    try {
      const nieuw = await runOmgevingscheck(key ? { capakey: key } : { adres: invoer.trim() }, {
        signal: ac.signal,
        onProgress: (c) => setVoortgang((v) => ({ ...v, [c.key]: c.status })),
      });
      // keuzes "in rapport" van een vorige run op hetzelfde perceel behouden
      if (res && Array.isArray(res.checks) && res.perceel?.capakey === nieuw.perceel.capakey && (res.voorPand || null) === (d.pandId || null)) {
        const vorige = Object.fromEntries(res.checks.map((c) => [c.key, c.inRapport]));
        nieuw.checks.forEach((c) => { if (c.status !== STATUS.ONBEKEND && vorige[c.key] === false) c.inRapport = false; });
        if (res.luchtfotoInRapport === false) nieuw.luchtfotoInRapport = false;
        if (res.kaarten) nieuw.kaarten = res.kaarten;
      }
      nieuw.voorPand = d.pandId || null;
      const eerst = nieuw.checks.find((c) => c.status === STATUS.AANDACHT);
      if (eerst) setOpen({ [eerst.key]: true });
      setTab("resultaten"); setZoekOpen(false);
      set("omgevingscheck")(nieuw);
    } catch (e) {
      if (!ac.signal.aborted) setFout((e && e.message) || String(e));
    } finally {
      if (ctl.current === ac) setBezig(false);
    }
  }

  // keuze voor de kaart van één check bewaren (met de lagen die in de app laadden)
  const bewaarKaart = (key, wijziging) => {
    const huidig = resRef.current;
    if (!huidig) return;
    const vorige = (huidig.kaarten && huidig.kaarten[key]) || {};
    const nieuw = { ...huidig, kaarten: { ...(huidig.kaarten || {}), [key]: { ...vorige, ...wijziging } } };
    resRef.current = nieuw;
    set("omgevingscheck")(nieuw);
  };
  const zetKaartInRapport = (key, aan) => bewaarKaart(key, { inRapport: aan, lagen: geladenRef.current[key] || [] });
  // een kaartlaag is geladen: bij een aandachtspunt staat de kaart standaard in het verslag, en
  // een kaart die al in het verslag staat, krijgt de laag erbij
  const laagIsGeladen = (key, laagId) => {
    const lijst = geladenRef.current[key] || [];
    if (!lijst.includes(laagId)) geladenRef.current = { ...geladenRef.current, [key]: [...lijst, laagId] };
    setGeladenLagen(geladenRef.current);
    const huidig = resRef.current;
    const keuze = huidig && huidig.kaarten && huidig.kaarten[key];
    const c = huidig && huidig.checks && huidig.checks.find((x) => x.key === key);
    if (!keuze) {
      if (c && c.status === STATUS.AANDACHT) zetKaartInRapport(key, true);
    } else if (keuze.inRapport && Array.isArray(keuze.lagen) && !keuze.lagen.includes(laagId)) {
      bewaarKaart(key, { lagen: [...keuze.lagen, laagId] });
    }
  };
  const zetInRapport = (key, aan) => set("omgevingscheck")({ ...res, checks: res.checks.map((c) => (c.key === key ? { ...c, inRapport: aan } : c)) });
  const neemOver = (lijst) => Object.entries(wijzigingenVoor(lijst)).forEach(([k, v]) => set(k)(v));

  const hoort = checkHoortBijPerceel(res, d);
  const andereCapakey = res && res.perceel && normCapakey(d.capakey) && normCapakey(d.capakey) !== normCapakey(res.perceel.capakey);
  const voorstellen = hoort ? voorstellenUitCheck(res) : [];
  const openVoorstellen = voorstellen.filter((v) => !voorstelToegepast(d, v));
  const checks = (res && res.checks) || [];
  const lf = res && res.luchtfotos;
  const fotos = lf && lf.fotos ? (alleFotos ? lf.fotos : lf.fotos.slice(-8)) : [];
  const p = res && res.perceel;
  const kaarten = hoort ? kaartenVoor(res) : [];
  const kaartPropsVoor = (key) => {
    const kaart = kaarten.find((k) => k.key === key);
    return kaart ? {
      kaart, geladen: !!(geladenLagen[key] && geladenLagen[key].length), onGeladen: laagIsGeladen,
      inRapport: kaartInRapport(res, key), onRapport: (aan) => zetKaartInRapport(key, aan), onVergroot: () => setVergroot(key),
    } : null;
  };
  const toonZoek = !res || !hoort || zoekOpen;
  const resultaatZichtbaar = res && !bezig && hoort && p;
  const afd = p ? afdelingNaam(p.afdeling) : "";

  const zoekRij = (
    <div className="oc-zoek">
      <div className="oc-zoek-veld">
        <Search size={15} aria-hidden="true" />
        <input style={{ ...inputStyle, paddingLeft: 34 }} value={invoer} onChange={(e) => setInvoer(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); uitvoeren(); } }}
          placeholder="CaPaKey (bv. 46026B0581/00C000) of adres" disabled={bezig} aria-label="CaPaKey of adres voor de omgevingscheck" />
      </div>
      <button type="button" onClick={uitvoeren} disabled={bezig || !invoer.trim()} className="oc-knop">
        {bezig ? <Loader2 size={14} className="animate-spin" /> : null}
        {bezig ? "Bezig…" : "Check uitvoeren"}
      </button>
    </div>
  );

  return (
    <div className="mb-8 omgevingscheck">
      <div className="flex items-center gap-2.5 mb-3">
        <MapPin size={15} style={{ color: ACCENT, flexShrink: 0 }} />
        <h3 style={{ fontFamily: SANS, fontSize: 16, color: INK, fontWeight: 600, letterSpacing: "-0.01em", whiteSpace: "nowrap" }}>Omgevingscheck</h3>
        <span aria-hidden="true" style={{ flex: 1, height: 1, background: LINE, marginLeft: 4 }} />
      </div>

      {!resultaatZichtbaar && (
        <div className="oc-kaartvlak">
          <p className="oc-intro">
            Raadpleegt tien openbare bronnen van de Vlaamse overheid voor dit perceel — overstroming, bestemming, rooilijn,
            voorkooprecht, erfgoed, geluid, ontsluiting, Mobiscore, bodem en natuur — met themakaarten en luchtfoto's per jaar.
          </p>
          {zoekRij}
          {!normCapakey(invoer) && invoer.trim() && !bezig && (
            <p className="oc-klein" style={{ marginTop: 8 }}>Zonder CaPaKey zoekt de check het perceel op via het adres; een CaPaKey is betrouwbaarder.</p>
          )}
          {fout && <div className="oc-melding" data-s="aandacht" role="alert">{fout}</div>}
          {res && !bezig && !hoort && (
            <div className="oc-melding" data-s="aandacht">
              {andereCapakey
                ? <>Het bewaarde resultaat hoort bij perceel <strong>{p?.capakey}</strong>, niet bij de CaPaKey van dit pand (<strong>{normCapakey(d.capakey)}</strong>).</>
                : <>Het bewaarde resultaat hoort bij een ander pand van dit dossier (perceel {p?.capakey}).</>}
              {" "}Voer de check opnieuw uit — tot dan doet ze geen voorstellen en staat ze niet in het verslag.
            </div>
          )}
          {bezig && (
            <div className="oc-voortgang" aria-live="polite">
              {CHECKS.map((c) => (
                <div key={c.key} className="oc-voortgang-item">
                  <Teken s={voortgang[c.key]} vaag={!voortgang[c.key]} klein />
                  <span style={{ color: voortgang[c.key] ? INK : INK_SOFT }}>{c.titel}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {resultaatZichtbaar && (
        <>
          {/* kopkaart: perceel, telling per status, acties */}
          <div className="oc-kaartvlak oc-kop">
            <div className="oc-kop-boven">
              <div style={{ minWidth: 0 }}>
                <div className="oc-label">Perceel</div>
                <div className="oc-capakey">{p.capakey}</div>
                <div className="oc-kop-meta">
                  {[p.adressen?.[0] || p.zoekadres, [p.gemeente, afd && afd !== p.gemeente ? `afd. ${afd}` : ""].filter(Boolean).join(", "),
                    p.oppervlakte ? `± ${p.oppervlakte.toLocaleString("nl-BE")} m² (berekend)` : ""].filter(Boolean).join(" · ")}
                </div>
              </div>
              <div className="oc-kop-acties">
                <button type="button" className="oc-knop-licht" onClick={uitvoeren}><RefreshCw size={13} /> Opnieuw uitvoeren</button>
                <button type="button" className="oc-link" onClick={() => setZoekOpen((z) => !z)}>{zoekOpen ? "Sluiten" : "Ander perceel"}</button>
              </div>
            </div>
            {toonZoek && <div style={{ marginTop: 12 }}>{zoekRij}{fout && <div className="oc-melding" data-s="aandacht" role="alert">{fout}</div>}</div>}
            <div className="oc-tellers">
              {STATUS_VOLGORDE.filter((s) => s !== STATUS.ONBEKEND || res.telling?.[s]).map((s) => (
                <div key={s} className="oc-teller" data-s={s}>
                  <span className="oc-teller-getal">{res.telling?.[s] || 0}</span>
                  <span className="oc-teller-label">{STATUS_INFO[s].meervoud}</span>
                </div>
              ))}
            </div>
            <div className="oc-kop-voet">Geraadpleegd op {datumNL(res.uitgevoerdOp)}</div>
          </div>

          {/* voorstellen voor de velden */}
          {voorstellen.length > 0 && (openVoorstellen.length === 0 && !toonVoorstellen ? (
            <div className="oc-kaartvlak oc-voorstellen-klaar">
              <Check size={15} style={{ color: "var(--ok)" }} />
              <span>Alle {voorstellen.length} voorstellen staan ingevuld in de velden.</span>
              <button type="button" className="oc-link" onClick={() => setToonVoorstellen(true)}>Toon</button>
            </div>
          ) : (
            <div className="oc-kaartvlak oc-voorstellen">
              <div className="oc-vak-kop">
                <div>
                  <div className="oc-vak-titel">Voorstellen voor de velden</div>
                  <div className="oc-klein">Uit de openbare gegevens — jij beslist wat je overneemt.</div>
                </div>
                {openVoorstellen.length > 1 && (
                  <button type="button" className="oc-knop" onClick={() => neemOver(openVoorstellen)}>Alle {openVoorstellen.length} overnemen</button>
                )}
              </div>
              <div className="oc-tabel" role="table">
                <div className="oc-tabel-kop" role="row">
                  <span role="columnheader">Veld</span><span role="columnheader">Nu</span><span role="columnheader">Voorstel</span><span role="columnheader" />
                </div>
                {voorstellen.map((v) => {
                  const klaar = voorstelToegepast(d, v);
                  const nu = String(d[v.veld] ?? "").trim();
                  const toon = v.waarde === "Andere" && v.extra ? `Andere: ${v.extra.gewestplanAndere}` : v.veld === "mobiscore" ? `${v.waarde.replace(".", ",")}/10` : v.waarde;
                  return (
                    <div key={v.veld} className="oc-tabel-rij" role="row">
                      <span role="cell" className="oc-veld">{v.label}{v.tab === "ligging" && <span className="oc-klein"> · tabblad Ligging</span>}</span>
                      <span role="cell" className="oc-nu">{nu ? (v.veld === "mobiscore" ? nu.replace(".", ",") : nu) : <em>niet gekozen</em>}</span>
                      <span role="cell" className="oc-voorstel"><strong>{toon}</strong>{v.toelichting && <span className="oc-klein">{v.toelichting}</span>}</span>
                      <span role="cell" className="oc-actie">
                        {klaar
                          ? <span className="oc-ingevuld"><Check size={13} /> Ingevuld</span>
                          : <button type="button" className="oc-knop-licht" onClick={() => neemOver([v])}>Overnemen</button>}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {/* tabbladen */}
          <div className="oc-tabs" role="tablist" aria-label="Omgevingscheck">
            {[["resultaten", "Resultaten", checks.length], ["kaarten", "Kaarten", kaarten.length], ["luchtfotos", "Luchtfoto's", lf?.fotos?.length || 0]]
              .filter(([k, , n]) => k === "resultaten" || n > 0)
              .map(([k, label, n]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} className="oc-tab" onClick={() => setTab(k)}>
                  {label}<span className="oc-tab-n">{n}</span>
                </button>
              ))}
          </div>

          {tab === "resultaten" && RUBRIEKEN.map((r) => {
            const lijst = checks.filter((c) => c.rubriek === r);
            if (!lijst.length) return null;
            return (
              <section key={r} className="oc-rubriekblok">
                <h4 className="oc-rubriek">{r}</h4>
                <div className="oc-lijstvlak">
                  {lijst.map((c) => (
                    <CheckRij key={c.key} c={c} open={!!open[c.key]}
                      onToggle={() => setOpen((o) => ({ ...o, [c.key]: !o[c.key] }))}
                      onRapport={(aan) => zetInRapport(c.key, aan)} kaartProps={kaartPropsVoor(c.key)} />
                  ))}
                </div>
              </section>
            );
          })}

          {tab === "kaarten" && (
            <section className="oc-rubriekblok">
              <p className="oc-klein" style={{ marginBottom: 10 }}>
                Per check de themakaart rond het perceel (rode lijn), over de luchtfoto en de kadastrale percelen. Klik om te vergroten met legende.
              </p>
              {RUBRIEKEN.map((r) => {
                const vanRubriek = kaarten.filter((k) => checks.find((x) => x.key === k.key)?.rubriek === r);
                if (!vanRubriek.length) return null;
                return (
                  <div key={r} className="oc-kaart-groep">
                    <h4 className="oc-rubriek">{r}</h4>
                    <div className="oc-kaart-grid">
                {vanRubriek.map((k) => {
                  const c = checks.find((x) => x.key === k.key);
                  const geladen = !!(geladenLagen[k.key] && geladenLagen[k.key].length);
                  return (
                    <figure key={k.key} className="oc-kaart-tegel">
                      <button type="button" className="oc-tk-knop" onClick={() => setVergroot(k.key)} title={`${c.titel} — klik om te vergroten`}>
                        <ThemaKaartBeeld kaart={k} onGeladen={laagIsGeladen} />
                      </button>
                      <figcaption>
                        <div className="oc-tegel-titel"><Teken s={c.status} klein /><span>{c.titel}</span></div>
                        <div className="oc-klein oc-tegel-lagen">{k.lagen.map((l) => l.titel).join(" · ")}</div>
                        <Schakelaar aan={kaartInRapport(res, k.key)} uit={!geladen} onWissel={(aan) => zetKaartInRapport(k.key, aan)}
                          label={geladen ? "In rapport" : "Kaart laden…"} />
                      </figcaption>
                    </figure>
                  );
                })}
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {tab === "luchtfotos" && fotos.length > 0 && (
            <section className="oc-rubriekblok">
              <div className="oc-vak-kop" style={{ marginBottom: 10 }}>
                <p className="oc-klein">Winteropnames per jaar: zie wanneer bijgebouwen, een veranda of verhardingen verschenen. Rode lijn: perceelgrens.</p>
                <Schakelaar aan={res.luchtfotoInRapport !== false} onWissel={(aan) => set("omgevingscheck")({ ...res, luchtfotoInRapport: aan })}
                  label={`Recentste (${lf.fotos[lf.fotos.length - 1].jaar}) in rapport`} />
              </div>
              <div className="oc-foto-grid">
                {fotos.map((f) => <Luchtfoto key={f.laag} foto={f} lf={lf} onClick={() => setFotoIndex(lf.fotos.indexOf(f))} />)}
              </div>
              {lf.fotos.length > 8 && (
                <button type="button" className="oc-link" style={{ marginTop: 10 }} onClick={() => setAlleFotos((a) => !a)}>
                  {alleFotos ? "Toon enkel de laatste jaren" : `Toon alle jaren (${lf.fotos[0].jaar}–${lf.fotos[lf.fotos.length - 1].jaar})`}
                </button>
              )}
            </section>
          )}

          <p className="oc-voorbehoud">
            <Info size={13} aria-hidden="true" />
            <span>Bronnen geraadpleegd op {datumNL(res.uitgevoerdOp)}. Deze gegevens komen uit openbare databanken en vervangen de
            vastgoedinlichtingen, het bodemattest, het EPC en andere verplichte attesten niet.</span>
          </p>
        </>
      )}

      {vergroot && res && checks.find((c) => c.key === vergroot) && (
        <KaartVergroting res={res} check={checks.find((c) => c.key === vergroot)} onSluit={() => setVergroot(null)} />
      )}
      {fotoIndex != null && lf && <Lightbox lf={lf} index={fotoIndex} onIndex={setFotoIndex} onSluit={() => setFotoIndex(null)} />}
    </div>
  );
}
