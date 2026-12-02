// ----------------------------------------------------------------------------
// omgevingscheck/OmgevingscheckPaneel.jsx — de Omgevingscheck bovenaan het tabblad
// "Markt, stedenbouw & juridisch"
// ----------------------------------------------------------------------------
// Gebaseerd op het aangeleverde OmgevingscheckTab.jsx (december 2026), aangepast aan de app:
//   - de kleuren volgen het thema van de app (licht en donker) via klassen in index.css;
//   - het resultaat staat in het pand zelf (d.omgevingscheck), zodat elk pand van een dossier met
//     meerdere panden zijn eigen check heeft;
//   - bovenaan staan VOORSTELLEN voor de velden die de schatter nu met de hand kiest (watertoets,
//     gewestplan, voorkooprecht, erfgoed, Mobiscore), elk met een knop "Overnemen" — niets wordt
//     vanzelf ingevuld (zie domein/omgevingVoorstellen.js);
//   - een resultaat dat bij een ander perceel hoort (CaPaKey achteraf gewijzigd) wordt niet
//     gebruikt: geen voorstellen en niet in het verslag, enkel de vraag om opnieuw uit te voeren;
//   - de recentste luchtfoto kan mee in het verslag (vinkje bij de luchtfoto's);
//   - per check een kaart (luchtfoto + percelen + themalaag + perceelgrens, zie kaarten.js), in de
//     check zelf en in een galerij; per kaart een vinkje "Kaart in rapport" — standaard aan bij een
//     aandachtspunt, zodra de kaart geladen is.
import React, { useEffect, useRef, useState } from "react";
import { MapPin, ExternalLink, Loader2, Check, RefreshCw } from "lucide-react";
import { runOmgevingscheck, normCapakey, CHECKS, RUBRIEKEN, STATUS, datumNL, luchtfotoUrl, veiligeUrl } from "./omgevingscheck.js";
import { checkHoortBijPerceel, voorstellenUitCheck, voorstelToegepast, wijzigingenVoor } from "../domein/omgevingVoorstellen.js";
import { heeftAdres, adresRegel } from "../domein/locatie.js";
import { kaartenVoor, kaartVoorCheck, kaartInRapport } from "./kaarten.js";
import { INK, INK_SOFT, ACCENT, ACCENT_CONTRAST, LINE, SANS } from "../constants.js";
import { inputStyle } from "../ui/velden.jsx";

const STATUS_INFO = {
  [STATUS.AANDACHT]: { teken: "!", label: "Aandachtspunt" },
  [STATUS.INFO]: { teken: "i", label: "Ter info" },
  [STATUS.OK]: { teken: "✓", label: "In orde" },
  [STATUS.ONBEKEND]: { teken: "?", label: "Niet gecontroleerd" },
};
const STATUS_VOLGORDE = [STATUS.AANDACHT, STATUS.INFO, STATUS.ONBEKEND, STATUS.OK];

/** "TEMSE 4 AFD/TIELRODE/" -> "Tielrode"; "SINT-NIKLAAS 1 AFD" -> "Sint-Niklaas 1". */
function afdelingNaam(a) {
  if (!a) return "";
  const deel = (a.includes("AFD/") ? a.split("AFD/")[1] : a.replace(/\s*AFD\.?\s*$/i, "")).replace(/\/+$/, "").trim();
  return deel.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a1, b) => a1 + b.toUpperCase());
}

const Teken = ({ s, vaag }) => (
  <span className="oc-teken" data-s={s || STATUS.ONBEKEND} style={vaag ? { opacity: 0.4 } : undefined}
    title={STATUS_INFO[s]?.label}>{s ? STATUS_INFO[s].teken : "…"}</span>
);

// Eén themakaart: gestapelde WMS-afbeeldingen + de perceelgrens. Een themalaag die niet laadt
// (dienst tijdelijk weg, laag hernoemd) verdwijnt; de kaart telt als "geladen" zodra minstens één
// themalaag binnen is — pas dan kan ze in het verslag.
export function ThemaKaartBeeld({ kaart, onGeladen, klein }) {
  const [mislukt, setMislukt] = useState({});
  const [binnen, setBinnen] = useState({});
  const alleMislukt = kaart.lagen.every((l) => mislukt[l.url]);
  return (
    <div className="oc-tk" data-klein={klein ? "ja" : undefined}>
      {kaart.ondergrond && <img className="oc-tk-onder" src={kaart.ondergrond} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} />}
      <img className="oc-tk-laag" src={kaart.percelen} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} />
      {kaart.lagen.map((l) => !mislukt[l.url] && (
        <img key={l.url} className="oc-tk-laag oc-tk-thema" src={l.url} alt="" loading="lazy"
          onError={() => setMislukt((m) => ({ ...m, [l.url]: true }))}
          onLoad={() => { setBinnen((b) => ({ ...b, [l.url]: true })); if (onGeladen) onGeladen(kaart.key); }} />
      ))}
      {kaart.contour && (
        <svg viewBox={`0 0 ${kaart.breedte} ${kaart.breedte}`} preserveAspectRatio="none" aria-hidden="true">
          <path d={kaart.contour} fill="none" stroke="#F04438" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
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
          <div className="text-xs" style={{ fontWeight: 600, color: INK }}>{l.titel}</div>
          {l.legenden.map((u) => <img key={u} src={u} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} />)}
        </div>
      ))}
    </div>
  );
}

function KaartBlok({ kaart, geladen, onGeladen, inRapport, onRapport, onVergroot }) {
  return (
    <div className="oc-kaartblok">
      <button type="button" className="oc-tk-knop" onClick={onVergroot} title="Klik om te vergroten">
        <ThemaKaartBeeld kaart={kaart} onGeladen={onGeladen} />
      </button>
      <div className="flex flex-col gap-1.5" style={{ minWidth: 0 }}>
        <div style={{ color: INK }}>{kaart.lagen.map((l) => l.titel).join(" · ")}</div>
        <div style={{ color: INK_SOFT }}>Rode lijn: perceelgrens. Ondergrond: recentste luchtfoto en kadastrale percelen.</div>
        <details className="oc-legende-details"><summary style={{ color: ACCENT }}>Legende</summary><Legenden kaart={kaart} /></details>
        {geladen ? (
          <label className="oc-vink" style={{ padding: 0 }}>
            <input type="checkbox" checked={!!inRapport} onChange={(e) => onRapport(e.target.checked)} />
            <span>Kaart in rapport</span>
          </label>
        ) : <span style={{ color: INK_SOFT }}>Kaart in rapport: kan zodra de kaart geladen is.</span>}
      </div>
    </div>
  );
}

function CheckKaart({ c, open, onToggle, onRapport, kaartProps }) {
  return (
    <div className="oc-kaart" data-s={c.status}>
      <div className="flex items-center">
        <button type="button" className="oc-kaart-kop" onClick={onToggle} aria-expanded={open}>
          <Teken s={c.status} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="block text-sm" style={{ fontWeight: 600, color: INK }}>{c.titel}</span>
            <span className="block text-xs" style={{ color: INK_SOFT }}>{c.samenvatting}</span>
          </span>
          <span aria-hidden="true" className="text-xs" style={{ color: INK_SOFT }}>{open ? "▲" : "▼"}</span>
        </button>
        <label className="oc-vink" title="Opnemen in het verslag">
          <input type="checkbox" checked={c.inRapport !== false} disabled={c.status === STATUS.ONBEKEND}
            onChange={(e) => onRapport(e.target.checked)} />
          <span>In rapport</span>
        </label>
      </div>
      {open && (
        <div className="oc-kaart-body text-xs" style={{ color: INK }}>
          {c.details?.length > 0 && <ul className="oc-lijst">{c.details.map((t, i) => <li key={i}>{t}</li>)}</ul>}
          {c.rapportzin && (
            <div className="oc-rapportzin"><strong style={{ fontStyle: "normal" }}>Tekst in rapport: </strong>{c.rapportzin}</div>
          )}
          {kaartProps && <KaartBlok {...kaartProps} />}
          {c.links?.length > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 my-1.5">
              {c.links.filter((l) => veiligeUrl(l.url)).map((l) => (
                <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline" style={{ color: ACCENT }}>
                  {l.label} <ExternalLink size={11} />
                </a>
              ))}
            </div>
          )}
          <div style={{ color: INK_SOFT }}>Bron: {c.bron}</div>
        </div>
      )}
    </div>
  );
}

function Luchtfoto({ foto, lf, onClick }) {
  return (
    <button type="button" className="oc-foto" onClick={onClick} title={`Luchtfoto ${foto.jaar} — klik om te vergroten`}>
      <img src={foto.url} alt={`Luchtfoto ${foto.jaar}`} loading="lazy" />
      <svg viewBox={`0 0 ${lf.breedte} ${lf.breedte}`} preserveAspectRatio="none" aria-hidden="true">
        <path d={lf.contour} fill="none" stroke="#F04438" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="oc-foto-jaar">{foto.jaar}</span>
    </button>
  );
}

function Lightbox({ lf, index, onIndex, onSluit }) {
  const foto = lf.fotos[index];
  useEffect(() => {
    const toets = (e) => {
      if (e.key === "Escape") onSluit();
      if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
      if (e.key === "ArrowRight" && index < lf.fotos.length - 1) onIndex(index + 1);
    };
    window.addEventListener("keydown", toets);
    return () => window.removeEventListener("keydown", toets);
  }, [index, lf, onIndex, onSluit]);
  if (!foto) return null;
  return (
    <div className="oc-lightbox" onClick={onSluit} role="dialog" aria-label={`Luchtfoto ${foto.jaar}`}>
      <div className="oc-lightbox-kader" onClick={(e) => e.stopPropagation()}>
        <div style={{ position: "relative" }}>
          <img src={luchtfotoUrl(foto.laag, lf.kader, 1000)} alt={`Luchtfoto ${foto.jaar}`} style={{ display: "block", width: "100%", aspectRatio: "1 / 1" }} />
          <svg viewBox={`0 0 ${lf.breedte} ${lf.breedte}`} preserveAspectRatio="none" aria-hidden="true"
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
            <path d={lf.contour} fill="none" stroke="#F04438" strokeWidth={3} vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
        <div className="flex justify-between items-center px-2.5 py-2 text-sm" style={{ color: "#fff" }}>
          <button type="button" className="oc-nav" disabled={index === 0} onClick={() => onIndex(index - 1)}>← {index > 0 ? lf.fotos[index - 1].jaar : ""}</button>
          <span>Luchtfoto {foto.jaar} · Digitaal Vlaanderen</span>
          <button type="button" className="oc-nav" disabled={index === lf.fotos.length - 1} onClick={() => onIndex(index + 1)}>{index < lf.fotos.length - 1 ? lf.fotos[index + 1].jaar : ""} →</button>
        </div>
      </div>
    </div>
  );
}

function KaartVergroting({ res, check, onSluit }) {
  const kaart = kaartVoorCheck(res, check, { breedte: 1000 });
  useEffect(() => {
    const toets = (e) => { if (e.key === "Escape") onSluit(); };
    window.addEventListener("keydown", toets);
    return () => window.removeEventListener("keydown", toets);
  }, [onSluit]);
  if (!kaart) return null;
  return (
    <div className="oc-lightbox" onClick={onSluit} role="dialog" aria-label={`Kaart ${check.titel}`}>
      <div className="oc-lightbox-kader oc-kaart-groot" onClick={(e) => e.stopPropagation()}>
        <ThemaKaartBeeld kaart={kaart} />
        <div className="oc-kaart-groot-info">
          <div className="flex justify-between items-start gap-3">
            <strong style={{ color: INK }}>{check.titel}</strong>
            <button type="button" className="oc-sluit" onClick={onSluit} aria-label="Sluiten">×</button>
          </div>
          <div className="text-xs mb-2" style={{ color: INK_SOFT }}>{check.samenvatting} · rode lijn: perceelgrens</div>
          <Legenden kaart={kaart} />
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
  const [alleFotos, setAlleFotos] = useState(false);
  const [fotoIndex, setFotoIndex] = useState(null);
  const [kaartGeladen, setKaartGeladen] = useState({});
  const [vergroot, setVergroot] = useState(null);
  const ctl = useRef(null);
  // de laatste versie van het resultaat: meerdere kaarten kunnen vlak na elkaar laden en elk hun
  // standaardkeuze bewaren — zonder deze ref zou de ene de andere overschrijven
  const resRef = useRef(res);
  resRef.current = res;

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
      set("omgevingscheck")(nieuw);
    } catch (e) {
      if (!ac.signal.aborted) setFout((e && e.message) || String(e));
    } finally {
      if (ctl.current === ac) setBezig(false);
    }
  }

  const zetKaartInRapport = (key, aan) => {
    const huidig = resRef.current;
    if (!huidig) return;
    const nieuw = { ...huidig, kaarten: { ...(huidig.kaarten || {}), [key]: { inRapport: aan } } };
    resRef.current = nieuw;
    set("omgevingscheck")(nieuw);
  };
  // eerste keer geladen: bij een aandachtspunt staat de kaart standaard in het verslag
  const kaartIsGeladen = (key) => {
    setKaartGeladen((g) => (g[key] ? g : { ...g, [key]: true }));
    const huidig = resRef.current;
    const c = huidig && huidig.checks && huidig.checks.find((x) => x.key === key);
    if (c && c.status === STATUS.AANDACHT && !(huidig.kaarten && huidig.kaarten[key])) zetKaartInRapport(key, true);
  };
  const zetInRapport = (key, aan) => set("omgevingscheck")({ ...res, checks: res.checks.map((c) => (c.key === key ? { ...c, inRapport: aan } : c)) });
  const neemOver = (lijst) => Object.entries(wijzigingenVoor(lijst)).forEach(([k, v]) => set(k)(v));

  const hoort = checkHoortBijPerceel(res, d);
  const andereCapakey = res && res.perceel && normCapakey(d.capakey) && normCapakey(d.capakey) !== normCapakey(res.perceel.capakey);
  const voorstellen = hoort ? voorstellenUitCheck(res) : [];
  const open_ = voorstellen.filter((v) => !voorstelToegepast(d, v));
  const checks = (res && res.checks) || [];
  const lf = res && res.luchtfotos;
  const fotos = lf && lf.fotos ? (alleFotos ? lf.fotos : lf.fotos.slice(-6)) : [];
  const p = res && res.perceel;
  const kaarten = hoort ? kaartenVoor(res) : [];
  const kaartVan = (key) => kaarten.find((k) => k.key === key);
  const kaartPropsVoor = (key) => {
    const kaart = kaartVan(key);
    return kaart ? {
      kaart, geladen: !!kaartGeladen[key], onGeladen: kaartIsGeladen,
      inRapport: kaartInRapport(res, key), onRapport: (aan) => zetKaartInRapport(key, aan), onVergroot: () => setVergroot(key),
    } : null;
  };

  return (
    <div className="mb-8 omgevingscheck">
      <div className="flex items-center gap-2.5 mb-2">
        <MapPin size={15} style={{ color: ACCENT, flexShrink: 0 }} />
        <h3 style={{ fontFamily: SANS, fontSize: 16, color: INK, fontWeight: 600, letterSpacing: "-0.01em", whiteSpace: "nowrap" }}>Omgevingscheck</h3>
        <span aria-hidden="true" style={{ flex: 1, height: 1, background: LINE, marginLeft: 4 }} />
      </div>
      <p className="text-xs mb-3" style={{ color: INK_SOFT }}>
        Openbare gegevens van de Vlaamse overheid voor dit perceel: overstroming, bestemming, rooilijn, voorkooprecht, erfgoed,
        geluid, ontsluiting, Mobiscore, bodem en natuur — met luchtfoto's per jaar. Voorstellen voor de velden hieronder neem je zelf over.
      </p>

      <div className="flex flex-wrap gap-2 mb-3">
        <input style={{ ...inputStyle, flex: "1 1 260px", width: "auto" }} value={invoer} onChange={(e) => setInvoer(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); uitvoeren(); } }}
          placeholder="CaPaKey (bv. 46026B0581/00C000) of adres" disabled={bezig} aria-label="CaPaKey of adres voor de omgevingscheck" />
        <button type="button" onClick={uitvoeren} disabled={bezig || !invoer.trim()}
          className="inline-flex items-center gap-2 rounded px-4 py-2 text-sm"
          style={{ background: ACCENT, color: ACCENT_CONTRAST, fontWeight: 600, opacity: bezig || !invoer.trim() ? 0.55 : 1 }}>
          {bezig ? <Loader2 size={14} className="animate-spin" /> : res ? <RefreshCw size={14} /> : null}
          {bezig ? "Bezig…" : res ? "Opnieuw uitvoeren" : "Check uitvoeren"}
        </button>
      </div>
      {!normCapakey(invoer) && invoer.trim() && !bezig && (
        <p className="text-xs -mt-1.5 mb-3" style={{ color: INK_SOFT }}>Zonder CaPaKey zoekt de check het perceel op via het adres; een CaPaKey is betrouwbaarder.</p>
      )}

      {fout && <div className="oc-melding text-sm mb-3" data-s="aandacht" role="alert">{fout}</div>}

      {bezig && (
        <div className="oc-blok text-sm mb-3" aria-live="polite">
          {CHECKS.map((c) => (
            <div key={c.key} className="flex items-center gap-2 py-0.5">
              <Teken s={voortgang[c.key]} vaag={!voortgang[c.key]} />
              <span style={{ color: voortgang[c.key] ? INK : INK_SOFT }}>{c.titel}</span>
            </div>
          ))}
        </div>
      )}

      {res && !bezig && !hoort && (
        <div className="oc-melding text-sm mb-3" data-s="aandacht">
          {andereCapakey
            ? <>Het bewaarde resultaat hoort bij perceel <strong>{p?.capakey}</strong>, niet bij de CaPaKey van dit pand (<strong>{normCapakey(d.capakey)}</strong>).</>
            : <>Het bewaarde resultaat hoort bij een ander pand van dit dossier (perceel {p?.capakey}).</>}
          {" "}Voer de check opnieuw uit — tot dan doet ze geen voorstellen en staat ze niet in het verslag.
        </div>
      )}

      {res && !bezig && hoort && p && (
        <>
          <div className="oc-blok text-sm mb-3">
            <div>
              <strong>Perceel {p.capakey}</strong>
              {p.gemeente ? ` · ${p.gemeente}` : ""}
              {afdelingNaam(p.afdeling) && afdelingNaam(p.afdeling) !== p.gemeente ? ` (afd. ${afdelingNaam(p.afdeling)})` : ""}
              {p.oppervlakte ? ` · ± ${p.oppervlakte.toLocaleString("nl-BE")} m² (berekend)` : ""}
            </div>
            {p.adressen?.length > 0 && <div style={{ color: INK_SOFT }}>{p.adressen.join(" · ")}</div>}
            <div className="text-xs" style={{ color: INK_SOFT }}>Uitgevoerd op {datumNL(res.uitgevoerdOp)}</div>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {STATUS_VOLGORDE.filter((s) => res.telling?.[s]).map((s) => (
                <span key={s} className="oc-chip" data-s={s}>{STATUS_INFO[s].teken} {res.telling[s]} {STATUS_INFO[s].label.toLowerCase()}</span>
              ))}
            </div>
          </div>

          {voorstellen.length > 0 && (
            <div className="oc-voorstellen mb-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="text-sm" style={{ fontWeight: 600, color: INK }}>Voorstellen voor de velden</div>
                {open_.length > 1 && (
                  <button type="button" className="text-xs underline" style={{ color: ACCENT, fontWeight: 600 }} onClick={() => neemOver(open_)}>
                    Alle {open_.length} voorstellen overnemen
                  </button>
                )}
              </div>
              <div className="oc-voorstel-tabel">
                {voorstellen.map((v) => {
                  const klaar = voorstelToegepast(d, v);
                  const nu = String(d[v.veld] ?? "").trim();
                  return (
                    <div key={v.veld} className="oc-voorstel-rij">
                      <div className="text-xs" style={{ color: INK_SOFT }}>
                        {v.label}{v.tab === "ligging" ? " (tabblad Ligging)" : ""}
                      </div>
                      <div className="text-sm" style={{ color: INK }}>
                        <strong>{v.waarde === "Andere" && v.extra ? `Andere: ${v.extra.gewestplanAndere}` : v.veld === "mobiscore" ? `${v.waarde.replace(".", ",")}/10` : v.waarde}</strong>
                        {v.toelichting && <span className="block text-xs" style={{ color: INK_SOFT }}>{v.toelichting}</span>}
                      </div>
                      <div className="oc-voorstel-actie">
                        {klaar ? (
                          <span className="inline-flex items-center gap-1 text-xs" style={{ color: "var(--ok)" }}><Check size={13} /> Ingevuld</span>
                        ) : (
                          <>
                            <span className="text-xs" style={{ color: INK_SOFT }}>nu: {nu || "— kies —"}</span>
                            <button type="button" className="oc-overnemen" onClick={() => neemOver([v])}>Overnemen</button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {RUBRIEKEN.map((r) => {
            const lijst = checks.filter((c) => c.rubriek === r);
            if (!lijst.length) return null;
            return (
              <section key={r} className="mb-2">
                <h4 className="oc-rubriek">{r}</h4>
                {lijst.map((c) => (
                  <CheckKaart key={c.key} c={c} open={!!open[c.key]}
                    onToggle={() => setOpen((o) => ({ ...o, [c.key]: !o[c.key] }))}
                    onRapport={(aan) => zetInRapport(c.key, aan)} kaartProps={kaartPropsVoor(c.key)} />
                ))}
              </section>
            );
          })}

          {kaarten.length > 0 && (
            <section className="mb-2">
              <h4 className="oc-rubriek">Kaarten</h4>
              <p className="text-xs mb-2" style={{ color: INK_SOFT }}>
                Per check de themakaart rond het perceel (rode lijn). Klik om te vergroten en de legende te zien.
              </p>
              <div className="oc-kaart-grid">
                {kaarten.map((k) => {
                  const c = checks.find((x) => x.key === k.key);
                  return (
                    <figure key={k.key} className="oc-kaart-tegel">
                      <button type="button" className="oc-tk-knop" onClick={() => setVergroot(k.key)} title={`${c.titel} — klik om te vergroten`}>
                        <ThemaKaartBeeld kaart={k} onGeladen={kaartIsGeladen} klein />
                      </button>
                      <figcaption className="flex items-start gap-1.5 mt-1">
                        <Teken s={c.status} />
                        <span className="text-xs" style={{ color: INK, minWidth: 0 }}>
                          <span className="block" style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{c.titel}</span>
                          {kaartGeladen[k.key] && (
                            <label className="oc-vink" style={{ padding: 0 }}>
                              <input type="checkbox" checked={kaartInRapport(res, k.key)} onChange={(e) => zetKaartInRapport(k.key, e.target.checked)} />
                              <span>In rapport</span>
                            </label>
                          )}
                        </span>
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            </section>
          )}

          {fotos.length > 0 && (
            <section className="mb-2">
              <h4 className="oc-rubriek">Luchtfoto's per jaar</h4>
              <p className="text-xs mb-2" style={{ color: INK_SOFT }}>
                Handig om te zien wanneer bijgebouwen, een veranda of verhardingen verschenen. Rode lijn: perceelgrens.
              </p>
              <div className="oc-foto-grid">
                {fotos.map((f) => <Luchtfoto key={f.laag} foto={f} lf={lf} onClick={() => setFotoIndex(lf.fotos.indexOf(f))} />)}
              </div>
              <div className="flex flex-wrap items-center mt-2" style={{ columnGap: 20, rowGap: 6 }}>
                {lf.fotos.length > 6 && (
                  <button type="button" className="text-xs underline" style={{ color: ACCENT }} onClick={() => setAlleFotos((a) => !a)}>
                    {alleFotos ? "Toon enkel de laatste jaren" : `Toon alle jaren (${lf.fotos[0].jaar}–${lf.fotos[lf.fotos.length - 1].jaar})`}
                  </button>
                )}
                <label className="oc-vink" style={{ padding: 0 }}>
                  <input type="checkbox" checked={res.luchtfotoInRapport !== false}
                    onChange={(e) => set("omgevingscheck")({ ...res, luchtfotoInRapport: e.target.checked })} />
                  <span>Recentste luchtfoto ({lf.fotos[lf.fotos.length - 1].jaar}) in het rapport</span>
                </label>
              </div>
            </section>
          )}

          <p className="text-xs mt-2" style={{ color: INK_SOFT }}>
            Bronnen geraadpleegd op {datumNL(res.uitgevoerdOp)}. Deze gegevens komen uit openbare databanken en vervangen de
            vastgoedinlichtingen, het bodemattest, het EPC en andere verplichte attesten niet.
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
