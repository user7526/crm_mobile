import React, { useCallback, useEffect, useState } from 'react';
import {
  Box, Typography, IconButton, CircularProgress, Chip, Paper, Divider, TextField,
  Select, MenuItem, Button, Tabs, Tab, Menu,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import HubIcon from '@mui/icons-material/Hub';
import { useParams, useNavigate } from 'react-router-dom';
import { getParty, createActivity, patchActivity, createContact, getCardCounts, getPartyEvents, getContactEvents } from '../api/crmApi';
import BusinessCardsDialog from '../components/BusinessCardsDialog';
import { colors as c } from '../theme';
import { getAiwDesktopOrigin } from '../config';
import PartyLogo from '../components/PartyLogo';
import PhoneLink from '../components/PhoneLink';
import EmailLink from '../components/EmailLink';
import CollapsibleAddSection from '../components/CollapsibleAddSection';
import { useFontSize } from '../contexts/FontSizeContext';
import PartyLocationsPanel from '../components/PartyLocationsPanel';
import { getRealRole } from '../api/auth';

const ACTIVITY_TYPES = ['task', 'call', 'email', 'meeting', 'note'];

function fmtDateTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-US', { month: 'numeric', day: 'numeric', year: '2-digit', hour: 'numeric', minute: '2-digit' });
}

export default function PartyDetail() {
  const { partyId } = useParams();
  const navigate = useNavigate();
  const { fsPx } = useFontSize();
  const [loading, setLoading] = useState(true);
  const [party, setParty] = useState(null);
  const [tab, setTab] = useState(0);
  const [form, setForm] = useState({ activity_type: 'note', subject: '', body: '', contact_id: '' });
  const [saving, setSaving] = useState(false);
  // AI-A task #471 (2026-11-07): "New contact" form -- mirrors desktop's
  // CrmParties.js contactForm, previously missing from mobile entirely.
  const [contactForm, setContactForm] = useState({
    first_name: '', last_name: '', title: '', email: '', phone: '', phone_office: '', notes: '',
  });
  const [contactSaving, setContactSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getParty(partyId);
      setParty(data);
    } catch {
      setParty(null);
    } finally {
      setLoading(false);
    }
  }, [partyId]);

  useEffect(() => { load(); }, [load]);

  const submitActivity = async () => {
    if (!form.subject.trim() && !form.body.trim()) return;
    setSaving(true);
    try {
      await createActivity(partyId, {
        activity_type: form.activity_type,
        subject: form.subject.trim() || null,
        body: form.body.trim() || null,
        contact_id: form.contact_id || null,
        task_status: form.activity_type === 'task' ? 'open' : undefined,
      });
      setForm({ activity_type: 'note', subject: '', body: '', contact_id: '' });
      load();
    } catch (e) {
      // eslint-disable-next-line no-alert
      alert(e.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const submitContact = async () => {
    if (!contactForm.first_name.trim() && !contactForm.last_name.trim() && !contactForm.email.trim() && !contactForm.phone.trim()) return;
    setContactSaving(true);
    try {
      await createContact(partyId, contactForm);
      setContactForm({ first_name: '', last_name: '', title: '', email: '', phone: '', phone_office: '', notes: '' });
      load();
    } catch (e) {
      // eslint-disable-next-line no-alert
      alert(e.message || 'Failed to add contact');
    } finally {
      setContactSaving(false);
    }
  };

  // Retained business cards (2026-12-31): counts drive the "View business card" actions; the dialog shows every historical card.
  const [cardCounts, setCardCounts] = useState({ parties: {}, contacts: {} });
  const [cardsFor, setCardsFor] = useState(null);   // { contactId?, partyId?, title }
  // Events (2026-12-31): events this party took part in; per-contact events open from a small menu.
  const [partyEvents, setPartyEvents] = useState([]);
  const [evMenu, setEvMenu] = useState(null);          // { anchor, events }
  useEffect(() => {
    if (!party?.party_id) return;
    getPartyEvents(party.party_id).then((d) => setPartyEvents(d.events || [])).catch(() => setPartyEvents([]));
  }, [party?.party_id]);
  const openEvents = (anchor, events) => setEvMenu({ anchor, events });
  const openContactEvents = async (anchor, contactId) => {
    try { const d = await getContactEvents(contactId); openEvents(anchor, d.events || []); } catch { openEvents(anchor, []); }
  };
  useEffect(() => {
    if (!party?.party_id) return;
    getCardCounts({ partyIds: [party.party_id], contactIds: (party.contacts || []).map((x) => x.contact_id) })
      .then(setCardCounts).catch(() => setCardCounts({ parties: {}, contacts: {} }));
  }, [party]);

  const toggleTaskStatus = async (act) => {
    const next = act.task_status === 'closed' ? 'open' : 'closed';
    try {
      await patchActivity(partyId, act.activity_id, { task_status: next });
      load();
    } catch { /* ignore */ }
  };

  if (loading) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}><CircularProgress /></Box>;
  }
  if (!party) {
    return <Typography sx={{ p: 3, color: c.muted }}>Party not found.</Typography>;
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* alignItems: flex-start + removed ellipsis truncation on the
          company name (task #444, 2026-11-04) -- long legal names were
          getting clipped, worse at larger font-size settings; now
          wraps, with the back button pinned to the top. */}
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, p: 1.25, borderBottom: `1px solid ${c.border}`, flexShrink: 0 }}>
        <IconButton size="small" onClick={() => navigate(-1)} sx={{ mt: -0.5 }}><ArrowBackIcon /></IconButton>
        <PartyLogo partyId={party.party_id} logoId={party.logo_id} name={party.legal_name} size={44} full />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700, wordBreak: 'break-word' }}>
            {party.legal_name}
          </Typography>
          {party.dba_name && <Typography variant="caption" sx={{ color: c.muted }}>{party.dba_name}</Typography>}
          {/* AI-A task #400 (2026-11-07, mobile follow-up): mirrors desktop's
              CrmParties.js "Also known as:" chip row -- was added to desktop
              only in the first pass of this task. */}
          {Array.isArray(party.known_aliases) && party.known_aliases.length > 0 && (
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5, flexWrap: 'wrap', mt: 0.3 }}>
              <Typography variant="caption" sx={{ color: c.muted, mt: 0.3 }}>Also known as:</Typography>
              {party.known_aliases.map((alias) => (
                <Chip key={alias} size="small" label={alias} variant="outlined" />
              ))}
            </Box>
          )}
        </Box>
        <IconButton size="small" title="Relationship map (3D)" onClick={() => navigate(`/parties/${party.party_id}/map`)}>
          <HubIcon fontSize="small" />
        </IconButton>
        <IconButton
          size="small"
          title="Open in desktop CRM"
          onClick={() => window.open(`${getAiwDesktopOrigin()}/crm?openParty=${party.party_id}`, '_blank')}
        >
          <OpenInNewIcon fontSize="small" />
        </IconButton>
      </Box>

      <Box sx={{ px: 1.5, pt: 1, display: 'flex', gap: 0.5, flexWrap: 'wrap', flexShrink: 0 }}>
        {(party.roles || []).map((r) => (
          <Chip key={r} size="small" label={r.replace(/_/g, ' ')} variant="outlined" />
        ))}
        {party.phone_main && <PhoneLink value={party.phone_main} />}
        {(party.roles || []).includes('event') && (
          <Chip size="small" color="secondary" label="Event overview" onClick={() => navigate(`/events/${party.party_id}`)} />
        )}
        {partyEvents.length > 0 && (
          <Chip size="small" color="primary" variant="outlined" label={`Events (${partyEvents.length})`} onClick={(e) => openEvents(e.currentTarget, partyEvents)} />
        )}
        {Number(cardCounts.parties?.[party.party_id]) > 0 && (
          <Chip size="small" color="primary" variant="outlined" label={`Business cards (${cardCounts.parties[party.party_id]})`}
            onClick={() => setCardsFor({ partyId: party.party_id, title: `Business cards - ${party.legal_name}` })} />
        )}
      </Box>

      <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ borderBottom: `1px solid ${c.border}`, minHeight: 40, flexShrink: 0 }}>
        <Tab label="Timeline" sx={{ minHeight: 40 }} />
        <Tab label={`Contacts (${(party.contacts || []).length})`} sx={{ minHeight: 40 }} />
        {['admin', 'superadmin'].includes(getRealRole()) && <Tab label="Locations" sx={{ minHeight: 40 }} />}
      </Tabs>

      <Box sx={{ flex: 1, overflow: 'auto', p: 1.5 }}>
        {tab === 2 && <PartyLocationsPanel partyId={party.party_id} onChanged={load} />}
        {tab === 0 && (
          <>
            <CollapsibleAddSection label="Log activity">
              <Box sx={{ display: 'flex', gap: 1, mb: 1 }}>
                <Select size="small" value={form.activity_type} onChange={(e) => setForm((f) => ({ ...f, activity_type: e.target.value }))}>
                  {ACTIVITY_TYPES.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
                </Select>
                <Select size="small" value={form.contact_id} displayEmpty onChange={(e) => setForm((f) => ({ ...f, contact_id: e.target.value }))} sx={{ flex: 1 }}>
                  <MenuItem value="">(no related contact)</MenuItem>
                  {(party.contacts || []).map((ct) => (
                    <MenuItem key={ct.contact_id} value={ct.contact_id}>{[ct.first_name, ct.last_name].filter(Boolean).join(' ')}</MenuItem>
                  ))}
                </Select>
              </Box>
              <TextField
                size="small" fullWidth placeholder="Subject" sx={{ mb: 1 }}
                value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
              />
              <TextField
                size="small" fullWidth multiline minRows={2} placeholder="Detail / note" sx={{ mb: 1 }}
                value={form.body} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
              />
              <Button size="small" variant="contained" onClick={submitActivity} disabled={saving} fullWidth>
                {saving ? <CircularProgress size={18} /> : 'Save to timeline'}
              </Button>
            </CollapsibleAddSection>

            {(party.activities || []).map((act) => (
              <Paper key={act.activity_id} variant="outlined" sx={{ p: 1.25, mb: 1 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap', mb: 0.5 }}>
                  <Chip size="small" label={act.activity_type} variant="outlined" sx={{ height: 20, fontSize: fsPx(11) }} />
                  <Typography variant="caption" sx={{ color: c.muted }}>#{act.activity_id}</Typography>
                  {act.task_status === 'closed' && <Chip size="small" label="Done" color="success" variant="outlined" sx={{ height: 20, fontSize: fsPx(11) }} />}
                  {act.task_status === 'on_hold' && <Chip size="small" label="On hold" color="warning" variant="outlined" sx={{ height: 20, fontSize: fsPx(11) }} />}
                  <Typography variant="caption" sx={{ color: c.muted, ml: 'auto' }}>{fmtDateTime(act.created_at)}</Typography>
                </Box>
                {act.subject && <Typography sx={{ fontWeight: 600 }}>{act.subject}</Typography>}
                {act.body && <Typography variant="body2" sx={{ color: c.textSecondary, whiteSpace: 'pre-wrap' }}>{act.body}</Typography>}
                {act.due_at && act.task_status !== 'closed' && (
                  <Typography variant="caption" sx={{ color: c.warning, display: 'block', mt: 0.5 }}>
                    Due {new Date(act.due_at).toLocaleDateString()}
                  </Typography>
                )}
                {act.activity_type === 'task' && (
                  <Button size="small" sx={{ mt: 0.5 }} onClick={() => toggleTaskStatus(act)}>
                    {act.task_status === 'closed' ? 'Reopen' : 'Mark complete'}
                  </Button>
                )}
              </Paper>
            ))}
            {(party.activities || []).length === 0 && (
              <Typography sx={{ color: c.muted, textAlign: 'center', mt: 2 }}>No timeline activity yet.</Typography>
            )}
          </>
        )}

        {tab === 1 && (
          <Box>
            <Button size="small" variant="outlined" fullWidth sx={{ mb: 1 }}
              onClick={() => navigate(`/scan-card?partyId=${partyId}&partyName=${encodeURIComponent(party.legal_name || '')}`)}>
              Scan business card
            </Button>
            <CollapsibleAddSection label="New contact">
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                <TextField size="small" label="First" value={contactForm.first_name} onChange={(e) => setContactForm((f) => ({ ...f, first_name: e.target.value }))} />
                <TextField size="small" label="Last" value={contactForm.last_name} onChange={(e) => setContactForm((f) => ({ ...f, last_name: e.target.value }))} />
                <TextField size="small" label="Title" value={contactForm.title} onChange={(e) => setContactForm((f) => ({ ...f, title: e.target.value }))} sx={{ gridColumn: '1 / -1' }} />
                <TextField size="small" label="Email" value={contactForm.email} onChange={(e) => setContactForm((f) => ({ ...f, email: e.target.value }))} />
                <TextField size="small" label="Mobile" value={contactForm.phone} onChange={(e) => setContactForm((f) => ({ ...f, phone: e.target.value }))} />
                <TextField size="small" label="Office" value={contactForm.phone_office} onChange={(e) => setContactForm((f) => ({ ...f, phone_office: e.target.value }))} />
                <TextField size="small" label="Notes" value={contactForm.notes} onChange={(e) => setContactForm((f) => ({ ...f, notes: e.target.value }))} multiline minRows={2} sx={{ gridColumn: '1 / -1' }} />
              </Box>
              <Button size="small" variant="contained" onClick={submitContact} disabled={contactSaving} sx={{ mt: 1 }} fullWidth>
                {contactSaving ? <CircularProgress size={18} /> : 'Add contact'}
              </Button>
            </CollapsibleAddSection>
            {(party.contacts || []).map((ct, idx) => (
              <React.Fragment key={ct.contact_id}>
                {idx > 0 && <Divider sx={{ my: 1 }} />}
                <Box>
                  <Typography sx={{ fontWeight: 600 }}>
                    {[ct.first_name, ct.last_name].filter(Boolean).join(' ')}
                    {ct.is_primary && <Chip size="small" label="Primary" sx={{ ml: 1, height: 18, fontSize: fsPx(10) }} />}
                  </Typography>
                  {ct.title && <Typography variant="caption" sx={{ color: c.muted }}>{ct.title}</Typography>}
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, mt: 0.5 }}>
                    {ct.phone && <PhoneLink value={ct.phone} />}
                    {ct.phone_office && <PhoneLink value={ct.phone_office} />}
                    {ct.email && <EmailLink value={ct.email} partyId={party.party_id} contactId={ct.contact_id} />}
                  </Box>
                  <Button size="small" sx={{ mt: 0.5, mr: 1, textTransform: 'none', p: 0 }} onClick={(e) => openContactEvents(e.currentTarget, ct.contact_id)}>Events</Button>
                  {Number(cardCounts.contacts?.[ct.contact_id]) > 0 && (
                    <Button size="small" sx={{ mt: 0.5, textTransform: 'none', p: 0 }}
                      onClick={() => setCardsFor({ contactId: ct.contact_id, title: `Business cards - ${[ct.first_name, ct.last_name].filter(Boolean).join(' ')}` })}>
                      View business card{cardCounts.contacts[ct.contact_id] > 1 ? `s (${cardCounts.contacts[ct.contact_id]})` : ''}
                    </Button>
                  )}
                </Box>
              </React.Fragment>
            ))}
            {(party.contacts || []).length === 0 && (
              <Typography sx={{ color: c.muted, textAlign: 'center', mt: 2 }}>No contacts yet.</Typography>
            )}
          </Box>
        )}
      </Box>
      <Menu anchorEl={evMenu?.anchor} open={!!evMenu} onClose={() => setEvMenu(null)}>
        {(evMenu?.events || []).map((e) => (
          <MenuItem key={e.event_party_id || e.party_id} onClick={() => { const id = e.event_party_id || e.party_id; setEvMenu(null); navigate(`/events/${id}`); }}>
            {e.event_name || e.legal_name}{e.start_date ? ` (${String(e.start_date).slice(0, 4)})` : ''}
          </MenuItem>
        ))}
        {evMenu && evMenu.events.length === 0 && <MenuItem disabled>No events recorded</MenuItem>}
      </Menu>
      <BusinessCardsDialog open={!!cardsFor} onClose={() => setCardsFor(null)} contactId={cardsFor?.contactId} partyId={cardsFor?.partyId} title={cardsFor?.title} />
    </Box>
  );
}
