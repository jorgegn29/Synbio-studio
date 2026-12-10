import glyphModule from '../../../desktop/src/panels/sbol-visual-glyphs-core.js';

export interface GlyphPoint {
  x: number;
  y: number;
}

export interface GlyphPrimitive {
  kind: 'polyline' | 'polygon' | 'circle';
  points?: GlyphPoint[];
  cx?: number;
  cy?: number;
  r?: number;
  fill?: boolean;
  stroke?: boolean;
  opacity?: number;
  dash?: number[];
}

export interface GlyphPlacement {
  type: string;
  so: string;
  orientation: string;
  primitives: GlyphPrimitive[];
}

interface GlyphApi {
  place: (type: string, options: Record<string, unknown>) => GlyphPlacement;
  toSvg: (type: string, options: Record<string, unknown>) => string;
}

const glyphs = ((glyphModule as { default?: GlyphApi }).default ?? glyphModule) as GlyphApi;

export function placeGlyph(type: string, options: Record<string, unknown>): GlyphPlacement {
  return glyphs.place(type, options);
}

export function glyphSvg(type: string, options: Record<string, unknown>): string {
  return glyphs.toSvg(type, options);
}
