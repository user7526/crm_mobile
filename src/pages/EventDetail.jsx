import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Button, Chip, CircularProgress, IconButton, Tab, Tabs, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { getEvent, eventSetMet, cardImageUrl } from '../api/crmApi';
import BusinessCardsDialog from '../components/BusinessCardsDialog';
import { colors as c } from '../theme';

const KIND = { documented_attendance: 'Attendance', card_obtained: 'Card obtained', directory_listing: 'Directory', other: 'Other' };

/** Event overview (2026-12-31): companies, contacts (company represented AT the event vs current employer), business cards, tasks/Timeline recorded on the event itself. */
export default function EventDetail() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const [ev, setEv] = useState(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState(0);
  const [cardsFor, setCardsFor] = useState(null);
  const load = useCallback(() => getEvent(eventId).then((d) => { setEv(d); setErr(''); }).catch((e) => setErr(e.message || 'Could not load the event')), [eventId]);
  useEffect(() => { load(); }, [load]);
  if (err) return <Alert severity="error" sx={{ m: 2 }}>{err}</Alert>;
  if (!ev) return <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}><CircularProgress size={24} /></Box>;
  const d = ev.detail || {};
  const where = [d.venue, d.city, d.region, d.country].filter(Boolean).join(', ');
  const toggleMet = async (ct) => { try { await eventSetMet(ev.party_id, ct.contact_id, !ct.met_personally); await load(); } catch (e) { setErr(e.message); } };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', p: 1.5, gap: 1 }}>
        <IconButton size="small" onClick={() => navigate(-1)}><ArrowBackIcon /></IconButton>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700 }}>{ev.legal_name}</Typography>
          <Typography variant="caption" sx={{ color: c.muted, display: 'block' }}>
            {d.start_date ? `${d.start_date}${d.end_date && d.end_date !== d.start_date ? ` - ${d.end_date}` : ''}` : 'Dates not recorded'}{where ? ` - ${where}` : ''}
          </Typography>
          {d.series_name && <Chip size="small" variant="outlined" label={d.series_name} sx={{ mt: 0.5 }} />}
          <Button size="small" sx={{ ml: 0.5, mt: 0.5 }} onClick={() => navigate(`/parties/${ev.party_id}`)}>Timeline &amp; tasks</Button>
        </Box>
      </Box>
      <Tabs value={tab} onChange={(e, v) => setTab(v)} variant="fullWidth" sx={{ borderBottom: `1px solid ${c.border}`, minHeight: 40 }}>
        <Tab label={`Companies (${ev.counts.companies})`} sx={{ minHeight: 40 }} />
        <Tab label={`Contacts (${ev.counts.contacts})`} sx={{ minHeight: 40 }} />
        <Tab label={`Cards (${ev.counts.cards})`} sx={{ minHeight: 40 }} />
      </Tabs>
      <Box sx={{ overflow: 'auto', flex: 1, p: 1.5 }}>
        {tab === 0 && (
          <>
            {ev.companies.map((co) => (
              <Box key={co.party_id} sx={{ mb: 1.5, pb: 1, borderBottom: `1px solid ${c.border}` }}>
                <Typography sx={{ fontWeight: 600 }} onClick={() => navigate(`/parties/${co.party_id}`)} role="link">{co.party_name}</Typography>
                <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', my: 0.5 }}>
                  {(co.roles || []).map((r) => <Chip key={r} size="small" label={r.replace('_', ' ')} />)}
                  <Chip size="small" variant="outlined" label={co.confidence} />
                  {co.viability_score != null && <Chip size="small" variant="outlined" color="primary" label={`Viability ${co.viability_score}/5`} />}
                </Box>
                <Typography variant="caption" sx={{ color: c.muted }}>{co.contact_count} contact(s){co.source_kind ? ` - ${co.source_kind}` : ''}{co.source_note ? `: ${co.source_note}` : ''}</Typography>
              </Box>
            ))}
            {ev.companies.length === 0 && <Typography sx={{ color: c.muted }}>No companies recorded yet.</Typography>}
          </>
        )}
        {tab === 1 && (
          <>
            {ev.contacts.map((ct) => (
              <Box key={ct.contact_id} sx={{ mb: 1.5, pb: 1, borderBottom: `1px solid ${c.border}` }}>
                <Typography sx={{ fontWeight: 600 }}>{ct.contact_name}{ct.title_at_event ? <Typography component="span" variant="caption" sx={{ color: c.muted }}> - {ct.title_at_event}</Typography> : null}</Typography>
                <Typography variant="caption" sx={{ display: 'block' }}>
                  Represented: <b onClick={() => ct.represented_party_id && navigate(`/parties/${ct.represented_party_id}`)}>{ct.represented_company || 'unknown'}</b>
                  {ct.employer_changed && ct.current_company ? <> - now at <b onClick={() => ct.current_party_id && navigate(`/parties/${ct.current_party_id}`)}>{ct.current_company}</b></> : null}
                </Typography>
                <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', mt: 0.5, alignItems: 'center' }}>
                  {(ct.evidence_kinds || []).filter((k) => k !== 'met_personally').map((k) => <Chip key={k} size="small" label={KIND[k] || k} />)}
                  {ct.employer_restricted && <Chip size="small" variant="outlined" label={`Employer: ${ct.current_company || 'name only'} (details restricted)`} />}
                  <Chip size="small" clickable color={ct.met_personally ? 'success' : 'default'} variant={ct.met_personally ? 'filled' : 'outlined'}
                    label={ct.met_personally ? 'Met personally' : 'Not confirmed met'} onClick={() => toggleMet(ct)} />
                  {ct.card_count > 0 && <Button size="small" sx={{ textTransform: 'none' }} onClick={() => setCardsFor({ contactId: ct.contact_id, title: `Business cards - ${ct.contact_name}` })}>View business card{ct.card_count > 1 ? `s (${ct.card_count})` : ''}</Button>}
                </Box>
              </Box>
            ))}
            {ev.contacts.length === 0 && <Typography sx={{ color: c.muted }}>No contacts recorded yet.</Typography>}
          </>
        )}
        {tab === 2 && (
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1 }}>
            {ev.cards.map((cd) => (
              <Box key={cd.card_id} onClick={() => cd.contact_id ? setCardsFor({ contactId: cd.contact_id, title: `Business cards - ${cd.contact_name || ''}` }) : setCardsFor({ partyId: cd.party_id, title: 'Business cards' })}>
                <Box component="img" src={cardImageUrl(cd.front_url, 'preview')} alt="business card" sx={{ width: '100%', height: 100, objectFit: 'contain', bgcolor: '#0001', borderRadius: 1 }} />
                <Typography variant="caption" noWrap sx={{ display: 'block' }}>{cd.contact_name || cd.party_name || 'Card'}</Typography>
              </Box>
            ))}
            {ev.cards.length === 0 && <Typography sx={{ color: c.muted, gridColumn: '1 / -1' }}>No cards were retained for this event.</Typography>}
          </Box>
        )}
      </Box>
      <BusinessCardsDialog open={!!cardsFor} onClose={() => setCardsFor(null)} contactId={cardsFor?.contactId} partyId={cardsFor?.partyId} title={cardsFor?.title} />
    </Box>
  );
}
