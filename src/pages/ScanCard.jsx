import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box, Button, Typography, CircularProgress, Alert, Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, Autocomplete, Checkbox, FormControlLabel, Chip, IconButton, MenuItem,
} from '@mui/material';
import CameraAltIcon from '@mui/icons-material/CameraAlt';
import PhotoLibraryIcon from '@mui/icons-material/PhotoLibrary';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { extractBusinessCard, listParties, createContact, createStandaloneContact, getContact, updateContact, uploadPartyLogo, retainCardImage, listEvents, eventAssociate } from '../api/crmApi';
import LogoCropDialog, { cropToPng } from '../components/LogoCropDialog';
import CardEdgesDialog from '../components/CardEdgesDialog';
import PartyLogo from '../components/PartyLogo';
import BusinessCardsDialog from '../components/BusinessCardsDialog';
import { colors as c } from '../theme';

const EMPTY = { first_name: '', last_name: '', title: '', email: '', phone: '', phone_office: '', notes: '' };

function partyLabel(p) { return p?.legal_name || ''; }

// Fields the card can add to an existing contact, in display order.
const MERGE_FIELDS = [
  ['first_name', 'First'], ['last_name', 'Last'], ['title', 'Title'], ['email', 'Email'],
  ['phone', 'Mobile'], ['phone_office', 'Office'], ['notes', 'Notes'],
];
const norm = (v) => String(v ?? '').trim();
/** What date do we actually KNOW for this card? exact typed day -> 'day'; single-day event -> that day; multi-day/partial event dates -> 'event' (day not recorded); else 'unknown'. Never today's date. */
function resolveObserved(explicit, ev) {
  if (explicit) return { on: explicit, precision: 'day' };
  const s = ev && ev.start_date; const e = ev && ev.end_date;
  if (s && e && s === e) return { on: s, precision: 'day' };
  if (s || e) return { on: null, precision: 'event' };
  return { on: null, precision: 'unknown' };
}
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// Session defaults for a batch of cards (e.g. a trade show, or cards scanned days later): kept in sessionStorage so they survive "Scan another".
function loadSession() {
  // 2026-12-31: `date` is ONLY an exact day the user typed (default blank). It is never pre-filled with today's date or an event's first day -- see resolveObserved().
  try { return { event: '', eventId: null, eventStart: null, eventEnd: null, date: '', retain: false, ...JSON.parse(sessionStorage.getItem('scanCardSession2') || '{}') }; } catch { return { event: '', eventId: null, eventStart: null, eventEnd: null, date: '', retain: false }; }
}

/**
 * Business-card reader (2026-12-18). Photo -> backend vision extraction -> confirmation popup where every field and the
 * target party (typing-search dropdown) are editable -> existing contact-create endpoints. Optional ?partyId=&partyName=
 * pre-selects the party (used by the "Scan card" button on a party page).
 */
export default function ScanCard() {
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  const presetParty = useMemo(() => (sp.get('partyId')
    ? { party_id: Number(sp.get('partyId')), legal_name: sp.get('partyName') || `Party ${sp.get('partyId')}` } : null), [sp]);

  const camRef = useRef(null);
  const libRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [isPrimary, setIsPrimary] = useState(false);
  const [cardCompany, setCardCompany] = useState('');
  const [candidates, setCandidates] = useState([]);
  const [dupes, setDupes] = useState([]);
  const [party, setParty] = useState(null);
  const [partyInput, setPartyInput] = useState('');
  const [partyOptions, setPartyOptions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [done, setDone] = useState(null);
  const lastRetained = useRef(null);                         // contact id of the card photo retained by the last save (for the "View card" button)
  const [cardsFor, setCardsFor] = useState(null);
  // "Add to existing contact" (2026-12-31): merge the scanned fields into a possible-duplicate contact instead of creating a new one.
  const [merge, setMerge] = useState(null);          // { existing, sel: {field: bool}, loading }
  const [mergeError, setMergeError] = useState('');
  const [mergeSaving, setMergeSaving] = useState(false);
  // Logo capture (2026-12-31): the model proposes a box around the logo; the user confirms, adjusts the crop, or skips.
  const [session, setSession] = useState(loadSession);          // { event, date, retain } -- applied to every card scanned in this session
  const [cardFile, setCardFile] = useState(null);
  const [cardCorners, setCardCorners] = useState(null);         // model-detected card corners (fractions, reading order) -> server straightens the kept photo
  const [backFile, setBackFile] = useState(null);                // optional back of the card (retained with the front)
  const backRef = useRef(null);
  // Events (2026-12-31): the session picks an existing Event party once; each card may override it. A card never implies we met the person.
  const [eventOptions, setEventOptions] = useState([]);
  const [cardEvent, setCardEvent] = useState(undefined);            // undefined = follow the session event; null = no event for this card; object = override
  const [linkCompany, setLinkCompany] = useState(true);
  const [linkContact, setLinkContact] = useState(true);
  const [metPersonally, setMetPersonally] = useState(false);
  useEffect(() => { listEvents().then((d) => setEventOptions(d.events || [])).catch(() => {}); }, []);
  const effectiveEvent = cardEvent !== undefined ? cardEvent
    : (session.eventId ? { party_id: session.eventId, legal_name: session.event, start_date: session.eventStart, end_date: session.eventEnd } : null);
  const [cardDate, setCardDate] = useState('');                   // exact day for THIS card ('' = follow the session date / event dates)
  const obs = resolveObserved(cardDate || session.date, effectiveEvent);
  const pickSessionEvent = (ev) => setSession((s) => {
    const n = ev && typeof ev === 'object'
      ? { ...s, eventId: ev.party_id, event: ev.legal_name, eventStart: ev.start_date || null, eventEnd: ev.end_date || null, date: '' }
      : { ...s, eventId: null, eventStart: null, eventEnd: null, event: typeof ev === 'string' ? ev : '' };
    try { sessionStorage.setItem('scanCardSession2', JSON.stringify(n)); } catch { /* ignore */ }
    return n;
  });
  const [cardSrc, setCardSrc] = useState('');                    // EXIF-corrected image the model saw (data URL); logo box is relative to it
  const [logoInfo, setLogoInfo] = useState(null);                // { kind, name, bbox, confidence } from the model, or null
  const [logoBox, setLogoBox] = useState(null);
  const [logoRot, setLogoRot] = useState(0);
  const [logoAngle, setLogoAngle] = useState(0);                 // fine straightening (degrees); the logo box is relative to the straightened card
  const [logoPad, setLogoPad] = useState(0.04);                   // the model's box gets a little padding; a hand-adjusted crop gets none
  const [logoThumb, setLogoThumb] = useState('');
  const [logoUse, setLogoUse] = useState(false);
  const [logoMode, setLogoMode] = useState('keep_existing');     // keep_existing | replace
  const [brandOk, setBrandOk] = useState(false);                 // a represented-brand logo is only saved when explicitly confirmed
  const [cropOpen, setCropOpen] = useState(false);
  const [edgesOpen, setEdgesOpen] = useState(false);
  const setSess = (k, v) => setSession((s) => { const n = { ...s, [k]: v }; try { sessionStorage.setItem('scanCardSession2', JSON.stringify(n)); } catch { /* ignore */ } return n; });

  // Re-render the crop thumbnail whenever the box / rotation changes.
  useEffect(() => {
    let alive = true;
    if (!cardSrc || !logoBox) { setLogoThumb(''); return undefined; }
    cropToPng(cardSrc, logoBox, logoRot, logoPad, logoAngle).then((r) => { if (alive) setLogoThumb(r.url); }).catch(() => { if (alive) setLogoThumb(''); });
    return () => { alive = false; };
  }, [cardSrc, logoBox, logoRot, logoPad, logoAngle]);

  // Typing-search: debounce the party list query; with no typed text, show the suggested candidates.
  useEffect(() => {
    if (!open) return undefined;
    const term = partyInput.trim();
    if (!term || (party && term === partyLabel(party))) { setPartyOptions(candidates); return undefined; }
    let alive = true;
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const data = await listParties({ q: term, limit: 15 });
        if (alive) setPartyOptions(data.parties || data.results || (Array.isArray(data) ? data : []));
      } catch { if (alive) setPartyOptions([]); } finally { if (alive) setSearching(false); }
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [partyInput, open, candidates, party]);

  const setF = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(''); setDone(null); setPreview(URL.createObjectURL(file)); setBusy(true); setCardFile(file); setBackFile(null); setCardEvent(undefined); setCardDate(''); setMerge(null); setMergeError(''); setLinkCompany(true); setLinkContact(true); setMetPersonally(false);
    try {
      const data = await extractBusinessCard(file);
      const f = data.fields || {};
      setForm({
        first_name: f.first_name || '', last_name: f.last_name || '', title: f.title || '', email: f.email || '',
        phone: f.phone || '', phone_office: f.phone_office || '', notes: f.notes || '',
      });
      setCardCompany(f.company_name || '');
      const cands = data.party_candidates || [];
      setCandidates(cands);
      setDupes(data.possible_duplicates || []);
      const pick = presetParty || cands.find((p) => p.party_id === data.suggested_party_id) || null;
      setParty(pick); setPartyInput(pick ? partyLabel(pick) : '');
      setIsPrimary(false); setSaveError('');
      const lg = data.logo || null;
      setCardSrc(data.card_preview || ''); setCardCorners(data.corners || null); setLogoInfo(lg); setLogoBox(lg ? lg.bbox : null); setLogoRot(0); setLogoAngle(0); setLogoPad(0.04);
      setLogoUse(false);   // never pre-ticked: the model's box is sometimes wrong (background/desk) -- the user checks the preview first setLogoMode('keep_existing'); setBrandOk(false);
      setOpen(true);
    } catch (err) {
      setError(err.message || 'Could not read the card');
    } finally { setBusy(false); }
  }

  async function save(withoutParty = false) {
    setSaving(true); setSaveError('');
    const body = { ...form, is_primary: !withoutParty && isPrimary };
    const meta = metLine();
    if (meta) body.notes = [norm(body.notes), meta].filter(Boolean).join('\n');
    Object.keys(body).forEach((k) => { if (typeof body[k] === 'string') body[k] = body[k].trim() || null; });
    try {
      let res;
      if (withoutParty || !party) res = await createStandaloneContact(body);
      else res = await createContact(party.party_id, body);
      const warnings = await afterSave(res?.contact_id, withoutParty ? null : party?.party_id);
      setDone({ name: [form.first_name, form.last_name].filter(Boolean).join(' '), party: withoutParty ? null : party, warnings, cardContactId: lastRetained.current });
      setOpen(false); setPreview('');
    } catch (err) { setSaveError(err.message || 'Save failed'); } finally { setSaving(false); }
  }

  // "Met at <event> on <date>" line from the session defaults (the date is always recorded so cards scanned days later keep the real meeting date).
  function metLine() {
    const evName = norm(effectiveEvent?.legal_name || session.event);
    if (!evName) return '';
    // Only an explicit confirmation says we met; otherwise just record where the card was obtained.
    const what = metPersonally ? 'Met' : 'Card obtained';
    if (obs.precision === 'day') return `${what} at ${evName} on ${obs.on}`;
    if (obs.precision === 'event') return `${what} at ${evName} (day not recorded; event dates ${[effectiveEvent?.start_date, effectiveEvent?.end_date].filter(Boolean).join(' to ')})`;
    return `${what} at ${evName} (date not recorded)`;
  }

  // Post-save extras: save the logo to the party (explicit choices only) and optionally retain the card photo. Never blocks the contact save.
  async function afterSave(contactId, partyId) {
    const warnings = [];
    lastRetained.current = null;
    if (logoUse && partyId && logoThumb && logoBox && (logoInfo?.kind !== 'brand' || brandOk)) {
      try {
        const { blob } = await cropToPng(cardSrc, logoBox, logoRot, logoPad, logoAngle);
        const r = await uploadPartyLogo(partyId, blob, { mode: logoMode, sourceKind: 'business_card', contactId, representedBrand: logoInfo?.kind === 'brand', notes: logoInfo?.name ? `Card logo: ${logoInfo.name}` : undefined });
        if (r.action === 'duplicate') warnings.push('That logo was already saved for this party.');
        else if (r.action === 'kept_existing') warnings.push('The party already had a logo - kept it and stored this one as an alternative.');
      } catch (err) { warnings.push(`Logo not saved: ${err.message}`); }
    }
    if (session.retain && cardFile) {
      try {
        // Snapshot = what this card said (as confirmed on screen): kept as history even if a newer card changes the contact's current fields.
        const snapshot = { ...form, employer_name: norm(cardCompany) || party?.legal_name || '' };
        await retainCardImage(cardFile, { back: backFile, contactId, partyId, eventName: norm(effectiveEvent?.legal_name || session.event) || undefined, metOn: obs.on || undefined, observedPrecision: obs.precision, snapshot, corners: cardCorners,
          eventPartyId: effectiveEvent?.party_id, metPersonally, linkCompany, linkContact });
        lastRetained.current = contactId || null;
      }
      catch (err) { warnings.push(`Card photo not retained: ${err.message}`); }
    } else if (effectiveEvent?.party_id && contactId) {
      try { await eventAssociate(effectiveEvent.party_id, { contactId, partyId, met: metPersonally, linkCompany, linkContact, title: form.title, observedOn: obs.on || undefined, observedPrecision: obs.precision }); }
      catch (err) { warnings.push(`Event not linked: ${err.message}`); }
    }
    return warnings;
  }

  async function startMerge(d) {
    setMergeError('');
    setMerge({ id: d.contact_id, existing: null, sel: {}, loading: true });
    try {
      const ex = await getContact(d.contact_id);
      const sel = {};
      MERGE_FIELDS.forEach(([k]) => {
        const nv = norm(form[k]); const ov = norm(ex[k]);
        // Pre-tick only what fills a blank (or appends notes); a differing value must be ticked deliberately.
        if (nv && nv !== ov) sel[k] = !ov || k === 'notes';
      });
      setMerge({ id: d.contact_id, existing: ex, sel, loading: false });
    } catch (err) { setMerge(null); setSaveError(err.message || 'Could not load that contact'); }
  }

  async function saveMerge() {
    const { existing, sel } = merge;
    const body = {};
    MERGE_FIELDS.forEach(([k]) => {
      if (!sel[k]) return;
      const nv = norm(form[k]);
      body[k] = k === 'notes' && norm(existing.notes) ? `${norm(existing.notes)}\n${nv}` : nv;
    });
    const meta = metLine();
    if (meta && body.notes) body.notes = `${body.notes}\n${meta}`;
    if (Object.keys(body).length === 0) { setMergeError('Tick at least one field to add.'); return; }
    setMergeSaving(true); setMergeError('');
    try {
      await updateContact(existing.contact_id, body);
      const warnings = await afterSave(existing.contact_id, existing.party_id);
      setDone({ name: [existing.first_name, existing.last_name].filter(Boolean).join(' '), party: existing.party_id ? { party_id: existing.party_id, legal_name: existing.party_legal_name } : null, updated: true, warnings, cardContactId: lastRetained.current });
      setMerge(null); setOpen(false); setPreview('');
    } catch (err) { setMergeError(err.message || 'Update failed'); } finally { setMergeSaving(false); }
  }

  const hasName = form.first_name.trim() || form.last_name.trim() || form.email.trim();

  return (
    <Box sx={{ p: 2, overflow: 'auto', height: '100%' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.5, ml: -1 }}>
        <IconButton aria-label="Back" size="small" onClick={() => navigate(-1)}><ArrowBackIcon /></IconButton>
        <Typography sx={{ fontWeight: 700, fontSize: 18 }}>Scan business card</Typography>
      </Box>
      <Typography sx={{ color: c.muted, fontSize: 13, mb: 2 }}>
        Take a photo of a card. The info is read automatically, then you confirm the contact and the party it goes under.
        {presetParty ? ` Target party: ${presetParty.legal_name}.` : ''}
      </Typography>

      <Box sx={{ border: `1px solid ${c.border}`, borderRadius: 1, p: 1.25, mb: 2 }}>
        <Typography sx={{ fontSize: 12, color: c.muted, mb: 0.75 }}>Session defaults - applied to every card you scan until you change them</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 150px', gap: 1 }}>
          <Autocomplete size="small" freeSolo options={eventOptions} value={session.eventId ? { party_id: session.eventId, legal_name: session.event } : (session.event || null)}
            getOptionLabel={(o) => (typeof o === 'string' ? o : `${o.legal_name}${o.start_date ? ` (${o.start_date.slice(0, 4)})` : ''}`)}
            isOptionEqualToValue={(o, v) => o.party_id === v.party_id}
            onChange={(e, v) => pickSessionEvent(v)} onInputChange={(e, v, reason) => { if (reason === 'input' && !session.eventId) setSess('event', v); }}
            renderInput={(params) => <TextField {...params} label="Event (optional)" placeholder="Pick a CRM event, e.g. PBIOS 2023" />} />
          <TextField size="small" label="Date met (optional)" type="date" InputLabelProps={{ shrink: true }} value={session.date} onChange={(e) => setSess('date', e.target.value)}
            inputProps={{ min: session.eventStart || undefined, max: session.eventEnd || undefined }}
            helperText={session.date ? 'Exact day for every card' : (resolveObserved('', session.eventId ? { start_date: session.eventStart, end_date: session.eventEnd } : null).precision === 'day'
              ? `Single-day event: ${session.eventStart}` : session.eventId && (session.eventStart || session.eventEnd)
                ? `Leave blank if the day is unknown (event ${[session.eventStart, session.eventEnd].filter(Boolean).join(' to ')}); pick a day only if known`
                : 'Blank = date not recorded')} />
        </Box>
        <FormControlLabel sx={{ mt: 0.25 }} control={<Checkbox size="small" checked={!!session.retain} onChange={(e) => setSess('retain', e.target.checked)} />}
          label={<Typography sx={{ fontSize: 13 }}>Keep the card photo with the contact (view it later under the party/contact "Cards")</Typography>} />
      </Box>

      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
      <input ref={libRef} type="file" accept="image/*" hidden onChange={onFile} />
      <Box sx={{ display: 'flex', gap: 1, flexDirection: 'column' }}>
        <Button variant="contained" size="large" startIcon={<CameraAltIcon />} disabled={busy} onClick={() => camRef.current?.click()}>
          Take photo
        </Button>
        <Button variant="outlined" startIcon={<PhotoLibraryIcon />} disabled={busy} onClick={() => libRef.current?.click()}>
          Choose from library
        </Button>
      </Box>

      {busy && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mt: 2 }}>
          <CircularProgress size={22} /><Typography>Reading card...</Typography>
        </Box>
      )}
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      {preview && !open && !done && <Box component="img" src={preview} alt="card" sx={{ mt: 2, width: '100%', borderRadius: 1, opacity: busy ? 0.5 : 1 }} />}
      {done && (
        <Alert severity="success" sx={{ mt: 2 }}>
          {done.updated ? 'Updated' : 'Added'} {done.name || 'contact'}{done.party ? (done.updated ? ` (${done.party.legal_name})` : ` to ${done.party.legal_name}`) : ' (no party)'}.
          {(done.warnings || []).map((w) => <Typography key={w} sx={{ fontSize: 12, mt: 0.5 }}>{w}</Typography>)}
          <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
            {done.party && <Button size="small" onClick={() => navigate(`/parties/${done.party.party_id}`)}>Open party</Button>}
            {done.cardContactId && <Button size="small" onClick={() => setCardsFor({ contactId: done.cardContactId, title: done.name })}>View card</Button>}
            <Button size="small" onClick={() => camRef.current?.click()}>Scan another</Button>
          </Box>
        </Alert>
      )}

      <BusinessCardsDialog open={!!cardsFor} onClose={() => setCardsFor(null)} contactId={cardsFor?.contactId} title={cardsFor?.title} />
      <Dialog open={open} fullWidth maxWidth="sm" onClose={() => !saving && setOpen(false)}>
        <DialogTitle sx={{ pb: 0.5 }}>Confirm new contact</DialogTitle>
        <DialogContent>
          {preview && <Box component="img" src={preview} alt="card" sx={{ width: '100%', maxHeight: 140, objectFit: 'contain', borderRadius: 1, mb: 1.5, bgcolor: '#0001' }} />}
          {(eventOptions.length > 0 || effectiveEvent) && (
            <Box sx={{ mb: 1.5, border: `1px solid ${c.border}`, borderRadius: 1, p: 1 }}>
              <Autocomplete size="small" options={eventOptions} value={effectiveEvent && effectiveEvent.party_id ? effectiveEvent : null}
                getOptionLabel={(o) => `${o.legal_name}${o.start_date ? ` (${o.start_date.slice(0, 4)})` : ''}`}
                isOptionEqualToValue={(o, v) => o.party_id === v.party_id}
                onChange={(e, v) => { setCardEvent(v || null); setCardDate(''); }}
                renderInput={(params) => <TextField {...params} label="Event for this card" placeholder={session.eventId ? 'Session default - change or clear' : 'None'} />} />
              {effectiveEvent?.party_id && (
                <>
                  <TextField size="small" fullWidth sx={{ mt: 1 }} label="Date met / obtained (this card)" type="date" InputLabelProps={{ shrink: true }} value={cardDate} onChange={(e) => setCardDate(e.target.value)}
                    inputProps={{ min: effectiveEvent.start_date || undefined, max: effectiveEvent.end_date || undefined }}
                    helperText={cardDate ? 'Exact day for this card' : obs.precision === 'day' ? `Recorded as ${obs.on}` : obs.precision === 'event'
                      ? `Day not recorded - the event runs ${[effectiveEvent.start_date, effectiveEvent.end_date].filter(Boolean).join(' to ')}. Pick the day only if you know it.` : 'Date not recorded'} />
                  <FormControlLabel control={<Checkbox size="small" checked={linkCompany} onChange={(e) => setLinkCompany(e.target.checked)} />}
                    label={<Typography sx={{ fontSize: 13 }}>Associate the company with this event</Typography>} />
                  <FormControlLabel control={<Checkbox size="small" checked={linkContact} onChange={(e) => setLinkContact(e.target.checked)} />}
                    label={<Typography sx={{ fontSize: 13 }}>Associate this contact with this event</Typography>} />
                  <FormControlLabel control={<Checkbox size="small" checked={metPersonally} onChange={(e) => setMetPersonally(e.target.checked)} />}
                    label={<Typography sx={{ fontSize: 13 }}>I personally met this person (a card alone does not count)</Typography>} />
                </>
              )}
            </Box>
          )}
          {session.retain && cardSrc && (
            <Box sx={{ mb: 1, display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Button size="small" variant="outlined" onClick={() => setEdgesOpen(true)}>Adjust card edges</Button>
              <Typography sx={{ fontSize: 12, color: c.muted }}>{cardCorners ? 'Card edges found automatically - check them' : 'No card edges found - set them by hand (optional)'}</Typography>
            </Box>
          )}
          {session.retain && (
            <Box sx={{ mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
              <input ref={backRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { setBackFile(e.target.files?.[0] || null); e.target.value = ''; }} />
              <Button size="small" variant="outlined" onClick={() => backRef.current?.click()}>{backFile ? 'Retake back of card' : 'Add back of card (optional)'}</Button>
              {backFile && <Typography sx={{ fontSize: 12, color: c.muted }}>Back captured</Typography>}
            </Box>
          )}

          <Autocomplete
            sx={{ mt: 0.5 }}
            options={partyOptions}
            value={party}
            loading={searching}
            filterOptions={(x) => x}
            getOptionLabel={partyLabel}
            isOptionEqualToValue={(a, b) => a.party_id === b.party_id}
            onChange={(_e, v) => setParty(v)}
            inputValue={partyInput}
            onInputChange={(_e, v) => setPartyInput(v)}
            noOptionsText={partyInput.trim() ? 'No matching parties' : 'Type to search parties'}
            renderOption={(props, p) => (
              <li {...props} key={p.party_id}>
                <Box>
                  <Typography sx={{ fontSize: 14 }}>{p.legal_name}</Typography>
                  <Typography sx={{ fontSize: 11, color: c.muted }}>
                    {[(Array.isArray(p.roles) ? p.roles.join(', ') : ''), p.reason].filter(Boolean).join(' - ')}
                  </Typography>
                </Box>
              </li>
            )}
            renderInput={(params) => (
              <TextField {...params} size="small" label="Add to party" required
                helperText={cardCompany ? `Card says: ${cardCompany}` : undefined}
                InputProps={{ ...params.InputProps, endAdornment: <>{searching ? <CircularProgress size={16} /> : null}{params.InputProps.endAdornment}</> }} />
            )}
          />
          {!party && candidates.length === 0 && !presetParty && (
            <Alert severity="warning" sx={{ mt: 1 }}>No matching party found - search for one above, or save without a party.</Alert>
          )}
          {party && candidates.find((x) => x.party_id === party.party_id)?.reason && (
            <Chip size="small" sx={{ mt: 0.75 }} label={`Suggested: ${candidates.find((x) => x.party_id === party.party_id).reason}`} />
          )}

          {logoInfo && logoBox ? (
            <Box sx={{ mt: 1.5, p: 1, border: `1px solid ${c.border}`, borderRadius: 1 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                <Box sx={{ width: 84, height: 56, bgcolor: '#fff', borderRadius: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, border: '1px solid #0002' }}>
                  {logoThumb ? <Box component="img" src={logoThumb} alt="logo crop" sx={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} /> : <CircularProgress size={16} />}
                </Box>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography sx={{ fontSize: 13, fontWeight: 600 }}>Logo found{logoInfo.name ? `: ${logoInfo.name}` : ''} - check the crop below</Typography>
                  <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', mt: 0.25 }}>
                    <Chip size="small" label={logoInfo.kind === 'brand' ? 'Represented brand' : 'Employer logo'} color={logoInfo.kind === 'brand' ? 'warning' : 'default'} />
                    <Chip size="small" variant="outlined" label={`${Math.round((logoInfo.confidence || 0) * 100)}% sure`} />
                  </Box>
                </Box>
              </Box>
              {logoInfo.kind === 'brand' && (
                <Alert severity="warning" sx={{ mt: 1, py: 0 }}>
                  This looks like a brand this person represents, not necessarily their employer.
                  <FormControlLabel control={<Checkbox size="small" checked={brandOk} onChange={(e) => setBrandOk(e.target.checked)} />}
                    label={<Typography sx={{ fontSize: 12 }}>It IS the logo of {party ? party.legal_name : 'the selected party'}</Typography>} />
                </Alert>
              )}
              <FormControlLabel control={<Checkbox size="small" checked={logoUse} onChange={(e) => setLogoUse(e.target.checked)} />}
                label={<Typography sx={{ fontSize: 13 }}>Save this logo to {party ? party.legal_name : 'the party'}</Typography>} />
              {logoUse && (
                <TextField select size="small" fullWidth value={logoMode} onChange={(e) => setLogoMode(e.target.value)} sx={{ mt: 0.5 }}
                  label="If the party already has a logo">
                  <MenuItem value="keep_existing">Keep the existing logo (store this one as an alternative)</MenuItem>
                  <MenuItem value="replace">Replace it (the old one is kept as history)</MenuItem>
                </TextField>
              )}
              {party && candidates.find((x) => x.party_id === party.party_id)?.logo_id && (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.75 }}>
                  <PartyLogo partyId={party.party_id} logoId={candidates.find((x) => x.party_id === party.party_id).logo_id} name={party.legal_name} size={32} />
                  <Typography sx={{ fontSize: 12, color: c.muted }}>Current logo for this party</Typography>
                </Box>
              )}
              <Box sx={{ display: 'flex', gap: 1, mt: 0.75 }}>
                <Button size="small" onClick={() => setCropOpen(true)}>Adjust crop</Button>
                <Button size="small" color="inherit" onClick={() => { setLogoUse(false); setLogoInfo(null); }}>No logo / skip</Button>
              </Box>
            </Box>
          ) : cardSrc ? (
            <Box sx={{ mt: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography sx={{ fontSize: 12, color: c.muted }}>No logo detected on this card.</Typography>
              <Button size="small" onClick={() => { setLogoInfo({ kind: 'employer', name: null, bbox: [0.1, 0.1, 0.3, 0.2], confidence: 0 }); setLogoBox([0.1, 0.1, 0.3, 0.2]); setCropOpen(true); }}>Select logo manually</Button>
            </Box>
          ) : null}

          {dupes.length > 0 && (
            <Alert severity="warning" sx={{ mt: 1.5 }}>
              Possible duplicate{dupes.length > 1 ? 's' : ''} - tick one to UPDATE that contact instead of creating a new one (nothing is saved until you press the button at the bottom):
              {dupes.map((d) => (
                <Box key={d.contact_id}>
                  <FormControlLabel
                    control={<Checkbox size="small" checked={merge?.id === d.contact_id} disabled={mergeSaving || saving}
                      onChange={(e) => (e.target.checked ? startMerge(d) : setMerge(null))} />}
                    label={<Typography sx={{ fontSize: 13 }}>
                      Update {[d.first_name, d.last_name].filter(Boolean).join(' ') || d.email} - {d.party_name || 'no party'}{d.email ? ` (${d.email})` : ''}
                    </Typography>} />
                </Box>
              ))}
            </Alert>
          )}
          {merge?.loading && <Box sx={{ display: 'flex', justifyContent: 'center', p: 1 }}><CircularProgress size={22} /></Box>}
          {merge?.existing && (
            <Box sx={{ mt: 1, p: 1, border: `1px solid ${c.border}`, borderRadius: 1 }}>
              <Typography sx={{ color: c.muted, fontSize: 12, mb: 0.5 }}>
                Ticked fields are written to the existing contact. Blanks are pre-ticked; a value that differs from what is saved is left unticked. Notes are appended. You can keep editing the card fields below.
              </Typography>
              {MERGE_FIELDS.filter(([k]) => norm(form[k]) && norm(form[k]) !== norm(merge.existing[k])).map(([k, label]) => (
                <Box key={k} sx={{ display: 'flex', alignItems: 'flex-start', borderBottom: `1px solid ${c.border}`, py: 0.25 }}>
                  <Checkbox size="small" checked={!!merge.sel[k]} onChange={(e) => setMerge((m) => ({ ...m, sel: { ...m.sel, [k]: e.target.checked } }))} />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontSize: 11, color: c.muted }}>{label}</Typography>
                    <Typography sx={{ fontSize: 14, wordBreak: 'break-word' }}>{norm(form[k])}</Typography>
                    {norm(merge.existing[k]) && <Typography sx={{ fontSize: 12, color: c.muted }}>{k === 'notes' ? 'Existing notes kept; this is added below them' : `Currently: ${norm(merge.existing[k])}`}</Typography>}
                  </Box>
                </Box>
              ))}
              {MERGE_FIELDS.every(([k]) => !norm(form[k]) || norm(form[k]) === norm(merge.existing[k])) && (
                <Alert severity="info" sx={{ mt: 1 }}>The card has nothing new for this contact.</Alert>
              )}
              {mergeError && <Alert severity="error" sx={{ mt: 1 }}>{mergeError}</Alert>}
            </Box>
          )}

          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, mt: 1.5 }}>
            <TextField size="small" label="First" value={form.first_name} onChange={setF('first_name')} />
            <TextField size="small" label="Last" value={form.last_name} onChange={setF('last_name')} />
            <TextField size="small" label="Title" value={form.title} onChange={setF('title')} sx={{ gridColumn: '1 / -1' }} />
            <TextField size="small" label="Email" type="email" value={form.email} onChange={setF('email')} sx={{ gridColumn: '1 / -1' }} />
            <TextField size="small" label="Mobile" value={form.phone} onChange={setF('phone')} />
            <TextField size="small" label="Office" value={form.phone_office} onChange={setF('phone_office')} />
            <TextField size="small" label="Notes" value={form.notes} onChange={setF('notes')} multiline minRows={2} sx={{ gridColumn: '1 / -1' }} />
          </Box>
          <FormControlLabel sx={{ mt: 0.5 }} control={<Checkbox size="small" checked={isPrimary} onChange={(e) => setIsPrimary(e.target.checked)} />}
            label="Make primary contact for this party" />
          {saveError && <Alert severity="error" sx={{ mt: 1 }}>{saveError}</Alert>}
        </DialogContent>
        <DialogActions sx={{ flexWrap: 'wrap', gap: 0.5 }}>
          <Button onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
          {!merge && <Button onClick={() => save(true)} disabled={saving || !hasName} color="inherit">Save without party</Button>}
          {merge ? (
            <Button variant="contained" onClick={saveMerge} disabled={mergeSaving || !merge.existing}>
              {mergeSaving ? <CircularProgress size={18} /> : 'Update existing contact'}
            </Button>
          ) : (
            <Button variant="contained" onClick={() => save(false)} disabled={saving || !party || !hasName}>
              {saving ? <CircularProgress size={18} /> : 'Add contact'}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      <CardEdgesDialog open={edgesOpen} src={cardSrc} corners={cardCorners} onCancel={() => setEdgesOpen(false)} onApply={(cs) => { setCardCorners(cs); setEdgesOpen(false); }} />

      <LogoCropDialog open={cropOpen} src={cardSrc} bbox={logoBox} rotate={logoRot} angle={logoAngle} onCancel={() => setCropOpen(false)}
        onApply={(b, r, a) => { setLogoBox(b); setLogoRot(r); setLogoAngle(a); setLogoPad(0); setLogoUse(true); setCropOpen(false); }} />
    </Box>
  );
}
