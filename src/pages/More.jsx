import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, List, ListItemButton, ListItemIcon, ListItemText, Typography, Divider } from '@mui/material';
import PeopleAltIcon from '@mui/icons-material/PeopleAlt';
import MapIcon from '@mui/icons-material/Map';
import ContactPageIcon from '@mui/icons-material/ContactPage';
import SettingsIcon from '@mui/icons-material/Settings';
import TravelExploreIcon from '@mui/icons-material/TravelExplore';
import EventIcon from '@mui/icons-material/Event';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { useAuth } from '../App';
import { colors as c } from '../theme';

// "More" tab (2026-12-30): everything that is not a daily-driver tab. Research/admin tools (Bakken Watch, Import) are shown to admins only --
// this is a convenience filter; the backend enforces access regardless.
const ADMIN_ROLES = ['admin', 'superadmin'];

export default function More() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = ADMIN_ROLES.includes(String(user?.role || '').toLowerCase());

  const items = [
    { path: '/contacts', label: 'Contacts', hint: 'People at your parties', icon: <PeopleAltIcon /> },
    { path: '/events', label: 'Events', hint: 'Trade shows: companies, contacts, cards', icon: <EventIcon /> },
    { path: '/territories', label: 'Territories', hint: 'Who represents which manufacturer where', icon: <MapIcon /> },
    { path: '/scan-card', label: 'Scan business card', hint: 'Photo to contact', icon: <ContactPageIcon /> },
    { path: '/settings', label: 'Settings', hint: 'Font size, notifications', icon: <SettingsIcon /> },
  ];
  const adminItems = [
    { path: '/bakken-watch', label: 'Bakken Watch', hint: 'Review AI-proposed changes', icon: <TravelExploreIcon /> },
    { path: '/import', label: 'Import', hint: 'CSV / ChatGPT import', icon: <UploadFileIcon /> },
  ];

  const renderItem = (it) => (
    <ListItemButton key={it.path} onClick={() => navigate(it.path)} sx={{ py: 1.25 }}>
      <ListItemIcon sx={{ color: c.primary, minWidth: 40 }}>{it.icon}</ListItemIcon>
      <ListItemText primary={it.label} secondary={it.hint} />
    </ListItemButton>
  );

  return (
    <Box sx={{ overflow: 'auto', height: '100%' }}>
      <List disablePadding>{items.map(renderItem)}</List>
      {isAdmin && (
        <>
          <Divider />
          <Typography variant="caption" sx={{ display: 'block', px: 2, pt: 1.5, color: c.muted, textTransform: 'uppercase', fontWeight: 700 }}>Admin</Typography>
          <List disablePadding>{adminItems.map(renderItem)}</List>
        </>
      )}
    </Box>
  );
}
