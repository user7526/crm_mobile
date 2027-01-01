import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Slider, Typography } from '@mui/material';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';

const NO_SELECT = { userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', WebkitTapHighlightColor: 'transparent' };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const DEFAULT = [[0.08, 0.08], [0.92, 0.08], [0.92, 0.92], [0.08, 0.92]];

/**
 * Manual card-edge editor: four draggable corner handles (top-left, top-right, bottom-right, bottom-left as the card's text reads) over the photo,
 * zoomable. The quadrilateral is what the server uses to straighten the retained card photo (perspective correction).
 * onApply(corners) -> 4 [x,y] fractions of the photo, or onApply(null) to drop straightening.
 */
export default function CardEdgesDialog({ open, src, corners, onCancel, onApply }) {
  const [pts, setPts] = useState(corners || DEFAULT);
  const [zoom, setZoom] = useState(1);
  const stageRef = useRef(null);
  const ptsRef = useRef(pts); ptsRef.current = pts;
  useEffect(() => { if (open) { setPts(corners || DEFAULT); setZoom(1); } }, [open, corners]);

  const startDrag = (idx) => (ev) => {
    ev.preventDefault(); ev.stopPropagation();
    const el = ev.currentTarget; el.setPointerCapture?.(ev.pointerId);
    const rect = stageRef.current.getBoundingClientRect();
    const start = { x: ev.clientX, y: ev.clientY, p: ptsRef.current[idx] };
    const move = (m) => {
      const nx = clamp(start.p[0] + (m.clientX - start.x) / rect.width, 0, 1); const ny = clamp(start.p[1] + (m.clientY - start.y) / rect.height, 0, 1);
      setPts((cur) => cur.map((p, k) => (k === idx ? [nx, ny] : p)));
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const labels = ['TL', 'TR', 'BR', 'BL'];
  const poly = pts.map((p) => `${p[0] * 100},${p[1] * 100}`).join(' ');
  return (
    <Dialog open={open} fullWidth maxWidth="sm" onClose={onCancel} PaperProps={{ sx: NO_SELECT }}>
      <DialogTitle sx={{ pb: 0.5 }}>Adjust card edges</DialogTitle>
      <DialogContent sx={NO_SELECT}>
        <Typography sx={{ fontSize: 12, opacity: 0.75, mb: 0.5, ...NO_SELECT }}>
          Drag each corner handle onto the matching corner of the card (TL = top-left as the text reads). Zoom in for precision.
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
          <IconButton size="small" aria-label="Zoom out" onClick={() => setZoom((z) => clamp(Math.round((z - 0.5) * 10) / 10, 1, 5))}><ZoomOutIcon /></IconButton>
          <Slider size="small" min={1} max={5} step={0.1} value={zoom} onChange={(_e, v) => setZoom(v)} sx={{ flex: 1 }} aria-label="Zoom" />
          <IconButton size="small" aria-label="Zoom in" onClick={() => setZoom((z) => clamp(Math.round((z + 0.5) * 10) / 10, 1, 5))}><ZoomInIcon /></IconButton>
        </Box>
        <Box sx={{ maxHeight: '55vh', overflow: 'auto', border: '1px solid #8886', bgcolor: '#222' }}>
          <Box ref={stageRef} sx={{ position: 'relative', lineHeight: 0, width: `${zoom * 100}%`, ...NO_SELECT }}>
            <Box component="img" src={src} alt="card" draggable={false} sx={{ width: '100%', display: 'block', pointerEvents: 'none', ...NO_SELECT }} />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
              <polygon points={poly} fill="rgba(0,229,255,0.12)" stroke="#00e5ff" strokeWidth="0.4" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 2 }} />
            </svg>
            {pts.map((p, i) => (
              <Box key={labels[i]} onPointerDown={startDrag(i)}
                sx={{ position: 'absolute', left: `${p[0] * 100}%`, top: `${p[1] * 100}%`, width: 40, height: 40, ml: '-20px', mt: '-20px', touchAction: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'move' }}>
                <Box sx={{ width: 16, height: 16, bgcolor: '#00e5ff', border: '2px solid #fff', borderRadius: '50%', pointerEvents: 'none' }} />
                <Typography sx={{ position: 'absolute', top: -2, left: 26, fontSize: 10, fontWeight: 700, color: '#fff', textShadow: '0 0 3px #000', pointerEvents: 'none', ...NO_SELECT }}>{labels[i]}</Typography>
              </Box>
            ))}
          </Box>
        </Box>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        <Button color="inherit" onClick={() => onApply(null)}>No straightening</Button>
        <Button onClick={() => setPts(DEFAULT)}>Reset</Button>
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="contained" onClick={() => onApply(pts.map((p) => [Math.round(p[0] * 10000) / 10000, Math.round(p[1] * 10000) / 10000]))}>Use these edges</Button>
      </DialogActions>
    </Dialog>
  );
}
