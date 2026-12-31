/**
 * Party relationship map -- 3D mode (2026-12-29; planning + requirements: project_memory/ai_warehouse/CRM_RELATIONSHIP_MAP_3D_PLAN.md,
 * visual/interaction reference schema3d.com). The flat 2D SVG map in PartyRelationshipMap.js is untouched and remains the fallback.
 *
 * The current party sits at the origin, first-order parties on a sphere around it (clustered by relationship type), second-level parties fanned
 * outward from their first-order party. Data/colours/legend state come from the parent so both modes show the same thing.
 *
 * Navigation: wheel (or middle-button vertical drag) = dolly toward/away from the look-at point; left-drag = orbit the look-at point;
 * right-drag = strafe in the view plane (the look-at point moves with you). Click a node = highlight it + its first-order links (camera unchanged) and
 * show its details on the right; click empty space = clear selection and hide the sidebar; double-click a node = fly to it.
 * "Flat" view collapses everything onto an orbit plane with the camera held at least ~30 degrees above it.
 */
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { Box, Button, Chip, IconButton, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong';
import { NEON, makeGlowTexture } from './neonTheme';
import { typeLabel, titleCase as _titleCase } from './relationshipTypes';

const MIN_ELEVATION = Math.PI / 6;           // flat mode: camera stays >= 30 degrees above the orbit plane
const MAX_POLAR_FLAT = Math.PI / 2 - MIN_ELEVATION;

const safeColor = (s, fallback = '#8fa3bf') => {
  const col = new THREE.Color(fallback);
  try { col.set(s || fallback); } catch (e) { /* keep fallback */ }
  return col;
};

function makeLabel(text, height, color, fontPx) {
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  const font = `600 ${fontPx}px Segoe UI, Roboto, Arial, sans-serif`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 16;
  const h = fontPx + 12;
  cv.width = w; cv.height = h;
  ctx.font = font; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  ctx.lineWidth = 5; ctx.strokeStyle = NEON.labelStroke; ctx.lineJoin = 'round';
  ctx.strokeText(text, w / 2, h / 2);
  ctx.fillStyle = color; ctx.fillText(text, w / 2, h / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set((w / h) * height, height, 1);
  sp.renderOrder = 10;
  return sp;
}

export default function PartyRelationshipMap3D({
  data, centerId, hiddenTypes, typeColors, legend, toggleType, centerName, colors: c, fs, trunc, onRecenter,
}) {
  const titleCase = _titleCase;
  const mountRef = useRef(null);
  const S = useRef({}).current;               // three.js objects + camera state (no re-render on change)
  const [selId, setSelId] = useState(null);
  const [flat, setFlat] = useState(false);
  const [showLegend, setShowLegend] = useState(false);
  const selRef = useRef(null);

  // ---------------------------------------------------------------- graph (pure data; positions are computed here, deterministic)
  const graph = useMemo(() => {
    if (!data) return null;
    const byId = {};
    (data.nodes || []).forEach((n) => { byId[n.party_id] = n; });
    const nodes = [{ id: 'c', party_id: centerId, name: data.center?.name || centerName, roles: data.center?.roles || [], level: 0, edges: [] }];
    const nodeIdx = { c: nodes[0] };
    const edges = [];
    const addEdge = (a, b, e, type) => { edges.push({ a, b, type, raw: e }); nodeIdx[a].edges.push(edges[edges.length - 1]); nodeIdx[b].edges.push(edges[edges.length - 1]); };

    // first order: one node per peer (a peer with several relationship types has several links)
    const firstByParty = {};
    const typeOrder = (t) => t;
    const edgeList = (data.edges || []).filter((e) => !hiddenTypes.has(e.relationship_type))
      .sort((x, y) => typeOrder(x.relationship_type).localeCompare(typeOrder(y.relationship_type)));
    edgeList.forEach((e) => {
      let nd = firstByParty[e.peer_party_id];
      if (!nd) {
        const src = byId[e.peer_party_id] || {};
        nd = { id: `n${e.peer_party_id}`, party_id: e.peer_party_id, name: src.name || src.legal_name || String(e.peer_party_id), roles: src.roles || [], level: 1, edges: [], color: e.relationship_type };
        firstByParty[e.peer_party_id] = nd; nodes.push(nd); nodeIdx[nd.id] = nd;
      }
      addEdge('c', nd.id, e, e.relationship_type);
    });
    const firsts = nodes.filter((n) => n.level === 1);
    const n1 = firsts.length;
    const R1 = Math.min(150, 45 + 1.6 * n1);
    const Rf1 = Math.min(175, 50 + 2.4 * n1);
    nodes[0].p3 = new THREE.Vector3(); nodes[0].pf = new THREE.Vector3();

    firsts.forEach((nd, i) => {
      const y = 1 - (2 * (i + 0.5)) / Math.max(1, n1);
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const th = i * 2.399963;
      nd.dir = new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r);
      nd.p3 = nd.dir.clone().multiplyScalar(R1);
      const a = (2 * Math.PI * i) / Math.max(1, n1);
      nd.fdir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      nd.pf = nd.fdir.clone().multiplyScalar(Rf1);
    });

    // deeper levels: each party's own top relationships fanned outward from it (level 2 = from the first-order parties; 3 and 4 from the parties
    // reached at the previous level -- the backend returns them already de-duplicated into a tree)
    const anyByParty = { ...firstByParty };
    const LV = { 2: { dist: 17, rad: 9, step: 3.2, spread: 7, prefix: 's' }, 3: { dist: 12, rad: 6, step: 2.2, spread: 5, prefix: 't' }, 4: { dist: 9, rad: 4.5, step: 1.6, spread: 3.6, prefix: 'u' } };
    const expand = (parent, rawEdges, level) => {
      const es = (rawEdges || []).filter((e) => !hiddenTypes.has(e.relationship_type));
      const cfg = LV[level];
      const d = parent.dir;
      const up = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const t1 = new THREE.Vector3().crossVectors(d, up).normalize();
      const t2 = new THREE.Vector3().crossVectors(d, t1).normalize();
      const perpF = new THREE.Vector3(-parent.fdir.z, 0, parent.fdir.x);
      let j = 0;
      es.forEach((e) => {
        if (e.peer_party_id === centerId) return;
        let other = anyByParty[e.peer_party_id];
        if (!other) {
          const a = j * 2.4; const rad = cfg.rad + cfg.step * Math.sqrt(j);
          other = { id: `${cfg.prefix}${e.peer_party_id}`, party_id: e.peer_party_id, name: e.peer_name || String(e.peer_party_id), roles: e.peer_roles || [], level, edges: [], dir: d, fdir: parent.fdir };
          other.p3 = parent.p3.clone().add(d.clone().multiplyScalar(cfg.dist)).add(t1.clone().multiplyScalar(Math.cos(a) * rad)).add(t2.clone().multiplyScalar(Math.sin(a) * rad));
          other.pf = parent.pf.clone().add(parent.fdir.clone().multiplyScalar(cfg.dist + (j % 2) * cfg.spread)).add(perpF.clone().multiplyScalar((j - (es.length - 1) / 2) * cfg.spread));
          anyByParty[e.peer_party_id] = other; nodes.push(other); nodeIdx[other.id] = other;
          j += 1;
        }
        addEdge(parent.id, other.id, e, e.relationship_type);
      });
    };
    const sl = data.second_level || {};
    firsts.forEach((nd) => {
      const s = sl[String(nd.party_id)];
      if (!s) return;
      expand(nd, s.edges, 2);
      nd.more = Math.max(0, (s.total || 0) - (s.edges || []).length);
    });
    [3, 4].forEach((level) => {
      const lv = (data.deeper_levels || {})[String(level)] || {};
      Object.keys(lv).forEach((pid) => {
        const parent = anyByParty[Number(pid)];
        if (parent && parent.level === level - 1) expand(parent, lv[pid].edges, level);
      });
    });
    return { nodes, edges, R1, Rf1 };
  }, [data, centerId, hiddenTypes, centerName]);

  const selNode = useMemo(() => (graph && selId ? graph.nodes.find((n) => n.id === selId) || null : null), [graph, selId]);
  useEffect(() => { selRef.current = selId; if (S.applyHighlight) S.applyHighlight(); }, [selId, S]);
  // a rebuilt graph (re-centre / filters) invalidates the selection
  useEffect(() => { setSelId(null); }, [graph]);

  // ---------------------------------------------------------------- scene lifecycle
  const placeAll = useCallback(() => {
    if (!S.graph) return;
    const b = S.blend;
    S.graph.nodes.forEach((n) => {
      n.cur.copy(n.p3).lerp(n.pf, b);
      n.mesh.position.copy(n.cur);
      if (n.halo) n.halo.position.copy(n.cur);
      if (n.label) n.label.position.set(n.cur.x, n.cur.y + [10, 6.5, 5, 4, 3.5][n.level], n.cur.z);
    });
    S.graph.edges.forEach((e) => {
      const A = S.nodeById[e.a].cur; const B = S.nodeById[e.b].cur;
      const arr = e.line.geometry.attributes.position.array;
      arr[0] = A.x; arr[1] = A.y; arr[2] = A.z; arr[3] = B.x; arr[4] = B.y; arr[5] = B.z;
      e.line.geometry.attributes.position.needsUpdate = true;
      if (e.line.material.isLineDashedMaterial) e.line.computeLineDistances();
    });
    S.rings.forEach((r) => { r.visible = true; r.material.opacity = 0.16 + 0.16 * b; });   // 2026-12-30: rings also in the 3D view (fainter), like the reference site
  }, [S]);

  const applyHighlight = useCallback(() => {
    if (!S.graph) return;
    const sel = selRef.current;
    const nb = new Set();
    if (sel) {
      nb.add(sel);
      S.graph.edges.forEach((e) => { if (e.a === sel) nb.add(e.b); if (e.b === sel) nb.add(e.a); });
    }
    S.graph.nodes.forEach((n) => {
      let br = 0.82;
      if (sel) br = n.id === sel ? 1.25 : nb.has(n.id) ? 0.9 : 0.28;
      n.mesh.material.color.copy(n.base).multiplyScalar(br);
      if (n.halo) { n.halo.material.opacity = (sel ? (n.id === sel ? 0.95 : nb.has(n.id) ? 0.5 : 0.05) : (n.level === 0 ? 0.85 : 0.42 - n.level * 0.05)); }
      if (n.label) {
        n.label.material.opacity = sel ? (nb.has(n.id) ? 1 : 0.18) : 1;
        n.label.visible = n.level < 2 || (sel ? nb.has(n.id) : false);
      }
    });
    S.graph.edges.forEach((e) => {
      const hot = sel && (e.a === sel || e.b === sel);
      e.line.material.opacity = sel ? (hot ? 1 : 0.07) : e.baseOpacity;
      e.line.material.color.copy(e.base).multiplyScalar(hot ? 1.3 : 1);
      if (e.glow) { e.glow.material.opacity = sel ? (hot ? 0.35 : 0) : e.baseOpacity * 0.35; }
    });
  }, [S]);
  useEffect(() => { S.applyHighlight = applyHighlight; }, [S, applyHighlight]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !graph) return undefined;
    const bg = safeColor(NEON.bgDeep, '#020b16');
    const scene = new THREE.Scene();
    scene.background = bg;
    scene.fog = new THREE.FogExp2(bg.getHex(), 0.00055);   // distant parts fade into the dark: depth through graded opacity
    const glowTex = makeGlowTexture();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 3000);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';

    // faint star field + orbit rings (rings only visible in flat view)
    const starPos = [];
    for (let i = 0; i < 500; i += 1) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(700 + Math.random() * 600);
      starPos.push(v.x, v.y, v.z);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: NEON.star, size: 1.8, sizeAttenuation: false, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })));
    const rings = [];
    [graph.Rf1, graph.Rf1 + 17, graph.Rf1 * 0.5].forEach((rad) => {
      const pts = [];
      for (let i = 0; i <= 96; i += 1) pts.push(new THREE.Vector3(Math.cos((i / 96) * Math.PI * 2) * rad, 0, Math.sin((i / 96) * Math.PI * 2) * rad));
      const ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: NEON.grid, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
      ring.visible = false; scene.add(ring); rings.push(ring);
    });

    const nodeById = {};
    const radius = { 0: 5.5, 1: 3.4, 2: 2.1, 3: 1.6, 4: 1.2 };
    const pickables = [];
    graph.nodes.forEach((n) => {
      n.cur = n.p3.clone();
      n.base = n.level === 0 ? safeColor(NEON.core, '#bff6ff') : safeColor(typeColors[n.color] || typeColors[(n.edges[0] || {}).type], '#8fa3bf');
      if (n.level >= 2) n.base = safeColor(typeColors[(n.edges[0] || {}).type], '#8fa3bf');
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius[n.level], 20, 14), new THREE.MeshBasicMaterial({ color: n.base.clone() }));
      mesh.userData.nodeId = n.id;
      scene.add(mesh); n.mesh = mesh; pickables.push(mesh);
      n.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: n.base.clone(), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true }));
      n.halo.scale.setScalar(radius[n.level] * (n.level === 0 ? 9 : 6)); n.halo.renderOrder = 1; scene.add(n.halo);
      n.label = makeLabel(trunc(n.name || '', n.level === 0 ? 34 : 26), [7, 4.6, 3.8, 3.2, 2.8][n.level], NEON.label, 26);
      scene.add(n.label);
      nodeById[n.id] = n;
    });
    graph.edges.forEach((e) => {
      const raw = e.raw || {};
      const dashed = (raw.confidence && raw.confidence !== 'confirmed') || raw.arrangement_status === 'historical';
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
      e.base = safeColor(typeColors[e.type], '#8fa3bf');
      e.baseOpacity = nodeById[e.a].level === 0 ? 0.5 : 0.35;
      const mat = dashed
        ? new THREE.LineDashedMaterial({ color: e.base.clone(), transparent: true, opacity: e.baseOpacity, dashSize: 2.2, gapSize: 2 })
        : new THREE.LineBasicMaterial({ color: e.base.clone(), transparent: true, opacity: e.baseOpacity });
      mat.blending = THREE.AdditiveBlending; mat.depthWrite = false;
      e.line = new THREE.Line(g, mat);
      scene.add(e.line);
      // faint wide-looking bloom: the same segment again, dimmer and additive (shares the line's geometry)
      e.glow = new THREE.Line(g, new THREE.LineBasicMaterial({ color: e.base.clone(), transparent: true, opacity: e.baseOpacity * 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
      scene.add(e.glow);
    });

    Object.assign(S, { graph, scene, camera, renderer, nodeById, rings, pickables, blend: flat ? 1 : 0 });
    S.cam = S.cam || { target: new THREE.Vector3(), radius: graph.R1 * 2.7, theta: 0.7, phi: 1.1, fly: null };
    S.cam.target.set(0, 0, 0); S.cam.radius = graph.R1 * 2.7; S.cam.fly = null;
    placeAll(); applyHighlight();

    const resize = () => {
      const w = Math.max(100, mount.clientWidth); const h = Math.max(100, mount.clientHeight);
      renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(mount);

    // ----- camera
    const clampPhi = () => { S.cam.phi = Math.min(S.flatMode ? MAX_POLAR_FLAT : Math.PI - 0.05, Math.max(0.05, S.cam.phi)); };
    const updateCamera = () => {
      const { target, radius: r, theta, phi } = S.cam;
      camera.position.set(target.x + r * Math.sin(phi) * Math.sin(theta), target.y + r * Math.cos(phi), target.z + r * Math.sin(phi) * Math.cos(theta));
      camera.lookAt(target);
    };
    const dolly = (f) => { S.cam.radius = Math.min(1500, Math.max(12, S.cam.radius * f)); };

    // ----- picking
    const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
    const pick = (ev) => {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(pickables, false)[0];
      return hit ? hit.object.userData.nodeId : null;
    };

    // ----- pointer input (mouse + touch): 1 finger orbit, 2 fingers pinch-zoom + pan, tap select, double-tap fly to the node
    const dom = renderer.domElement;
    const ptrs = new Map();
    let drag = null; let pinch = null; let lastTap = { t: 0, id: null };
    const flyTo = (id) => { if (!id) return; const n = nodeById[id]; if (n) S.cam.fly = { target: n.cur.clone(), radius: id === 'c' ? graph.R1 * 1.6 : 46 }; };
    const strafe = (dx, dy) => {
      const k = (S.cam.radius * Math.tan((camera.fov * Math.PI) / 360) * 2) / Math.max(1, dom.clientHeight);
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const upv = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      S.cam.target.addScaledVector(right, -dx * k).addScaledVector(upv, dy * k);
    };
    const onDown = (e) => {
      try { dom.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer: ignore */ }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2) {
        const [p, q] = Array.from(ptrs.values());
        pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2 };
        drag = null;
        return;
      }
      drag = { btn: e.button, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
      if (e.button === 1) e.preventDefault();
    };
    const onMove = (e) => {
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && ptrs.size >= 2) {
        const [p, q] = Array.from(ptrs.values());
        const d = Math.hypot(p.x - q.x, p.y - q.y); const mx = (p.x + q.x) / 2; const my = (p.y + q.y) / 2;
        S.cam.fly = null;
        dolly(pinch.d / Math.max(10, d));
        strafe(mx - pinch.mx, my - pinch.my);
        pinch = { d, mx, my };
        return;
      }
      if (!drag) return;
      const dx = e.clientX - drag.x; const dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) drag.moved = true;
      if (!drag.moved) return;
      S.cam.fly = null;
      if (drag.btn === 0) {
        S.cam.theta -= dx * 0.006; S.cam.phi -= dy * 0.006; clampPhi();
      } else if (drag.btn === 2) {
        strafe(dx, dy);
      } else if (drag.btn === 1) {
        dolly(Math.exp(dy * 0.006));
      }
    };
    const onUp = (e) => {
      ptrs.delete(e.pointerId);
      if (pinch) { if (ptrs.size < 2) pinch = null; drag = null; return; }
      if (drag && !drag.moved && drag.btn === 0) {
        const id = pick(e);
        const now = Date.now();
        if (id && lastTap.id === id && now - lastTap.t < 350) { flyTo(id); lastTap = { t: 0, id: null }; } else { setSelId(id); lastTap = { t: now, id }; }
      }
      drag = null;
    };
    const onWheel = (e) => { e.preventDefault(); S.cam.fly = null; dolly(Math.exp(e.deltaY * 0.0012)); };
    const onDbl = (e) => {
      const id = pick(e);
      if (!id) return;
      const n = nodeById[id];
      S.cam.fly = { target: n.cur.clone(), radius: id === 'c' ? graph.R1 * 1.6 : 46 };
    };
    const onCtx = (e) => e.preventDefault();
    dom.addEventListener('pointerdown', onDown); dom.addEventListener('pointermove', onMove); dom.addEventListener('pointerup', onUp); dom.addEventListener('pointercancel', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false }); dom.addEventListener('dblclick', onDbl); dom.addEventListener('contextmenu', onCtx);

    S.dolly = dolly;
    S.resetView = () => { S.cam.fly = { target: new THREE.Vector3(), radius: graph.R1 * 2.7, home: true }; };
    S.clampPhi = clampPhi;

    // ----- loop
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const want = S.flatMode ? 1 : 0;
      if (Math.abs(S.blend - want) > 0.001) {
        S.blend += (want - S.blend) * 0.12;
        if (Math.abs(S.blend - want) <= 0.001) S.blend = want;
        placeAll();
      }
      if (S.flatMode) { clampPhi(); if (S.cam.target.y < 0) S.cam.target.y = 0; if (S.cam.fly && S.cam.fly.target.y < 0) S.cam.fly.target.y = 0; }   // never look from/at below the orbit plane
      const f = S.cam.fly;
      if (f) {
        S.cam.target.lerp(f.target, 0.14);
        S.cam.radius += (f.radius - S.cam.radius) * 0.14;
        if (S.cam.target.distanceTo(f.target) < 0.3 && Math.abs(S.cam.radius - f.radius) < 0.5) S.cam.fly = null;
      }
      updateCamera();
      renderer.render(scene, camera);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      dom.removeEventListener('pointerdown', onDown); dom.removeEventListener('pointermove', onMove); dom.removeEventListener('pointerup', onUp);
      dom.removeEventListener('wheel', onWheel); dom.removeEventListener('dblclick', onDbl); dom.removeEventListener('contextmenu', onCtx);
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
      });
      renderer.dispose();
      if (dom.parentNode === mount) mount.removeChild(dom);
      S.graph = null;
    };
    // flat/typeColors/colours are applied by rebuilding with the graph; flat view itself is animated (see effect below)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph, typeColors, c.text]);

  useEffect(() => { S.flatMode = flat; }, [S, flat]);

  const selEdges = selNode ? selNode.edges : [];
  const panelEdgeLabel = (e, node) => {
    const raw = e.raw || {};
    // the stored direction is from the point of view of the link's near end (e.a: the centre, or the first-order party); flip it for the far end
    const incoming = raw.direction === 'incoming';
    return typeLabel(e.type, e.a === node.id ? incoming : !incoming);
  };

  return (
    <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, bgcolor: NEON.bgDeep }}>
      <Box sx={{ flex: 1, position: 'relative', minWidth: 0 }}>
        <Box ref={mountRef} sx={{ position: 'absolute', inset: 0 }} />

        <Button size="small" variant="contained" onClick={() => setShowLegend((v) => !v)} sx={{ position: 'absolute', top: 10, left: 10, zIndex: 3, textTransform: 'none', bgcolor: NEON.panelBg, color: NEON.label, border: `1px solid ${NEON.panelBorder}`, '&:hover': { bgcolor: NEON.panelBg } }}>
          {showLegend ? 'Hide legend' : 'Legend / layout'}
        </Button>
        {showLegend && (
        <Box sx={{ position: 'absolute', top: 48, left: 10, width: 'min(260px, calc(100% - 20px))', maxHeight: 'calc(100% - 24px)', overflowY: 'auto', zIndex: 2,
          bgcolor: NEON.panelBg, border: `1px solid ${NEON.panelBorder}`, boxShadow: '0 0 18px rgba(25,211,255,0.12)', borderRadius: 1.5, backdropFilter: 'blur(6px)', p: 1.25 }}>
          <Typography sx={{ fontSize: fs - 1, fontWeight: 700, color: c.textMuted, textTransform: 'uppercase', mb: 0.5 }}>
            Legend {legend.length ? `(${legend.length})` : ''}
          </Typography>
          {legend.map(({ type, count }) => {
            const off = hiddenTypes.has(type);
            return (
              <Box key={type} onClick={() => toggleType(type)} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.35, cursor: 'pointer', opacity: off ? 0.4 : 1, '&:hover': { bgcolor: 'rgba(255,255,255,0.06)' } }}>
                <Box sx={{ width: 11, height: 11, borderRadius: '50%', bgcolor: typeColors[type], flexShrink: 0 }} />
                <Typography sx={{ fontSize: fs - 1, color: c.text, flex: 1, textDecoration: off ? 'line-through' : 'none' }}>{typeLabel(type)}</Typography>
                <Typography sx={{ fontSize: fs - 2, color: c.textMuted }}>{count}</Typography>
              </Box>
            );
          })}
          <Typography sx={{ fontSize: fs - 3, color: c.textMuted, mt: 0.5 }}>Click a type to hide/show it.</Typography>
          <Typography sx={{ fontSize: fs - 1, fontWeight: 700, color: c.textMuted, textTransform: 'uppercase', mt: 1.25, mb: 0.5 }}>Layout</Typography>
          <ToggleButtonGroup size="small" exclusive value={flat ? 'flat' : '3d'} onChange={(e, v) => { if (v) setFlat(v === 'flat'); }} fullWidth>
            <ToggleButton value="3d" sx={{ textTransform: 'none', fontSize: fs - 1, py: 0.25, color: NEON.label, borderColor: NEON.panelBorder, '&.Mui-selected': { color: '#02131f', bgcolor: NEON.cyan } }}>3D</ToggleButton>
            <ToggleButton value="flat" sx={{ textTransform: 'none', fontSize: fs - 1, py: 0.25, color: NEON.label, borderColor: NEON.panelBorder, '&.Mui-selected': { color: '#02131f', bgcolor: NEON.cyan } }}>Flat</ToggleButton>
          </ToggleButtonGroup>
          <Typography sx={{ fontSize: fs - 3, color: c.textMuted, mt: 1, lineHeight: 1.35 }}>
            One finger: orbit. Two fingers: pinch to zoom, drag to move. Tap: select. Double-tap: fly to it. Tap empty space: deselect. Dashed = unverified/likely or historical. Smaller dots = further levels.
          </Typography>
        </Box>

        )}

        {/* Zoom buttons */}
        <Box sx={{ position: 'absolute', right: 12, bottom: 12, zIndex: 2, display: 'flex', flexDirection: 'column', gap: 0.5, bgcolor: NEON.panelBg, border: `1px solid ${NEON.panelBorder}`, borderRadius: 1, p: 0.25 }}>
          <IconButton size="small" onClick={() => S.dolly && S.dolly(1 / 1.25)}><AddIcon fontSize="small" /></IconButton>
          <IconButton size="small" onClick={() => S.dolly && S.dolly(1.25)}><RemoveIcon fontSize="small" /></IconButton>
          <IconButton size="small" onClick={() => S.resetView && S.resetView()}><CenterFocusStrongIcon fontSize="small" /></IconButton>
        </Box>
        {graph && graph.edges.length === 0 && (
          <Typography sx={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', color: c.textMuted, fontSize: fs }}>
            {(data?.edges || []).length === 0 ? 'No relationships for this party.' : 'All relationship types are hidden.'}
          </Typography>
        )}
      </Box>

      {/* Right: details of the selected node (hidden when nothing is selected) */}
      {selNode && (
        <Box sx={{ maxHeight: '45%', flexShrink: 0, borderTop: `1px solid ${NEON.panelBorder}`, overflowY: 'auto', p: 1.5, bgcolor: NEON.panelBg, color: NEON.label }}>
          <Typography sx={{ fontWeight: 700, fontSize: fs + 1, color: c.text }}>{selNode.name}</Typography>
          <Typography sx={{ fontSize: fs - 1, color: c.textMuted }}>
            {selNode.level === 0 ? 'Centre of this map' : selNode.level === 1 ? 'Directly related' : `Level ${selNode.level}`}
            {selNode.more > 0 ? ` \u2022 +${selNode.more} more relationship${selNode.more === 1 ? '' : 's'}` : ''}
          </Typography>
          {selNode.roles && selNode.roles.length > 0 && (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, my: 0.75 }}>
              {selNode.roles.map((r) => <Chip key={r} size="small" variant="outlined" label={titleCase(r)} sx={{ fontSize: fs - 2, color: NEON.label, borderColor: NEON.panelBorder }} />)}
            </Box>
          )}
          {typeof selNode.party_id === 'number' && selNode.level > 0 && (
            <Button size="small" variant="outlined" sx={{ textTransform: 'none', mb: 1 }} onClick={() => onRecenter(selNode.party_id)}>Re-centre map on this party</Button>
          )}
          <Typography sx={{ fontSize: fs - 1, fontWeight: 700, color: c.textMuted, textTransform: 'uppercase', mt: 0.5 }}>Relationships ({selEdges.length})</Typography>
          {selEdges.slice(0, 40).map((e, i) => {
            const raw = e.raw || {};
            const other = graph.nodes.find((n) => n.id === (e.a === selNode.id ? e.b : e.a));
            return (
              <Box key={`${raw.relationship_id}-${i}`} sx={{ mt: 0.9, fontSize: fs - 1, color: c.textSecondary }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: typeColors[e.type], flexShrink: 0 }} />
                  <Typography sx={{ fontSize: fs - 1, color: c.text, fontWeight: 600 }}>{panelEdgeLabel(e, selNode)}</Typography>
                </Box>
                <div>{'\u2192'} {other ? other.name : ''}</div>
                {raw.confidence && <div>Confidence: {raw.confidence}</div>}
                {raw.arrangement_status && <div>Status: {raw.arrangement_status}</div>}
                {raw.exclusivity && raw.exclusivity !== 'unknown' && <div>Exclusivity: {titleCase(raw.exclusivity)}</div>}
                {raw.territory && raw.territory.length > 0 && <div>Territory: {raw.territory.join(', ')}</div>}
                {raw.products && raw.products.length > 0 && <div>Products: {raw.products.join(', ')}</div>}
                {raw.description && <div style={{ whiteSpace: 'pre-wrap' }}>{trunc(raw.description, 300)}</div>}
              </Box>
            );
          })}
        </Box>
      )}
    </Box>
  );
}
