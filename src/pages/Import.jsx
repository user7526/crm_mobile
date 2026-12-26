import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box, Typography, TextField, Paper, Chip, CircularProgress, Button,
  Accordion, AccordionSummary, AccordionDetails, Alert, IconButton, Tooltip,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import { previewChatGptImport, commitChatGptImport, getChatGptImportFormatInstructions } from '../api/crmApi';
import { colors as c } from '../theme';
import { useFontSize } from '../contexts/FontSizeContext';

function apiErrorMessage(data) {
  if (!data) return 'Request failed';
  if (typeof data.detail === 'string') return data.detail;
  return 'Request failed';
}

const ACTION_COLOR = {
  create: 'success', update: 'info', needs_review: 'warning',
  create_task: 'success', update_task: 'info', delete_task: 'error', create_insight: 'success', update_insight: 'info',
  invalid_party_id: 'error', invalid_contact_id: 'error', affiliation_error: 'error', intel_error: 'error',
  create_affiliation: 'success', create_former_affiliation: 'success', update_former_affiliation: 'info',
  update_current_affiliation: 'info', affiliation_unchanged: 'default',
  create_intel: 'success', update_intel: 'info', supersede_intel: 'info', intel_exists: 'default', intel_unchanged: 'default',
  create_arrangement: 'success', update_arrangement: 'info', arrangement_unchanged: 'default', end_arrangement: 'warning',
  supersede_arrangement: 'info', arrangement_error: 'error', skipped: 'default',
};

export default function Import() {
  const { fsPx } = useFontSize();
  const [csvText, setCsvText] = useState('');
  const [attached, setAttached] = useState(null);
  const fileInputRef = useRef(null);
  const onAttachCsv = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      let text;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1252').decode(buf); }
      text = text.replace(/^\uFEFF/, '');
      if (!text.trim()) { setError('That file is empty'); return; }
      setError(''); setCsvText(text); setPreview(null); setCommitted(null);
      setAttached({ name: file.name, chars: text.length, lines: text.split(/\r?\n/).filter(Boolean).length });
    } catch (err) { setError(`Could not read file: ${err.message || err}`); }
  };
  const [previewing, setPreviewing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [preview, setPreview] = useState(null);
  const [committed, setCommitted] = useState(null);
  const [error, setError] = useState('');
  const [importSpec, setImportSpec] = useState({ body: '', error: '' });

  useEffect(() => {
    let cancelled = false;
    getChatGptImportFormatInstructions()
      .then((data) => {
        if (!data?.body) throw new Error('Could not load import instructions');
        if (!cancelled) setImportSpec({ body: data.body, error: '' });
      })
      .catch((err) => { if (!cancelled) setImportSpec({ body: '', error: err.message || 'Could not load import instructions' }); });
    return () => { cancelled = true; };
  }, []);

  const resultRows = preview?.results || [];
  const needsReviewCount = useMemo(() => resultRows.filter((r) => r.needs_review).length, [resultRows]);

  const runPreview = useCallback(async () => {
    if (!csvText.trim()) { setError('Paste the CSV text first'); return; }
    setError('');
    setPreviewing(true);
    setCommitted(null);
    try {
      const data = await previewChatGptImport(csvText);
      setPreview(data);
    } catch (e) {
      setError(e.message || 'Preview failed');
    } finally {
      setPreviewing(false);
    }
  }, [csvText]);

  // Mobile v1 simplification: ambiguous fuzzy-matched rows (needs_review)
  // default to "create new" on commit, same as desktop when the user
  // doesn't manually resolve them -- there's no per-row override picker
  // here yet. Resolve ambiguous matches on desktop CRM's Import tab first
  // if that matters for a given report.
  const runCommit = useCallback(async () => {
    setError('');
    setCommitting(true);
    try {
      const rowOverrides = preview?.recommended_overrides || [];
      const data = await commitChatGptImport(csvText, rowOverrides);
      setCommitted(data);
      setPreview(null);
    } catch (e) {
      setError(e.message || 'Import failed');
    } finally {
      setCommitting(false);
    }
  }, [csvText, preview]);

  return (
    <Box sx={{ flex: 1, overflow: 'auto', p: 1.5 }}>
      <Typography sx={{ fontWeight: 700, mb: 0.5 }}>Import from ChatGPT</Typography>
      <Typography variant="body2" sx={{ color: c.muted, mb: 1.5 }}>
        Paste a CSV export of a ChatGPT market-research report to upsert it into CRM.
      </Typography>

      <Accordion sx={{ mb: 1.5 }}>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography variant="subtitle2">Format to give ChatGPT</Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1 }}>
            <Tooltip title="Copy to clipboard">
              <IconButton size="small" disabled={!importSpec.body} onClick={() => navigator.clipboard.writeText(importSpec.body)}>
                <ContentCopyIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
          {importSpec.error ? (
            <Alert severity="error">{importSpec.error}</Alert>
          ) : !importSpec.body ? (
            <CircularProgress size={20} />
          ) : (
            <Box component="pre" sx={{
              whiteSpace: 'pre-wrap', fontSize: fsPx(11), fontFamily: 'monospace',
              bgcolor: c.surface, p: 1.25, borderRadius: 1, m: 0,
            }}>
              {importSpec.body}
            </Box>
          )}
        </AccordionDetails>
      </Accordion>

      <Paper variant="outlined" sx={{ p: 1.25, mb: 1.5 }}>
        <input ref={fileInputRef} type="file" accept=".csv,text/csv,text/plain,.txt" hidden onChange={onAttachCsv} />
        <Button size="small" variant="outlined" onClick={() => fileInputRef.current?.click()} fullWidth sx={{ mb: 1 }}>
          Attach CSV file
        </Button>
        {attached && (
          <Alert severity="info" sx={{ mb: 1 }} onClose={() => { setAttached(null); setCsvText(''); setPreview(null); setCommitted(null); }}>
            {attached.name} ({attached.lines.toLocaleString()} lines, {Math.round(attached.chars / 1024).toLocaleString()} KB)
            {csvText.length > 200000 ? ' - too large to display; Preview shows what will happen.' : ''}
          </Alert>
        )}
        {csvText.length <= 200000 && (
        <TextField
          multiline minRows={6} maxRows={14} fullWidth
          placeholder="Paste CSV text here..."
          value={csvText}
          onChange={(e) => { setCsvText(e.target.value); setAttached(null); setPreview(null); setCommitted(null); }}
          sx={{ mb: 1, '& textarea': { fontFamily: 'monospace', fontSize: fsPx(12) } }}
        />
        )}
        <Button size="small" variant="outlined" onClick={runPreview} disabled={previewing} fullWidth sx={{ mb: 1 }}>
          {previewing ? <CircularProgress size={18} /> : 'Preview'}
        </Button>
        {preview && (
          <Button size="small" variant="contained" onClick={runCommit} disabled={committing} fullWidth>
            {committing ? <CircularProgress size={18} /> : `Import ${resultRows.length} row(s)${needsReviewCount ? ` (${needsReviewCount} ambiguous -> create new)` : ''}`}
          </Button>
        )}
      </Paper>

      {error && <Alert severity="error" sx={{ mb: 1.5 }}>{apiErrorMessage({ detail: error })}</Alert>}

      {preview && (
        <Box sx={{ mb: 2 }}>
          <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Preview ({resultRows.length} rows)</Typography>
          {(preview.warnings || []).map((w, i) => (
            <Alert key={i} severity="warning" sx={{ mb: 0.5 }}>{w}</Alert>
          ))}
          {resultRows.map((r) => (
            <Paper key={r.row_index} variant="outlined" sx={{ p: 1, mb: 0.5, display: 'flex', alignItems: 'center', gap: 1 }}>
              <Chip size="small" label={r.action} color={ACTION_COLOR[r.action] || 'default'} variant="outlined" sx={{ height: 20, fontSize: fsPx(11) }} />
              <Typography variant="body2" sx={{ flex: 1 }}>{r.name || r.subject}</Typography>
            </Paper>
          ))}
        </Box>
      )}

      {committed && (
        <Alert severity="success">Imported {committed.results?.length ?? 0} row(s).</Alert>
      )}
    </Box>
  );
}
