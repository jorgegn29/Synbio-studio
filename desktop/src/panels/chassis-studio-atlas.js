/**
 * SynBio Studio — cinematic bacterial atlas (canvas 3D)
 * Hero rods modelled after E. coli / P. putida, not particle dots.
 */
(function initChassisStudioAtlas(global) {
  'use strict';

  const Data = (typeof module !== 'undefined' && module.exports)
    ? require('./chassis-studio-data.js')
    : (global.SynBioChassisStudioData || {});

  const STRAIN_TINT = {
    anchor: { fill: '#d7c48c', membrane: '#4f7fb0', cytoplasm: '#efe3b0', nucleoid: '#5a3d16' },
    producer: { fill: '#c5c478', membrane: '#3f8a4a', cytoplasm: '#e7eb9a', nucleoid: '#3d5a20' },
    display: { fill: '#d9b8d2', membrane: '#8a5aa8', cytoplasm: '#f3dcec', nucleoid: '#5a3060' },
    skin: null,
    contact: { fill: '#e0b070', membrane: '#c07830', cytoplasm: '#f3d09a', nucleoid: '#6a4010' },
  };

  function clamp(n, a, b) {
    const v = Number(n);
    if (!Number.isFinite(v)) return a;
    return Math.max(a, Math.min(b, v));
  }

  function mixHex(hex, amt, toward = '#ffffff') {
    const a = hexToRgb(hex);
    const b = hexToRgb(toward);
    const t = clamp(amt, 0, 1);
    return rgbToHex(
      a.r + (b.r - a.r) * t,
      a.g + (b.g - a.g) * t,
      a.b + (b.b - a.b) * t,
    );
  }

  function hexToRgb(hex) {
    const raw = String(hex || '#cccccc').replace('#', '');
    const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw.padEnd(6, '0');
    return {
      r: parseInt(full.slice(0, 2), 16) || 0,
      g: parseInt(full.slice(2, 4), 16) || 0,
      b: parseInt(full.slice(4, 6), 16) || 0,
    };
  }

  function rgbToHex(r, g, b) {
    const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return `#${h(r)}${h(g)}${h(b)}`;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function next() {
      a += 0x6D2B79F5;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function morphologyFor(chassisId, strain) {
    const list = Data.CHASSIS || [];
    const chassis = list.find((item) => item.id === chassisId) || list.find((item) => item.id === 'ecolik12') || list[0];
    const base = {
      shape: 'rod',
      length: 4.2,
      radius: 0.58,
      flagella: 'peritrichous',
      flagellaCount: 6,
      piliCount: 12,
      fill: '#e2c48a',
      membrane: '#b8894a',
      cytoplasm: '#f3de9a',
      nucleoid: '#7a4e18',
      ...(chassis?.morphology || {}),
    };
    const tint = STRAIN_TINT[strain];
    if (tint) return { ...base, ...tint };
    return base;
  }

  function helixPoints(options = {}) {
    const turns = clamp(options.turns, 1, 12);
    const radius = options.radius == null ? 0.42 : options.radius;
    const pitch = options.pitch == null ? 1.15 : options.pitch;
    const steps = Math.max(12, Math.round(turns * (options.dense ? 32 : 18)));
    const phase = options.phase || 0;
    const pts = [];
    for (let i = 0; i <= steps; i += 1) {
      const t = (i / steps) * turns * Math.PI * 2;
      const fall = 1 - (i / steps) * 0.12;
      const wobble = 1 + 0.07 * Math.sin(t * 1.7 + phase) + 0.03 * Math.sin(t * 4.1);
      pts.push({
        x: radius * fall * wobble * Math.cos(t + phase),
        y: radius * fall * wobble * Math.sin(t + phase),
        z: (i / steps) * turns * pitch,
      });
    }
    return pts;
  }

  function rotateYawPitch(p, yawDeg, pitchDeg) {
    const yaw = (yawDeg || 0) * Math.PI / 180;
    const pitch = (pitchDeg || 0) * Math.PI / 180;
    const x1 = p.x * Math.cos(yaw) - p.z * Math.sin(yaw);
    const z1 = p.x * Math.sin(yaw) + p.z * Math.cos(yaw);
    const y2 = p.y * Math.cos(pitch) - z1 * Math.sin(pitch);
    const z2 = p.y * Math.sin(pitch) + z1 * Math.cos(pitch);
    return { x: x1, y: y2, z: z2 };
  }

  function layerHidden(view, id) {
    return (view.hiddenLayers || []).includes(id);
  }

  function anatomyFamily(id) {
    return (Data.ANATOMY_FAMILIES && Data.ANATOMY_FAMILIES[id]) || [id];
  }

  function layerDim(view, id) {
    const focus = view.focusLayer || 'all';
    if (!focus || focus === 'all') return false;
    return !anatomyFamily(focus).includes(id);
  }

  function isolateGroup(view) {
    const focus = view.focusLayer || 'all';
    if (!focus || focus === 'all') return '';
    const groups = Data.ANATOMY_GROUPS || [];
    if (groups.some((item) => item.id === focus)) return focus;
    const layer = (Data.ANATOMY_LAYERS || []).find((item) => item.id === focus);
    return layer?.group || '';
  }

  function opacityFor(view, id, base) {
    if (layerHidden(view, id)) return 0;
    if (layerDim(view, id)) return isolateGroup(view) ? 0 : base * 0.04;
    return base;
  }

  function cameraOf(canvas, view) {
    const dpr = Math.min(2, global.devicePixelRatio || 1);
    const cssW = canvas.clientWidth > 40 ? canvas.clientWidth : (view.width || 960);
    const cssH = canvas.clientHeight > 40 ? canvas.clientHeight : (view.height || 720);
    const width = Math.round(cssW * dpr);
    const height = Math.round(cssH * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const zoom = clamp(view.zoom, 50, 240) / 100;
    const explode = clamp(view.explode, 0, 100) / 100;
    return {
      dpr,
      cssW,
      cssH,
      width,
      height,
      cx: width / 2,
      cy: height / 2 + height * 0.015,
      scale: Math.min(width, height) * 0.218 * zoom,
      yaw: Number(view.yaw) || 42,
      pitch: Number(view.pitch) || 18,
      explode,
    };
  }

  function perspOf(z) {
    return 220 / Math.max(56, 220 + z * 18);
  }

  function radialGradient(ctx, x0, y0, r0, x1, y1, r1) {
    const inner = Math.max(0.01, Math.abs(Number(r0) || 0));
    const outer = Math.max(inner + 0.01, Math.abs(Number(r1) || 0));
    return ctx.createRadialGradient(x0, y0, inner, x1, y1, outer);
  }

  function project(p, cam) {
    const r = rotateYawPitch(p, cam.yaw, cam.pitch);
    const persp = perspOf(r.z);
    return {
      x: cam.cx + r.x * cam.scale * persp,
      y: cam.cy + r.y * cam.scale * persp,
      z: r.z,
      s: persp,
    };
  }

  function drawStudio(ctx, cam) {
    const g = ctx.createLinearGradient(0, 0, 0, cam.height);
    g.addColorStop(0, '#f8f6f2');
    g.addColorStop(0.42, '#ece8e1');
    g.addColorStop(1, '#cfc6b8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cam.width, cam.height);
    const glow = ctx.createRadialGradient(cam.cx * 0.86, cam.cy * 0.62, 12, cam.cx, cam.cy, cam.width * 0.62);
    glow.addColorStop(0, 'rgba(255,252,246,0.9)');
    glow.addColorStop(0.45, 'rgba(255,255,255,0.2)');
    glow.addColorStop(1, 'rgba(180,170,155,0.08)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, cam.width, cam.height);
    const vignette = ctx.createRadialGradient(cam.cx, cam.cy, cam.height * 0.2, cam.cx, cam.cy, cam.width * 0.72);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(40,32,24,0.12)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, cam.width, cam.height);
  }

  function drawFloor(ctx, cam, view) {
    const shadow = project({ x: 0, y: 2.35, z: 0 }, cam);
    ctx.save();
    ctx.fillStyle = 'rgba(72, 56, 38, 0.05)';
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y + cam.scale * 0.48, cam.scale * 4.1, cam.scale * 1.18, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(48, 36, 24, 0.1)';
    ctx.beginPath();
    ctx.ellipse(shadow.x + cam.scale * 0.12, shadow.y + cam.scale * 0.4, cam.scale * 2.35, cam.scale * 0.58, -0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(36, 26, 16, 0.12)';
    ctx.beginPath();
    ctx.ellipse(shadow.x + cam.scale * 0.08, shadow.y + cam.scale * 0.36, cam.scale * 1.15, cam.scale * 0.28, -0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (view.showGrid === false) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(150, 140, 125, 0.22)';
    ctx.lineWidth = 1;
    for (let i = -4; i <= 4; i += 1) {
      const a = project({ x: i * 1.4, y: 2.8, z: -5 }, cam);
      const b = project({ x: i * 1.4, y: 2.8, z: 5 }, cam);
      const c = project({ x: -5, y: 2.8, z: i * 1.4 }, cam);
      const d = project({ x: 5, y: 2.8, z: i * 1.4 }, cam);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function radiusAlong(t, radius, seed) {
    const mid = 0.96 + 0.05 * Math.sin(t * Math.PI);
    const noise = 1 + 0.045 * Math.sin(t * 11.2 + seed) + 0.025 * Math.sin(t * 23.4 + seed * 1.7) + 0.012 * Math.sin(t * 41 + seed);
    return radius * mid * noise;
  }

  function camSpace(p, cam) {
    return rotateYawPitch(p, cam.yaw, cam.pitch);
  }

  function toScreen(p, cam) {
    const persp = perspOf(p.z);
    return {
      x: cam.cx + p.x * cam.scale * persp,
      y: cam.cy + p.y * cam.scale * persp,
      z: p.z,
      s: persp,
    };
  }

  function planarOutline(pts, radius, seed) {
    const n = pts.length;
    if (!n) return [];
    if (n === 1) {
      const ring = [];
      for (let i = 0; i <= 18; i += 1) {
        const a = (i / 18) * Math.PI * 2;
        ring.push({
          x: pts[0].x + Math.cos(a) * radius,
          y: pts[0].y + Math.sin(a) * radius,
          z: pts[0].z,
        });
      }
      return ring;
    }
    const tangents = pts.map((p, i) => {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(n - 1, i + 1)];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const len = Math.hypot(tx, ty) || 1;
      tx /= len;
      ty /= len;
      return { tx, ty, nx: -ty, ny: tx };
    });
    const left = [];
    const right = [];
    pts.forEach((p, i) => {
      const r = radiusAlong(i / (n - 1), radius, seed);
      left.push({ x: p.x + tangents[i].nx * r, y: p.y + tangents[i].ny * r, z: p.z });
      right.push({ x: p.x - tangents[i].nx * r, y: p.y - tangents[i].ny * r, z: p.z });
    });
    const cap = (index, along, fromPi) => {
      const p = pts[index];
      const T = tangents[index];
      const r = radiusAlong(index === 0 ? 0 : 1, radius, seed);
      const out = [];
      const steps = 10;
      const start = fromPi ? steps : 0;
      const dir = fromPi ? -1 : 1;
      for (let k = start; fromPi ? k >= 0 : k <= steps; k += dir) {
        const a = (k / steps) * Math.PI;
        const ox = T.nx * Math.cos(a) + T.tx * Math.sin(a) * along;
        const oy = T.ny * Math.cos(a) + T.ty * Math.sin(a) * along;
        out.push({ x: p.x + ox * r, y: p.y + oy * r, z: p.z });
      }
      return out;
    };
    return [
      ...left,
      ...cap(n - 1, 1, false).slice(1),
      ...right.slice().reverse().slice(1),
      ...cap(0, -1, true).slice(1),
    ];
  }

  function traceScreen(ctx, screenPts) {
    if (screenPts.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(screenPts[0].x, screenPts[0].y);
    for (let i = 1; i < screenPts.length; i += 1) {
      ctx.lineTo(screenPts[i].x, screenPts[i].y);
    }
    ctx.closePath();
  }

  function drawOrganicRod(ctx, cam, worldSpine, worldRadius, color, opts = {}) {
    if (!cam || !worldSpine.length) return;
    const alpha = opts.alpha == null ? 1 : opts.alpha;
    const seed = opts.seed || 1;
    const camPts = worldSpine.map((p) => camSpace(p, cam));
    const screen = planarOutline(camPts, worldRadius, seed).map((p) => toScreen(p, cam));
    if (screen.length < 3) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    screen.forEach((p) => {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    });
    const mid = toScreen(camPts[Math.floor(camPts.length * 0.38)] || camPts[0], cam);
    const head = toScreen(camPts[0], cam);
    const tail = toScreen(camPts[camPts.length - 1], cam);
    const axisX = tail.x - head.x;
    const axisY = tail.y - head.y;
    const axisLen = Math.hypot(axisX, axisY) || 1;
    const nx = -axisY / axisLen;
    const ny = axisX / axisLen;
    const cx = (head.x + tail.x) / 2;
    const cy = (head.y + tail.y) / 2;
    const rPx = Math.max(0.8, Math.abs(worldRadius * cam.scale * (mid.s || 1)));
    const pad = rPx * 1.4;
    ctx.save();
    ctx.globalAlpha = alpha;
    const wash = ctx.createLinearGradient(cx - nx * rPx * 1.05, cy - ny * rPx * 1.05, cx + nx * rPx * 1.05, cy + ny * rPx * 1.05);
    if (opts.fluorescent) {
      wash.addColorStop(0, mixHex(color, 0.28, '#041208'));
      wash.addColorStop(0.28, mixHex(color, 0.12, '#ffffff'));
      wash.addColorStop(0.52, color);
      wash.addColorStop(0.82, mixHex(color, 0.18, '#062010'));
      wash.addColorStop(1, mixHex(color, 0.42, '#020804'));
    } else {
      wash.addColorStop(0, mixHex(color, 0.38, '#2a1810'));
      wash.addColorStop(0.2, mixHex(color, 0.08, '#4a3018'));
      wash.addColorStop(0.42, mixHex(color, 0.22, '#fff6ea'));
      wash.addColorStop(0.58, mixHex(color, 0.06, '#fff1dc'));
      wash.addColorStop(0.82, color);
      wash.addColorStop(1, mixHex(color, 0.34, '#2a160e'));
    }
    traceScreen(ctx, screen);
    ctx.fillStyle = wash;
    ctx.fill();

    ctx.save();
    traceScreen(ctx, screen);
    ctx.clip();
    const sheen = radialGradient(
      ctx,
      mid.x - rPx * 0.45,
      mid.y - rPx * 0.7,
      rPx * 0.06,
      mid.x,
      mid.y + rPx * 0.08,
      rPx * 2.8,
    );
    sheen.addColorStop(0, 'rgba(255,252,246,0.22)');
    sheen.addColorStop(0.32, 'rgba(255,236,210,0.08)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(minX - pad, minY - pad, (maxX - minX) + pad * 2, (maxY - minY) + pad * 2);

    const shade = ctx.createLinearGradient(minX, minY, minX, maxY + rPx * 0.8);
    shade.addColorStop(0, 'rgba(255,255,255,0)');
    shade.addColorStop(0.64, 'rgba(90,48,20,0)');
    shade.addColorStop(1, 'rgba(42,22,12,0.18)');
    ctx.fillStyle = shade;
    ctx.fillRect(minX - pad, minY - pad, (maxX - minX) + pad * 2, (maxY - minY) + pad * 2);

    if (opts.texture !== false && camPts.length > 3) {
      const rand = mulberry32((seed * 7919 + worldSpine.length) >>> 0);
      for (let i = 0; i < 18; i += 1) {
        const p = toScreen(camPts[Math.floor(rand() * camPts.length)], cam);
        ctx.globalAlpha = alpha * (0.04 + rand() * 0.035);
        ctx.fillStyle = rand() > 0.5 ? mixHex(color, 0.32, '#fff6ea') : mixHex(color, 0.38, '#3a2412');
        ctx.beginPath();
        ctx.ellipse(
          p.x + (rand() - 0.5) * rPx * 1.4,
          p.y + (rand() - 0.5) * rPx * 1.05,
          rPx * (0.06 + rand() * 0.09),
          rPx * (0.04 + rand() * 0.06),
          rand() * Math.PI,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
    ctx.restore();

    if (opts.stroke !== false) {
      ctx.globalAlpha = alpha * 0.12;
      ctx.strokeStyle = mixHex(color, 0.42, '#1c120c');
      ctx.lineWidth = Math.max(1, rPx * 0.028);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      traceScreen(ctx, screen);
      ctx.stroke();
    }
    ctx.restore();
  }

  function fillCapsule(ctx, cam, a, b, radius, color, opts = {}) {
    const n = 10;
    const spine = [];
    for (let i = 0; i <= n; i += 1) {
      const t = i / n;
      spine.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: ((a.z || 0) * (1 - t)) + ((b.z || 0) * t),
      });
    }
    drawOrganicRod(ctx, cam, spine, radius, color, opts);
  }

  function strokeSmooth(ctx, pts, width0, width1, color, alpha) {
    if (!pts || pts.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    for (let i = 1; i < pts.length; i += 1) {
      const t = i / (pts.length - 1);
      ctx.globalAlpha = alpha * (0.55 + 0.45 * (1 - t));
      ctx.lineWidth = width0 + (width1 - width0) * t;
      ctx.beginPath();
      ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
      if (i + 1 < pts.length) {
        const mx = (pts[i].x + pts[i + 1].x) / 2;
        const my = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      } else {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function attachFrame(origin, normal) {
    const nlen = Math.max(0.0001, Math.hypot(normal.x, normal.y, normal.z));
    const nx = normal.x / nlen;
    const ny = normal.y / nlen;
    const nz = normal.z / nlen;
    const helper = Math.abs(nx) < 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
    const bx = ny * helper.z - nz * helper.y;
    const by = nz * helper.x - nx * helper.z;
    const bz = nx * helper.y - ny * helper.x;
    const bl = Math.max(0.0001, Math.hypot(bx, by, bz));
    const bxx = bx / bl;
    const byy = by / bl;
    const bzz = bz / bl;
    const tx = ny * bzz - nz * byy;
    const ty = nz * bxx - nx * bzz;
    const tz = nx * byy - ny * bxx;
    return {
      origin,
      map(local) {
        return {
          x: origin.x + bxx * local.x + tx * local.y + nx * local.z,
          y: origin.y + byy * local.x + ty * local.y + ny * local.z,
          z: origin.z + bzz * local.x + tz * local.y + nz * local.z,
        };
      },
    };
  }

  function surfaceSample(len, radius, u, v, cap) {
    if (cap === 'neg' || (cap !== 'pos' && u < 0.12)) {
      const phi = (0.5 - u) * Math.PI;
      const ang = v * Math.PI * 2;
      const rr = Math.sin(phi) * radius;
      return {
        x: -len / 2 - Math.cos(phi) * radius * 0.15,
        y: Math.cos(ang) * rr,
        z: Math.sin(ang) * rr,
        nx: -Math.abs(Math.cos(phi)),
        ny: Math.cos(ang) * Math.sin(phi),
        nz: Math.sin(ang) * Math.sin(phi),
      };
    }
    if (cap === 'pos' || u > 0.88) {
      const phi = (u - 0.5) * Math.PI;
      const ang = v * Math.PI * 2;
      const rr = Math.sin(phi) * radius;
      return {
        x: len / 2 + Math.cos(phi) * radius * 0.15,
        y: Math.cos(ang) * rr,
        z: Math.sin(ang) * rr,
        nx: Math.abs(Math.cos(phi)),
        ny: Math.cos(ang) * Math.sin(phi),
        nz: Math.sin(ang) * Math.sin(phi),
      };
    }
    const ang = v * Math.PI * 2;
    return {
      x: (u - 0.5) * len,
      y: Math.cos(ang) * radius,
      z: Math.sin(ang) * radius,
      nx: 0,
      ny: Math.cos(ang),
      nz: Math.sin(ang),
    };
  }

  function atlasPart(kind) {
    return (Data.ATLAS_PARTS || {})[kind] || { kind, title: kind, work: '', layer: kind };
  }

  function isActivePart(view, partId) {
    return !!(partId && (view.selectedPart?.partId === partId || view.hoverPart?.partId === partId));
  }

  function makeHit(kind, extras = {}) {
    const info = atlasPart(kind);
    return {
      kind: info.kind,
      layer: info.layer,
      title: info.title,
      work: info.work,
      priority: extras.priority != null ? extras.priority : 0.2,
      ...extras,
    };
  }

  function distToPolyline(px, py, pts) {
    if (!pts || pts.length < 2) return Infinity;
    let best = Infinity;
    for (let i = 1; i < pts.length; i += 1) {
      best = Math.min(best, distToSegment(px, py, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y));
    }
    return best;
  }

  function drawFlagellum(ctx, cam, origin, normal, morph, phase, view, hitBase = {}) {
    const alpha = opacityFor(view, 'flagella', 0.88);
    if (alpha <= 0.02) return { z: origin.z, draw() {} };
    const isolated = isolateGroup(view) === 'appendages';
    const turns = morph.flagella === 'polar' ? 5.4 : 4.6;
    const pts = helixPoints({ turns, radius: morph.radius * (isolated ? 0.78 : 0.48), pitch: isolated ? 1.62 : 1.12, phase, dense: true });
    const frame = attachFrame(origin, normal);
    const hook = [];
    for (let i = 0; i <= 7; i += 1) {
      const u = i / 7;
      hook.push(frame.map({
        x: Math.sin(u * Math.PI) * morph.radius * 0.14,
        y: (1 - Math.cos(u * 1.2)) * morph.radius * 0.11,
        z: morph.radius * 0.1 + u * morph.radius * 0.52,
      }));
    }
    const world = hook.concat(pts.map((p) => frame.map({
      x: p.x,
      y: p.y,
      z: p.z + morph.radius * 0.62,
    })));
    const proj = world.map((p) => project(p, cam));
    const z = proj.reduce((s, p) => s + p.z, 0) / proj.length;
    const width = Math.max(1.1, cam.scale * (isolated ? 0.082 : 0.038));
    const partId = hitBase.partId || `flagellum:${hitBase.id || 0}`;
    const active = isActivePart(view, partId);
    return {
      z,
      hit: makeHit('flagellum', { ...hitBase, partId, pts: proj, r: width * 3.6, priority: 0.46 }),
      draw() {
        if (active) strokeSmooth(ctx, proj, width * 2.4, width * 0.8, '#6cb6ff', 0.45);
        strokeSmooth(ctx, proj, width, Math.max(0.5, width * 0.28), mixHex(morph.membrane, 0.18, '#3a2814'), alpha * 0.85);
        strokeSmooth(ctx, proj, width * 0.4, Math.max(0.35, width * 0.1), mixHex(morph.fill, 0.35, '#fff4d8'), alpha * 0.28);
      },
    };
  }

  function drawPilus(ctx, cam, origin, normal, morph, view, hitBase = {}) {
    const alpha = opacityFor(view, 'pili', 0.72);
    if (alpha <= 0.02) return null;
    const jitter = Math.sin((origin.x + origin.z) * 11.3 + origin.y * 7.1);
    const reach = morph.radius * (1.28 + jitter * 0.55);
    const side = morph.radius * (0.28 + jitter * 0.22);
    const bend = {
      x: origin.x + (normal.nx || 0) * morph.radius * 0.55 + (normal.ny || 0) * side,
      y: origin.y + (normal.ny || 0) * morph.radius * 0.55 - (normal.nx || 0) * side * 0.7,
      z: origin.z + (normal.nz || 0) * morph.radius * 0.55 + jitter * 0.08,
    };
    const tip = {
      x: origin.x + (normal.nx || 0) * reach + (normal.nz || 0) * side * 0.35,
      y: origin.y + (normal.ny || 0) * reach - jitter * 0.12,
      z: origin.z + (normal.nz || 0) * reach,
    };
    const a = project(origin, cam);
    const m = project(bend, cam);
    const b = project(tip, cam);
    const partId = hitBase.partId || `pilus:${hitBase.id || 0}`;
    const active = isActivePart(view, partId);
    return {
      z: (a.z + b.z) / 2,
      hit: makeHit('pilus', { ...hitBase, partId, pts: [a, m, b], r: Math.max(3, cam.scale * 0.05), priority: 0.4 }),
      draw() {
        ctx.save();
        if (active) {
          ctx.strokeStyle = '#6cb6ff';
          ctx.globalAlpha = 0.4;
          ctx.lineWidth = Math.max(2.4, cam.scale * 0.05);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(m.x, m.y, b.x, b.y);
          ctx.stroke();
        }
        ctx.strokeStyle = mixHex(morph.membrane, 0.18, '#4a3420');
        ctx.globalAlpha = alpha;
        ctx.lineWidth = Math.max(0.7, cam.scale * (isolateGroup(view) === 'appendages' ? 0.042 : 0.018));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(m.x, m.y, b.x, b.y);
        ctx.stroke();
        ctx.restore();
      },
    };
  }

  function actorPaintLayer(kind) {
    if (kind === 'intimin' || kind === 'vhh' || kind === 'vhh-mut') return 'display';
    if (kind === 'transmutation') return 'mutation';
    if (kind === 'promoter' || kind === 'rbs' || kind === 'terminator' || kind === 'origin' || kind === 'operator' || kind === 'marker' || kind === 'sgrna') return 'nucleoid';
    if (kind === 'reporter') return 'cytoplasm';
    if (kind === 'phage') return 'phage';
    if (kind === 'spy' || kind === 'sheet') return 'adhesion';
    if (kind === 'skin') return 'skin';
    return 'redress';
  }

  function isCassetteKind(kind) {
    return kind === 'promoter' || kind === 'rbs' || kind === 'terminator' || kind === 'origin'
      || kind === 'operator' || kind === 'marker' || kind === 'sgrna';
  }

  function drawProtein(ctx, cam, actor, origin, normal, view, hitBase = {}) {
    const cassette = !!(hitBase.cassette || actor.slot === 'cassette');
    const layer = actorPaintLayer(actor.kind);
    const alpha = opacityFor(view, layer, 0.92);
    if (alpha <= 0.02) return null;
    const surfaceIso = isolateGroup(view) === 'surface';
    const interiorIso = isolateGroup(view) === 'interior';
    const dist = cassette ? 0.12
      : (actor.slot === 'cytoplasm' || actor.kind === 'reporter') ? (interiorIso ? 0.22 : 0.06)
      : actor.kind === 'enzyme' ? (surfaceIso ? 2.15 : 1.45)
        : actor.kind === 'vhh' || actor.kind === 'vhh-mut' ? (surfaceIso ? 1.95 : 1.28)
          : (surfaceIso ? 1.72 : 1.08);
    const tip = {
      x: origin.x + (normal.nx || 0) * dist,
      y: origin.y + (normal.ny || 0) * dist,
      z: origin.z + (normal.nz || 0) * dist,
    };
    const a = project(origin, cam);
    const b = project(tip, cam);
    const r = Math.max(cassette ? 3.4 : 4.6, (cassette ? 5.2 : (actor.kind === 'vhh' || actor.kind === 'vhh-mut' || actor.kind === 'intimin' || actor.kind === 'enzyme' || actor.kind === 'cbm' ? 8.6 : 6.1)) * b.s * (cam.scale / 36)) * (surfaceIso || interiorIso ? 1.55 : 1);
    const color = actor.color || '#ff7b72';
    const partKind = actor.kind || 'cargo';
    const partId = hitBase.partId || `${partKind}:${actor.id || 0}`;
    const active = isActivePart(view, partId);
    const label = String(actor.label || atlasPart(partKind).title || '');
    return {
      z: b.z,
      hit: makeHit(partKind, {
        ...hitBase,
        partId,
        actorId: actor.id,
        x: b.x,
        y: b.y,
        r: r * (cassette ? 1.8 : 1.55),
        priority: cassette ? 0.72 : 0.55,
        title: label,
        work: actor.source === 'canvas'
          ? `${atlasPart(partKind).work} ${label} · origen: Circuit Designer; representacion conceptual.`
          : atlasPart(partKind).work,
      }),
      draw() {
        ctx.save();
        if (active) {
          ctx.globalAlpha = 0.4;
          ctx.fillStyle = '#6cb6ff';
          ctx.beginPath();
          ctx.arc(b.x, b.y, r * 1.7, 0, Math.PI * 2);
          ctx.fill();
        }
        if (!cassette) {
          ctx.globalAlpha = alpha * 0.82;
          ctx.strokeStyle = mixHex(color, 0.22, '#3a2018');
          ctx.lineWidth = Math.max(1, r * 0.26);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(
            (a.x + b.x) / 2 + (b.y - a.y) * 0.18,
            (a.y + b.y) / 2 - (b.x - a.x) * 0.18,
            b.x,
            b.y,
          );
          ctx.stroke();
        }
        const g = radialGradient(ctx, b.x - r * 0.28, b.y - r * 0.32, 0.3, b.x, b.y, Math.max(1, r));
        g.addColorStop(0, mixHex(color, 0.55, '#fff4ea'));
        g.addColorStop(0.55, color);
        g.addColorStop(1, mixHex(color, 0.38, '#1a0c08'));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = g;
        ctx.beginPath();
        if (actor.kind === 'promoter') {
          ctx.moveTo(b.x - r * 1.05, b.y + r * 0.55);
          ctx.lineTo(b.x - r * 0.15, b.y + r * 0.55);
          ctx.lineTo(b.x - r * 0.15, b.y - r * 0.85);
          ctx.lineTo(b.x + r * 1.05, b.y - r * 0.15);
          ctx.closePath();
          ctx.fill();
        } else if (actor.kind === 'rbs') {
          ctx.moveTo(b.x, b.y - r);
          ctx.lineTo(b.x + r, b.y);
          ctx.lineTo(b.x, b.y + r);
          ctx.lineTo(b.x - r, b.y);
          ctx.closePath();
          ctx.fill();
        } else if (actor.kind === 'terminator') {
          ctx.fillRect(b.x - r * 0.22, b.y - r * 0.95, r * 0.44, r * 1.55);
          ctx.fillRect(b.x - r * 0.95, b.y - r * 1.05, r * 1.9, r * 0.38);
        } else if (actor.kind === 'origin') {
          ctx.arc(b.x, b.y, r * 0.95, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(b.x, b.y, r * 0.45, 0, Math.PI * 2);
          ctx.fillStyle = mixHex(color, 0.4, '#fff8ee');
          ctx.fill();
        } else if (actor.kind === 'operator') {
          ctx.fillRect(b.x - r, b.y - r * 0.7, r * 2, r * 1.4);
        } else if (actor.kind === 'marker') {
          ctx.fillRect(b.x - r * 0.28, b.y - r, r * 0.56, r * 2);
          ctx.fillRect(b.x - r, b.y - r * 0.28, r * 2, r * 0.56);
        } else if (actor.kind === 'sgrna') {
          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(1.2, r * 0.22);
          ctx.moveTo(b.x - r, b.y + r * 0.4);
          ctx.quadraticCurveTo(b.x, b.y - r * 1.2, b.x + r, b.y);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(b.x + r * 0.15, b.y - r * 0.15, r * 0.42, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.ellipse(b.x, b.y, r * 1.05, r * 0.86, Math.atan2(b.y - a.y, b.x - a.x), 0, Math.PI * 2);
          ctx.fill();
        }
        if (actor.kind === 'vhh' || actor.kind === 'vhh-mut') {
          ctx.beginPath();
          ctx.ellipse(b.x + r * 0.5, b.y - r * 0.62, r * 0.5, r * 0.4, -0.4, 0, Math.PI * 2);
          ctx.ellipse(b.x - r * 0.08, b.y - r * 0.78, r * 0.46, r * 0.38, 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
        if (actor.kind === 'reporter') {
          ctx.globalAlpha = alpha * 0.38;
          ctx.beginPath();
          ctx.arc(b.x, b.y, r * 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        if (label && (cassette || actor.source === 'canvas' || (view.showLabels !== false && active))) {
          ctx.globalAlpha = Math.min(1, alpha + 0.2);
          ctx.font = `${Math.max(8, Math.min(12, r * 1.05))}px "Segoe UI", system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillStyle = 'rgba(255,250,244,0.88)';
          ctx.fillText(label, b.x, b.y + r * 1.15);
          ctx.fillStyle = '#2b2118';
          ctx.fillText(label, b.x, b.y + r * 1.15 - 1);
        }
        ctx.restore();
      },
    };
  }

  function cellPose(particle, hero, explode) {
    if (hero) return { x: 0, y: 0, z: 0, roll: 16 };
    return {
      x: (particle.x || 0) / 9 * (1 + explode * 0.8),
      y: (particle.y || 0) / 9 * (1 + explode * 0.8),
      z: (particle.z || 0) / 9 * (1 + explode * 0.8),
      roll: ((particle.id || 1) * 37) % 50 - 25,
    };
  }

  function buildCellWorld(local, pose) {
    const yaw = pose.roll;
    const r = rotateYawPitch(local, yaw, 6);
    return { x: r.x + pose.x, y: r.y + pose.y, z: r.z + pose.z };
  }

  function drawBacterium(ctx, cam, spec, view, model) {
    const morph = spec.morph;
    const pose = cellPose(spec.particle, spec.hero, cam.explode);
    const lod = spec.lod || (spec.hero ? 'hero' : 'near');
    const len = morph.length * (lod === 'hero' ? 1 : lod === 'near' ? 0.22 : 0.14);
    const radius = morph.radius * (lod === 'hero' ? 1 : lod === 'near' ? 0.22 : 0.14);
    const aLocal = { x: -len / 2, y: 0, z: 0 };
    const bLocal = { x: len / 2, y: 0, z: 0 };
    const A = project(buildCellWorld(aLocal, pose), cam);
    const B = project(buildCellWorld(bLocal, pose), cam);
    const hostId = spec.particle.id;
    const parts = [];
    if (lod === 'dot') {
      const c = project(buildCellWorld({ x: 0, y: 0, z: 0 }, pose), cam);
      const r = Math.max(2, radius * cam.scale * c.s * 0.7);
      const partId = `cell:${hostId}`;
      parts.push({
        z: c.z,
        hit: makeHit('cell', { id: hostId, partId, A: c, B: c, rPx: r * 1.2, priority: 0.08 }),
        draw() {
          if (opacityFor(view, 'consortium', 1) < 0.05) return;
          ctx.save();
          ctx.globalAlpha = opacityFor(view, 'consortium', spec.selected ? 0.95 : 0.55);
          ctx.fillStyle = spec.selected ? '#9ecbff' : (morph.fill || '#e2c48a');
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, r * 1.6, r * 0.7, Math.atan2(B.y - A.y, B.x - A.x), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        },
      });
      return { id: hostId, z: c.z, A, B, rPx: r, parts };
    }
    const worldSpine = [];
    const spineSteps = lod === 'hero' ? 24 : 8;
    for (let i = 0; i <= spineSteps; i += 1) {
      const t = i / spineSteps;
      const bend = Math.sin(t * Math.PI) * (lod === 'hero' ? 0.14 : 0.05) + Math.sin(t * Math.PI * 2) * (lod === 'hero' ? 0.05 : 0.02);
      const wobble = Math.sin(t * 6.1 + (spec.particle.id || 1)) * (lod === 'hero' ? 0.03 : 0.012);
      worldSpine.push(buildCellWorld({
        x: (t - 0.5) * len,
        y: bend + wobble,
        z: Math.sin(t * Math.PI) * (lod === 'hero' ? 0.07 : 0.03),
      }, pose));
    }
    const rPx = Math.max(4, radius * cam.scale * ((A.s + B.s) / 2));
    const rand = mulberry32((spec.particle.id || 1) * 997 + 13);
    const t = view.animate ? (Number(model.t) || 0) : 0;
    const nA = project(buildCellWorld({ x: -len * 0.12, y: 0.04, z: 0.02 }, pose), cam);
    const nB = project(buildCellWorld({ x: len * 0.14, y: -0.03, z: -0.02 }, pose), cam);

    const appendageIso = isolateGroup(view) === 'appendages';
    if (lod !== 'far' && opacityFor(view, 'flagella', 1) > 0.02 && (morph.flagella !== 'none' || appendageIso)) {
      const n = lod === 'hero'
        ? (appendageIso ? Math.max(9, (morph.flagellaCount || 6) + 3) : morph.flagellaCount)
        : Math.max(1, Math.round((morph.flagellaCount || 4) / 3));
      for (let i = 0; i < n; i += 1) {
        const u = morph.flagella === 'polar' ? (i % 2 === 0 ? 0.04 : 0.08) : 0.18 + rand() * 0.64;
        const v = morph.flagella === 'polar' ? 0.08 + i * 0.12 : rand();
        const s = surfaceSample(len, radius, u, v, morph.flagella === 'polar' ? 'neg' : '');
        const origin = buildCellWorld(s, pose);
        const normal = rotateYawPitch({ x: s.nx, y: s.ny, z: s.nz }, pose.roll, 6);
        parts.push(drawFlagellum(ctx, cam, origin, normal, morph, t * 3.2 + i, view, {
          id: hostId,
          partId: `flagellum:${hostId}:${i}`,
        }));
      }
    }
    if (lod === 'hero' && opacityFor(view, 'pili', 1) > 0.02) {
      const n = appendageIso ? Math.max(14, (morph.piliCount || 8) + 6) : morph.piliCount;
      for (let i = 0; i < n; i += 1) {
        const s = surfaceSample(len, radius, 0.15 + rand() * 0.7, rand());
        const origin = buildCellWorld(s, pose);
        parts.push(drawPilus(ctx, cam, origin, s, morph, view, {
          id: hostId,
          partId: `pilus:${hostId}:${i}`,
        }));
      }
    }

    const bodyZ = (A.z + B.z) / 2;
    const nucHit = makeHit('nucleoid', {
      id: hostId,
      partId: `nucleoid:${hostId}`,
      x: (nA.x + nB.x) / 2,
      y: (nA.y + nB.y) / 2,
      r: rPx * 0.38,
      priority: 0.32,
    });
    parts.push({
      z: bodyZ,
      hit: makeHit('cytoplasm', { id: hostId, partId: `cytoplasm:${hostId}`, A, B, rPx: rPx * 0.72, priority: 0.12 }),
      hits: [
        makeHit('membrane', { id: hostId, partId: `membrane:${hostId}`, A, B, rPx: rPx * 1.18, priority: 0.06 }),
        makeHit('om', { id: hostId, partId: `om:${hostId}`, A, B, rPx: rPx * 1.22, priority: 0.05 }),
        makeHit('periplasm', { id: hostId, partId: `periplasm:${hostId}`, A, B, rPx: rPx * 1.08, priority: 0.07 }),
        makeHit('im', { id: hostId, partId: `im:${hostId}`, A, B, rPx: rPx * 0.98, priority: 0.08 }),
        makeHit('cytoplasm', { id: hostId, partId: `cytoplasm:${hostId}`, A, B, rPx: rPx * 0.78, priority: 0.14 }),
        nucHit,
        makeHit('cell', { id: hostId, partId: `cell:${hostId}`, A, B, rPx: rPx * 1.22, priority: 0.04 }),
      ],
      draw() {
        const registerPoint = (kind, suffix, point, radius = 8) => {
          this.hits.push(makeHit(kind, { id: hostId, partId: `${kind}:${hostId}:${suffix}`, x: point.x, y: point.y, r: radius, priority: 0.62 }));
        };
        const memA = opacityFor(view, 'membrane', 1);
        const omA = opacityFor(view, 'om', 1);
        const imA = opacityFor(view, 'im', 1);
        const periA = opacityFor(view, 'periplasm', 1);
        const pgA = opacityFor(view, 'peptidoglycan', 1);
        const lpsA = opacityFor(view, 'lps', 1);
        const cytoA = opacityFor(view, 'cytoplasm', 1);
        const nucA = opacityFor(view, 'nucleoid', 1);
        const ribA = opacityFor(view, 'ribosome', 1);
        const plaA = opacityFor(view, 'plasmid', 1);
        const cellA = opacityFor(view, 'consortium', 1);
        const mode = isolateGroup(view);
        const envelopeIso = mode === 'envelope' || ['im', 'om', 'periplasm', 'peptidoglycan', 'lps', 'porin', 'membrane'].includes(view.focusLayer);
        const interiorIso = mode === 'interior' || ['cytoplasm', 'ribosome', 'nucleoid', 'plasmid', 'inclusion'].includes(view.focusLayer);
        const appendageIso = mode === 'appendages';
        const surfaceIso = mode === 'surface';
        const ghostBody = appendageIso || surfaceIso;
        if (memA + omA + imA + cytoA + cellA <= 0.05 && !ghostBody) return;
        const glow = spec.hero && model.phenotype?.glow && !envelopeIso && !appendageIso;
        const broken = spec.hero && model.phenotype?.intent === 'incomplete';
        const edits = view.anatomyEdits || model.anatomyEdits || {};
        const split = !!edits.envelopeSplit || envelopeIso;
        const gap = envelopeIso ? 0.32 : (split ? 0.07 : 0);
        const thick = 1 + Math.max(0, Number(edits.omThickness) || 0) * 0.045;
        const labelShell = (text, color, local) => {
          if (!spec.hero || !envelopeIso) return;
          const origin = buildCellWorld(local, pose);
          const proj = project(origin, cam);
          if (!proj) return;
          const shellKind = { LPS: 'lps', OM: 'om', Periplasma: 'periplasm', PG: 'peptidoglycan', IM: 'im' }[text];
          if (shellKind) registerPoint(shellKind, 'shell', proj, 10 * cam.dpr);
          ctx.save();
          ctx.globalAlpha = 0.95;
          ctx.font = `700 ${Math.max(11, rPx * 0.13)}px "Segoe UI", system-ui, sans-serif`;
          ctx.fillStyle = 'rgba(13,17,23,0.72)';
          ctx.fillRect(proj.x + 6, proj.y - 12, ctx.measureText(text).width + 10, 18);
          ctx.fillStyle = color;
          ctx.fillText(text, proj.x + 10, proj.y + 2);
          ctx.restore();
        };
        if (ghostBody) {
          drawOrganicRod(ctx, cam, worldSpine, radius * (surfaceIso ? 1.08 : 1.0), surfaceIso ? '#2f6f9a' : '#c8b48a', {
            alpha: 0.14,
            seed: spec.particle.id || 2,
            texture: false,
            stroke: true,
          });
        }
        if (glow && spec.hero) {
          const hx = (nA.x + nB.x) / 2;
          const hy = (nA.y + nB.y) / 2;
          const halo = radialGradient(ctx, hx, hy, rPx * 0.2, hx, hy, rPx * 3.4);
          const rgb = hexToRgb(glow.color);
          const str = Math.max(0.35, Number(glow.strength) || 1);
          halo.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},${0.55 * str})`);
          halo.addColorStop(0.45, `rgba(${rgb.r},${rgb.g},${rgb.b},${0.22 * str})`);
          halo.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.save();
          ctx.globalAlpha = 1;
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.ellipse(hx, hy, rPx * 2.8, rPx * 1.7, Math.atan2(nB.y - nA.y, nB.x - nA.x), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        if ((lpsA > 0.02 && (edits.showLps || envelopeIso || view.focusLayer === 'lps')) || (omA > 0.02 && split)) {
          drawOrganicRod(ctx, cam, worldSpine, radius * (1.22 + gap * 4) * thick, mixHex('#6a3a18', 0.25, '#c07830'), { alpha: Math.max(lpsA, omA) * (envelopeIso ? 0.55 : 0.38), seed: spec.particle.id || 9, texture: false, stroke: envelopeIso });
          labelShell('LPS', '#d29922', { x: len * 0.42, y: radius * (1.22 + gap * 4), z: 0.08 });
        }
        if (omA > 0.02 && split) {
          drawOrganicRod(ctx, cam, worldSpine, radius * (1.12 + gap * 3) * thick, '#2f6f9a', { alpha: omA * (envelopeIso ? 0.86 : 0.72), seed: spec.particle.id || 8, texture: false, stroke: true });
          labelShell('OM', '#58a6ff', { x: len * 0.28, y: radius * (1.12 + gap * 3), z: 0.06 });
        } else if (memA > 0.02) {
          drawOrganicRod(ctx, cam, worldSpine, radius * 1.045 * thick, glow ? mixHex(morph.membrane, 0.55, glow.color) : morph.membrane, { alpha: memA * 0.32, seed: spec.particle.id || 2, texture: false, stroke: false, fluorescent: !!glow });
        }
        if (periA > 0.02 && split) {
          drawOrganicRod(ctx, cam, worldSpine, radius * (1.05 + gap * 2), '#e3b341', { alpha: periA * (envelopeIso ? 0.62 : 0.42), seed: spec.particle.id || 7, texture: false, stroke: envelopeIso });
          labelShell('Periplasma', '#d29922', { x: 0, y: radius * (1.05 + gap * 2), z: 0.04 });
        }
        if (pgA > 0.02 && split) {
          drawOrganicRod(ctx, cam, worldSpine, radius * (1.0 + gap), '#8a6230', { alpha: pgA * (envelopeIso ? 0.7 : 0.55), seed: spec.particle.id || 6, texture: false, stroke: true });
          labelShell('PG', '#f0883e', { x: -len * 0.18, y: radius * (1.0 + gap), z: 0.02 });
        }
        if (imA > 0.02 && split) {
          drawOrganicRod(ctx, cam, worldSpine, radius * 0.86, '#1f6feb', { alpha: imA * (envelopeIso ? 0.88 : 0.7), seed: spec.particle.id || 5, texture: false, stroke: true });
          labelShell('IM', '#79c0ff', { x: -len * 0.34, y: radius * 0.86, z: 0 });
        }
        if (!envelopeIso && (cytoA > 0.02 || cellA > 0.02)) {
          const cytoColor = glow
            ? mixHex(glow.color, broken ? 0.28 : 0.08, '#143018')
            : broken
              ? mixHex(morph.cytoplasm || morph.fill || '#efe3b0', 0.78, '#4b535c')
              : (morph.cytoplasm || morph.fill);
          drawOrganicRod(ctx, cam, worldSpine, radius, cytoColor, {
            alpha: Math.max(cytoA, cellA * 0.92),
            seed: spec.particle.id || 3,
            stroke: false,
            fluorescent: !!glow,
            texture: !glow && !broken,
          });
        }
        if (lod !== 'far' && nucA > 0.02) {
          ctx.save();
          ctx.globalAlpha = nucA * (interiorIso ? 0.72 : 0.38);
          const ng = radialGradient(
            ctx,
            (nA.x + nB.x) / 2,
            (nA.y + nB.y) / 2,
            Math.max(0.4, rPx * 0.04),
            (nA.x + nB.x) / 2,
            (nA.y + nB.y) / 2,
            Math.max(2, rPx * (interiorIso ? 0.78 : 0.52)),
          );
          ng.addColorStop(0, mixHex(morph.nucleoid, 0.15, '#5a3414'));
          ng.addColorStop(0.55, mixHex(morph.nucleoid, 0.35, morph.cytoplasm || '#f3de9a'));
          ng.addColorStop(1, 'rgba(122,78,24,0)');
          ctx.fillStyle = ng;
          ctx.beginPath();
          ctx.ellipse((nA.x + nB.x) / 2, (nA.y + nB.y) / 2, rPx * (interiorIso ? 0.82 : 0.55), rPx * (interiorIso ? 0.42 : 0.28), Math.atan2(nB.y - nA.y, nB.x - nA.x), 0, Math.PI * 2);
          ctx.fill();
          if (interiorIso) {
            ctx.globalAlpha = 0.95;
            ctx.font = `700 ${Math.max(12, rPx * 0.14)}px "Segoe UI", system-ui, sans-serif`;
            ctx.fillStyle = '#7a4e18';
            ctx.fillText('Nucleoide', (nA.x + nB.x) / 2 - rPx * 0.2, (nA.y + nB.y) / 2 - rPx * 0.52);
          }
          ctx.restore();
        }
        if (spec.hero && ribA > 0.02 && edits.showRibosomes !== false) {
          ctx.save();
          ctx.globalAlpha = ribA * (interiorIso ? 0.9 : 0.55);
          ctx.fillStyle = mixHex(morph.nucleoid || '#7a4e18', 0.4, '#d29922');
          const ribN = interiorIso ? 28 : 14;
          for (let i = 0; i < ribN; i += 1) {
            const t = 0.12 + (i / ribN) * 0.76;
            const side = i % 2 ? 0.38 : -0.38;
            const local = { x: (t - 0.5) * len * 0.78, y: side * (radius * (interiorIso ? 0.72 : 0.55)), z: (i % 3) * 0.1 };
            const origin = buildCellWorld(local, pose);
            const proj = project(origin, cam);
            if (proj) {
              ctx.beginPath();
              ctx.arc(proj.x, proj.y, Math.max(1.4, rPx * (interiorIso ? 0.075 : 0.045)), 0, Math.PI * 2);
              ctx.fill();
              registerPoint('ribosome', i, proj, Math.max(5, rPx * 0.075));
            }
          }
          if (interiorIso) {
            ctx.globalAlpha = 0.95;
            ctx.font = `700 ${Math.max(12, rPx * 0.13)}px "Segoe UI", system-ui, sans-serif`;
            ctx.fillStyle = '#d29922';
            ctx.fillText('Ribosomas', nA.x - rPx * 0.15, nA.y + rPx * 0.62);
          }
          ctx.restore();
        }
        if (spec.hero && plaA > 0.02 && edits.showPlasmid !== false) {
          const px = nA.x + (nB.x - nA.x) * 0.72;
          const py = nA.y + (nB.y - nA.y) * 0.72 - rPx * (interiorIso ? 0.32 : 0.18);
          registerPoint('plasmid', 'ring', { x: px, y: py }, rPx * (interiorIso ? 0.28 : 0.16));
          ctx.save();
          ctx.globalAlpha = plaA * 0.92;
          ctx.strokeStyle = '#58a6ff';
          ctx.lineWidth = Math.max(1.2, rPx * (interiorIso ? 0.055 : 0.03));
          ctx.beginPath();
          ctx.ellipse(px, py, rPx * (interiorIso ? 0.28 : 0.16), rPx * (interiorIso ? 0.18 : 0.1), 0.4, 0, Math.PI * 2);
          ctx.stroke();
          if (interiorIso) {
            ctx.fillStyle = '#58a6ff';
            ctx.font = `700 ${Math.max(12, rPx * 0.13)}px "Segoe UI", system-ui, sans-serif`;
            ctx.fillText('Plásmido', px + rPx * 0.22, py);
          }
          ctx.restore();
        }
        const porinN = Number(edits.porins) || 0;
        if (spec.hero && porinN > 0 && opacityFor(view, 'porin', 1) > 0.02) {
          ctx.save();
          ctx.globalAlpha = 0.7;
          ctx.fillStyle = '#1f6feb';
          for (let i = 0; i < porinN; i += 1) {
            const t = 0.12 + (i / Math.max(1, porinN)) * 0.76;
            const local = { x: (t - 0.5) * len * 0.9, y: (i % 2 ? 1 : -1) * radius * 0.92, z: 0.15 };
            const origin = buildCellWorld(local, pose);
            const proj = project(origin, cam);
            if (proj) {
              ctx.beginPath();
              ctx.arc(proj.x, proj.y, Math.max(1.6, rPx * 0.04), 0, Math.PI * 2);
              ctx.fill();
              registerPoint('porin', i, proj, Math.max(5, rPx * 0.05));
            }
          }
          ctx.restore();
        }
        const partKind = view.selectedPart?.kind;
        if (spec.selected && (!partKind || partKind === 'cell' || partKind === 'cytoplasm' || partKind === 'membrane' || partKind === 'om' || partKind === 'im')) {
          drawOrganicRod(ctx, cam, worldSpine, radius * 1.18, '#9ecbff', { alpha: 0.16, seed: 1, texture: false, stroke: false });
        }
      },
    });

    const actors = (model.actors || []).filter((item) => Number(item.hostId) === Number(spec.particle.id) && !isCassetteKind(item.kind));
    const actorCap = lod === 'hero' ? (model.canvasIngest?.mapped ? 80 : 36) : lod === 'near' ? 8 : 2;
    actors.slice(0, actorCap).forEach((actor, index) => {
      const cassette = actor.slot === 'cassette';
      const locus = Number.isFinite(Number(actor.locus))
        ? Number(actor.locus)
        : (actors.length <= 1 ? 0.5 : index / Math.max(1, actors.length - 1));
      if (cassette && lod === 'hero') {
        const t = 0.24 + locus * 0.52;
        const local = {
          x: (t - 0.5) * len * 0.78,
          y: actor.kind === 'reporter' ? 0.18 : (index % 2 ? 0.08 : -0.05),
          z: 0.1,
        };
        const origin = buildCellWorld(local, pose);
        parts.push(drawProtein(ctx, cam, actor, origin, { nx: 0, ny: 0.35, nz: 1 }, view, {
          id: hostId,
          partId: `${actor.kind}:${actor.id}`,
          cassette: true,
        }));
        return;
      }
      if (actor.slot === 'cytoplasm' || actor.kind === 'reporter' || (actor.kind === 'cargo' && actor.slot !== 'surface')) {
        const local = {
          x: (locus - 0.5) * len * 0.42,
          y: ((index % 3) - 1) * radius * 0.18,
          z: ((index % 2) ? 0.08 : -0.06),
        };
        const origin = buildCellWorld(local, pose);
        parts.push(drawProtein(ctx, cam, actor, origin, { nx: 0, ny: 0, nz: 0.2 }, view, {
          id: hostId,
          partId: `${actor.kind}:${actor.id}`,
          cassette: false,
        }));
        return;
      }
      const s = surfaceSample(
        len,
        radius,
        (0.14 + locus * 0.72) % 0.9,
        (0.22 + index * 0.17) % 1,
      );
      const origin = buildCellWorld(s, pose);
      const normal = rotateYawPitch({ x: s.nx, y: s.ny, z: s.nz }, pose.roll, 6);
      parts.push(drawProtein(ctx, cam, actor, origin, { nx: normal.x, ny: normal.y, nz: normal.z }, view, {
        id: hostId,
        partId: `${actor.kind}:${actor.id}`,
      }));
    });

    return {
      id: hostId,
      z: bodyZ,
      A,
      B,
      rPx,
      parts: parts.filter(Boolean),
    };
  }

  function cellsToRender(model, view) {
    const particles = model.particles || [];
    const chassisId = view.chassisId || model.chassisId || 'ecolik12';
    const isolate = view.isolate || 'all';
    const visible = particles.filter((item) => isolate === 'all' || !isolate || item.strain === isolate);
    if (!visible.length) return [];
    const selected = visible.find((item) => Number(item.id) === Number(model.selectedId));
    const host = selected || visible[0];
    const hero = {
      hero: true,
      lod: 'hero',
      particle: { ...host, x: 0, y: 0, z: 0 },
      morph: morphologyFor(chassisId, host.strain),
      selected: Number(model.selectedId) === Number(host.id),
    };
    if (layerHidden(view, 'consortium')) return [hero];
    if (model.canvasIngest?.mapped && (view.scaleId === 'cell' || model.scaleId === 'cell')) return [hero];
    const others = visible.filter((item) => Number(item.id) !== Number(host.id));
    const satellites = others.map((particle, index) => ({
      hero: false,
      lod: index < 16 ? 'near' : index < 88 ? 'far' : 'dot',
      particle,
      morph: morphologyFor(chassisId, particle.strain),
      selected: Number(model.selectedId) === Number(particle.id),
    }));
    return [hero, ...satellites];
  }

  function drawWorldActors(ctx, cam, model, view) {
    const sprites = [];
    const explode = cam.explode || 0;
    const worldOf = (x, y, z) => project({
      x: (x || 0) / 9 * (1 + explode * 0.8),
      y: (y || 0) / 9 * (1 + explode * 0.8),
      z: (z || 0) / 9 * (1 + explode * 0.8),
    }, cam);
    (model.actors || []).forEach((actor) => {
      if (actor.hostId != null && actor.kind !== 'spy' && actor.kind !== 'phage' && actor.kind !== 'sheet' && actor.kind !== 'skin' && actor.kind !== 'ghost' && actor.kind !== 'lock') return;
      const layer = actor.kind === 'phage' ? 'phage'
        : actor.kind === 'spy' || actor.kind === 'sheet' ? 'adhesion'
          : actor.kind === 'skin' ? 'skin'
            : actor.kind === 'ghost' || actor.kind === 'lock' ? 'locked'
              : 'redress';
      const alpha = opacityFor(view, layer, 0.85);
      if (alpha <= 0.02) return;
      if (actor.kind === 'spy') {
        const a = worldOf(actor.x, actor.y, actor.z);
        const b = worldOf(actor.ox, actor.oy, actor.oz);
        const partId = `spy:${actor.id}`;
        sprites.push({
          z: (a.z + b.z) / 2,
          hit: makeHit('spy', { id: actor.hostId, actorId: actor.id, partId, pts: [a, b], r: 5, priority: 0.36, title: actor.label }),
          draw() {
            ctx.save();
            ctx.globalAlpha = alpha * (isActivePart(view, partId) ? 1 : 0.55);
            ctx.strokeStyle = isActivePart(view, partId) ? '#6cb6ff' : actor.color;
            ctx.lineWidth = isActivePart(view, partId) ? 3 : 1.4;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
            ctx.restore();
          },
        });
        return;
      }
      const p = worldOf(actor.x, actor.y, actor.z);
      const r = Math.max(3, (actor.size ? actor.size * 0.12 : 5) * cam.scale * 0.04 * p.s);
      const partId = `${actor.kind}:${actor.id}`;
      sprites.push({
        z: p.z,
        hit: makeHit(actor.kind, { actorId: actor.id, partId, x: p.x, y: p.y, r: r * 1.6, priority: 0.48, title: actor.label }),
        draw() {
          ctx.save();
          ctx.globalAlpha = alpha * (isActivePart(view, partId) ? 1 : 0.8);
          ctx.fillStyle = actor.color || '#79c0ff';
          ctx.beginPath();
          if (actor.kind === 'phage') {
            ctx.moveTo(p.x, p.y - r);
            ctx.lineTo(p.x + r * 0.7, p.y);
            ctx.lineTo(p.x, p.y + r);
            ctx.lineTo(p.x - r * 0.7, p.y);
            ctx.closePath();
          } else {
            ctx.ellipse(p.x, p.y, r * (actor.kind === 'sheet' || actor.kind === 'skin' ? 3.2 : 1), r * (actor.kind === 'sheet' || actor.kind === 'skin' ? 1.1 : 1), 0, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.restore();
        },
      });
    });
    if (view.showContacts !== false && opacityFor(view, 'contacts', 1) > 0.02) {
      (model.contacts || []).slice(0, 80).forEach((contact) => {
        const from = (model.particles || []).find((item) => Number(item.id) === Number(contact.from));
        const to = (model.particles || []).find((item) => Number(item.id) === Number(contact.to));
        if (!from || !to) return;
        const a = worldOf(from.x, from.y, from.z);
        const b = worldOf(to.x, to.y, to.z);
        const partId = `contact:${contact.id}`;
        sprites.push({
          z: (a.z + b.z) / 2,
          hit: makeHit('contact', { id: from.id, partId, pts: [a, b], r: 4, priority: 0.22 }),
          draw() {
            ctx.save();
            ctx.globalAlpha = opacityFor(view, 'contacts', 0.28);
            ctx.strokeStyle = isActivePart(view, partId) ? '#6cb6ff' : 'rgba(90,70,40,0.45)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
            ctx.restore();
          },
        });
      });
    }
    return sprites;
  }

  function collectHits(sprites) {
    const hits = [];
    sprites.forEach((sprite) => {
      if (sprite.hit) hits.push(sprite.hit);
      (sprite.hits || []).forEach((hit) => hits.push(hit));
    });
    return hits;
  }

  function drawHoverLabel(ctx, cam, view) {
    const part = view.hoverPart || view.selectedPart;
    if (!part || !part.title) return;
    const lx = 18 * cam.dpr;
    const ly = cam.height - 36 * cam.dpr;
    ctx.save();
    ctx.font = `${12 * cam.dpr}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,250,244,0.88)';
    ctx.fillText(part.title, lx, ly);
    ctx.fillStyle = '#3d3226';
    ctx.fillText(part.title, lx, ly - 1 * cam.dpr);
    ctx.restore();
  }

  function drawLabels(ctx, cam, cells, view, model) {
    if (view.showLabels === false) return;
    const items = [];
    const chassisName = model.chassisName || view.chassisName || 'Bacteria';
    if (cells[0]) {
      const hostLabel = model.phenotype?.glow?.label
        || model.phenotype?.title
        || chassisName;
      items.push({ x: cells[0].A.x, y: cells[0].A.y - cells[0].rPx - 12, label: hostLabel, color: model.phenotype?.glow?.color || '#1f2328' });
    }
    if (opacityFor(view, 'flagella', 1) > 0.4) items.push({ x: cam.cx + cam.scale * 2.2, y: cam.cy - cam.scale * 1.8, label: 'Flagelo', color: '#6a4a1c' });
    if (opacityFor(view, 'display', 1) > 0.4 && (model.actors || []).some((a) => a.kind === 'vhh' || a.kind === 'intimin')) {
      items.push({ x: cam.cx - cam.scale * 2.4, y: cam.cy - cam.scale * 1.2, label: 'Display de superficie', color: '#a52a2a' });
    }
    if (model.phenotype?.glow) {
      items.push({
        x: cam.cx,
        y: cam.cy + cam.scale * 1.85,
        label: model.phenotype.glow.label,
        color: '#1f2328',
      });
    }
    items.slice(0, 4).forEach((item, index) => {
      const left = index % 2 === 0;
      const lx = left ? 18 * cam.dpr : cam.width - 168 * cam.dpr;
      const ly = (26 + index * 20) * cam.dpr;
      ctx.save();
      ctx.strokeStyle = 'rgba(70, 58, 42, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(item.x, item.y);
      ctx.quadraticCurveTo((item.x + lx) / 2, item.y - 10 * cam.dpr, lx + (left ? 8 * cam.dpr : 0), ly);
      ctx.stroke();
      ctx.font = `${11 * cam.dpr}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(255,250,244,0.72)';
      ctx.fillText(item.label, lx + 1 * cam.dpr, ly + 1 * cam.dpr);
      ctx.fillStyle = item.color;
      ctx.fillText(item.label, lx, ly);
      ctx.restore();
    });
  }

  function drawAtlas(canvas, model = {}, view = {}) {
    if (!canvas || typeof canvas.getContext !== 'function') return { cells: 0 };
    const ctx = canvas.getContext('2d');
    if (!ctx) return { cells: 0 };
    const cam = cameraOf(canvas, view);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawStudio(ctx, cam);
    drawFloor(ctx, cam, view);
    const cells = cellsToRender(model, view).map((spec) => drawBacterium(ctx, cam, spec, view, model));
    if (!cells.length) {
      ctx.save();
      ctx.fillStyle = '#3d3226';
      ctx.font = `${18 * cam.dpr}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('Atlas vacío', cam.cx, cam.cy - 18 * cam.dpr);
      ctx.font = `${12 * cam.dpr}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = '#57606a';
      ctx.fillText('Diseña un circuito en el canvas y pulsa 3D', cam.cx, cam.cy + 8 * cam.dpr);
      ctx.fillText('o abre un ejemplo rápido en la barra de herramientas', cam.cx, cam.cy + 26 * cam.dpr);
      ctx.restore();
      ctx.save();
      ctx.fillStyle = '#57606a';
      ctx.font = `${11 * cam.dpr}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillText('Vacío · sin constructo', 16 * cam.dpr, cam.height - 14 * cam.dpr);
      ctx.restore();
      canvas._atlasHits = [];
      return { cells: 0, width: cam.width, height: cam.height, hits: 0, scale: cam.scale, heroSpan: 0, empty: true };
    }
    const sprites = [];
    cells.forEach((cell) => {
      (cell.parts || []).forEach((part) => sprites.push(part));
    });
    drawWorldActors(ctx, cam, model, view).forEach((part) => sprites.push(part));
    sprites.sort((a, b) => a.z - b.z);
    sprites.forEach((part) => part.draw && part.draw());
    drawLabels(ctx, cam, cells, view, model);
    drawHoverLabel(ctx, cam, view);
    drawPhenotypeBanner(ctx, cam, model);
    drawIsolationBanner(ctx, cam, view, model);
    ctx.save();
    ctx.fillStyle = '#57606a';
    ctx.font = `${11 * cam.dpr}px "Segoe UI", system-ui, sans-serif`;
    const nCells = (model.particles || []).length;
    const nActors = (model.actors || []).length;
    const caption = model.empty || !(model.particles || []).length
      ? 'Vacío · diseña un circuito y pulsa 3D'
      : model.phenotype?.title || model.canvasIngest?.title
        ? `${model.phenotype?.title || model.canvasIngest.title}`
        : `${model.chassisName || view.chassisName || 'Atlas bacteriano'} · ${nCells} células · ${nActors} módulos`;
    ctx.fillText(caption, 16 * cam.dpr, cam.height - 14 * cam.dpr);
    ctx.restore();
    canvas._atlasHits = collectHits(sprites).filter(hit => opacityFor(view, hit.layer, 1) > 0.02);
    drawInspectionPoints(ctx, cam, canvas._atlasHits, view);
    const hero = cells[0];
    const heroSpan = hero ? Math.hypot((hero.B?.x || 0) - (hero.A?.x || 0), (hero.B?.y || 0) - (hero.A?.y || 0)) : 0;
    return { cells: cells.length, width: cam.width, height: cam.height, hits: canvas._atlasHits.length, scale: cam.scale, heroSpan };
  }

  function drawInspectionPoints(ctx, cam, hits, view) {
    const selected = hits.find(hit => hit.partId === view.selectedPart?.partId);
    const seen = new Set();
    const items = (selected ? [selected, ...hits] : hits).filter(hit => {
      if (seen.has(hit.kind)) return false;
      seen.add(hit.kind);
      return true;
    });
    ctx.save();
    items.forEach(hit => {
      const point = hit.pts?.[Math.floor(hit.pts.length / 2)] || (hit.A && hit.B ? { x: (hit.A.x + hit.B.x) / 2, y: (hit.A.y + hit.B.y) / 2 } : hit);
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
      if (view.showLabels === false && hit !== selected) return;
      ctx.strokeStyle = hit === selected ? '#0969da' : '#347777';
      ctx.lineWidth = hit === selected ? 3 * cam.dpr : cam.dpr;
      ctx.beginPath();
      ctx.arc(point.x, point.y, (hit === selected ? 10 : 3) * cam.dpr, 0, Math.PI * 2);
      ctx.stroke();
      if (hit === selected) {
        ctx.fillStyle = '#0969da';
        ctx.font = `600 ${12 * cam.dpr}px sans-serif`;
        ctx.fillText(hit.title || hit.kind, 16 * cam.dpr, cam.height - 54 * cam.dpr, cam.width - 32 * cam.dpr);
      }
    });
    ctx.restore();
  }

  function drawIsolationBanner(ctx, cam, view, model) {
    const mode = isolateGroup(view);
    if (!mode) return;
    const copy = {
      envelope: { title: 'ENVOLTURA aislada', detail: 'IM · periplasma · peptidoglicano · OM · LPS  —  el interior y los apéndices están apagados' },
      interior: { title: 'INTERIOR aislado', detail: 'Citoplasma · ribosomas · nucleoide · plásmido  —  la envoltura y los flagelos están apagados' },
      appendages: { title: 'APÉNDICES aislados', detail: 'Flagelos y pili gruesos  —  el cuerpo queda en fantasma' },
      surface: { title: 'SUPERFICIE aislada', detail: 'Display · adhesión · re-dressing  —  el interior queda en fantasma' },
      community: { title: 'COMUNIDAD aislada', detail: 'Células, contactos y fagos del agregado' },
    }[mode];
    if (!copy) return;
    const x = 16 * cam.dpr;
    const y = 52 * cam.dpr;
    ctx.save();
    ctx.fillStyle = 'rgba(13, 17, 23, 0.78)';
    ctx.fillRect(x, y, Math.min(cam.width - 32 * cam.dpr, 520 * cam.dpr), 46 * cam.dpr);
    ctx.fillStyle = '#58a6ff';
    ctx.font = `700 ${14 * cam.dpr}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(copy.title, x + 12 * cam.dpr, y + 18 * cam.dpr);
    ctx.fillStyle = '#e6edf3';
    ctx.font = `${11 * cam.dpr}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(copy.detail, x + 12 * cam.dpr, y + 36 * cam.dpr);
    ctx.restore();
    void model;
  }

  function drawPhenotypeBanner(ctx, cam, model) {
    const phenotype = model.phenotype || model.canvasIngest?.phenotype;
    if (!phenotype || model.empty) return;
    const advice = model.canvasIngest?.advice || [];
    const error = advice.find((item) => item.severity === 'error');
    const warn = advice.find((item) => item.severity === 'warning');
    const title = phenotype.title || model.canvasIngest?.title || '';
    const issue = error || warn;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.font = `600 ${15 * cam.dpr}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = phenotype.glow?.color || '#1f2328';
    ctx.fillText(title, 16 * cam.dpr, 22 * cam.dpr);
    if (issue) {
      ctx.font = `${12 * cam.dpr}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = error ? '#b62324' : '#9a6700';
      ctx.fillText(`${issue.title}: ${issue.detail}`, 16 * cam.dpr, 40 * cam.dpr);
    }
    ctx.restore();
  }

  function distToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
    const x = ax + dx * t;
    const y = ay + dy * t;
    return Math.hypot(px - x, py - y);
  }

  function hitDistance(x, y, hit) {
    if (hit.pts && hit.pts.length >= 2) return distToPolyline(x, y, hit.pts);
    if (hit.A && hit.B) return distToSegment(x, y, hit.A.x, hit.A.y, hit.B.x, hit.B.y);
    if (hit.x != null && hit.y != null) return Math.hypot(x - hit.x, y - hit.y);
    return Infinity;
  }

  function pickAtlas(canvas, cssX, cssY, model, view) {
    if (!canvas || !canvas._atlasHits || !canvas._atlasHits.length) {
      drawAtlas(canvas, model, view);
    }
    const list = (canvas && canvas._atlasHits) || [];
    const dpr = Math.min(2, global.devicePixelRatio || 1);
    const x = cssX * dpr;
    const y = cssY * dpr;
    let best = null;
    list.forEach((hit) => {
      const d = hitDistance(x, y, hit);
      const limit = hit.r || hit.rPx || 8;
      if (d > limit) return;
      const score = d / Math.max(3, limit) - (hit.priority || 0);
      if (!best || score < best.score) best = { ...hit, d, score, id: hit.id };
    });
    return best;
  }

  const api = {
    morphologyFor,
    helixPoints,
    rotateYawPitch,
    drawAtlas,
    pickAtlas,
    cellsToRender,
  };

  global.SynBioChassisStudioAtlas = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
