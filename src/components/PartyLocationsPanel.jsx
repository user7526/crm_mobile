import React, { useCallback, useEffect, useState } from 'react';
import {
  Box, Typography, Chip, Button, Alert, TextField, Select, MenuItem, CircularProgress, Checkbox, FormControlLabel, Paper, Autocomplete, FormControl, InputLabel,
} from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { getAccountView, previewLocationLink, commitLocationLink, previewScope, commitScope, listParties } from '../api/crmApi';
import { colors as c } from '../theme';

// 2026-12-31 (migrations 346/347) Mobile management view of the account-first model (admin only; the desktop has the same tab). Linking a location is never a merge -- each
// location keeps its ERP links, contacts, relationships and history. Every change is previewed server-side, needs a reason, and is audited.
const SCOPE_LABEL = { locations: 'Locations', org_wide: 'Organization-wide', unknown: 'Location unknown', unclassified: 'Not classified' };

function ScopeChip({ eff, nameOf }) {
  const label = eff.scope_kind === 'locations' ? `${(eff.locations || []).map(nameOf).join(', ')}${eff.basis === 'origin' ? ' (origin)' : ''}` : SCOPE_LABEL[eff.scope_kind];
  return <Chip size="small" label={label} variant={eff.basis === 'explicit' ? 'filled' : 'outlined'} color={eff.scope_kind === 'org_wide' ? 'primary' : 'default'} />;
}

// A small preview -> acknowledge -> reason -> commit flow shared by link and scope changes.
function ChangeFlow({ title, preview, commit, onDone, onCancel }) {
  const [pv, setPv] = useState(null);
  const [err, setErr] = useState('');
  const [reason, setReason] = useState('');
  const [acks, setAcks] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { preview().then((d) => { setPv(d); setAcks({}); }).catch((e) => setErr(e.message)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const conflicts = pv?.conflicts || [];
  const codes = [...new Set(conflicts.filter((x) => x.severity === 'review').map((x) => x.code))];
  const changes = pv && (pv.changes !== undefined ? pv.changes : (pv.will_change || []).length > 0);
  const ok = pv && pv.can_commit && changes && codes.every((k) => acks[k]) && reason.trim() && !busy;
  const go = async () => {
    setBusy(true); setErr('');
    try { await commit({ reason: reason.trim(), state_token: pv.state_token, acknowledge: codes }); onDone(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Paper variant="outlined" sx={{ p: 1.5, mb: 1.5, borderColor: c.border }}>
      <Typography sx={{ fontWeight: 600, mb: 1 }}>{title}</Typography>
      {!pv && !err && <CircularProgress size={18} />}
      {err && <Alert severity="error" sx={{ mb: 1 }}>{err}</Alert>}
      {conflicts.filter((x) => x.severity === 'block').map((x, i) => <Alert key={i} severity="error" sx={{ mb: 0.5 }}>{x.message}</Alert>)}
      {codes.map((code) => (
        <Box key={code}>
          {conflicts.filter((x) => x.code === code).map((x, i) => <Alert key={i} severity="warning" sx={{ mb: 0.5 }}>{x.message}</Alert>)}
          <FormControlLabel control={<Checkbox checked={!!acks[code]} onChange={(e) => setAcks({ ...acks, [code]: e.target.checked })} />} label={`I reviewed this (${code})`} />
        </Box>
      ))}
      {pv && !changes && !err && <Typography variant="body2" sx={{ color: c.muted }}>No change.</Typography>}
      <TextField size="small" fullWidth label="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} sx={{ my: 1 }} />
      <Box sx={{ display: 'flex', gap: 1 }}>
        <Button variant="contained" size="small" disabled={!ok} onClick={go}>{busy ? 'Saving...' : 'Commit'}</Button>
        <Button size="small" onClick={onCancel} disabled={busy}>Cancel</Button>
      </Box>
    </Paper>
  );
}

export default function PartyLocationsPanel({ partyId, onChanged }) {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [locFilter, setLocFilter] = useState('');
  const [flow, setFlow] = useState(null);       // { title, preview, commit }
  const [addOpts, setAddOpts] = useState([]);

  const load = useCallback(async () => {
    setError('');
    try { setData(await getAccountView(partyId, locFilter || undefined)); } catch (e) { setError(e.message); }
  }, [partyId, locFilter]);
  useEffect(() => { load(); }, [load]);

  if (error) return <Alert severity="warning">{error}</Alert>;
  if (!data) return <CircularProgress size={20} />;
  const acct = data.account;
  const locs = data.locations || [];
  const names = { [acct.party_id]: acct.legal_name };
  locs.forEach((l) => { names[l.party_id] = l.legal_name; });
  const nameOf = (id) => names[id] || `#${id}`;
  const done = () => { setFlow(null); load(); onChanged && onChanged(); };

  const startLink = (action, locationIds) => setFlow({
    title: action === 'detach' ? 'Detach location (promote to independent account)' : `Add ${nameOf(locationIds[0]) || 'location'} to ${acct.legal_name}`,
    preview: () => previewLocationLink({ account_party_id: acct.party_id, location_party_ids: locationIds, action }),
    commit: (x) => commitLocationLink({ account_party_id: acct.party_id, location_party_ids: locationIds, action, derive_scope: action !== 'detach', ...x }),
  });
  const startScope = (kind, id, endpoint, scope_kind, location_party_ids = []) => setFlow({
    title: `Set scope: ${SCOPE_LABEL[scope_kind]}`,
    preview: () => previewScope({ record_kind: kind, record_id: id, endpoint, scope_kind, mode: 'set', location_party_ids }),
    commit: (x) => commitScope({ record_kind: kind, record_id: id, endpoint, scope_kind, mode: 'set', location_party_ids, ...x }),
  });
  const searchAdd = async (q) => {
    if (!q || q.length < 2) { setAddOpts([]); return; }
    try { const d = await listParties({ q, limit: 15, view: 'all' }); setAddOpts((d.parties || []).filter((p) => p.party_id !== acct.party_id)); } catch { setAddOpts([]); }
  };

  return (
    <Box>
      {data.resolved_from_location && (
        <Alert severity="info" sx={{ mb: 1 }} action={<Button size="small" onClick={() => navigate(`/parties/${acct.party_id}`)}>Open account</Button>}>
          This is a location of <b>{acct.legal_name}</b>. It keeps its own ERP links, contacts and history.
        </Alert>
      )}
      <Typography sx={{ fontWeight: 600, mb: 0.5 }}>Account: {acct.legal_name} <span style={{ color: c.muted }}>#{acct.party_id}</span></Typography>
      {flow && <ChangeFlow {...flow} onDone={done} onCancel={() => setFlow(null)} />}

      <Typography variant="caption" sx={{ color: c.muted, textTransform: 'uppercase' }}>Locations ({locs.length})</Typography>
      {locs.length === 0 && <Typography variant="body2" sx={{ color: c.muted, mb: 1 }}>None linked. Corporate relationships (parent_of, ...) never create locations.</Typography>}
      {locs.map((l) => (
        <Box key={l.party_id} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.5, borderBottom: `1px solid ${c.border}` }}>
          <Button size="small" sx={{ textTransform: 'none', flex: 1, justifyContent: 'flex-start' }} onClick={() => navigate(`/parties/${l.party_id}`)}>{l.legal_name}</Button>
          <Button size="small" color="warning" onClick={() => startLink('detach', [l.party_id])}>Detach</Button>
        </Box>
      ))}
      {!data.resolved_from_location && (
        <Autocomplete size="small" options={addOpts} getOptionLabel={(p) => `${p.legal_name} #${p.party_id}`} filterOptions={(x) => x} onInputChange={(_, v) => searchAdd(v)} value={null}
          onChange={(_, p) => { if (p) startLink('associate', [p.party_id]); }} sx={{ my: 1 }} renderInput={(params) => <TextField {...params} label="Add a location (search)" />} />
      )}

      {locs.length > 0 && (
        <FormControl size="small" fullWidth sx={{ my: 1 }}>
          <InputLabel>Filter by location</InputLabel>
          <Select label="Filter by location" value={locFilter} onChange={(e) => setLocFilter(e.target.value)}>
            <MenuItem value="">All locations</MenuItem>
            {locs.map((l) => <MenuItem key={l.party_id} value={l.party_id}>{l.legal_name}</MenuItem>)}
          </Select>
        </FormControl>
      )}

      <Typography variant="caption" sx={{ color: c.muted, textTransform: 'uppercase' }}>Contacts ({(data.records.contact || []).length})</Typography>
      {(data.records.contact || []).map((r) => (
        <Box key={r.id} sx={{ py: 0.75, borderBottom: `1px solid ${c.border}` }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{r.label || `#${r.id}`}</Typography>
          <Typography variant="caption" sx={{ color: c.muted }}>Held on {r.origin_name}</Typography>
          <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'center', flexWrap: 'wrap', mt: 0.25 }}>
            <ScopeChip eff={r} nameOf={nameOf} />
            <Select size="small" displayEmpty value="" onChange={(e) => { const v = e.target.value; if (v) startScope('contact', r.id, 'record', v === 'org_wide' || v === 'unknown' ? v : 'locations', v === 'org_wide' || v === 'unknown' ? [] : [Number(v)]); }}
              sx={{ minWidth: 120, fontSize: 12 }} renderValue={() => 'Set scope'}>
              <MenuItem value="org_wide">Organization-wide</MenuItem>
              <MenuItem value="unknown">Location unknown</MenuItem>
              {locs.map((l) => <MenuItem key={l.party_id} value={String(l.party_id)}>{l.legal_name}</MenuItem>)}
            </Select>
          </Box>
        </Box>
      ))}

      <Typography variant="caption" sx={{ color: c.muted, textTransform: 'uppercase', display: 'block', mt: 1 }}>Relationships ({(data.records.relationship || []).length})</Typography>
      {(data.records.relationship || []).map((r) => (
        <Box key={r.id} sx={{ py: 0.75, borderBottom: `1px solid ${c.border}` }}>
          <Typography variant="body2">{r.from_name} <b>{r.relationship_type}</b> {r.to_name}</Typography>
          {Object.keys(r.endpoints).map((ep) => (
            <Box key={ep} sx={{ display: 'flex', gap: 0.5, alignItems: 'center', flexWrap: 'wrap' }}>
              <Typography variant="caption" sx={{ color: c.muted }}>{ep}: {r.endpoints[ep].origin_name}</Typography>
              <ScopeChip eff={r.endpoints[ep]} nameOf={nameOf} />
              <Select size="small" displayEmpty value="" onChange={(e) => { const v = e.target.value; if (v) startScope('relationship', r.id, ep, v === 'org_wide' || v === 'unknown' ? v : 'locations', v === 'org_wide' || v === 'unknown' ? [] : [Number(v)]); }}
                sx={{ minWidth: 100, fontSize: 12 }} renderValue={() => 'Set scope'}>
                <MenuItem value="org_wide">Organization-wide</MenuItem>
                <MenuItem value="unknown">Location unknown</MenuItem>
                {locs.map((l) => <MenuItem key={l.party_id} value={String(l.party_id)}>{l.legal_name}</MenuItem>)}
              </Select>
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  );
}
