import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box, TextField, InputAdornment, IconButton, List, ListItemButton, ListItemText,
  Typography, Chip, CircularProgress, Button, Select, MenuItem,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import { useNavigate } from 'react-router-dom';
import { listParties } from '../api/crmApi';
import { colors as c } from '../theme';
import PartyLogo from '../components/PartyLogo';
import { useAuth } from '../App';
import PhoneLink from '../components/PhoneLink';
import { useFontSize } from '../contexts/FontSizeContext';

// Mirrors desktop's ROLE_OPTIONS (ai_ui_react/src/pages/CrmParties.js) --
// this list only had 5 of the 13 real role values until AI-A task #400
// (2026-10-23), so most parties (service providers, importers, mills,
// exporters, projects, events, etc.) simply couldn't be filtered to on
// mobile. 'Prospect' is kept as an extra convenience umbrella on top of
// desktop's list (not present there as its own filter entry) -- the
// backend already treats role=prospect specially (app/routes/crm.py,
// PROSPECT_ROLES), matching any of the *_prospect roles at once.
const ROLE_OPTIONS = [
  { value: '', label: 'All roles' },
  { value: 'customer', label: 'Customer' },
  { value: 'end_user', label: 'End user / producer' },
  { value: 'service_provider', label: 'Service Provider' },
  { value: 'vendor', label: 'Vendor' },
  { value: 'prospect', label: 'Prospect (any)' },
  { value: 'vendor_prospect', label: 'Vendor prospect' },
  { value: 'importer', label: 'Importer' },
  { value: 'importer_prospect', label: 'Importer prospect (deprecated)' },
  { value: 'mill', label: 'Mill' },
  { value: 'mill_prospect', label: 'Mill prospect (deprecated)' },
  { value: 'exporter_prospect', label: 'Exporter prospect (deprecated)' },
  { value: 'competitor', label: 'Competitor' },
  // Migration 272 (2026-12-19): business-activity role (stocks/sells other makers' products); implies no TDW purchasing relationship.
  { value: 'distributor', label: 'Distributor' },
  // 2026-12-28 role taxonomy (migration 312)
  { value: 'master_distributor', label: 'Master distributor' },
  { value: 'sales_only_distributor', label: 'Sales-Only Distributor' },
  { value: 'exporter', label: 'Exporter' },
  { value: 'supply_shop', label: 'Supply shop' },
  { value: 'pump_shop', label: 'Pump shop' },
  { value: 'other', label: 'Other' },
  // Migration 229 (2026-11-21): a party that provides/holds capital rather
  // than operating/building/supplying. Not a prospect-pipeline stage.
  { value: 'investor', label: 'Investor' },
  { value: 'project', label: 'Project' },
  { value: 'event', label: 'Event' },
];

const PAGE_SIZE = 50;

export default function Parties() {
  const navigate = useNavigate();
  const { fsPx } = useFontSize();
  const { user } = useAuth();
  // "My accounts" (2026-12-30) = parties that have a task assigned to me (backend tasks_filter=assigned_user_<id>).
  const [mine, setMine] = useState(() => localStorage.getItem('crm_parties_mine') === '1');
  const [q, setQ] = useState('');
  const [qDebounced, setQDebounced] = useState('');
  const debounceRef = useRef(null);
  const [role, setRole] = useState('');
  const [loading, setLoading] = useState(true);
  const [parties, setParties] = useState([]);
  const partiesRef = useRef([]);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setQDebounced(q), 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [q]);

  useEffect(() => { partiesRef.current = parties; }, [parties]);

  const fetchList = useCallback(async (append = false) => {
    setLoading(true);
    try {
      const params = { limit: PAGE_SIZE, offset: append ? partiesRef.current.length : 0 };
      if (qDebounced.trim()) params.q = qDebounced.trim();
      if (role) params.role = role;
      if (mine && user?.id) params.tasks_filter = `assigned_user_${user.id}`;
      const data = await listParties(params);
      const rows = data.parties || data || [];
      setParties((prev) => (append ? [...prev, ...rows] : rows));
      setTotal(data.total ?? rows.length);
    } catch {
      if (!append) { setParties([]); setTotal(0); }
    } finally {
      setLoading(false);
    }
  }, [qDebounced, role, mine, user?.id]);

  useEffect(() => { fetchList(false); }, [fetchList]);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <Box sx={{ p: 1.5, display: 'flex', gap: 1, borderBottom: `1px solid ${c.border}`, flexShrink: 0 }}>
        <TextField
          size="small"
          fullWidth
          placeholder="Search parties..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          InputProps={{
            startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
            endAdornment: q ? (
              <InputAdornment position="end">
                <IconButton size="small" onClick={() => setQ('')}><ClearIcon fontSize="small" /></IconButton>
              </InputAdornment>
            ) : undefined,
          }}
        />
        <Chip size="small" label="Mine" clickable onClick={() => setMine((v) => { localStorage.setItem('crm_parties_mine', v ? '0' : '1'); return !v; })}
          color={mine ? 'primary' : 'default'} variant={mine ? 'filled' : 'outlined'} sx={{ alignSelf: 'center' }} />
        <Select size="small" value={role} onChange={(e) => setRole(e.target.value)} sx={{ minWidth: 110 }}>
          {ROLE_OPTIONS.map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
        </Select>
      </Box>

      <Box sx={{ flex: 1, overflow: 'auto' }}>
        {loading && parties.length === 0 ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}><CircularProgress size={28} /></Box>
        ) : parties.length === 0 ? (
          <Typography sx={{ p: 3, textAlign: 'center', color: c.muted }}>No parties found.</Typography>
        ) : (
          <List disablePadding>
            {parties.map((p) => (
              <ListItemButton
                key={p.party_id}
                onClick={() => navigate(`/parties/${p.party_id}`)}
                sx={{ borderBottom: `1px solid ${c.border}`, alignItems: 'flex-start', py: 1.25 }}
              >
                <PartyLogo partyId={p.party_id} logoId={p.logo_id} name={p.legal_name} size={40} sx={{ mr: 1.25, mt: 0.25 }} />
                <ListItemText
                  primary={
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                      <Typography sx={{ fontWeight: 600 }}>{p.legal_name}</Typography>
                      {p.dba_name && <Typography variant="caption" sx={{ color: c.muted }}>({p.dba_name})</Typography>}
                      {Number(p.location_count) > 0 && <Chip size="small" variant="outlined" label={`${p.location_count} location${Number(p.location_count) === 1 ? '' : 's'}`} />}
                      {(p.matched_locations || []).length > 0 && (
                        <Typography variant="caption" sx={{ color: c.muted, width: '100%' }}>Matches location: {p.matched_locations.map((m) => m.legal_name).join('; ')}</Typography>
                      )}
                      {Number(p.open_task_count) > 0 && (
                        <Chip size="small" label={`${p.open_task_count} open`} color="warning" variant="outlined" />
                      )}
                    </Box>
                  }
                  secondary={
                    <Box sx={{ mt: 0.5, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
                      <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                        {(p.roles || []).map((r) => (
                          <Chip key={r} size="small" label={r.replace(/_/g, ' ')} variant="outlined" sx={{ height: 20, fontSize: fsPx(11) }} />
                        ))}
                      </Box>
                      {p.phone_main && <PhoneLink value={p.phone_main} sx={{ fontSize: fsPx(13) }} />}
                      {p.location && <Typography variant="caption" sx={{ color: c.muted }}>{p.location}</Typography>}
                    </Box>
                  }
                />
              </ListItemButton>
            ))}
          </List>
        )}
        {parties.length < total && (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 1.5 }}>
            <Button size="small" onClick={() => fetchList(true)} disabled={loading}>
              {loading ? <CircularProgress size={16} /> : `Load more (${parties.length} of ${total})`}
            </Button>
          </Box>
        )}
      </Box>
    </Box>
  );
}
