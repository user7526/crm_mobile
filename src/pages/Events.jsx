import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, CircularProgress, List, ListItemButton, ListItemText, TextField, Typography, Alert, Chip } from '@mui/material';
import { listEvents } from '../api/crmApi';
import { colors as c } from '../theme';

const yearRange = (e) => (e.start_date ? `${e.start_date}${e.end_date && e.end_date !== e.start_date ? ` - ${e.end_date}` : ''}` : 'dates not recorded');

/** Events list (2026-12-31): every Event party, newest first. Each occurrence of a recurring event is its own record. */
export default function Events() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [events, setEvents] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      listEvents(q).then((d) => { if (alive) { setEvents(d.events || []); setErr(''); } }).catch((e) => { if (alive) setErr(e.message || 'Could not load events'); });
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Box sx={{ p: 1.5 }}><TextField size="small" fullWidth placeholder="Search events" value={q} onChange={(e) => setQ(e.target.value)} /></Box>
      {err && <Alert severity="error" sx={{ mx: 1.5 }}>{err}</Alert>}
      {!events && !err && <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}><CircularProgress size={24} /></Box>}
      <List disablePadding sx={{ overflow: 'auto', flex: 1 }}>
        {(events || []).map((e) => (
          <ListItemButton key={e.party_id} onClick={() => navigate(`/events/${e.party_id}`)} divider>
            <ListItemText primary={e.legal_name}
              secondary={<>
                <Typography component="span" variant="caption" sx={{ display: 'block', color: c.muted }}>{yearRange(e)}{e.city ? ` - ${e.city}${e.region ? `, ${e.region}` : ''}` : ''}</Typography>
                <Chip size="small" label={`${e.company_count} companies`} sx={{ mr: 0.5, height: 20 }} />
                <Chip size="small" label={`${e.contact_count} contacts`} sx={{ mr: 0.5, height: 20 }} />
                <Chip size="small" label={`${e.card_count} cards`} sx={{ height: 20 }} />
              </>} secondaryTypographyProps={{ component: 'div' }} />
          </ListItemButton>
        ))}
        {events && events.length === 0 && <Typography sx={{ color: c.muted, textAlign: 'center', mt: 3 }}>No events yet. Events are created through the CRM importer (COMPANY row with role Event).</Typography>}
      </List>
    </Box>
  );
}
