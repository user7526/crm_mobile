import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Slider, Typography, IconButton } from '@mui/material';
import RotateRightIcon from '@mui/icons-material/RotateRight';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';

const NO_SELECT = { userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', WebkitTapHighlightColor: 'transparent' };
const MIN_GAP = 0.03;          // smallest box width/height (fraction)
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Rotate `img` by `angle` degrees clockwise about its centre onto a canvas big enough to hold the whole rotated card (white background). */
export function drawRotated(img, angle) {
  const W = img.naturalWidth || img.width; const H = img.naturalHeight || img.height;
  const a = (angle * Math.PI) / 180; const cs = Math.abs(Math.cos(a)); const sn = Math.abs(Math.sin(a));
  const cv = document.createElement('canvas');
  cv.width = Math.round(W * cs + H * sn); cv.height = Math.round(W * sn + H * cs);
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.translate(cv.width / 2, cv.height / 2); ctx.rotate(a);
  ctx.drawImage(img, -W / 2, -H / 2);
  return cv;
}

/**
 * Crop `src` (data URL / blob URL) to a fractional bbox [x,y,w,h]. `angle` (degrees, clockwise, fine straightening) is applied FIRST and the bbox is relative
 * to the straightened image; `rotate` (0/90/180/270) is applied to the cropped result. `pad` grows the box (the model's box gets a little; a manual crop gets none).
 * Returns { url, blob }.
 */
export function cropToPng(src, bbox, rotate = 0, pad = 0.04, angle = 0) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const base = angle ? drawRotated(img, angle) : img;
      const W = angle ? base.width : img.naturalWidth; const H = angle ? base.height : img.naturalHeight;
      const [x, y, w, h] = bbox;
      const px = Math.max(0, x - w * pad); const py = Math.max(0, y - h * pad);
      const pw = Math.min(1 - px, w * (1 + 2 * pad)); const ph = Math.min(1 - py, h * (1 + 2 * pad));
      const sw = Math.max(2, Math.round(pw * W)); const sh = Math.max(2, Math.round(ph * H));
      const turn = ((rotate % 360) + 360) % 360;
      const cv = document.createElement('canvas');
      const swap = turn === 90 || turn === 270;
      cv.width = swap ? sh : sw; cv.height = swap ? sw : sh;
      const ctx = cv.getContext('2d');
      ctx.translate(cv.width / 2, cv.height / 2);
      ctx.rotate((turn * Math.PI) / 180);
      ctx.drawImage(base, Math.round(px * W), Math.round(py * H), sw, sh, -sw / 2, -sh / 2, sw, sh);
      cv.toBlob((blob) => (blob ? resolve({ url: cv.toDataURL('image/png'), blob }) : reject(new Error('Could not crop the image'))), 'image/png');
    };
    img.onerror = () => reject(new Error('Could not load the card image'));
    img.src = src;
  });
}

/** Read a region [l,t,r,b] (fractions) of a canvas as a small luminance array. */
function sampleRegion(cv, [l, t, r, b], maxDim = 300) {
  const sx = Math.round(l * cv.width); const sy = Math.round(t * cv.height);
  const sw = Math.max(4, Math.round((r - l) * cv.width)); const sh = Math.max(4, Math.round((b - t) * cv.height));
  const s = Math.min(1, maxDim / Math.max(sw, sh));
  const w = Math.max(4, Math.round(sw * s)); const h = Math.max(4, Math.round(sh * s));
  const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(cv, sx, sy, sw, sh, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  return { lum, w, h };
}

/** Estimate the clockwise rotation (degrees) that makes ink lines horizontal inside the region (projection-profile search). Returns null when there is no usable ink. */
export function estimateStraightenAngle(cv, region) {
  const { lum, w, h } = sampleRegion(cv, region);
  let mean = 0; for (let i = 0; i < lum.length; i++) mean += lum[i]; mean /= lum.length;
  const pts = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (lum[y * w + x] < mean - 35) pts.push(x - w / 2, y - h / 2);
  const n = pts.length / 2;
  if (n < 40) return null;
  const step = Math.max(1, Math.floor(n / 12000));
  const score = (deg) => {
    const a = (deg * Math.PI) / 180; const sn = Math.sin(a); const cs = Math.cos(a);
    const bins = new Map();
    for (let i = 0; i < n; i += step) {
      const yy = Math.round(pts[i * 2] * sn + pts[i * 2 + 1] * cs);
      bins.set(yy, (bins.get(yy) || 0) + 1);
    }
    let s = 0; bins.forEach((v) => { s += v * v; });
    return s;
  };
  let best = 0; let bs = -1;
  for (let d = -15; d <= 15.0001; d += 0.5) { const s = score(d); if (s > bs) { bs = s; best = d; } }
  const c0 = best;
  for (let d = c0 - 0.5; d <= c0 + 0.5001; d += 0.1) { const s = score(d); if (s > bs) { bs = s; best = d; } }
  return Math.round(best * 10) / 10;
}

/** Tighten [l,t,r,b] around the ink (logo) inside a slightly enlarged search area. Returns a new [l,t,r,b] or null. */
export function autoFitBox(cv, box) {
  const [l, t, r, b] = box; const gw = (r - l) * 0.2; const gh = (b - t) * 0.2;
  const area = [clamp(l - gw, 0, 1), clamp(t - gh, 0, 1), clamp(r + gw, 0, 1), clamp(b + gh, 0, 1)];
  const { lum, w, h } = sampleRegion(cv, area, 400);
  const edge = []; for (let x = 0; x < w; x++) { edge.push(lum[x], lum[(h - 1) * w + x]); } for (let y = 0; y < h; y++) { edge.push(lum[y * w], lum[y * w + w - 1]); }
  edge.sort((p, q) => p - q); const bg = edge[edge.length >> 1];
  const rows = new Array(h).fill(0); const cols = new Array(w).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.abs(lum[y * w + x] - bg) > 45) { rows[y]++; cols[x]++; }
  const rMin = Math.max(1, Math.round(w * 0.01)); const cMin = Math.max(1, Math.round(h * 0.01));
  const first = (arr, m) => arr.findIndex((v) => v >= m);
  const last = (arr, m) => { for (let i = arr.length - 1; i >= 0; i--) if (arr[i] >= m) return i; return -1; };
  const y0 = first(rows, rMin); const y1 = last(rows, rMin); const x0 = first(cols, cMin); const x1 = last(cols, cMin);
  if (y0 < 0 || x0 < 0 || y1 - y0 < h * 0.08 || x1 - x0 < w * 0.08) return null;
  const mx = 0.03 * (x1 - x0); const my = 0.03 * (y1 - y0);
  const aw = area[2] - area[0]; const ah = area[3] - area[1];
  return [clamp(area[0] + ((x0 - mx) / w) * aw, 0, 1), clamp(area[1] + ((y0 - my) / h) * ah, 0, 1),
    clamp(area[0] + ((x1 + 1 + mx) / w) * aw, 0, 1), clamp(area[1] + ((y1 + 1 + my) / h) * ah, 0, 1)];
}

const toEdges = (bb) => [bb[0], bb[1], bb[0] + bb[2], bb[1] + bb[3]];              // [x,y,w,h] -> [l,t,r,b]
const toBox = (e) => [e[0], e[1], e[2] - e[0], e[3] - e[1]];                        // [l,t,r,b] -> [x,y,w,h]

/**
 * Logo crop editor. The whole card is shown (zoomable); drag any border or corner of the box to move that edge, or use the Top / Bottom / Left / Right sliders
 * (each moves exactly one edge). Fine rotation (-20..+20 degrees in 0.1 steps) straightens a tilted photo; "Auto-straighten" and "Fit to logo" try it automatically.
 * onApply(bbox [x,y,w,h] relative to the straightened image, rotate90, angle).
 */
export default function LogoCropDialog({ open, src, bbox, rotate, angle: angleProp, onCancel, onApply }) {
  const [e, setE] = useState(toEdges(bbox || [0.1, 0.1, 0.3, 0.2]));     // [l,t,r,b]
  const [rot, setRot] = useState(rotate || 0);
  const [angle, setAngle] = useState(angleProp || 0);
  const [zoom, setZoom] = useState(1);
  const [note, setNote] = useState('');
  const [ready, setReady] = useState(false);
  const imgRef = useRef(null);
  const canvasRef = useRef(null);
  const stageRef = useRef(null);
  const prevAngle = useRef(angleProp || 0);
  const eRef = useRef(e); eRef.current = e;

  // load the source once per open
  useEffect(() => {
    if (!open || !src) return undefined;
    let alive = true; setReady(false);
    const im = new Image();
    im.onload = () => { if (alive) { imgRef.current = im; setReady(true); } };
    im.src = src;
    return () => { alive = false; };
  }, [open, src]);

  useEffect(() => {
    if (open) {
      setE(toEdges(bbox || [0.1, 0.1, 0.3, 0.2])); setRot(rotate || 0); setAngle(angleProp || 0); prevAngle.current = angleProp || 0; setZoom(1); setNote('');
    }
  }, [open, bbox, rotate, angleProp]);

  // paint the (possibly straightened) card, and carry the box with the image when the angle changes
  useEffect(() => {
    if (!ready || !canvasRef.current || !imgRef.current) return;
    const im = imgRef.current;
    const W = im.naturalWidth; const H = im.naturalHeight;
    const old = prevAngle.current;
    if (old !== angle) {
      const rad = (d) => (d * Math.PI) / 180;
      const dim = (d) => { const a = rad(d); return [W * Math.abs(Math.cos(a)) + H * Math.abs(Math.sin(a)), W * Math.abs(Math.sin(a)) + H * Math.abs(Math.cos(a))]; };
      const [ow, oh] = dim(old); const [nw, nh] = dim(angle);
      const cur = eRef.current; const bw = (cur[2] - cur[0]) * ow; const bh = (cur[3] - cur[1]) * oh;
      const u = ((cur[0] + cur[2]) / 2) * ow - ow / 2; const v = ((cur[1] + cur[3]) / 2) * oh - oh / 2;
      const ua = Math.cos(-rad(old)) * u - Math.sin(-rad(old)) * v; const va = Math.sin(-rad(old)) * u + Math.cos(-rad(old)) * v;     // back to the original image frame
      const un = Math.cos(rad(angle)) * ua - Math.sin(rad(angle)) * va; const vn = Math.sin(rad(angle)) * ua + Math.cos(rad(angle)) * va;
      const cx = (un + nw / 2) / nw; const cy = (vn + nh / 2) / nh; const hw = bw / nw / 2; const hh = bh / nh / 2;
      setE([clamp(cx - hw, 0, 1), clamp(cy - hh, 0, 1), clamp(cx + hw, 0, 1), clamp(cy + hh, 0, 1)]);
      prevAngle.current = angle;
    }
    const cv = drawRotated(im, angle);
    const dst = canvasRef.current;
    dst.width = cv.width; dst.height = cv.height;
    dst.getContext('2d').drawImage(cv, 0, 0);
  }, [ready, angle]);

  const setEdge = useCallback((i, v) => setE((cur) => {
    const n = [...cur];
    if (i === 0) n[0] = clamp(v, 0, cur[2] - MIN_GAP);
    if (i === 2) n[2] = clamp(v, cur[0] + MIN_GAP, 1);
    if (i === 1) n[1] = clamp(v, 0, cur[3] - MIN_GAP);
    if (i === 3) n[3] = clamp(v, cur[1] + MIN_GAP, 1);
    return n;
  }), []);

  // dragging a border / corner: pointer capture on the handle; delta is measured against the image's on-screen size
  const startDrag = (edges) => (ev) => {
    ev.preventDefault(); ev.stopPropagation();
    const el = ev.currentTarget; el.setPointerCapture?.(ev.pointerId);
    const rect = stageRef.current.getBoundingClientRect();
    const start = { x: ev.clientX, y: ev.clientY, e: [...eRef.current] };
    const move = (m) => {
      const dx = (m.clientX - start.x) / rect.width; const dy = (m.clientY - start.y) / rect.height;
      edges.forEach((i) => setEdge(i, start.e[i] + (i % 2 === 0 ? dx : dy)));
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };

  const autoStraighten = () => {
    if (!canvasRef.current) return;
    const [l, t, r, b] = e; const big = (r - l) * (b - t) > 0.04;
    const a = estimateStraightenAngle(canvasRef.current, big ? e : [0, 0, 1, 1]);
    if (a == null) { setNote('Not enough detail to measure the tilt - use the fine rotation control.'); return; }
    // the estimate is the extra clockwise turn needed on top of the current angle
    const next = clamp(Math.round((angle + a) * 10) / 10, -20, 20);
    setAngle(next); setNote(`Straightened by ${a > 0 ? '+' : ''}${a.toFixed(1)}\u00b0 - fine-tune if needed.`);
  };
  const autoFit = () => {
    if (!canvasRef.current) return;
    const fit = autoFitBox(canvasRef.current, e);
    if (!fit) { setNote('Could not find the logo edges here - drag the borders instead.'); return; }
    setE(fit); setNote('Box fitted to the logo - adjust any edge if needed.');
  };
  const nudge = (d) => setAngle((a) => clamp(Math.round((a + d) * 10) / 10, -20, 20));

  const H = 22;                    // border grab zone (px)
  const edgeRows = [['Top', 1], ['Bottom', 3], ['Left', 0], ['Right', 2]];
  return (
    <Dialog open={open} fullWidth maxWidth="sm" onClose={onCancel} PaperProps={{ sx: NO_SELECT }}>
      <DialogTitle sx={{ pb: 0.5 }}>Adjust logo crop</DialogTitle>
      <DialogContent sx={NO_SELECT}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
          <IconButton size="small" aria-label="Zoom out" onClick={() => setZoom((z) => clamp(Math.round((z - 0.5) * 10) / 10, 1, 5))}><ZoomOutIcon /></IconButton>
          <Slider size="small" min={1} max={5} step={0.1} value={zoom} onChange={(_ev, v) => setZoom(v)} sx={{ flex: 1 }} aria-label="Zoom" />
          <IconButton size="small" aria-label="Zoom in" onClick={() => setZoom((z) => clamp(Math.round((z + 0.5) * 10) / 10, 1, 5))}><ZoomInIcon /></IconButton>
          <Typography sx={{ fontSize: 12, width: 38, textAlign: 'right', ...NO_SELECT }}>{zoom.toFixed(1)}x</Typography>
        </Box>
        <Box sx={{ maxHeight: '48vh', overflow: 'auto', border: '1px solid #8886', bgcolor: '#222', touchAction: zoom > 1 ? 'pan-x pan-y' : 'auto' }}>
          <Box ref={stageRef} sx={{ position: 'relative', lineHeight: 0, width: `${zoom * 100}%`, ...NO_SELECT }}>
            <canvas ref={canvasRef} style={{ width: '100%', height: 'auto', display: 'block', pointerEvents: 'none' }} />
            <Box sx={{ position: 'absolute', left: `${e[0] * 100}%`, top: `${e[1] * 100}%`, width: `${(e[2] - e[0]) * 100}%`, height: `${(e[3] - e[1]) * 100}%`,
              border: '2px solid #00e5ff', boxShadow: '0 0 0 9999px rgba(0,0,0,0.45)', pointerEvents: 'none', boxSizing: 'border-box' }} />
            {/* border grab zones (each moves one edge) and corner knobs (two edges) */}
            {[
              { s: { left: `${e[0] * 100}%`, top: `${e[1] * 100}%`, width: `${(e[2] - e[0]) * 100}%`, height: H, mt: `-${H / 2}px`, cursor: 'ns-resize' }, ed: [1] },
              { s: { left: `${e[0] * 100}%`, top: `${e[3] * 100}%`, width: `${(e[2] - e[0]) * 100}%`, height: H, mt: `-${H / 2}px`, cursor: 'ns-resize' }, ed: [3] },
              { s: { left: `${e[0] * 100}%`, top: `${e[1] * 100}%`, height: `${(e[3] - e[1]) * 100}%`, width: H, ml: `-${H / 2}px`, cursor: 'ew-resize' }, ed: [0] },
              { s: { left: `${e[2] * 100}%`, top: `${e[1] * 100}%`, height: `${(e[3] - e[1]) * 100}%`, width: H, ml: `-${H / 2}px`, cursor: 'ew-resize' }, ed: [2] },
            ].map((h, k) => <Box key={`b${k}`} onPointerDown={startDrag(h.ed)} sx={{ position: 'absolute', touchAction: 'none', ...h.s }} />)}
            {[[0, 1], [2, 1], [0, 3], [2, 3]].map(([xi, yi]) => (
              <Box key={`c${xi}${yi}`} onPointerDown={startDrag([xi, yi])}
                sx={{ position: 'absolute', left: `${e[xi] * 100}%`, top: `${e[yi] * 100}%`, width: 26, height: 26, ml: '-13px', mt: '-13px', touchAction: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'nwse-resize' }}>
                <Box sx={{ width: 12, height: 12, bgcolor: '#00e5ff', border: '2px solid #fff', borderRadius: '50%', pointerEvents: 'none' }} />
              </Box>
            ))}
          </Box>
        </Box>
        <Typography sx={{ fontSize: 11, opacity: 0.7, mt: 0.25, ...NO_SELECT }}>Drag a border or corner to move it. Zoom in for precision; scroll the picture to reach other areas.</Typography>

        {edgeRows.map(([label, i]) => (
          <Box key={label} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mt: 0.25, ...NO_SELECT }}>
            <Typography sx={{ width: 56, fontSize: 12, ...NO_SELECT }}>{label}</Typography>
            <Slider size="small" min={0} max={100} step={0.1} value={Math.round(e[i] * 1000) / 10} onChange={(_ev, v) => setEdge(i, v / 100)} aria-label={`${label} edge`} />
          </Box>
        ))}

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.75, ...NO_SELECT }}>
          <Typography sx={{ width: 56, fontSize: 12, ...NO_SELECT }}>Tilt</Typography>
          <IconButton size="small" aria-label="Rotate 0.1 degree counter-clockwise" onClick={() => nudge(-0.1)}><RemoveIcon fontSize="small" /></IconButton>
          <Slider size="small" min={-20} max={20} step={0.1} value={angle} onChange={(_ev, v) => setAngle(v)} aria-label="Fine rotation" sx={{ flex: 1 }} />
          <IconButton size="small" aria-label="Rotate 0.1 degree clockwise" onClick={() => nudge(0.1)}><AddIcon fontSize="small" /></IconButton>
          <Typography sx={{ fontSize: 12, width: 52, textAlign: 'right', ...NO_SELECT }}>{angle > 0 ? '+' : ''}{angle.toFixed(1)}&deg;</Typography>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5, flexWrap: 'wrap' }}>
          <Button size="small" variant="outlined" onClick={autoStraighten} disabled={!ready}>Auto-straighten</Button>
          <Button size="small" variant="outlined" onClick={autoFit} disabled={!ready}>Fit box to logo</Button>
          <Button size="small" color="inherit" onClick={() => setAngle(0)} disabled={angle === 0}>Reset tilt</Button>
          <IconButton aria-label="Rotate result 90 degrees" onClick={() => setRot((r) => (r + 90) % 360)}><RotateRightIcon /></IconButton>
          <Typography sx={{ fontSize: 12, ...NO_SELECT }}>Result turned {rot}&deg;</Typography>
        </Box>
        {note && <Typography sx={{ fontSize: 12, mt: 0.5, color: '#00b8d4', ...NO_SELECT }}>{note}</Typography>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="contained" onClick={() => onApply(toBox(e), rot, angle)}>Use this crop</Button>
      </DialogActions>
    </Dialog>
  );
}
