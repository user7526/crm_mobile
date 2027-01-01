import React, { useEffect, useState } from 'react';
import { Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Typography, Alert } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { getContactCards, getPartyCards, cardImageUrl } from '../api/crmApi';

const SNAP_LABELS = [['employer_name', 'Employer'], ['title', 'Title'], ['phone', 'Mobile'], ['phone_office', 'Office'], ['email', 'Email'], ['website', 'Web']];
const fmtDate = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : 'date unknown');

/** Full-screen, scrollable full-resolution viewer (pinch-zoom works natively; the image is shown at its natural width, scrollable). */
function FullViewer({ src, onClose }) {
  return (
    <Dialog open fullScreen onClose={onClose}>
      <Box sx={{ display: 'flex', alignItems: 'center', p: 0.5, bgcolor: '#000' }}>
        <Typography sx={{ color: '#fff', flex: 1, pl: 1, fontSize: 13 }}>Full resolution - pinch to zoom</Typography>
        <Button size="small" component="a" href={src} target="_blank" rel="noreferrer" sx={{ color: '#fff' }}>Open original</Button>
        <IconButton aria-label="Close" onClick={onClose} sx={{ color: '#fff' }}><CloseIcon /></IconButton>
      </Box>
      <Box sx={{ flex: 1, overflow: 'auto', bgcolor: '#000', touchAction: 'pan-x pan-y pinch-zoom' }}>
        <Box component="img" src={src} alt="business card" sx={{ display: 'block', maxWidth: 'none', width: 'max(100%, 900px)', margin: '0 auto' }} />
      </Box>
    </Dialog>
  );
}

/**
 * "View business card": every retained card for a contact (`contactId`) or a party (`partyId`), newest first. Each card is a historical observation -
 * its snapshot (employer, title, phones, event, date) is shown as printed then, never overwritten by a newer card. Front/back toggle + full-resolution view.
 */
export default function BusinessCardsDialog({ open, onClose, contactId, partyId, title }) {
  const [cards, setCards] = useState(null);
  const [err, setErr] = useState('');
  const [side, setSide] = useState({});     // card_id -> 'front' | 'back'
  const [full, setFull] = useState('');
  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setCards(null); setErr('');
    (contactId ? getContactCards(contactId) : getPartyCards(partyId))
      .then((d) => { if (alive) setCards(d.cards || []); })
      .catch((e) => { if (alive) setErr(e.message || 'Could not load cards'); });
    return () => { alive = false; };
  }, [open, contactId, partyId]);

  return (
    <>
      <Dialog open={!!open} fullWidth maxWidth="sm" onClose={onClose}>
        <DialogTitle sx={{ pb: 0.5 }}>{title || 'Business cards'}</DialogTitle>
        <DialogContent>
          {!cards && !err && <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}><CircularProgress size={24} /></Box>}
          {err && <Alert severity="error">{err}</Alert>}
          {cards && cards.length === 0 && <Typography sx={{ opacity: 0.7 }}>No business cards were kept. Tick "Keep the card photo" when scanning.</Typography>}
          {(cards || []).map((cd, i) => {
            const showBack = side[cd.card_id] === 'back' && cd.back_url;
            const url = showBack ? cd.back_url : cd.front_url;
            return (
              <Box key={cd.card_id} sx={{ mb: 2, pb: 1.5, borderBottom: '1px solid #8884' }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap', mb: 0.75 }}>
                  <Typography sx={{ fontWeight: 700, fontSize: 14 }}>{cd.observed_on ? fmtDate(cd.observed_on) : (cd.observed_precision === 'event' ? 'Day not recorded (event dates apply)' : 'Date not recorded')}</Typography>
                  {(cd.recorded_at || cd.created_at) && <Chip size="small" variant="outlined" label={`Scanned ${fmtDate(cd.recorded_at || cd.created_at)}`} />}
                  {cd.event_name && <Chip size="small" label={cd.event_name} />}
                  {i === 0 && cards.length > 1 && <Chip size="small" color="primary" variant="outlined" label="newest" />}
                  {cd.contact_name && !contactId && <Chip size="small" variant="outlined" label={cd.contact_name} />}
                  {cd.party_name && contactId && <Chip size="small" variant="outlined" label={cd.party_name} />}
                </Box>
                <Box component="img" src={cardImageUrl(url, 'preview')} alt="business card" onClick={() => setFull(cardImageUrl(url, 'full'))}
                  sx={{ width: '100%', maxHeight: 260, objectFit: 'contain', bgcolor: '#0002', borderRadius: 1, cursor: 'zoom-in' }} />
                <Box sx={{ display: 'flex', gap: 1, mt: 0.75, alignItems: 'center' }}>
                  {cd.back_url && (
                    <>
                      <Chip size="small" label="Front" color={!showBack ? 'primary' : 'default'} onClick={() => setSide((s) => ({ ...s, [cd.card_id]: 'front' }))} />
                      <Chip size="small" label="Back" color={showBack ? 'primary' : 'default'} onClick={() => setSide((s) => ({ ...s, [cd.card_id]: 'back' }))} />
                    </>
                  )}
                  <Button size="small" sx={{ ml: 'auto' }} onClick={() => setFull(cardImageUrl(url, 'full'))}>View full size</Button>
                </Box>
                <Box sx={{ mt: 0.5 }}>
                  {SNAP_LABELS.filter(([k]) => cd.snapshot?.[k]).map(([k, label]) => (
                    <Typography key={k} sx={{ fontSize: 12.5, wordBreak: 'break-word' }}><b>{label}:</b> {cd.snapshot[k]}</Typography>
                  ))}
                </Box>
              </Box>
            );
          })}
        </DialogContent>
        <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
      </Dialog>
      {full && <FullViewer src={full} onClose={() => setFull('')} />}
    </>
  );
}
