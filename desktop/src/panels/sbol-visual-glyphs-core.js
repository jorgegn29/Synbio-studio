/* SBOL Visual glyph geometry.
   One description of each sequence-feature glyph, shared by the desktop
   canvas, the SBOL Visual engine, and the browser demo.

   Shapes and baseline anchors follow SBOL Visual 2.3
   (https://sbolstandard.org/docs/SBOL-Visual-2.3.pdf) and the reference
   SVGs in SynBioDex/SBOL-visual, Glyphs/SequenceFeatures. Section 5.2
   requires every feature glyph's bounding box to meet the nucleic acid
   backbone. The dashed alignment line in each *-specification.svg is the
   backbone used below.

   Coordinates inside a glyph are y-up: y = 0 is the backbone, positive y
   is the forward-strand side (above the line in the usual diagram).
   x increases in the direction of transcription. Reverse orientation is
   a 180 degree turn about the anchor, which is the rotation SBOL Visual
   recommends for the opposite strand. Painters flip y when the destination
   is canvas or SVG (y down).

   The numbers are the reference SVG paths, scaled into a unit box and
   snapped so a foot or a tip that the stroke already carried onto the
   dashed line sits exactly on y = 0. They are not a second drawing. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.SBOLVisualGlyphs = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 'sbol-visual-glyphs@1';
  const SPEC = 'SBOL Visual 2.3';
  const NORM_EPS = 0.03;
  const PIXEL_EPS = 0.05;

  function pt(x, y) {
    return { x: x, y: y };
  }

  function points(pairs) {
    const out = [];
    for (let i = 0; i < pairs.length; i++) out.push(pt(pairs[i][0], pairs[i][1]));
    return out;
  }

  function line(pairs, extra) {
    return Object.assign({ kind: 'polyline', points: points(pairs), stroke: true, fill: false }, extra || {});
  }

  function shape(pairs, extra) {
    return Object.assign({
      kind: 'polygon',
      points: points(pairs),
      stroke: true,
      fill: true,
      opacity: 0.9,
    }, extra || {});
  }

  function ring(cx, cy, r, extra) {
    return Object.assign({ kind: 'circle', cx: cx, cy: cy, r: r, stroke: true, fill: false }, extra || {});
  }

  /* Semicircle samples. Angle 0 is +x and PI/2 is +y, so the crown is
     on the positive side of the baseline. */
  function dome(rx, ry, steps) {
    const n = steps || 16;
    const out = [];
    for (let i = 0; i <= n; i++) {
      const angle = Math.PI - (i * Math.PI / n);
      out.push([rx * Math.cos(angle), ry * Math.sin(angle)]);
    }
    return out;
  }

  function wave(x0, x1, y, amplitude, bumps) {
    const out = [];
    const n = bumps * 8;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      out.push([x0 + (x1 - x0) * t, y + Math.sin(t * bumps * Math.PI * 2) * amplitude]);
    }
    return out;
  }

  /* Promoter, SO:0000167. Bent arrow. The stem foot is the backbone
     contact in promoter-specification.svg (dashed line at the foot).
     The head is the open chevron from promoter.svg, not a triangle
     standing in for the whole glyph. */
  function promoterPrimitives() {
    return [
      line([[-0.4565, 0], [-0.4565, 0.7547], [0.4537, 0.7547]]),
      line([[0.1958, 0.9537], [0.4537, 0.7547], [0.1958, 0.56]]),
    ];
  }

  /* Terminator, SO:0000141. "A T sitting atop the backbone."
     terminator-specification.svg puts the dashed line at the stem foot.
     The stem does not continue past that line, and there is no disc. */
  function terminatorPrimitives() {
    return [
      line([[0, 0], [0, 0.9124]]),
      line([[-0.4545, 0.9124], [0.4517, 0.9124]]),
    ];
  }

  /* CDS, SO:0000316. Recommended pentagon ("a box with one side bent
     out"). cds-specification.svg draws the backbone through the arrow
     tip (y of the tip equals the dashed line). The body extends to
     both sides of that line. */
  function cdsPairs() {
    return [
      [-0.456, -0.4429],
      [0.1719, -0.4429],
      [0.4611, 0],
      [0.1719, 0.4429],
      [-0.456, 0.4429],
    ];
  }

  function cdsPrimitives() {
    return [shape(cdsPairs())];
  }

  /* Reporter is a CDS (SO:0000316) with an interior ring so a fluorescent
     protein stays distinguishable. The ring does not move the tip. */
  function reporterPrimitives() {
    return cdsPrimitives().concat([ring(-0.12, 0, 0.08)]);
  }

  /* Ribosome entry site, SO:0000139. Half-ovoid sitting on the backbone.
     The flat side is the dashed line in ribosome-entry-site-specification.svg
     and the dome is on the forward-strand side. */
  function rbsPrimitives() {
    return [shape(dome(0.45, 0.42, 16), { opacity: 0.9 })];
  }

  /* Operator, SO:0000057. Open cup. operator-specification.svg breaks the
     backbone where the cup crosses it: the vertical sides pass through
     the dashed line and the bottom of the cup is the dent. */
  function operatorPrimitives() {
    return [line([[-0.4273, 0.4311], [-0.4273, -0.4311], [0.4309, -0.4311], [0.4309, 0.4311]])];
  }

  /* Origin of replication, SO:0000296. Circle centered on the backbone
     (origin-of-replication-specification.svg). An outbound arrow is the
     origin-of-transfer glyph, not this one. */
  function originPrimitives() {
    return [ring(0, 0, 0.36)];
  }

  /* Specific recombination site, SO:0000299. Triangle centered on the
     backbone, tip in the direction of the site. */
  function recombinationPrimitives() {
    return [shape([[-0.32, 0.34], [0.36, 0], [-0.32, -0.34]], { opacity: 0.9 })];
  }

  /* Primer binding site, SO:0005850. A line on the backbone with a bent
     end, the partial complementary strand. */
  function primerPrimitives() {
    return [line([[-0.42, 0], [0.42, 0], [0.1, 0.28]])];
  }

  /* Signature, SO:0001978. Box sitting on the backbone, with an X and a
     line. The bottom edge is the contact. */
  function signaturePrimitives() {
    return [
      shape([[-0.42, 0], [0.42, 0], [0.42, 0.62], [-0.42, 0.62]], { fill: false, opacity: 1 }),
      line([[-0.22, 0.16], [0.22, 0.48]]),
      line([[-0.22, 0.48], [0.22, 0.16]]),
      line([[-0.18, 0.28], [0.24, 0.28]]),
    ];
  }

  /* Engineered region, SO:0000804. Plain rectangle. The reference glyph
     is centered on the usual backbone height, so the line crosses it. */
  function engineeredPrimitives() {
    return [shape([[-0.46, -0.36], [0.46, -0.36], [0.46, 0.36], [-0.46, 0.36]], { fill: false, opacity: 1 })];
  }

  /* Insulator, SO:0000627. A box inside a box. Deprecated in the spec in
     favor of the inert DNA spacer, but this is still the defined glyph.
     Both boxes are centered on the backbone. */
  function insulatorPrimitives() {
    return [
      shape([[-0.46, -0.4], [0.46, -0.4], [0.46, 0.4], [-0.46, 0.4]], { fill: false, opacity: 1 }),
      shape([[-0.24, -0.2], [0.24, -0.2], [0.24, 0.2], [-0.24, 0.2]], { fill: false, opacity: 1 }),
    ];
  }

  /* Aptamer, SO:0000031. Stem-loop cartoon. The stem foot is on the
     backbone and the loop is on the forward-strand side. */
  function aptamerPrimitives() {
    const crown = dome(0.16, 0.16, 12).map(function (p) {
      return [p[0], p[1] + 0.46];
    });
    return [
      line([[0, 0], [0, 0.46]]),
      line(crown),
    ];
  }

  /* Non-coding RNA gene, SO:0001263. Rectangle whose top is an RNA
     wiggle. The bottom edge sits on the backbone. */
  function ncrnaPrimitives() {
    return [
      shape([[-0.4, 0], [0.4, 0], [0.4, 0.36], [-0.4, 0.36]], { fill: false, opacity: 1 }),
      line(wave(-0.34, 0.34, 0.36, 0.08, 3)),
    ];
  }

  /* Assembly scar, SO:0001953. The "equals sign" where a 5' overhang and
     a 3' overhang meet. It covers the backbone. */
  function scarPrimitives() {
    return [
      line([[-0.28, 0.1], [0.28, 0.1]]),
      line([[-0.28, -0.1], [0.28, -0.1]]),
    ];
  }

  /* 5' overhang, SO:0001932, and its reflection, the 3' overhang. The two
     strands sit on either side of the backbone; the longer one is the
     overhang. */
  function overhangPrimitives(fivePrime) {
    const longY = fivePrime ? 0.14 : -0.14;
    const shortY = fivePrime ? -0.14 : 0.14;
    return [
      line([[-0.42, longY], [0.42, longY]]),
      line([[0.02, shortY], [0.42, shortY]]),
    ];
  }

  /* Spacer segment drawn on the backbone itself. SO:0000175 in the
     engine's existing term table. The stroke lies on the line. */
  function spacerPrimitives() {
    return [line([[-0.4, 0], [0.4, 0]], { dash: [3, 3] })];
  }

  /* Studio mark for a riboswitch. SBOL Visual 2.3 does not define a
     separate riboswitch outline; the left and right vertices lie on the
     backbone so the contact rule still holds. */
  function riboswitchPrimitives() {
    return [shape([[0, 0.38], [0.3, 0], [0, -0.38], [-0.3, 0]], { opacity: 0.85 })];
  }

  /* Sequence feature with no approved glyph. Bottom edge on the backbone,
     which satisfies the contact requirement without inventing a symbol. */
  function unspecifiedPrimitives() {
    return [shape([[-0.36, 0], [0.36, 0], [0.36, 0.4], [-0.36, 0.4]], { fill: false, dash: [4, 3], opacity: 1 })];
  }

  const SPECS = {
    promoter: { so: 'SO:0000167', role: 'promoter', slotY: 0.48, build: promoterPrimitives },
    terminator: { so: 'SO:0000141', role: 'terminator', slotY: 0.48, build: terminatorPrimitives },
    cds: { so: 'SO:0000316', role: 'cds', slotY: 0.82, build: cdsPrimitives },
    reporter: { so: 'SO:0000316', role: 'cds', slotY: 0.82, build: reporterPrimitives },
    rbs: { so: 'SO:0000139', role: 'rbs', slotY: 0.5, build: rbsPrimitives },
    operator: { so: 'SO:0000057', role: 'operator', slotY: 0.82, build: operatorPrimitives },
    origin: { so: 'SO:0000296', role: 'origin', slotY: 1, build: originPrimitives },
    recombination: { so: 'SO:0000299', role: 'recombination', slotY: 0.82, build: recombinationPrimitives },
    primer_binding: { so: 'SO:0005850', role: 'primer', slotY: 0.5, build: primerPrimitives },
    signature: { so: 'SO:0001978', role: 'ontop', slotY: 0.5, build: signaturePrimitives },
    engineered_region: { so: 'SO:0000804', role: 'straddle', slotY: 0.82, build: engineeredPrimitives },
    insulator: { so: 'SO:0000627', role: 'straddle', slotY: 0.82, build: insulatorPrimitives },
    aptamer: { so: 'SO:0000031', role: 'ontop', slotY: 0.5, build: aptamerPrimitives },
    ncrna: { so: 'SO:0001263', role: 'ontop', slotY: 0.5, build: ncrnaPrimitives },
    assembly_scar: { so: 'SO:0001953', role: 'scar', slotY: 0.82, build: scarPrimitives },
    overhang_5: { so: 'SO:0001932', role: 'overhang', slotY: 0.82, build: function () { return overhangPrimitives(true); } },
    overhang_3: { so: 'SO:0001933', role: 'overhang', slotY: 0.82, build: function () { return overhangPrimitives(false); } },
    spacer: { so: 'SO:0000175', role: 'online', slotY: 1, build: spacerPrimitives },
    riboswitch: { so: 'SO:0000035', role: 'riboswitch', slotY: 0.82, build: riboswitchPrimitives },
    unspecified: { so: 'SO:0000110', role: 'ontop', slotY: 0.5, build: unspecifiedPrimitives },
  };

  const ALIASES = {
    gene: 'cds',
    coding: 'cds',
    origin_of_replication: 'origin',
    enzyme: 'cds',
    selection_marker: 'cds',
    signal_peptide: 'cds',
    enhancer: 'promoter',
    linker: 'spacer',
    scar: 'assembly_scar',
    sgrna: 'ncrna',
    ribozyme: 'ncrna',
    unknown: 'unspecified',
  };

  function resolve(type) {
    const key = String(type || '').toLowerCase();
    if (SPECS[key]) return key;
    if (ALIASES[key]) return ALIASES[key];
    return 'unspecified';
  }

  function clonePrimitive(primitive) {
    const copy = Object.assign({}, primitive);
    if (primitive.points) {
      copy.points = primitive.points.map(function (p) { return pt(p.x, p.y); });
    }
    if (primitive.dash) copy.dash = primitive.dash.slice();
    return copy;
  }

  function rotate180(primitives) {
    return primitives.map(function (primitive) {
      const copy = clonePrimitive(primitive);
      if (copy.points) {
        copy.points = copy.points.map(function (p) { return pt(-p.x, -p.y); });
      }
      if (copy.kind === 'circle') {
        copy.cx = -copy.cx;
        copy.cy = -copy.cy;
      }
      return copy;
    });
  }

  function geometry(type, options) {
    const requested = String(type || '');
    const key = resolve(requested);
    const spec = SPECS[key];
    const orientation = options && options.orientation === 'reverse' ? 'reverse' : 'forward';
    let primitives = spec.build().map(clonePrimitive);
    if (orientation === 'reverse') primitives = rotate180(primitives);
    return {
      type: key,
      requested: requested,
      known: Boolean(SPECS[requested.toLowerCase()] || ALIASES[requested.toLowerCase()]),
      so: spec.so,
      role: spec.role,
      orientation: orientation,
      primitives: primitives,
    };
  }

  function slotFor(glyph, fit) {
    if (fit === 'native') return { x: 1, y: 1 };
    return { x: 0.92, y: glyph ? SPECS[glyph.type].slotY : 1 };
  }

  function mapPoint(p, frame) {
    const x = frame.cx + p.x * frame.sx;
    const y = frame.yDown ? frame.baseline - p.y * frame.sy : frame.baseline + p.y * frame.sy;
    return pt(x, y);
  }

  function frameOf(glyph, options) {
    const fit = options && options.fit === 'native' ? 'native' : 'slot';
    const slot = slotFor(glyph, fit);
    const width = Number(options && options.width) || 1;
    const height = Number(options && options.height) || 1;
    return {
      cx: Number(options && options.cx) || 0,
      baseline: Number(options && options.baseline) || 0,
      yDown: !(options && options.yDown === false),
      sx: width * slot.x,
      sy: height * slot.y,
      width: width,
      height: height,
      fit: fit,
    };
  }

  function place(type, options) {
    const glyph = geometry(type, options);
    const frame = frameOf(glyph, options || {});
    const primitives = glyph.primitives.map(function (primitive) {
      const copy = clonePrimitive(primitive);
      if (copy.points) copy.points = copy.points.map(function (p) { return mapPoint(p, frame); });
      if (copy.kind === 'circle') {
        const center = mapPoint(pt(copy.cx, copy.cy), frame);
        copy.cx = center.x;
        copy.cy = center.y;
        copy.r = copy.r * frame.sy;
      }
      return copy;
    });
    return {
      type: glyph.type,
      requested: glyph.requested,
      known: glyph.known,
      so: glyph.so,
      role: glyph.role,
      orientation: glyph.orientation,
      baseline: frame.baseline,
      cx: frame.cx,
      yDown: frame.yDown,
      primitives: primitives,
    };
  }

  /* The box used by the circuit canvas stores its top-left corner.
     Parts are positioned so the bottom edge of that box is the backbone. */
  function baselineOfBox(top, height) {
    return Number(top) + Number(height);
  }

  function round(value) {
    return Math.round(value * 1000) / 1000;
  }

  function esc(value) {
    return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function pathOf(pointsOf, close) {
    let d = '';
    for (let i = 0; i < pointsOf.length; i++) {
      d += (i === 0 ? 'M' : 'L') + round(pointsOf[i].x) + ',' + round(pointsOf[i].y);
    }
    if (close) d += 'Z';
    return d;
  }

  function toSvg(type, options) {
    const opts = options || {};
    const placed = place(type, opts);
    const color = esc(opts.color || '#8b949e');
    const width = opts.lineWidth || 2.4;
    let body = '';
    for (let i = 0; i < placed.primitives.length; i++) {
      const primitive = placed.primitives[i];
      const dash = primitive.dash ? ' stroke-dasharray="' + primitive.dash.join(',') + '"' : '';
      if (primitive.kind === 'circle') {
        const fill = primitive.fill ? color : 'none';
        const stroke = primitive.stroke === false ? 'none' : color;
        body += '<circle cx="' + round(primitive.cx) + '" cy="' + round(primitive.cy) + '" r="' + round(primitive.r) + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + width + '"/>';
        continue;
      }
      const closed = primitive.kind === 'polygon';
      const fill = primitive.fill ? color : 'none';
      const opacity = primitive.fill && primitive.opacity != null ? ' fill-opacity="' + primitive.opacity + '"' : '';
      const stroke = primitive.stroke === false ? 'none' : color;
      body += '<path d="' + pathOf(primitive.points, closed) + '" fill="' + fill + '"' + opacity + ' stroke="' + stroke + '" stroke-width="' + width + '" stroke-linejoin="round" stroke-linecap="round"' + dash + '/>';
    }
    return '<g class="sbol-glyph ' + placed.type + '" data-so="' + placed.so + '" data-orientation="' + placed.orientation + '">' + body + '</g>';
  }

  function paintCanvas(ctx, type, options) {
    const opts = options || {};
    const placed = place(type, opts);
    const color = opts.color || '#8b949e';
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = opts.lineWidth || 2.4;
    for (let i = 0; i < placed.primitives.length; i++) {
      const primitive = placed.primitives[i];
      ctx.beginPath();
      if (primitive.kind === 'circle') {
        ctx.arc(primitive.cx, primitive.cy, primitive.r, 0, Math.PI * 2);
      } else {
        const pts = primitive.points;
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
        if (primitive.kind === 'polygon') ctx.closePath();
      }
      ctx.setLineDash(primitive.dash || []);
      if (primitive.fill) {
        ctx.fillStyle = color;
        ctx.globalAlpha = primitive.opacity == null ? 1 : primitive.opacity;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (primitive.stroke !== false) {
        ctx.strokeStyle = color;
        ctx.stroke();
      }
    }
    ctx.restore();
    return placed;
  }

  function segmentsOf(primitive) {
    if (!primitive.points || primitive.points.length < 2) return [];
    const segs = [];
    for (let i = 1; i < primitive.points.length; i++) {
      segs.push([primitive.points[i - 1], primitive.points[i]]);
    }
    if (primitive.kind === 'polygon') {
      segs.push([primitive.points[primitive.points.length - 1], primitive.points[0]]);
    }
    return segs;
  }

  function allPoints(glyph) {
    const out = [];
    for (let i = 0; i < glyph.primitives.length; i++) {
      const primitive = glyph.primitives[i];
      if (primitive.points) {
        for (let k = 0; k < primitive.points.length; k++) out.push(primitive.points[k]);
      }
      if (primitive.kind === 'circle') {
        out.push(pt(primitive.cx - primitive.r, primitive.cy));
        out.push(pt(primitive.cx + primitive.r, primitive.cy));
        out.push(pt(primitive.cx, primitive.cy - primitive.r));
        out.push(pt(primitive.cx, primitive.cy + primitive.r));
        out.push(pt(primitive.cx, primitive.cy));
      }
    }
    return out;
  }

  function strandPoint(p, orientation) {
    if (orientation === 'reverse') return pt(-p.x, -p.y);
    return p;
  }

  function near(value, target, eps) {
    return Math.abs(value - target) <= eps;
  }

  function vertical(a, b, eps) {
    return Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) > eps;
  }

  function horizontal(a, b, eps) {
    return Math.abs(a.y - b.y) <= eps && Math.abs(a.x - b.x) > eps;
  }

  function crossesBaseline(a, b, eps) {
    return (a.y > eps && b.y < -eps) || (a.y < -eps && b.y > eps);
  }

  function violation(code, detail) {
    return { code: code, detail: detail };
  }

  function auditPromoter(glyph, eps) {
    const problems = [];
    const segs = [];
    glyph.primitives.forEach(function (primitive) {
      segmentsOf(primitive).forEach(function (seg) { segs.push(seg); });
    });
    const strandSegs = segs.map(function (seg) {
      return [strandPoint(seg[0], glyph.orientation), strandPoint(seg[1], glyph.orientation)];
    });
    const stem = strandSegs.find(function (seg) {
      return vertical(seg[0], seg[1], eps) && Math.min(seg[0].y, seg[1].y) <= eps && Math.max(seg[0].y, seg[1].y) > 0.4;
    });
    const arm = strandSegs.find(function (seg) {
      return horizontal(seg[0], seg[1], eps) && Math.max(seg[0].y, seg[1].y) > 0.4 && (seg[1].x - seg[0].x) > 0.4;
    });
    const tips = strandSegs.filter(function (seg) {
      return Math.max(seg[0].x, seg[1].x) > 0.3;
    });
    let head = false;
    if (arm) {
      const tipX = Math.max.apply(null, tips.map(function (seg) { return Math.max(seg[0].x, seg[1].x); }));
      const atTip = tips.filter(function (seg) {
        return near(seg[0].x, tipX, eps) || near(seg[1].x, tipX, eps);
      });
      head = atTip.length >= 2 && atTip.every(function (seg) {
        const tip = near(seg[0].x, tipX, eps) ? seg[0] : seg[1];
        return near(tip.y, arm[0].y, 0.05);
      });
    }
    const loneTriangle = glyph.primitives.length === 1
      && glyph.primitives[0].kind === 'polygon'
      && glyph.primitives[0].points.length === 3;
    if (!stem || !arm || !head || loneTriangle) {
      problems.push(violation('E-GLYPH-PROMOTER', 'Promoter must be a bent arrow: vertical stem, horizontal arm, and a chevron head. A sideways triangle is not the glyph.'));
    }
    const crossed = allPoints(glyph).some(function (p) {
      return strandPoint(p, glyph.orientation).y < -eps;
    });
    if (crossed) {
      problems.push(violation('E-GLYPH-PROMOTER-CROSS', 'The promoter stem meets the backbone and does not cross it.'));
    }
    if (stem) {
      const foot = stem[0].y <= stem[1].y ? stem[0] : stem[1];
      if (!near(foot.y, 0, eps)) {
        problems.push(violation('E-GLYPH-PROMOTER', 'The promoter stem foot is not on the backbone.'));
      }
    }
    return problems;
  }

  function auditTerminator(glyph, eps) {
    const problems = [];
    const segs = [];
    glyph.primitives.forEach(function (primitive) {
      segmentsOf(primitive).forEach(function (seg) { segs.push(seg); });
    });
    const strandSegs = segs.map(function (seg) {
      return [strandPoint(seg[0], glyph.orientation), strandPoint(seg[1], glyph.orientation)];
    });
    const stem = strandSegs.find(function (seg) {
      return vertical(seg[0], seg[1], eps);
    });
    const bar = strandSegs.find(function (seg) {
      return horizontal(seg[0], seg[1], eps) && Math.abs(seg[0].x - seg[1].x) > 0.4;
    });
    const pointsOnStrand = allPoints(glyph).map(function (p) { return strandPoint(p, glyph.orientation); });
    if (pointsOnStrand.some(function (p) { return p.y < -eps; })) {
      problems.push(violation('E-GLYPH-TERMINATOR-CROSS', 'The terminator is a T sitting on the backbone. The stem must not cross the line.'));
    }
    if (!stem || !bar) {
      problems.push(violation('E-GLYPH-TERMINATOR', 'Terminator must be a T: one stem and one bar parallel to the backbone.'));
      return problems;
    }
    const foot = stem[0].y <= stem[1].y ? stem[0] : stem[1];
    const head = stem[0].y > stem[1].y ? stem[0] : stem[1];
    if (!near(foot.y, 0, eps)) {
      problems.push(violation('E-GLYPH-TERMINATOR', 'The terminator stem does not meet the backbone.'));
    }
    if (head.y <= eps) {
      problems.push(violation('E-GLYPH-TERMINATOR', 'The terminator bar is not above the backbone.'));
    }
    if (!near(bar[0].y, head.y, eps)) {
      problems.push(violation('E-GLYPH-TERMINATOR', 'The terminator bar does not meet the top of the stem.'));
    }
    const barMin = Math.min(bar[0].x, bar[1].x);
    const barMax = Math.max(bar[0].x, bar[1].x);
    if (head.x < barMin - eps || head.x > barMax + eps) {
      problems.push(violation('E-GLYPH-TERMINATOR', 'The terminator stem does not meet the bar.'));
    }
    return problems;
  }

  function auditCds(glyph, eps) {
    const problems = [];
    const polygon = glyph.primitives.find(function (primitive) { return primitive.kind === 'polygon'; });
    if (!polygon || polygon.points.length !== 5) {
      problems.push(violation('E-GLYPH-CDS', 'CDS must be the recommended pentagon (a box with one bent side).'));
      return problems;
    }
    const strand = polygon.points.map(function (p) { return strandPoint(p, glyph.orientation); });
    let tip = strand[0];
    for (let i = 1; i < strand.length; i++) if (strand[i].x > tip.x) tip = strand[i];
    if (!near(tip.y, 0, eps)) {
      problems.push(violation('E-GLYPH-CDS-CONTACT', 'The CDS arrow tip does not touch the backbone.'));
    }
    const above = strand.some(function (p) { return p.y > 0.2; });
    const below = strand.some(function (p) { return p.y < -0.2; });
    if (!above || !below) {
      problems.push(violation('E-GLYPH-CDS', 'The recommended CDS alignment is centered on the backbone, with the tip on the line.'));
    }
    const xs = strand.map(function (p) { return p.x; });
    const minX = Math.min.apply(null, xs);
    const back = strand.filter(function (p) { return near(p.x, minX, eps); });
    if (back.length < 2) {
      problems.push(violation('E-GLYPH-CDS', 'The CDS needs the vertical 5-prime edge of the box.'));
    }
    return problems;
  }

  function auditRbs(glyph, eps) {
    const problems = [];
    const strand = allPoints(glyph).map(function (p) { return strandPoint(p, glyph.orientation); });
    if (strand.some(function (p) { return p.y < -eps; })) {
      problems.push(violation('E-GLYPH-RBS-CROSS', 'The ribosome entry site sits on the backbone. The dome must not cross the line.'));
    }
    const feet = strand.filter(function (p) { return near(p.y, 0, eps); });
    const crown = strand.reduce(function (best, p) { return p.y > best.y ? p : best; }, strand[0]);
    if (feet.length < 2 || !crown || crown.y < 0.2) {
      problems.push(violation('E-GLYPH-RBS', 'Ribosome entry site must be a half-ovoid whose flat side is the backbone.'));
    }
    return problems;
  }

  function auditOperator(glyph, eps) {
    const problems = [];
    const segs = [];
    glyph.primitives.forEach(function (primitive) {
      if (primitive.kind === 'polygon') {
        problems.push(violation('E-GLYPH-OPERATOR', 'The operator is an open cup, not a closed chevron or triangle.'));
      }
      segmentsOf(primitive).forEach(function (seg) { segs.push(seg); });
    });
    const strandSegs = segs.map(function (seg) {
      return [strandPoint(seg[0], glyph.orientation), strandPoint(seg[1], glyph.orientation)];
    });
    const crossings = strandSegs.filter(function (seg) { return crossesBaseline(seg[0], seg[1], eps); });
    const dent = strandSegs.find(function (seg) {
      return horizontal(seg[0], seg[1], eps) && seg[0].y < -eps && seg[1].y < -eps;
    });
    if (crossings.length < 2 || !dent) {
      problems.push(violation('E-GLYPH-OPERATOR', 'The operator cup must cross the backbone and dent to the far side.'));
    }
    return problems;
  }

  function auditOrigin(glyph, eps) {
    const problems = [];
    const circles = glyph.primitives.filter(function (primitive) { return primitive.kind === 'circle'; });
    const strokes = glyph.primitives.filter(function (primitive) { return primitive.kind !== 'circle'; });
    if (circles.length !== 1 || strokes.length) {
      problems.push(violation('E-GLYPH-ORIGIN', 'Origin of replication is a circle. An outbound arrow is origin of transfer.'));
      return problems;
    }
    const center = strandPoint(pt(circles[0].cx, circles[0].cy), glyph.orientation);
    if (!near(center.y, 0, eps) || circles[0].r <= 0) {
      problems.push(violation('E-GLYPH-ORIGIN', 'The origin circle must be centered on the backbone.'));
    }
    return problems;
  }

  function auditContact(glyph, eps) {
    const strand = allPoints(glyph).map(function (p) { return strandPoint(p, glyph.orientation); });
    if (!strand.length) return [violation('E-GLYPH-CONTACT', 'Glyph has no geometry.')];
    const minY = Math.min.apply(null, strand.map(function (p) { return p.y; }));
    const maxY = Math.max.apply(null, strand.map(function (p) { return p.y; }));
    if (minY > eps || maxY < -eps) {
      return [violation('E-GLYPH-CONTACT', 'The glyph bounding box does not meet the backbone.')];
    }
    return [];
  }

  function auditRole(glyph, eps) {
    if (glyph.role === 'promoter') return auditPromoter(glyph, eps);
    if (glyph.role === 'terminator') return auditTerminator(glyph, eps);
    if (glyph.role === 'cds') return auditCds(glyph, eps);
    if (glyph.role === 'rbs') return auditRbs(glyph, eps);
    if (glyph.role === 'operator') return auditOperator(glyph, eps);
    if (glyph.role === 'origin') return auditOrigin(glyph, eps);
    if (glyph.role === 'ontop') {
      const strand = allPoints(glyph).map(function (p) { return strandPoint(p, glyph.orientation); });
      if (strand.some(function (p) { return p.y < -eps; })) {
        return [violation('E-GLYPH-CROSS', 'This glyph sits on the backbone and must not cross it.')];
      }
    }
    if (glyph.role === 'online') {
      const strand = allPoints(glyph).map(function (p) { return strandPoint(p, glyph.orientation); });
      if (strand.some(function (p) { return Math.abs(p.y) > eps; })) {
        return [violation('E-GLYPH-ONLINE', 'This glyph is a segment of the backbone.')];
      }
    }
    if (glyph.role === 'overhang' || glyph.role === 'scar' || glyph.role === 'straddle' || glyph.role === 'riboswitch' || glyph.role === 'recombination') {
      return [];
    }
    return [];
  }

  function audit(glyph) {
    const eps = NORM_EPS;
    if (!glyph || !glyph.primitives) {
      return { ok: false, violations: [violation('E-GLYPH-UNKNOWN', 'No glyph geometry.')] };
    }
    const violations = auditContact(glyph, eps).concat(auditRole(glyph, eps));
    if (glyph.role === 'recombination') {
      const polygon = glyph.primitives.find(function (primitive) { return primitive.kind === 'polygon'; });
      const strand = polygon ? polygon.points.map(function (p) { return strandPoint(p, glyph.orientation); }) : [];
      const tip = strand.reduce(function (best, p) { return !best || p.x > best.x ? p : best; }, null);
      if (!polygon || polygon.points.length !== 3 || !tip || !near(tip.y, 0, eps)) {
        violations.push(violation('E-GLYPH-RECOMB', 'Recombination site is a triangle centered on the backbone, tip on the line.'));
      }
    }
    if (glyph.role === 'riboswitch') {
      const strand = allPoints(glyph).map(function (p) { return strandPoint(p, glyph.orientation); });
      const onLine = strand.filter(function (p) { return near(p.y, 0, eps); });
      if (onLine.length < 2) {
        violations.push(violation('E-GLYPH-CONTACT', 'Riboswitch mark must meet the backbone at its left and right vertices.'));
      }
    }
    if (glyph.role === 'primer') {
      const strand = allPoints(glyph).map(function (p) { return strandPoint(p, glyph.orientation); });
      const onLine = strand.filter(function (p) { return near(p.y, 0, eps); });
      const raised = strand.some(function (p) { return p.y > 0.15; });
      const crossed = strand.some(function (p) { return p.y < -eps; });
      if (onLine.length < 2 || !raised || crossed) {
        violations.push(violation('E-GLYPH-PRIMER', 'Primer binding site is a line on the backbone with a bent end on the forward-strand side.'));
      }
    }
    return { ok: violations.length === 0, type: glyph.type, role: glyph.role, orientation: glyph.orientation, violations: violations };
  }

  function visualUp(point, baseline, yDown) {
    return yDown ? baseline - point.y : point.y - baseline;
  }

  function auditPlaced(type, options) {
    const opts = Object.assign({ yDown: true, fit: 'slot', cx: 0, baseline: 0, width: 50, height: 36 }, options || {});
    const placed = place(type, opts);
    const orientation = placed.orientation;
    const problems = [];
    const samples = allPoints(placed);
    samples.forEach(function (point) {
      const up = visualUp(point, opts.baseline, opts.yDown);
      const strand = orientation === 'reverse' ? -up : up;
      if (placed.role === 'terminator' || placed.role === 'promoter' || placed.role === 'rbs' || placed.role === 'ontop') {
        if (strand < -PIXEL_EPS) {
          problems.push(violation('E-GLYPH-CROSS', placed.type + ' crosses the backbone.'));
        }
      }
    });
    if (placed.role === 'terminator' || placed.role === 'promoter') {
      const foot = samples.some(function (point) {
        return Math.abs(visualUp(point, opts.baseline, opts.yDown)) <= PIXEL_EPS;
      });
      if (!foot) problems.push(violation('E-GLYPH-CONTACT', placed.type + ' does not meet the backbone.'));
    }
    if (placed.role === 'cds') {
      const polygon = placed.primitives.find(function (primitive) { return primitive.kind === 'polygon'; });
      if (polygon) {
        let tip = polygon.points[0];
        for (let i = 1; i < polygon.points.length; i++) {
          const better = orientation === 'reverse' ? polygon.points[i].x < tip.x : polygon.points[i].x > tip.x;
          if (better) tip = polygon.points[i];
        }
        if (Math.abs(visualUp(tip, opts.baseline, opts.yDown)) > PIXEL_EPS) {
          problems.push(violation('E-GLYPH-CDS-CONTACT', 'Placed CDS tip is off the backbone.'));
        }
      }
    }
    const normalized = audit(geometry(type, opts));
    return {
      ok: problems.length === 0 && normalized.ok,
      violations: normalized.violations.concat(problems),
      placed: placed,
    };
  }

  function auditAll() {
    const names = Object.keys(SPECS);
    const results = [];
    for (let i = 0; i < names.length; i++) {
      const forward = audit(geometry(names[i], { orientation: 'forward' }));
      const reverse = audit(geometry(names[i], { orientation: 'reverse' }));
      const placed = auditPlaced(names[i], { orientation: 'forward', yDown: true, fit: 'slot', baseline: 120, cx: 40, width: 56, height: 40 });
      const placedReverse = auditPlaced(names[i], { orientation: 'reverse', yDown: true, fit: 'slot', baseline: 120, cx: 40, width: 56, height: 40 });
      results.push({
        type: names[i],
        ok: forward.ok && reverse.ok && placed.ok && placedReverse.ok,
        forward: forward,
        reverse: reverse,
        placed: placed,
        placedReverse: placedReverse,
      });
    }
    return { ok: results.every(function (result) { return result.ok; }), results: results };
  }

  const TYPES = Object.keys(SPECS);

  return {
    VERSION: VERSION,
    SPEC: SPEC,
    TYPES: TYPES,
    ALIASES: ALIASES,
    resolve: resolve,
    geometry: geometry,
    place: place,
    baselineOfBox: baselineOfBox,
    toSvg: toSvg,
    paintCanvas: paintCanvas,
    audit: audit,
    auditPlaced: auditPlaced,
    auditAll: auditAll,
  };
});
