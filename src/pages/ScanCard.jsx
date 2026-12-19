import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box, Button, Typography, CircularProgress, Alert, Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, Autocomplete, Checkbox, FormControlLabel, Chip,
} from '@mui/material';
import CameraAltIcon from '@mui/icons-material/CameraAlt';
import PhotoLibraryIcon from '@mui/icons-material/PhotoLibrary';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { extractBusinessCard, listParties, createContact, createStandaloneContact } from '../api/crmApi';
import { colors as c } from '../theme';

const EMPTY = { first_name: '', last_name: '', title: '', email: '', phone: '', phone_office: '', notes: '' };

function partyLabel(p) { return p?.legal_name || ''; }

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
    setError(''); setDone(null); setPreview(URL.createObjectURL(file)); setBusy(true);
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
      setIsPrimary(false); setSaveError(''); setOpen(true);
    } catch (err) {
      setError(err.message || 'Could not read the card');
    } finally { setBusy(false); }
  }

  async function save(withoutParty = false) {
    setSaving(true); setSaveError('');
    const body = { ...form, is_primary: !withoutParty && isPrimary };
    Object.keys(body).forEach((k) => { if (typeof body[k] === 'string') body[k] = body[k].trim() || null; });
    try {
      if (withoutParty || !party) await createStandaloneContact(body);
      else await createContact(party.party_id, body);
      setDone({ name: [form.first_name, form.last_name].filter(Boolean).join(' '), party: withoutParty ? null : party });
      setOpen(false); setPreview('');
    } catch (err) { setSaveError(err.message || 'Save failed'); } finally { setSaving(false); }
  }

  const hasName = form.first_name.trim() || form.last_name.trim() || form.email.trim();

  return (
    <Box sx={{ p: 2, overflow: 'auto', height: '100%' }}>
      <Typography sx={{ fontWeight: 700, fontSize: 18, mb: 0.5 }}>Scan business card</Typography>
      <Typography sx={{ color: c.muted, fontSize: 13, mb: 2 }}>
        Take a photo of a card. The info is read automatically, then you confirm the contact and the party it goes under.
        {presetParty ? ` Target party: ${presetParty.legal_name}.` : ''}
      </Typography>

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
          Added {done.name || 'contact'}{done.party ? ` to ${done.party.legal_name}` : ' (no party)'}.
          <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
            {done.party && <Button size="small" onClick={() => navigate(`/parties/${done.party.party_id}`)}>Open party</Button>}
            <Button size="small" onClick={() => camRef.current?.click()}>Scan another</Button>
          </Box>
        </Alert>
      )}

      <Dialog open={open} fullWidth maxWidth="sm" onClose={() => !saving && setOpen(false)}>
        <DialogTitle sx={{ pb: 0.5 }}>Confirm new contact</DialogTitle>
        <DialogContent>
          {preview && <Box component="img" src={preview} alt="card" sx={{ width: '100%', maxHeight: 140, objectFit: 'contain', borderRadius: 1, mb: 1.5, bgcolor: '#0001' }} />}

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

          {dupes.length > 0 && (
            <Alert severity="warning" sx={{ mt: 1.5 }}>
              Possible duplicate{dupes.length > 1 ? 's' : ''}:
              {dupes.map((d) => (
                <Box key={d.contact_id} sx={{ fontSize: 13 }}>
                  {[d.first_name, d.last_name].filter(Boolean).join(' ') || d.email} - {d.party_name || 'no party'}{d.email ? ` (${d.email})` : ''}
                </Box>
              ))}
            </Alert>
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
          <Button onClick={() => save(true)} disabled={saving || !hasName} color="inherit">Save without party</Button>
          <Button variant="contained" onClick={() => save(false)} disabled={saving || !party || !hasName}>
            {saving ? <CircularProgress size={18} /> : 'Add contact'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
