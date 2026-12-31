/**
 * Shared "luminous cyan" look for CRM maps (2026-12-30): near-black navy ground, cyan/teal light, translucent layers at graded opacity,
 * additive glow. Used by the 3D relationship map today and intended for the territory world map (design:
 * project_memory/ai_warehouse/INTERNATIONAL_TERRITORY_MAP_DESIGN_2026-12-30.md). Relationship-TYPE colours are NOT replaced -- they carry meaning
 * and match the legend; the theme only changes ground, ambient elements, glow and the focus/centre colours.
 */
import * as THREE from 'three';

export const NEON = {
  bgDeep: '#020b16',
  bgMid: '#04182a',
  grid: '#1b6f8f',         // rings / graticule lines
  star: '#7fe8ff',
  core: '#bff6ff',         // centre / highlighted node
  cyan: '#19d3ff',
  teal: '#1de9c5',
  label: '#d8f7ff',
  labelStroke: 'rgba(2,11,22,0.95)',
  panelBg: 'rgba(3,20,36,0.78)',
  panelBorder: 'rgba(25,211,255,0.28)',
  // territory map fill ramp (strength -> opacity): claimed / evidenced / established
  territoryFill: { claimed: 0.16, evidenced: 0.38, established: 0.68 },
};

/** Soft radial glow sprite texture (white centre fading to transparent); tint it with the material colour. */
export function makeGlowTexture(size = 128) {
  const cv = document.createElement('canvas');
  cv.width = size; cv.height = size;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  return tex;
}
