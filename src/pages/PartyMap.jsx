import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Box, Chip, CircularProgress, IconButton, InputAdornment, MenuItem, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong';
import SearchIcon from '@mui/icons-material/Search';
import CloseIcon from '@mui/icons-material/Close';
import { geoMercator, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import countries110 from 'world-atlas/countries-110m.json';
import usStates from 'us-atlas/states-10m.json';
import { getPartyMap, logoUrl, listEvents } from '../api/crmApi';
import PartyLogo from '../components/PartyLogo';
import { NEON } from '../components/graphics/neonTheme';
import useMapGestures from '../hooks/useMapGestures';

// World map of every party with a recognisable location (2026-12-30). Data: GET /api/crm/party-map (server geocodes city/state/country text).
// Neon look to match the other graphical pages. Touch: drag = pan, pinch = zoom, tap a bubble = zoom into the cluster / list its parties.
// Dot colour: customer / prospect / vendor-side / competitor. Hollow dashed ring = approximate (state or country level).

const CELL = 34;
const worldFeatures = feature(countries110, countries110.objects.countries);
const stateFeatures = feature(usStates, usStates.objects.states);
const humanize = (s) => String(s || '').replace(/_/g, ' ');
const COLORS = { customer: '#3ff0a0', prospect: '#ffb84d', vendor: '#19d3ff', competitor: '#ff6b6b', other: '#9fb3bd' };
const colorFor = (rs) => {
  const r = rs || [];
  if (r.includes('competitor')) return COLORS.competitor;
  if (r.includes('customer')) return COLORS.customer;
  if (r.some((x) => x.endsWith('_prospect'))) return COLORS.prospect;
  if (r.some((x) => ['vendor', 'manufacturer', 'distributor', 'master_distributor', 'supplier'].includes(x))) return COLORS.vendor;
  return COLORS.other;
};
const GROUPS = [
  { key: 'customer', label: 'Customers', test: (rs) => rs.includes('customer') },
  { key: 'prospect', label: 'Prospects', test: (rs) => rs.some((x) => x.endsWith('_prospect')) },
  { key: 'vendor', label: 'Vendor-side', test: (rs) => rs.some((x) => ['vendor', 'manufacturer', 'distributor', 'master_distributor', 'supplier'].includes(x)) },
  { key: 'competitor', label: 'Competitors', test: (rs) => rs.includes('competitor') },
];

export default function PartyMap() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [groups, setGroups] = useState(() => new Set());     // empty = every group
  const [picked, setPicked] = useState(null);
  const [eventId, setEventId] = useState('');                 // '' = every party; else only parties tied to that event
  const [eventOptions, setEventOptions] = useState([]);
  useEffect(() => { listEvents().then((d) => setEventOptions(d.events || [])).catch(() => {}); }, []);
  const [size, setSize] = useState({ w: 360, h: 480 });
  const boxRef = useRef(null);
  const { view, setView, zoomAt, reset, wasDrag, handlers } = useMapGestures({ minK: 1, maxK: 60 });

  useEffect(() => {
    let alive = true;
    getPartyMap(false, eventId || null).then((b) => { if (alive) setData(b); }).catch((e) => { if (alive) setError(e.message || 'Could not load the party map'); });
    return () => { alive = false; };
  }, [eventId]);

  useEffect(() => {
    const el = boxRef.current; if (!el) return undefined;
    const apply = () => setSize({ w: Math.max(200, el.clientWidth), h: Math.max(200, el.clientHeight) });
    const ro = new ResizeObserver(apply); ro.observe(el); apply();
    return () => ro.disconnect();
  }, [data]);

  const proj = useMemo(() => geoMercator().scale((size.w / (2 * Math.PI)) * 1.1).center([-60, 30]).translate([size.w / 2, size.h / 2]), [size]);
  const land = useMemo(() => { const gp = geoPath(proj); return gp(worldFeatures) || ''; }, [proj]);
  // State / province boundaries for the whole world (Natural Earth admin-1 lines, ~2 MB) -- lazy-loaded so the map opens immediately.
  const [admin1, setAdmin1] = useState(null);
  useEffect(() => {
    let alive = true;
    import('../assets/admin1-lines.json').then((m) => { if (alive) setAdmin1(m.default || m); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const states = useMemo(() => {
    const gp = geoPath(proj).digits(1);
    if (admin1) return gp(feature(admin1, admin1.objects.lines)) || '';
    return gp({ type: 'FeatureCollection', features: stateFeatures.features }) || '';
  }, [proj, admin1]);

  const allPoints = useMemo(() => data?.points || [], [data]);
  const points = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return allPoints.filter((p) => {
      const rs = p.roles || [];
      if (groups.size && !GROUPS.some((g) => groups.has(g.key) && g.test(rs))) return false;
      if (needle && !`${p.name} ${p.place}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [allPoints, groups, q]);

  const bubbles = useMemo(() => {
    const cells = {};
    points.forEach((p) => {
      const xy = proj([p.lon, p.lat]); if (!xy) return;
      const sx = view.x + view.k * xy[0]; const sy = view.y + view.k * xy[1];
      if (sx < -60 || sy < -60 || sx > size.w + 60 || sy > size.h + 60) return;
      const key = `${Math.floor(sx / CELL)}:${Math.floor(sy / CELL)}`;
      (cells[key] = cells[key] || []).push({ p, bx: xy[0], by: xy[1] });
    });
    return Object.entries(cells).map(([key, items]) => {
      const bx = items.reduce((s, i) => s + i.bx, 0) / items.length;
      const by = items.reduce((s, i) => s + i.by, 0) / items.length;
      return { key, items, bx, by, sx: view.x + view.k * bx, sy: view.y + view.k * by, parties: new Set(items.map((i) => i.p.party_id)).size };
    });
  }, [points, proj, view, size]);

  const tapBubble = useCallback((b) => {
    if (wasDrag()) return;
    const xs = b.items.map((i) => i.bx); const ys = b.items.map((i) => i.by);
    const spread = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    if (b.items.length === 1 || spread < 0.5 || view.k >= 59) { setPicked(b.items.map((i) => i.p)); return; }
    const k = Math.min(60, Math.max(view.k * 1.8, (0.6 * Math.min(size.w, size.h)) / Math.max(spread, 1)));
    setView({ k, x: size.w / 2 - k * ((Math.max(...xs) + Math.min(...xs)) / 2), y: size.h / 2 - k * ((Math.max(...ys) + Math.min(...ys)) / 2) });
  }, [view.k, size, setView, wasDrag]);

  const toggleGroup = (k) => setGroups((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const partyCount = useMemo(() => new Set(points.map((p) => p.party_id)).size, [points]);

  if (error) return <Alert severity="error" sx={{ m: 2 }}>{error}</Alert>;
  if (!data) return <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}><CircularProgress /></Box>;
  const btn = { color: NEON.cyan };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, bgcolor: NEON.bgDeep, color: NEON.label }}>
      <Box sx={{ p: 1, bgcolor: NEON.panelBg, borderBottom: `1px solid ${NEON.panelBorder}`, flexShrink: 0 }}>
        <TextField size="small" fullWidth placeholder={`Search name or place (${partyCount} of ${data.party_count} parties shown)`} value={q} onChange={(e) => setQ(e.target.value)}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" sx={{ color: NEON.cyan }} /></InputAdornment>, sx: { color: NEON.label } }} />
        {eventOptions.length > 0 && (
          <TextField select size="small" fullWidth value={eventId} onChange={(e) => setEventId(e.target.value)} sx={{ mt: 0.75 }} SelectProps={{ displayEmpty: true }} InputProps={{ sx: { color: NEON.label } }}>
            <MenuItem value="">All events</MenuItem>
            {eventOptions.map((e) => <MenuItem key={e.party_id} value={e.party_id}>{e.legal_name}</MenuItem>)}
          </TextField>
        )}
        <Box sx={{ display: 'flex', gap: 0.5, mt: 0.75, overflowX: 'auto' }}>
          {GROUPS.map((g) => (
            <Chip key={g.key} size="small" label={g.label} onClick={() => toggleGroup(g.key)} variant={groups.has(g.key) ? 'filled' : 'outlined'}
              sx={{ color: groups.has(g.key) ? '#02131f' : NEON.label, bgcolor: groups.has(g.key) ? COLORS[g.key] : 'transparent', borderColor: COLORS[g.key], flexShrink: 0 }} />
          ))}
        </Box>
      </Box>

      <Box ref={boxRef} sx={{ flex: 1, position: 'relative', minHeight: 0, overflow: 'hidden' }}>
        <svg width={size.w} height={size.h} style={{ display: 'block', touchAction: 'none', userSelect: 'none' }} {...handlers}
          onClick={(e) => { if (e.target.tagName !== 'circle' && !wasDrag()) setPicked(null); }}>
          <defs>
            <radialGradient id="pmBg" cx="50%" cy="45%" r="75%"><stop offset="0%" stopColor={NEON.bgMid} /><stop offset="100%" stopColor={NEON.bgDeep} /></radialGradient>
            <filter id="pmGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.5" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          </defs>
          <rect width={size.w} height={size.h} fill="url(#pmBg)" />
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            <path d={land} fill={NEON.cyan} fillOpacity="0.07" stroke={NEON.cyan} strokeOpacity="0.3" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
            <path d={states} fill="none" stroke={NEON.cyan} strokeOpacity="0.16" strokeWidth={0.5} vectorEffect="non-scaling-stroke" />
          </g>
          {bubbles.map((b) => {
            const cluster = b.items.length > 1;
            const col = colorFor(b.items[0].p.roles);
            const approxOnly = b.items.every((i) => i.p.precision !== 'city');
            const r = cluster ? Math.min(26, 11 + Math.sqrt(b.parties) * 3.2) : 7;
            return (
              <g key={b.key} transform={`translate(${b.sx} ${b.sy})`} onClick={(e) => { e.stopPropagation(); tapBubble(b); }}>
                {cluster ? (
                  <>
                    <circle r={r} fill="rgba(3,20,36,0.88)" stroke={NEON.core} strokeWidth={2} strokeDasharray={approxOnly ? '3 2' : undefined} filter="url(#pmGlow)" />
                    <text textAnchor="middle" dy="0.35em" fontSize={12} fontWeight={700} fill="#fff" style={{ pointerEvents: 'none' }}>{b.parties}</text>
                  </>
                ) : b.items[0].p.logo_id && !approxOnly ? (
                  <>
                    <circle r={13} fill="#fff" stroke={col} strokeWidth={2} filter="url(#pmGlow)" />
                    <image href={logoUrl(b.items[0].p.party_id, b.items[0].p.logo_id, 'thumb')} x={-10} y={-10} width={20} height={20} preserveAspectRatio="xMidYMid meet" style={{ pointerEvents: 'none' }} />
                  </>
                ) : (
                  <circle r={r} fill={approxOnly ? 'rgba(3,20,36,0.6)' : col} stroke={approxOnly ? col : '#ffffff'} strokeWidth={approxOnly ? 2 : 1.5}
                    strokeDasharray={approxOnly ? '2 2' : undefined} fillOpacity={0.92} filter="url(#pmGlow)" />
                )}
              </g>
            );
          })}
        </svg>
        <Box sx={{ position: 'absolute', right: 8, bottom: picked ? 'calc(40% + 8px)' : 8, display: 'flex', flexDirection: 'column', gap: 0.25, bgcolor: NEON.panelBg, border: `1px solid ${NEON.panelBorder}`, borderRadius: 1 }}>
          <IconButton size="small" sx={btn} onClick={() => zoomAt(1.5, size.w / 2, size.h / 2)}><AddIcon fontSize="small" /></IconButton>
          <IconButton size="small" sx={btn} onClick={() => zoomAt(1 / 1.5, size.w / 2, size.h / 2)}><RemoveIcon fontSize="small" /></IconButton>
          <IconButton size="small" sx={btn} onClick={reset}><CenterFocusStrongIcon fontSize="small" /></IconButton>
        </Box>
        {!picked && (
          <Typography sx={{ position: 'absolute', left: 8, bottom: 8, fontSize: 10.5, lineHeight: 1.4, bgcolor: NEON.panelBg, border: `1px solid ${NEON.panelBorder}`, borderRadius: 1, p: 0.75, maxWidth: '72%' }}>
            Hollow dashed ring = approximate (state/country). Locations are estimates from city/state text.
          </Typography>
        )}
      </Box>

      {picked && (
        <Box sx={{ flex: '0 0 40%', minHeight: 0, overflowY: 'auto', borderTop: `1px solid ${NEON.panelBorder}`, bgcolor: NEON.panelBg, p: 1.25 }}>
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <Typography sx={{ fontWeight: 700, flex: 1 }}>{new Set(picked.map((p) => p.party_id)).size} part{new Set(picked.map((p) => p.party_id)).size === 1 ? 'y' : 'ies'} here</Typography>
            <IconButton size="small" sx={btn} onClick={() => setPicked(null)}><CloseIcon fontSize="small" /></IconButton>
          </Box>
          {picked.slice(0, 100).map((p, i) => (
            <Box key={`${p.party_id}-${i}`} onClick={() => navigate(`/parties/${p.party_id}`)} sx={{ mt: 1, pb: 0.75, borderBottom: `1px solid ${NEON.panelBorder}` }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <PartyLogo partyId={p.party_id} logoId={p.logo_id} name={p.name} size={28} />
                <Typography sx={{ fontWeight: 600, color: NEON.cyan }}>{p.name}</Typography>
              </Box>
              <Typography variant="body2" sx={{ opacity: 0.85 }}>{p.place} &bull; {p.precision === 'city' ? 'city' : `${p.precision}-level estimate`}</Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.4 }}>
                {(p.roles || []).map((r) => <Chip key={r} size="small" variant="outlined" label={humanize(r)} sx={{ color: NEON.label, borderColor: NEON.panelBorder }} />)}
              </Box>
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
}
