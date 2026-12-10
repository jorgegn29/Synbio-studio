const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const glyphs = require('../src/panels/sbol-visual-glyphs-core.js');

const EPS = 1e-6;

function codes(report) {
  return (report.violations || []).map((item) => item.code);
}

function maxStrandY(glyph) {
  let max = -Infinity;
  for (const primitive of glyph.primitives) {
    for (const point of primitive.points || []) {
      const y = glyph.orientation === 'reverse' ? -point.y : point.y;
      if (y > max) max = y;
    }
  }
  return max;
}

test('every catalog glyph passes the geometry audit on both strands', () => {
  const report = glyphs.auditAll();
  const failed = report.results.filter((result) => !result.ok).map((result) => ({
    type: result.type,
    forward: result.forward.violations,
    reverse: result.reverse.violations,
    placed: result.placed.violations,
    placedReverse: result.placedReverse.violations,
  }));
  assert.deepEqual(failed, []);
  assert.equal(report.ok, true);
  assert.ok(glyphs.TYPES.includes('promoter'));
  assert.ok(glyphs.TYPES.includes('cds'));
  assert.ok(glyphs.TYPES.includes('terminator'));
  assert.ok(glyphs.TYPES.includes('rbs'));
  assert.ok(glyphs.TYPES.includes('operator'));
  assert.ok(glyphs.TYPES.includes('origin'));
});

test('promoter is a bent arrow whose stem foot is on the backbone', () => {
  const glyph = glyphs.geometry('promoter');
  const report = glyphs.audit(glyph);
  assert.equal(report.ok, true);
  const stem = glyph.primitives[0].points;
  assert.equal(stem[0].y, 0);
  assert.ok(stem[1].y > 0.5);
  assert.ok(stem[2].x > stem[1].x);
  assert.equal(stem[1].y, stem[2].y);
  const head = glyph.primitives[1].points;
  assert.equal(head.length, 3);
  assert.ok(head[1].x > head[0].x && head[1].x > head[2].x);
  assert.ok(glyph.primitives.every((primitive) => primitive.kind !== 'polygon' || primitive.points.length !== 3));
});

test('a sideways triangle is not accepted as a promoter', () => {
  const triangle = {
    type: 'promoter',
    role: 'promoter',
    orientation: 'forward',
    primitives: [{
      kind: 'polygon',
      points: [
        { x: -0.4, y: 0.3 },
        { x: 0.45, y: 0 },
        { x: -0.4, y: -0.3 },
      ],
      fill: true,
    }],
  };
  const report = glyphs.audit(triangle);
  assert.equal(report.ok, false);
  assert.ok(codes(report).includes('E-GLYPH-PROMOTER'));
});

test('terminator rests on the backbone and a stem that crosses it fails', () => {
  const glyph = glyphs.geometry('terminator');
  assert.equal(glyphs.audit(glyph).ok, true);
  const stem = glyph.primitives[0].points;
  const bar = glyph.primitives[1].points;
  assert.equal(stem[0].y, 0);
  assert.ok(stem[1].y > 0.5);
  assert.equal(bar[0].y, stem[1].y);
  assert.ok(bar[0].x < 0 && bar[1].x > 0);
  assert.ok(glyph.primitives.every((primitive) => (primitive.points || []).every((point) => point.y >= -EPS)));

  const crossing = glyphs.geometry('terminator');
  crossing.primitives[0].points[0].y = -0.25;
  const report = glyphs.audit(crossing);
  assert.equal(report.ok, false);
  assert.ok(codes(report).includes('E-GLYPH-TERMINATOR-CROSS'));
});

test('CDS tip touches the backbone and a floating pentagon fails', () => {
  const glyph = glyphs.geometry('cds');
  assert.equal(glyphs.audit(glyph).ok, true);
  const polygon = glyph.primitives[0].points;
  assert.equal(polygon.length, 5);
  const tip = polygon.reduce((best, point) => (point.x > best.x ? point : best));
  assert.ok(Math.abs(tip.y) <= EPS);
  assert.ok(polygon.some((point) => point.y > 0.2));
  assert.ok(polygon.some((point) => point.y < -0.2));

  const floating = glyphs.geometry('cds');
  floating.primitives[0].points = floating.primitives[0].points.map((point) => ({ x: point.x, y: point.y + 0.3 }));
  const report = glyphs.audit(floating);
  assert.equal(report.ok, false);
  assert.ok(codes(report).includes('E-GLYPH-CDS-CONTACT'));
});

test('ribosome entry site is a half-ovoid on the backbone, dome on the forward side', () => {
  const glyph = glyphs.geometry('rbs');
  assert.equal(glyphs.audit(glyph).ok, true);
  const pts = glyph.primitives[0].points;
  assert.ok(pts.every((point) => point.y >= -EPS));
  assert.ok(pts.some((point) => Math.abs(point.y) <= EPS && point.x < 0));
  assert.ok(pts.some((point) => Math.abs(point.y) <= EPS && point.x > 0));
  assert.ok(maxStrandY(glyph) > 0.3);

  const hanging = glyphs.geometry('rbs');
  hanging.primitives[0].points = hanging.primitives[0].points.map((point) => ({ x: point.x, y: -point.y }));
  const report = glyphs.audit(hanging);
  assert.equal(report.ok, false);
  assert.ok(codes(report).includes('E-GLYPH-RBS-CROSS'));
});

test('operator is an open cup the backbone crosses, not a chevron', () => {
  const glyph = glyphs.geometry('operator');
  assert.equal(glyphs.audit(glyph).ok, true);
  assert.equal(glyph.primitives[0].kind, 'polyline');
  const pts = glyph.primitives[0].points;
  assert.equal(pts.length, 4);
  assert.ok(pts[0].y > 0 && pts[1].y < 0 && pts[2].y < 0 && pts[3].y > 0);

  const chevron = {
    type: 'operator',
    role: 'operator',
    orientation: 'forward',
    primitives: [{
      kind: 'polyline',
      points: [
        { x: -0.3, y: 0.4 },
        { x: 0.35, y: 0 },
        { x: -0.3, y: -0.4 },
      ],
    }],
  };
  const report = glyphs.audit(chevron);
  assert.equal(report.ok, false);
  assert.ok(codes(report).includes('E-GLYPH-OPERATOR'));
});

test('origin of replication is a circle centered on the backbone', () => {
  const glyph = glyphs.geometry('origin');
  assert.equal(glyphs.audit(glyph).ok, true);
  assert.equal(glyph.primitives.length, 1);
  assert.equal(glyph.primitives[0].kind, 'circle');
  assert.equal(glyph.primitives[0].cy, 0);
  assert.ok(glyph.primitives[0].r > 0);

  const withArrow = glyphs.geometry('origin');
  withArrow.primitives.push({
    kind: 'polyline',
    points: [{ x: 0.1, y: 0.1 }, { x: 0.3, y: 0.2 }],
    stroke: true,
  });
  const report = glyphs.audit(withArrow);
  assert.equal(report.ok, false);
  assert.ok(codes(report).includes('E-GLYPH-ORIGIN'));
});

test('reverse orientation is a 180 degree turn and still meets the backbone', () => {
  for (const type of ['promoter', 'terminator', 'cds', 'rbs', 'operator', 'origin']) {
    const forward = glyphs.geometry(type, { orientation: 'forward' });
    const reverse = glyphs.geometry(type, { orientation: 'reverse' });
    assert.equal(glyphs.audit(reverse).ok, true, type);
    const forwardPoint = forward.primitives[0].points
      ? forward.primitives[0].points[0]
      : { x: forward.primitives[0].cx, y: forward.primitives[0].cy };
    const reversePoint = reverse.primitives[0].points
      ? reverse.primitives[0].points[0]
      : { x: reverse.primitives[0].cx, y: reverse.primitives[0].cy };
    assert.ok(Math.abs(reversePoint.x + forwardPoint.x) <= EPS);
    assert.ok(Math.abs(reversePoint.y + forwardPoint.y) <= EPS);
  }
});

test('placed glyphs keep the backbone anchors in y-down coordinates', () => {
  const baseline = 100;
  const common = { cx: 40, baseline, width: 50, height: 36, yDown: true, fit: 'slot' };

  const terminator = glyphs.place('terminator', common);
  for (const primitive of terminator.primitives) {
    for (const point of primitive.points) {
      assert.ok(point.y <= baseline + 0.05, `terminator point ${point.y} crosses below ${baseline}`);
    }
  }
  assert.ok(terminator.primitives[0].points.some((point) => Math.abs(point.y - baseline) <= 0.05));
  assert.ok(terminator.primitives[1].points.every((point) => point.y < baseline));

  const cds = glyphs.place('cds', common);
  const tip = cds.primitives[0].points.reduce((best, point) => (point.x > best.x ? point : best));
  assert.ok(Math.abs(tip.y - baseline) <= 0.05);
  assert.ok(cds.primitives[0].points.some((point) => point.y < baseline));
  assert.ok(cds.primitives[0].points.some((point) => point.y > baseline));

  const promoter = glyphs.place('promoter', common);
  const foot = promoter.primitives[0].points[0];
  assert.ok(Math.abs(foot.y - baseline) <= 0.05);
  assert.ok(promoter.primitives[0].points[1].y < baseline);

  const rbs = glyphs.place('rbs', common);
  assert.ok(rbs.primitives[0].points.every((point) => point.y <= baseline + 0.05));
  assert.ok(rbs.primitives[0].points.some((point) => point.y < baseline - 2));

  assert.equal(glyphs.auditPlaced('terminator', common).ok, true);
  assert.equal(glyphs.auditPlaced('cds', common).ok, true);
  assert.equal(glyphs.auditPlaced('promoter', common).ok, true);
});

test('canvas box baseline is the bottom edge, and SVG uses the same anchors', () => {
  const top = 164;
  const height = 36;
  const baseline = glyphs.baselineOfBox(top, height);
  assert.equal(baseline, 200);
  const placed = glyphs.place('cds', {
    cx: 80,
    baseline,
    width: 50,
    height,
    yDown: true,
    fit: 'slot',
  });
  const tip = placed.primitives[0].points.reduce((best, point) => (point.x > best.x ? point : best));
  assert.ok(Math.abs(tip.y - baseline) <= 0.05);

  const svg = glyphs.toSvg('terminator', {
    cx: 80,
    baseline,
    width: 50,
    height,
    color: '#f85149',
    yDown: true,
    fit: 'slot',
  });
  assert.match(svg, /class="sbol-glyph terminator"/);
  assert.match(svg, /data-so="SO:0000141"/);
  assert.match(svg, new RegExp(`M80,${baseline}L80,`));
  const coords = [...svg.matchAll(/[\d.]+,[\d.]+/g)].map((match) => {
    const [x, y] = match[0].split(',').map(Number);
    return y;
  });
  assert.ok(coords.every((y) => y <= baseline + 0.001));
});

test('gene, origin alias, and enhancer resolve to the spec glyphs', () => {
  assert.equal(glyphs.resolve('gene'), 'cds');
  assert.equal(glyphs.resolve('origin_of_replication'), 'origin');
  assert.equal(glyphs.resolve('enhancer'), 'promoter');
  assert.equal(glyphs.geometry('gene').so, 'SO:0000316');
  assert.equal(glyphs.geometry('origin_of_replication').role, 'origin');
  assert.equal(glyphs.audit(glyphs.geometry('enhancer')).ok, true);
});

test('desktop and web views draw glyphs through this module', () => {
  const root = path.resolve(__dirname, '..', '..');
  const engine = fs.readFileSync(path.join(root, 'desktop/src/panels/sbol-visual-engine.js'), 'utf8');
  const canvas = fs.readFileSync(path.join(root, 'desktop/src/panels/circuit-canvas.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'desktop/src/index.html'), 'utf8');
  const circuit = fs.readFileSync(path.join(root, 'web-demo/src/components/CircuitView.tsx'), 'utf8');
  const panels = fs.readFileSync(path.join(root, 'web-demo/src/components/studio/panels.tsx'), 'utf8');
  const client = fs.readFileSync(path.join(root, 'client/src/sbol-visual-renderer.ts'), 'utf8');
  const webview = fs.readFileSync(path.join(root, 'web-demo/public/webviews/sbolvisual-sbol-visual-diagram.html'), 'utf8');

  assert.match(engine, /SBOLVisualGlyphs/);
  assert.match(engine, /baseline:/);
  assert.match(canvas, /baselineOfBox/);
  assert.match(html, /sbol-visual-glyphs-core\.js/);
  assert.ok(html.indexOf('sbol-visual-glyphs-core.js') < html.indexOf('sbol-visual-engine.js'));
  const wrapper = fs.readFileSync(path.join(root, 'web-demo/src/lib/sbol-glyphs.ts'), 'utf8');
  assert.match(wrapper, /sbol-visual-glyphs-core/);
  assert.match(circuit, /sbol-glyphs/);
  assert.match(panels, /sbol-glyphs/);
  assert.doesNotMatch(panels, /-16,-12 18,0 -16,12/);
  assert.match(client, /sbol-visual-glyphs-core/);
  assert.match(webview, /data-so="SO:0000141"/);
  assert.match(webview, /data-so="SO:0000316"/);
});
