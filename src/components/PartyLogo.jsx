import React, { useState } from 'react';
import { Avatar } from '@mui/material';
import { logoUrl } from '../api/crmApi';

/**
 * Party logo (2026-12-31). `logoId` is the party's active logo id from the list/detail payload (null = none -> initials avatar, no image request).
 * The id doubles as the cache-buster, so a replaced logo shows immediately. Falls back to initials if the image fails to load.
 */
export default function PartyLogo({ partyId, logoId, name = '', size = 36, full = false, sx }) {
  const [failed, setFailed] = useState(false);
  const initials = (name || '?').replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
  const base = { width: size, height: size, fontSize: size * 0.4, flexShrink: 0, ...sx };
  if (logoId && !failed) {
    return (
      <Avatar variant="rounded" src={logoUrl(partyId, logoId, full ? 'full' : 'thumb')} alt={`${name} logo`} imgProps={{ onError: () => setFailed(true), loading: 'lazy' }}
        sx={{ ...base, bgcolor: '#fff', '& img': { objectFit: 'contain', p: '3px' } }} />
    );
  }
  return <Avatar variant="rounded" sx={{ ...base, bgcolor: 'action.hover', color: 'text.secondary' }}>{initials}</Avatar>;
}
