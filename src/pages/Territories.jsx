import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Chip, CircularProgress, FormControl, FormControlLabel, IconButton, InputLabel, MenuItem, Select, Switch, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong';
import { geoCentroid, geoGraticule10, geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import countries110 from 'world-atlas/countries-110m.json';
import usStates from 'us-atlas/states-10m.json';
import { getTerritoryMap } from '../api/crmApi';
import { NEON } from '../components/graphics/neonTheme';
import useMapGestures from '../hooks/useMapGestures';

// Manufacturer territory map, mobile (2026-12-30). Same data + look as the desktop CrmTerritoryMap: GET /api/crm/territory-map, neon cyan on navy.
// Fill opacity = how certain the agreement is; hatched = only part of the region; dashed = approximate area; ring = a place. Unrecognised text is listed, never drawn.
// Touch: drag to pan, pinch to zoom, tap a region/card to highlight that arrangement.

const HOLDER_COLORS = ['#19d3ff', '#1de9c5', '#6aa9ff', '#9af0ff', '#3ff0a0', '#b69cff', '#5ad0ff', '#7dffd8'];
const TIER = { management_established: 'established', manufacturer_confirmed: 'evidenced', document_evidenced: 'evidenced', third_party_claim: 'claimed' };
const STRENGTH_LABEL = { management_established: 'Established', manufacturer_confirmed: 'Manufacturer confirmed', document_evidenced: 'Documented', third_party_claim: 'Claimed / likely' };
const nrm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const COUNTRY_ALIAS = { 'united states': 'united states of america', 'czech republic': 'czechia' };

const worldFeatures = feature(countries110, countries110.objects.countries).features;
const stateFeatures = feature(usStates, usStates.objects.states).features;
const sphere = { type: 'Sphere' };
const graticule = geoGraticule10();

export default function Territories() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [mfr, setMfr] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [showCoverage, setShowCoverage] = useState(true);
  const [focus, setFocus] = useState(null);
  const [size, setSize] = useState({ w: 360, h: 320 });
  const boxRef = useRef(null);
  const { view, zoomAt, reset, wasDrag, handlers } = useMapGestures({ minK: 0.6, maxK: 30 });

  useEffect(() => {
    let alive = true;
    getTerritoryMap().then((body) => {
      if (!alive) return;
      setData(body);
      if (body.manufacturers && body.manufacturers.length) setMfr(String(body.manufacturers[0].party_id));
    }).catch((e) => { if (alive) setError(e.message || 'Could not load territories'); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const el = boxRef.current; if (!el) return undefined;
    const apply = () => setSize({ w: Math.max(200, el.clientWidth), h: Math.max(200, el.clientHeight) });
    const ro = new ResizeObserver(apply); ro.observe(el); apply();
    return () => ro.disconnect();
  }, [data]);

  const geomFor = useMemo(() => {
    const names = (data && data.region_names) || {};
    const stateByName = {}; stateFeatures.forEach((f) => { stateByName[nrm(f.properties.name)] = f; });
    const countryByName = {}; worldFeatures.forEach((f) => { countryByName[nrm(f.properties.name)] = f; });
    return (code) => {
      const nm = nrm(names[code] || '');
      if (code.startsWith('US-')) return stateByName[nm] || null;
      if (code.includes('-')) return null;
      return countryByName[COUNTRY_ALIAS[nm] || nm] || null;
    };
  }, [data]);

  const arrangements = useMemo(() => {
    if (!data) return [];
    return data.arrangements.filter((a) => String(a.manufacturer.party_id) === String(mfr) && (showHistory || a.status === 'current'));
  }, [data, mfr, showHistory]);
  const colorOf = useMemo(() => {
    const m = {}; let i = 0;
    arrangements.forEach((a) => { if (!(a.holder.party_id in m)) { m[a.holder.party_id] = HOLDER_COLORS[i % HOLDER_COLORS.length]; i += 1; } });
    return (a) => m[a.holder.party_id];
  }, [arrangements]);

  const { path, proj } = useMemo(() => {
    const p = geoNaturalEarth1();
    const feats = [];
    arrangements.forEach((a) => a.regions.forEach((r) => { const g = geomFor(r.code); if (g) feats.push(g); }));
    if (showCoverage && data) (data.coverage || []).forEach((cv) => { const g = geomFor(cv); if (g) feats.push(g); });
    const pad = 24;
    if (feats.length) p.fitExtent([[pad, pad], [size.w - pad, size.h - pad]], { type: 'FeatureCollection', features: feats });
    else p.fitExtent([[pad, pad], [size.w - pad, size.h - pad]], sphere);
    return { path: geoPath(p), proj: p };
  }, [arrangements, geomFor, size, showCoverage, data]);
  useEffect(() => { reset(); }, [mfr, showHistory, size.w, size.h, reset]);

  if (error) return <Alert severity="error" sx={{ m: 2 }}>{error}</Alert>;
  if (!data) return <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}><CircularProgress /></Box>;
  const unresolvedAll = arrangements.filter((a) => a.unresolved.length);
  const toggleFocus = (id) => { if (!wasDrag()) setFocus((f) => (f === id ? null : id)); };

  const regionShapes = [];
  arrangements.forEach((a) => {
    const col = colorOf(a);
    const dim = (focus && focus !== a.relationship_id) ? 0.25 : 1;
    const hist = a.status !== 'current' ? 0.45 : 1;
    const base = NEON.territoryFill[TIER[a.strength] || 'claimed'];
    a.regions.forEach((r) => {
      const g = geomFor(r.code); if (!g) return;
      const key = `${a.relationship_id}-${r.code}`;
      const common = { onClick: () => toggleFocus(a.relationship_id) };
      if (r.quality === 'point') {
        const [cx, cy] = proj(geoCentroid(g));
        regionShapes.push(<circle key={key} {...common} cx={cx} cy={cy} r={6 / view.k} fill="none" stroke={col} strokeWidth={1.8 / view.k} opacity={dim * hist} filter="url(#tmGlow)" />);
      } else {
        const fillOpacity = (r.quality === 'approx' ? base * 0.7 : base) * dim * hist;
        regionShapes.push(
          <path key={key} {...common} d={path(g)} fill={r.quality === 'partial' ? `url(#tmHatch-${col.slice(1)})` : col}
            fillOpacity={r.quality === 'partial' ? Math.max(0.5, fillOpacity * 1.6) * (dim * hist) : fillOpacity}
            stroke={col} strokeOpacity={0.85 * dim * hist} strokeWidth={1.2 / view.k} strokeDasharray={r.quality === 'approx' ? `${4 / view.k} ${3 / view.k}` : undefined}
            style={{ mixBlendMode: 'screen' }} filter="url(#tmGlow)" />,
        );
      }
    });
  });

  const btn = { color: NEON.cyan };
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, bgcolor: NEON.bgDeep, color: NEON.label }}>
      <Box ref={boxRef} sx={{ flex: '0 0 52%', position: 'relative', minHeight: 0, overflow: 'hidden' }}>
        <svg width={size.w} height={size.h} style={{ display: 'block', touchAction: 'none', userSelect: 'none' }} {...handlers}>
          <defs>
            <filter id="tmGlow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
            <radialGradient id="tmBg" cx="50%" cy="45%" r="75%"><stop offset="0%" stopColor={NEON.bgMid} /><stop offset="100%" stopColor={NEON.bgDeep} /></radialGradient>
            {HOLDER_COLORS.map((col) => (
              <pattern key={col} id={`tmHatch-${col.slice(1)}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill={col} fillOpacity="0.12" /><line x1="0" y1="0" x2="0" y2="6" stroke={col} strokeWidth="2" strokeOpacity="0.9" />
              </pattern>
            ))}
          </defs>
          <rect width={size.w} height={size.h} fill="url(#tmBg)" />
          <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
            <path d={path(sphere)} fill="none" stroke={NEON.grid} strokeOpacity="0.35" strokeWidth={1 / view.k} />
            <path d={path(graticule)} fill="none" stroke={NEON.grid} strokeOpacity="0.14" strokeWidth={0.6 / view.k} />
            {worldFeatures.map((f) => <path key={f.id || f.properties.name} d={path(f)} fill={NEON.cyan} fillOpacity="0.045" stroke={NEON.cyan} strokeOpacity="0.22" strokeWidth={0.5 / view.k} />)}
            {stateFeatures.map((f) => <path key={f.id} d={path(f)} fill="none" stroke={NEON.cyan} strokeOpacity="0.16" strokeWidth={0.4 / view.k} />)}
            {showCoverage && (data.coverage || []).map((cv) => { const g = geomFor(cv); return g ? <path key={`cov-${cv}`} d={path(g)} fill="none" stroke={NEON.teal} strokeOpacity="0.95" strokeWidth={2 / view.k} filter="url(#tmGlow)" pointerEvents="none" /> : null; })}
            {regionShapes}
          </g>
        </svg>
        <Box sx={{ position: 'absolute', right: 8, bottom: 8, display: 'flex', flexDirection: 'column', gap: 0.25, bgcolor: NEON.panelBg, border: `1px solid ${NEON.panelBorder}`, borderRadius: 1 }}>
          <IconButton size="small" sx={btn} onClick={() => zoomAt(1.5, size.w / 2, size.h / 2)}><AddIcon fontSize="small" /></IconButton>
          <IconButton size="small" sx={btn} onClick={() => zoomAt(1 / 1.5, size.w / 2, size.h / 2)}><RemoveIcon fontSize="small" /></IconButton>
          <IconButton size="small" sx={btn} onClick={reset}><CenterFocusStrongIcon fontSize="small" /></IconButton>
        </Box>
        <Box sx={{ position: 'absolute', left: 8, bottom: 8, bgcolor: NEON.panelBg, border: `1px solid ${NEON.panelBorder}`, borderRadius: 1, p: 0.75, fontSize: 10.5, lineHeight: 1.5, maxWidth: '70%' }}>
          <div>Brighter = stronger evidence &middot; hatched = part of region</div>
          <div>dashed = approximate &middot; ring = a place &middot; <span style={{ color: NEON.teal }}>&#9473;</span> our coverage</div>
        </Box>
      </Box>

      <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', borderTop: `1px solid ${NEON.panelBorder}`, bgcolor: NEON.panelBg, p: 1.25, touchAction: 'pan-y' }}>
        <FormControl size="small" fullWidth sx={{ mb: 0.5 }}>
          <InputLabel sx={{ color: NEON.label }}>Manufacturer</InputLabel>
          <Select label="Manufacturer" value={mfr} onChange={(e) => { setMfr(e.target.value); setFocus(null); }} sx={{ color: NEON.label }}>
            {data.manufacturers.map((m) => <MenuItem key={m.party_id} value={String(m.party_id)}>{m.name} ({m.count})</MenuItem>)}
          </Select>
        </FormControl>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 1 }}>
          <FormControlLabel control={<Switch size="small" checked={showHistory} onChange={(e) => setShowHistory(e.target.checked)} />} label={<Typography variant="body2">Historical / disputed</Typography>} />
          <FormControlLabel control={<Switch size="small" checked={showCoverage} onChange={(e) => setShowCoverage(e.target.checked)} />} label={<Typography variant="body2">Our coverage</Typography>} />
        </Box>
        {!arrangements.length && <Typography variant="body2" sx={{ mt: 1, opacity: 0.8 }}>No current territory recorded for this manufacturer.</Typography>}
        {arrangements.map((a) => (
          <Box key={a.relationship_id} onClick={() => setFocus((f) => (f === a.relationship_id ? null : a.relationship_id))}
            sx={{ mt: 1, p: 1, borderRadius: 1, border: `1px solid ${focus === a.relationship_id ? colorOf(a) : NEON.panelBorder}`, opacity: a.status === 'current' ? 1 : 0.6,
              boxShadow: focus === a.relationship_id ? `0 0 12px ${colorOf(a)}55` : 'none' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: colorOf(a), boxShadow: `0 0 8px ${colorOf(a)}` }} />
              <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{a.holder.name}</Typography>
            </Box>
            <Box sx={{ mt: 0.5, display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
              <Chip size="small" label={STRENGTH_LABEL[a.strength]} sx={{ color: NEON.label, borderColor: NEON.panelBorder }} variant="outlined" />
              <Chip size="small" label={a.exclusivity || 'exclusivity unknown'} sx={{ color: NEON.label, borderColor: NEON.panelBorder }} variant="outlined" />
              {a.status !== 'current' && <Chip size="small" label={a.status} color="warning" variant="outlined" />}
            </Box>
            <Typography variant="body2" sx={{ mt: 0.5, opacity: 0.9 }}>{a.territory_text.join('; ')}</Typography>
            {a.unresolved.length > 0 && <Typography variant="caption" sx={{ color: '#ffcc66' }}>Not mapped (text only): {a.unresolved.join('; ')}</Typography>}
          </Box>
        ))}
        {unresolvedAll.length > 0 && <Typography variant="caption" sx={{ display: 'block', mt: 1.5, opacity: 0.7 }}>Text that could not be matched to a region is listed, never guessed.</Typography>}
      </Box>
    </Box>
  );
}
