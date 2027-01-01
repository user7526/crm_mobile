import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Typography, IconButton, AppBar, Toolbar, Paper, Checkbox, Switch, FormControlLabel, Alert, Button, Select, MenuItem, FormControl } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { colors as c } from '../theme';
import { useFontSize } from '../contexts/FontSizeContext';
import { fetchMe, getRealRole, getViewAs, setViewAs } from '../api/auth';
import { updateProfile, sendTestPush } from '../api/pushApi';
import { isPushSupported, getExistingSubscription, subscribeToPush, unsubscribeFromPush } from '../utils/pushNotifications';

export default function Settings() {
  const navigate = useNavigate();
  const { fontSize, setFontSize, MIN_FONT_SIZE, MAX_FONT_SIZE, fs } = useFontSize();

  // AIW Tasks push notifications (AI_WATCH_DEPLOYMENT_PLAN.md D4, migration
  // 247). This app has no AuthContext of its own (it borrows AIW's session,
  // see src/api/auth.js) -- fetchMe() is the source for the current values.
  const [alertChecked, setAlertChecked] = useState(false);
  const [dueChecked, setDueChecked] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [testSent, setTestSent] = useState(false);
  const [viewAs, setViewAsState] = useState(getViewAs() || 'superadmin');
  const changeViewAs = (role) => { setViewAs(role); setViewAsState(role); navigate('/'); };

  useEffect(() => {
    let cancelled = false;
    fetchMe()
      .then((me) => {
        if (cancelled) return;
        setAlertChecked(!!me.notify_task_alert);
        setDueChecked(!!me.notify_task_due);
      })
      .catch(() => {});
    if (isPushSupported()) {
      getExistingSubscription()
        .then((sub) => { if (!cancelled) setPushEnabled(!!sub); })
        .catch(() => { if (!cancelled) setPushEnabled(false); });
    } else {
      setPushEnabled(false);
    }
    return () => { cancelled = true; };
  }, []);

  const savePreference = async (field, value) => {
    setError('');
    setBusy(true);
    try {
      await updateProfile({ [field]: value });
    } catch (e) {
      setError(e.message);
      if (field === 'notify_task_alert') setAlertChecked(!value);
      if (field === 'notify_task_due') setDueChecked(!value);
    } finally {
      setBusy(false);
    }
  };

  const togglePush = async (checked) => {
    setError('');
    setBusy(true);
    try {
      if (checked) await subscribeToPush();
      else await unsubscribeFromPush();
      setPushEnabled(checked);
    } catch (e) {
      setError(e.message || 'Could not update push notification permission');
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    setError('');
    setTestSent(false);
    setBusy(true);
    try {
      await sendTestPush();
      setTestSent(true);
    } catch (e) {
      setError(e.message || 'Could not send a test notification');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: c.bg }}>
      <AppBar position="static" elevation={0} sx={{ bgcolor: c.surface, borderBottom: `1px solid ${c.border}` }}>
        <Toolbar variant="dense" sx={{ minHeight: 44 }}>
          {/* navigate(-1), not a path (task #443, 2026-11-04): the gear
              icon always PUSHES a new /settings history entry (see
              AppShell.jsx), so popping back here is correct and keeps
              the native/PWA back gesture unwinding the real stack
              afterward instead of bouncing between this page and
              wherever Settings was opened from. */}
          <IconButton size="small" onClick={() => navigate(-1)} sx={{ color: c.muted, mr: 1 }}>
            <ArrowBackIcon fontSize="small" />
          </IconButton>
          <Typography sx={{ flex: 1, fontWeight: 700, fontSize: fs(1), color: c.primary }}>
            Settings
          </Typography>
        </Toolbar>
      </AppBar>

      <Box sx={{ flex: 1, overflow: 'auto', touchAction: 'pan-y', p: 2 }}>
        {getRealRole() === 'superadmin' && (
          <Paper elevation={0} sx={{ p: 2, mb: 2, bgcolor: c.surface, border: `1px solid ${c.border}` }} data-testid="view-app-as">
            <Typography sx={{ color: c.primary, fontWeight: 600, fontSize: fs(0.9), mb: 0.5 }}>View app as</Typography>
            <Typography sx={{ color: c.muted, fontSize: fs(0.75), mb: 1.5 }}>
              Temporarily view this app as a lower role -- including the restricted WSI Sales account -- with the real server-side permissions of that role (record visibility overrides, shared
              content, events, contacts, attachments). Your account stays SuperAdmin, actions are still recorded under your own identity, and reloading the app resets this.
            </Typography>
            <FormControl size="small" fullWidth>
              <Select value={viewAs} onChange={(e) => changeViewAs(e.target.value)}>
                <MenuItem value="superadmin">SuperAdmin (actual)</MenuItem>
                <MenuItem value="admin">Admin</MenuItem>
                <MenuItem value="qa">QA</MenuItem>
                <MenuItem value="regular">Regular</MenuItem>
                <MenuItem value="read-only">Read-only</MenuItem>
                <MenuItem value="wsi_sales">WSI Sales (restricted)</MenuItem>
              </Select>
            </FormControl>
            {viewAs !== 'superadmin' && <Alert severity="warning" sx={{ mt: 1 }}>Viewing as {viewAs}. Switch back to SuperAdmin here when finished.</Alert>}
          </Paper>
        )}
        <Paper elevation={0} sx={{ p: 2, bgcolor: c.surface, border: `1px solid ${c.border}` }}>
          <Typography sx={{ color: c.primary, fontWeight: 600, fontSize: fs(0.9), mb: 0.5 }}>
            Font size
          </Typography>
          <Typography sx={{ color: c.muted, fontSize: fs(0.75), mb: 1.5 }}>
            Adjusts the text size across the whole app.
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <IconButton
              size="small"
              onClick={() => setFontSize((f) => Math.max(MIN_FONT_SIZE, f - 2))}
              disabled={fontSize <= MIN_FONT_SIZE}
            >
              <Typography sx={{ fontSize: 15, fontWeight: 700, color: c.primary }}>A-</Typography>
            </IconButton>
            <Typography variant="body2" sx={{ minWidth: 34, textAlign: 'center', color: c.text }}>{fontSize}px</Typography>
            <IconButton
              size="small"
              onClick={() => setFontSize((f) => Math.min(MAX_FONT_SIZE, f + 2))}
              disabled={fontSize >= MAX_FONT_SIZE}
            >
              <Typography sx={{ fontSize: 18, fontWeight: 700, color: c.primary }}>A+</Typography>
            </IconButton>
          </Box>
        </Paper>

        <Paper elevation={0} sx={{ p: 2, mt: 2, bgcolor: c.surface, border: `1px solid ${c.border}` }}>
          <Typography sx={{ color: c.primary, fontWeight: 600, fontSize: fs(0.9), mb: 0.5 }}>
            Task Notifications
          </Typography>
          <Typography sx={{ color: c.muted, fontSize: fs(0.75), mb: 1.5 }}>
            Get a push notification on this device for tasks assigned to you. Off by default.
          </Typography>

          {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}

          <FormControlLabel
            sx={{ display: 'block' }}
            control={
              <Checkbox
                size="small"
                checked={alertChecked}
                disabled={busy}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setAlertChecked(checked);
                  savePreference('notify_task_alert', checked);
                }}
              />
            }
            label={<Typography sx={{ fontSize: fs(0.8) }}>Notify me on alert dates of tasks assigned to me</Typography>}
          />
          <FormControlLabel
            sx={{ display: 'block', mb: 1.5 }}
            control={
              <Checkbox
                size="small"
                checked={dueChecked}
                disabled={busy}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setDueChecked(checked);
                  savePreference('notify_task_due', checked);
                }}
              />
            }
            label={<Typography sx={{ fontSize: fs(0.8) }}>Notify me on due dates of tasks assigned to me</Typography>}
          />

          {!isPushSupported() ? (
            <Alert severity="info">
              Push notifications aren't supported in this browser. On iOS, add this app to your Home
              Screen first (Share -&gt; Add to Home Screen), then revisit this setting from there.
            </Alert>
          ) : (
            <>
              <FormControlLabel
                sx={{ display: 'block' }}
                control={
                  <Switch
                    size="small"
                    checked={!!pushEnabled}
                    disabled={busy || pushEnabled === null}
                    onChange={(e) => togglePush(e.target.checked)}
                  />
                }
                label={<Typography sx={{ fontSize: fs(0.8) }}>Enable push notifications on this device</Typography>}
              />
              {pushEnabled && (
                <Box sx={{ mt: 1 }}>
                  <Button variant="outlined" size="small" disabled={busy} onClick={sendTest}>
                    Send test notification
                  </Button>
                  {testSent && (
                    <Typography sx={{ display: 'block', mt: 0.5, fontSize: fs(0.75), color: 'success.main' }}>
                      Test notification sent -- check this device.
                    </Typography>
                  )}
                </Box>
              )}
            </>
          )}
        </Paper>
      </Box>
    </Box>
  );
}
