import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, CircularProgress, FormControlLabel, IconButton, Switch, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { getRelationshipMap } from '../api/crmApi';
import { NEON } from '../components/graphics/neonTheme';
import { TYPE_INFO, FAMILY_ORDER, familyOf, trunc } from '../components/graphics/relationshipTypes';
import PartyRelationshipMap3D from '../components/graphics/PartyRelationshipMap3D';
import { useFontSize } from '../contexts/FontSizeContext';

// 3D relationship map for one party (2026-12-30). Data: GET /api/crm/parties/{id}/relationship-map. The graph/scene code is the desktop
// PartyRelationshipMap3D (touch gestures added); this wrapper does what desktop's PartyRelationshipMap does -- legend, type colours, hide/show.

const FAMILY_HUE = { corporate: 190, channel: 38, supply: 150, project: 222, competition: 355, contacts: 280, general: 200 };
const colorFor = (type, idx) => {
  const fam = familyOf(type);
  const hue = FAMILY_HUE[fam] ?? 200;
  const sat = fam === 'general' ? 20 : 88;
  return `hsl(${hue} ${sat}% ${58 + (idx % 4) * 7}%)`;
};

export default function RelationshipMap() {
  const { partyId } = useParams();
  const navigate = useNavigate();
  const { fsPx, fontSize, DEFAULT_FONT_SIZE } = useFontSize();
  const fsNum = Math.round(13 * (fontSize / (DEFAULT_FONT_SIZE || 14)));
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [historical, setHistorical] = useState(false);
  const [hidden, setHidden] = useState(() => new Set());

  useEffect(() => {
    let alive = true;
    setLoading(true); setError('');
    getRelationshipMap(partyId, { includeHistorical: historical })
      .then((d) => { if (alive) setData(d); })
      .catch((e) => { if (alive) setError(e.message || 'Could not load the relationship map'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [partyId, historical]);

  const types = useMemo(() => {
    const counts = {};
    const add = (e) => { counts[e.relationship_type] = (counts[e.relationship_type] || 0) + 1; };
    (data?.edges || []).forEach(add);
    Object.values(data?.second_level || {}).forEach((s) => (s.edges || []).forEach(add));
    Object.values(data?.deeper_levels || {}).forEach((lv) => Object.values(lv).forEach((s) => (s.edges || []).forEach(add)));
    return Object.keys(counts).sort((a, b) => {
      const fa = FAMILY_ORDER.indexOf(familyOf(a)); const fb = FAMILY_ORDER.indexOf(familyOf(b));
      return fa - fb || a.localeCompare(b);
    }).map((type) => ({ type, count: counts[type] }));
  }, [data]);
  const typeColors = useMemo(() => {
    const m = {}; const perFam = {};
    types.forEach(({ type }) => { const f = familyOf(type); perFam[f] = (perFam[f] || 0); m[type] = colorFor(type, perFam[f]); perFam[f] += 1; });
    return m;
  }, [types]);
  const toggleType = useCallback((t) => setHidden((s) => { const n = new Set(s); if (n.has(t)) n.delete(t); else n.add(t); return n; }), []);
  const colors = useMemo(() => ({ text: NEON.label, textMuted: '#8fb7c6', textSecondary: '#b6dce8', border: NEON.panelBorder, surface: NEON.panelBg }), []);
  const centerName = data?.center?.name || '';

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, bgcolor: NEON.bgDeep }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: 0.5, py: 0.25, bgcolor: NEON.panelBg, borderBottom: `1px solid ${NEON.panelBorder}`, flexShrink: 0 }}>
        <IconButton size="small" onClick={() => navigate(-1)} sx={{ color: NEON.cyan }}><ArrowBackIcon /></IconButton>
        <Typography noWrap sx={{ flex: 1, color: NEON.label, fontWeight: 700, fontSize: fsPx(14) }}>{centerName || 'Relationship map'}</Typography>
        <FormControlLabel sx={{ mr: 0.5 }} control={<Switch size="small" checked={historical} onChange={(e) => setHistorical(e.target.checked)} />}
          label={<Typography sx={{ color: NEON.label, fontSize: fsPx(11) }}>Historical</Typography>} />
      </Box>
      {error && <Alert severity="error" sx={{ m: 1 }}>{error}</Alert>}
      {loading && !data && <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}><CircularProgress /></Box>}
      {data && (
        <PartyRelationshipMap3D
          data={data}
          centerId={Number(partyId)}
          hiddenTypes={hidden}
          typeColors={typeColors}
          legend={types}
          toggleType={toggleType}
          centerName={centerName}
          colors={colors}
          fs={fsNum}
          trunc={trunc}
          onRecenter={(id) => navigate(`/parties/${id}/map`, { replace: true })}
        />
      )}
    </Box>
  );
}
