/**
 * display-layout-manager.js — Central responsive layout controller.
 *
 * Merges Electron display information with the live viewport, publishes CSS
 * tokens/data attributes, coordinates subsystem relayouts, and performs a
 * measured second pass when the first layout is under pressure.
 */
'use strict';

window.DisplayLayoutManager = (function () {
  const state = {
    initialized: false,
    bridge: null,
    systemProfile: null,
    context: null,
    lastAudit: null,
    auditFrame: null,
    relayoutFrame: null,
    auditPass: 0,
    uiScale: 1,
    viewportOverride: null,
    adapters: new Map(),
    subscribers: new Set(),
    disposers: [],
  };

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const visible = (element) => Boolean(
    element
    && element.getClientRects().length
    && getComputedStyle(element).display !== 'none'
    && getComputedStyle(element).visibility !== 'hidden'
  );

  function viewportSize() {
    if (state.viewportOverride) {
      return {
        width: Math.max(Math.round(Number(state.viewportOverride.width) || 0), 320),
        height: Math.max(Math.round(Number(state.viewportOverride.height) || 0), 480),
      };
    }
    const viewport = window.visualViewport || null;
    return {
      width: Math.max(Math.round(Number(viewport?.width) || window.innerWidth || 0), 320),
      height: Math.max(Math.round(Number(viewport?.height) || window.innerHeight || 0), 480),
    };
  }

  function classifyAspect(ratio) {
    if (ratio < 0.72) return 'portrait-slim';
    if (ratio < 0.95) return 'portrait';
    if (ratio < 1.2) return 'square';
    if (ratio < 1.5) return 'classic';
    if (ratio < 1.85) return 'standard';
    if (ratio < 2.15) return 'wide';
    if (ratio < 2.85) return 'ultrawide';
    return 'superwide';
  }

  function classifyWidth(width, isUltrawide, isSuperwide) {
    if (width <= 560) return 'micro';
    if (width <= 760) return 'narrow';
    if (width <= 980) return 'compact';
    if (width <= 1366) return 'laptop';
    if (width >= 5000 || isSuperwide) return 'superwide';
    if (width >= 3200 || isUltrawide) return 'ultrawide';
    if (width >= 2600) return 'wide';
    if (width >= 1900) return 'large';
    return 'desktop';
  }

  function computeContext(systemProfile = state.systemProfile) {
    const viewport = viewportSize();
    const profile = systemProfile || {};
    // Electron screen bounds/workArea are already expressed in DIP.
    const effectiveWidth = Math.max(Number(profile.effectiveSize?.width) || viewport.width, 320);
    const effectiveHeight = Math.max(Number(profile.effectiveSize?.height) || viewport.height, 480);
    const scaleFactor = clamp(Number(profile.scaleFactor || window.devicePixelRatio || 1), 0.5, 4);
    const displayRatio = Number(profile.aspectRatio || (effectiveWidth / Math.max(effectiveHeight, 1)));
    const viewportRatio = viewport.width / Math.max(viewport.height, 1);
    const usesMostDisplay = viewport.width >= effectiveWidth * 0.72 || effectiveWidth <= viewport.width;
    const layoutWidth = usesMostDisplay ? Math.max(effectiveWidth, viewport.width) : viewport.width;
    const layoutHeight = usesMostDisplay ? Math.max(effectiveHeight, viewport.height) : viewport.height;
    const aspectRatio = Number.isFinite(displayRatio) && usesMostDisplay ? displayRatio : viewportRatio;
    const aspectProfile = classifyAspect(aspectRatio);
    const isSuperwide = aspectProfile === 'superwide' || (layoutWidth >= 5000 && aspectRatio >= 2.35);
    const isUltrawide = aspectProfile === 'ultrawide' || isSuperwide || (layoutWidth >= 3200 && aspectRatio >= 2);

    let displayProfile = 'standard';
    if (isSuperwide) displayProfile = 'superwide';
    else if (isUltrawide) displayProfile = 'ultrawide';
    else if (effectiveWidth <= 1366 || effectiveHeight <= 820 || viewport.width <= 980) displayProfile = 'compact';
    else if (layoutWidth >= 3000 || layoutHeight >= 1700) displayProfile = 'wide';
    else if (layoutWidth >= 2200) displayProfile = 'large';

    const displayHeight = effectiveHeight <= 820 || viewport.height <= 760
      ? 'short'
      : effectiveHeight >= 1150 && viewport.height >= 900
        ? 'tall'
        : 'medium';
    const density = scaleFactor >= 1.7
      ? 'dense'
      : scaleFactor <= 1.05 && effectiveWidth >= 1800
        ? 'spacious'
        : 'standard';
    const viewportHeight = viewport.height <= 640
      ? 'tiny'
      : viewport.height <= 760
        ? 'short'
        : viewport.height >= 980
          ? 'tall'
          : 'medium';
    const viewportWidth = classifyWidth(viewport.width, isUltrawide, isSuperwide);
    // Orientation always follows the live window, never the monitor's native aspect.
    const sidebarMode = viewport.width <= 760 ? 'overlay' : 'docked';
    const orientation = viewport.width < viewport.height ? 'portrait' : 'landscape';
    // Aspect profile for stacking prefers the live window when the app is not using most of the display.
    const layoutAspectProfile = usesMostDisplay ? aspectProfile : classifyAspect(viewportRatio);
    const isCompact = displayProfile === 'compact';
    const isLarge = ['large', 'wide', 'ultrawide', 'superwide'].includes(displayProfile);
    const isPortrait = layoutAspectProfile === 'portrait' || layoutAspectProfile === 'portrait-slim' || orientation === 'portrait';
    const isSquare = layoutAspectProfile === 'square';
    const fluidScale = clamp((layoutWidth - 980) / 4140, 0, 1);

    const sidebarMin = viewport.width <= 560
      ? clamp(viewport.width - 78, 168, 190)
      : viewport.width <= 760 ? 188 : isCompact ? 200 : 220;
    const sidebarMaxRatio = displayProfile === 'superwide' ? 0.16
      : displayProfile === 'ultrawide' ? 0.18
        : displayProfile === 'wide' ? 0.18
          : displayProfile === 'large' ? 0.22 : 0.3;
    const sidebarMaxCap = displayProfile === 'superwide' ? 820
      : displayProfile === 'ultrawide' ? 740
        : displayProfile === 'wide' ? 700
          : displayProfile === 'large' ? 620 : 520;
    const sidebarMax = viewport.width <= 760
      ? Math.max(sidebarMin, viewport.width - 68)
      : Math.round(clamp(viewport.width * sidebarMaxRatio, isLarge ? 500 : 360, sidebarMaxCap));
    const sidebarRatio = isCompact ? 0.38
      : displayProfile === 'superwide' ? 0.1
        : displayProfile === 'ultrawide' ? 0.12
          : displayProfile === 'wide' ? 0.13
            : displayProfile === 'large' ? 0.14
              : isPortrait ? 0.28 : 0.24;
    const sidebarWidth = Math.round(clamp(
      viewport.width * sidebarRatio,
      isLarge ? 330 : 230,
      Math.min(
        sidebarMax,
        displayProfile === 'superwide' ? 580
          : displayProfile === 'ultrawide' ? 540
            : displayProfile === 'wide' ? 520
              : displayProfile === 'large' ? 460 : 340
      )
    ));

    const bottomRatio = displayHeight === 'short' ? 0.2 : displayHeight === 'tall' ? 0.23 : 0.21;
    const bottomHeight = Math.round(clamp(
      viewport.height * bottomRatio,
      displayHeight === 'short' ? 88 : 148,
      displayHeight === 'tall' ? 360 : 280
    ));

    const canvasPropsRatio = isCompact ? 0.48
      : displayProfile === 'superwide' ? 0.12
        : displayProfile === 'ultrawide' ? 0.13
          : displayProfile === 'wide' ? 0.15
            : displayProfile === 'large' ? 0.18
              : isPortrait ? 0.42 : 0.26;
    const canvasPropsWidth = Math.round(clamp(
      viewport.width * canvasPropsRatio,
      isCompact ? 220 : isLarge ? 380 : 240,
      displayProfile === 'superwide' ? 720
        : displayProfile === 'ultrawide' ? 660
          : displayProfile === 'wide' ? 600
            : displayProfile === 'large' ? 520 : 360
    ));
    const canvasPropsMin = isCompact ? 220 : isLarge ? 300 : 240;
    const stackCanvas = isCompact || displayHeight === 'short' || isPortrait || (isSquare && viewport.width < 1280);
    const wrapToolbar = stackCanvas
      || density === 'dense'
      || ['classic', 'portrait', 'portrait-slim'].includes(aspectProfile)
      || ['compact', 'standard', 'large'].includes(displayProfile)
      || (displayProfile === 'wide' && layoutWidth < 3600);
    const toolbarPaletteBasis = Math.round(clamp(
      viewport.width * 0.18,
      280,
      displayProfile === 'superwide' ? 520 : displayProfile === 'ultrawide' ? 480 : 440
    ));
    const toolbarMaxHeight = wrapToolbar
      ? Math.round(clamp(
        displayHeight === 'short' ? 240 : isCompact ? 360 : 320 + fluidScale * 48,
        displayHeight === 'short' ? 220 : 320,
        displayHeight === 'short' ? 280 : isCompact ? 420 : 380
      ))
      : Math.round(clamp(88 + fluidScale * 10, 88, 104));

    const workspaceRatio = displayProfile === 'superwide' ? 0.64
      : displayProfile === 'ultrawide' ? 0.7
        : displayProfile === 'wide' ? 0.72
          : displayProfile === 'large' ? 0.74 : 0.86;
    const workspaceMax = isCompact
      ? Math.max(viewport.width - 24, 320)
      : Math.round(clamp(
        viewport.width * workspaceRatio,
        isLarge ? 1680 : 1180,
        displayProfile === 'superwide' ? 4200
          : displayProfile === 'ultrawide' ? 3600
            : displayProfile === 'wide' ? 3200
              : displayProfile === 'large' ? 2160 : 1480
      ));

    return {
      id: `${viewportWidth}-${displayHeight}-${density}-${aspectProfile}`,
      viewport,
      effective: { width: effectiveWidth, height: effectiveHeight },
      layout: { width: layoutWidth, height: layoutHeight },
      scaleFactor,
      aspectRatio: isPortrait || !usesMostDisplay ? viewportRatio : aspectRatio,
      aspectProfile: layoutAspectProfile,
      displayProfile,
      displayHeight,
      density,
      viewportWidth,
      viewportHeight,
      sidebarMode,
      orientation,
      isCompact,
      isLarge,
      isPortrait,
      isSquare,
      fluidScale,
      systemProfile: profile,
      tokens: {
        sidebarMin,
        sidebarMax,
        sidebarWidth,
        bottomHeight,
        canvasPropsWidth,
        canvasBodyColumns: stackCanvas ? '1fr' : `minmax(0, 1fr) minmax(${canvasPropsMin}px, ${canvasPropsWidth}px)`,
        canvasBodyRows: stackCanvas
          ? `minmax(${displayHeight === 'short' ? 240 : 320}px, 1fr) minmax(220px, ${displayHeight === 'short' ? '32vh' : '38vh'})`
          : '1fr',
        toolbarWrap: wrapToolbar ? 'wrap' : 'nowrap',
        toolbarPaletteBasis,
        toolbarMaxHeight,
        workspaceMax,
        workspacePadding: Math.round(clamp(12 + fluidScale * 20, isCompact ? 10 : 14, displayProfile === 'superwide' ? 36 : 32)),
        adaptivePanelMin: Math.round(clamp(viewport.width * (isLarge ? 0.14 : 0.18), 260, displayProfile === 'superwide' ? 480 : isLarge ? 440 : 340)),
        welcomeMax: Math.round(clamp(viewport.width * (isLarge ? 0.44 : 0.58), Math.min(760, viewport.width - 20), displayProfile === 'superwide' ? 1700 : isLarge ? 1500 : 900)),
        welcomeWorkbenchMax: Math.round(clamp(viewport.width * (isLarge ? 0.5 : 0.64), Math.min(880, viewport.width - 20), displayProfile === 'superwide' ? 1900 : isLarge ? 1680 : 980)),
        workbenchRail: Math.round(clamp(viewport.width * 0.12, 220, displayProfile === 'superwide' ? 390 : isLarge ? 340 : 280)),
        canvasShellSpace: Math.round(clamp(10 + fluidScale * 8, 8, displayProfile === 'superwide' ? 20 : 18)),
      },
    };
  }

  function applyContext(context) {
    const root = document.documentElement;
    if (!root || !context) return context;
    const { tokens, viewport } = context;
    root.dataset.displayProfile = context.displayProfile;
    root.dataset.displayHeight = context.displayHeight;
    root.dataset.displayDensity = context.density;
    root.dataset.aspectProfile = context.aspectProfile;
    root.dataset.viewportWidth = context.viewportWidth;
    root.dataset.viewportHeight = context.viewportHeight;
    root.dataset.sidebarMode = context.sidebarMode;
    root.dataset.orientation = context.orientation;
    root.dataset.layoutProfile = context.id;
    root.style.setProperty('--app-vw', `${viewport.width}px`);
    root.style.setProperty('--app-vh', `${viewport.height}px`);
    root.style.setProperty('--display-scale-factor', `${context.scaleFactor}`);
    root.style.setProperty('--display-effective-w', `${context.effective.width}px`);
    root.style.setProperty('--display-effective-h', `${context.effective.height}px`);
    root.style.setProperty('--display-aspect-ratio', `${context.aspectRatio.toFixed(4)}`);
    root.style.setProperty('--layout-fluid-scale', `${context.fluidScale.toFixed(4)}`);
    root.style.setProperty('--sidebar-w', `${tokens.sidebarWidth}px`);
    root.style.setProperty('--sidebar-min-w', `${tokens.sidebarMin}px`);
    root.style.setProperty('--sidebar-max-w', `${tokens.sidebarMax}px`);
    root.style.setProperty('--bottom-h', `${tokens.bottomHeight}px`);
    root.style.setProperty('--canvas-props-w', `${tokens.canvasPropsWidth}px`);
    root.style.setProperty('--canvas-body-columns', tokens.canvasBodyColumns);
    root.style.setProperty('--canvas-body-rows', tokens.canvasBodyRows);
    root.style.setProperty('--canvas-toolbar-wrap', tokens.toolbarWrap);
    root.style.setProperty('--canvas-toolbar-section-wrap', tokens.toolbarWrap);
    root.style.setProperty('--canvas-toolbar-group-min-w', tokens.toolbarWrap === 'wrap' ? '0px' : 'max-content');
    root.style.setProperty('--canvas-toolbar-palette-flex', tokens.toolbarWrap === 'wrap' ? '1 1 100%' : '0 0 auto');
    root.style.setProperty('--canvas-toolbar-palette-section-flex', tokens.toolbarWrap === 'wrap' ? `1 1 ${tokens.toolbarPaletteBasis}px` : '0 0 auto');
    root.style.setProperty('--canvas-toolbar-row-gap', tokens.toolbarWrap === 'wrap' ? '10px' : '0px');
    root.style.setProperty('--canvas-toolbar-max-h', `${tokens.toolbarMaxHeight}px`);
    root.style.setProperty('--canvas-toolbar-overflow-x', tokens.toolbarWrap === 'wrap' ? 'hidden' : 'auto');
    root.style.setProperty('--canvas-toolbar-overflow-y', tokens.toolbarWrap === 'wrap' ? 'auto' : 'hidden');
    root.style.setProperty('--workspace-max-w', `${tokens.workspaceMax}px`);
    root.style.setProperty('--workspace-pad', `${tokens.workspacePadding}px`);
    root.style.setProperty('--adaptive-panel-min-w', `${tokens.adaptivePanelMin}px`);
    root.style.setProperty('--welcome-max-w', `${tokens.welcomeMax}px`);
    root.style.setProperty('--welcome-workbench-max-w', `${tokens.welcomeWorkbenchMax}px`);
    root.style.setProperty('--workbench-rail-w', `${tokens.workbenchRail}px`);
    root.style.setProperty('--canvas-shell-space', `${tokens.canvasShellSpace}px`);
    root.style.setProperty('--ui-scale', `${state.uiScale}`);

    const titlebar = document.querySelector('.titlebar');
    const statusbar = document.querySelector('.statusbar');
    root.style.setProperty('--titlebar-actual-h', `${Math.max(titlebar?.offsetHeight || 0, 0)}px`);
    root.style.setProperty('--statusbar-actual-h', `${Math.max(statusbar?.offsetHeight || 0, 0)}px`);

    const sidebar = document.querySelector('.sidebar');
    if (sidebar?.style?.width) {
      const current = Number.parseFloat(sidebar.style.width);
      const next = clamp(Number.isFinite(current) ? current : tokens.sidebarWidth, tokens.sidebarMin, tokens.sidebarMax);
      if (!Number.isFinite(current) || Math.abs(next - current) > 1) sidebar.style.width = `${Math.round(next)}px`;
    }
    return context;
  }

  function collectOffenders(context) {
    const tolerance = 3;
    const offenders = [];
    const selectors = [
      ['titlebar', '.titlebar'],
      ['activity-bar', '.activity-bar'],
      ['main-content', '.main-content'],
      ['editor-area', '.editor-area'],
      ['bottom-panel', '.bottom-panel'],
      ['tool-panel', '#toolPanelContainer'],
      ['canvas-container', '#circuitCanvasContainer'],
    ];
    selectors.forEach(([name, selector]) => {
      const element = document.querySelector(selector);
      if (!visible(element)) return;
      const rect = element.getBoundingClientRect();
      const outside = rect.right > context.viewport.width + tolerance
        || rect.bottom > context.viewport.height + tolerance
        || rect.left < -tolerance
        || rect.top < -tolerance;
      if (outside) offenders.push({ name, kind: 'outside', rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height } });
    });
    document.querySelectorAll('canvas').forEach((canvas) => {
      if (!visible(canvas)) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1 || canvas.width < 1 || canvas.height < 1) {
        offenders.push({ name: canvas.id || 'canvas', kind: 'zero-canvas' });
      }
    });
    return offenders;
  }

  function audit(reason = 'layout', pass = 0) {
    const root = document.documentElement;
    const context = state.context || applyContext(computeContext());
    if (!root || !context) return null;
    const pressures = [];
    root.dataset.smartFit = pass > 0 ? 'corrected' : 'measured';
    root.dataset.layoutAuditReason = reason;

    const toolbar = document.querySelector('.cc-toolbar');
    if (visible(toolbar)) {
      const needsHorizontal = toolbar.scrollWidth > toolbar.clientWidth + 2;
      const needsVertical = toolbar.scrollHeight > toolbar.clientHeight + 2;
      const measuredHeight = Math.ceil(toolbar.scrollHeight + 12);
      const cap = Math.round(clamp(context.viewport.height * (context.viewport.height <= 760 ? 0.48 : 0.42), 180, context.viewport.height <= 760 ? 260 : 420));
      if (needsHorizontal || needsVertical || context.viewport.width < 1900) {
        root.style.setProperty('--canvas-toolbar-wrap', 'wrap');
        root.style.setProperty('--canvas-toolbar-section-wrap', 'wrap');
        root.style.setProperty('--canvas-toolbar-group-min-w', '0px');
        root.style.setProperty('--canvas-toolbar-palette-flex', '1 1 100%');
        root.style.setProperty('--canvas-toolbar-overflow-x', 'hidden');
        root.style.setProperty('--canvas-toolbar-overflow-y', measuredHeight > cap ? 'auto' : 'hidden');
        root.style.setProperty('--canvas-toolbar-max-h', `${Math.round(clamp(measuredHeight, 96, cap))}px`);
        root.dataset.canvasToolbarFit = measuredHeight > cap ? 'scroll' : 'expanded';
        pressures.push('toolbar');
      } else {
        root.dataset.canvasToolbarFit = 'single-row';
      }
    } else {
      root.dataset.canvasToolbarFit = 'inactive';
    }

    const main = document.querySelector('.main-content');
    const sidebar = document.querySelector('.sidebar');
    if (main && sidebar && root.dataset.sidebarMode !== 'overlay') {
      const mainWidth = main.getBoundingClientRect().width;
      const sidebarWidth = sidebar.getBoundingClientRect().width;
      if (mainWidth < 720 && sidebarWidth > 0) {
        root.dataset.sidebarMode = 'overlay';
        pressures.push('sidebar-overlay');
      } else if (mainWidth < 960 && sidebarWidth > 280) {
        const next = Math.round(clamp(context.viewport.width * 0.18, 220, 300));
        root.style.setProperty('--sidebar-w', `${next}px`);
        if (sidebar.style.width) sidebar.style.width = `${next}px`;
        pressures.push('sidebar-compressed');
      }
    }

    const editor = document.querySelector('.editor-area');
    const bottom = document.querySelector('.bottom-panel');
    if (visible(editor) && visible(bottom)) {
      const editorHeight = editor.getBoundingClientRect().height;
      const bottomHeight = bottom.getBoundingClientRect().height;
      if (editorHeight < 360 && bottomHeight > 88) {
        root.style.setProperty('--bottom-h', `${Math.round(clamp(context.viewport.height * 0.13, 80, 132))}px`);
        pressures.push('bottom-compressed');
      }
    }

    const documentOverflow = root.scrollWidth > root.clientWidth + 1 || root.scrollHeight > root.clientHeight + 1;
    if (documentOverflow) pressures.push('document-overflow');
    const offenders = collectOffenders(context);
    if (offenders.length) pressures.push('viewport-offenders');

    // If shell metrics drifted from the live viewport, force a fresh token pass.
    const live = viewportSize();
    const cssVh = Number.parseFloat(root.style.getPropertyValue('--app-vh')) || 0;
    const cssVw = Number.parseFloat(root.style.getPropertyValue('--app-vw')) || 0;
    if (Math.abs(cssVh - live.height) > 8 || Math.abs(cssVw - live.width) > 8) {
      pressures.push('viewport-drift');
      if (pass === 0) {
        applyContext(computeContext());
      }
    }

    root.dataset.layoutPressure = pressures.length ? Array.from(new Set(pressures)).join(' ') : 'stable';
    const result = {
      reason,
      pass,
      context,
      pressures: Array.from(new Set(pressures)),
      documentOverflow,
      offenders,
      stable: !documentOverflow && offenders.length === 0,
    };
    state.lastAudit = result;

    if (!result.stable && pass === 0) {
      root.dataset.layoutRecovery = 'active';
      root.style.setProperty('--adaptive-panel-min-w', `${Math.min(context.tokens.adaptivePanelMin, Math.max(220, context.viewport.width - 32))}px`);
      if (context.viewport.width < 1100) root.dataset.sidebarMode = 'overlay';
      requestAnimationFrame(() => requestAnimationFrame(() => {
        runAdapters({ ...context, reason: `${reason}:recovery`, audit: result });
        audit(reason, 1);
      }));
    } else {
      root.dataset.layoutRecovery = result.stable ? 'stable' : 'limited';
    }
    return result;
  }

  function scheduleAudit(reason = 'layout') {
    if (state.auditFrame) cancelAnimationFrame(state.auditFrame);
    state.auditFrame = requestAnimationFrame(() => {
      state.auditFrame = requestAnimationFrame(() => {
        state.auditFrame = null;
        state.auditPass = 0;
        audit(reason, 0);
      });
    });
  }

  function runAdapters(context) {
    const ordered = Array.from(state.adapters.values()).sort((a, b) => a.priority - b.priority);
    ordered.forEach((adapter) => {
      try { adapter.onLayout(context); } catch (error) {
        console.warn(`[DisplayLayoutManager] adapter ${adapter.id} failed:`, error);
      }
    });
    state.subscribers.forEach((subscriber) => {
      try { subscriber(context); } catch (_) {}
    });
    window.dispatchEvent(new CustomEvent('synbio:layout-changed', { detail: context }));
  }

  function relayoutNow(reason = 'layout') {
    if (state.relayoutFrame) {
      cancelAnimationFrame(state.relayoutFrame);
      state.relayoutFrame = null;
    }
    const context = applyContext(computeContext());
    state.context = { ...context, reason };
    runAdapters(state.context);
    audit(reason, 0);
    return state.context;
  }

  function relayout(reason = 'layout') {
    if (state.relayoutFrame) cancelAnimationFrame(state.relayoutFrame);
    state.relayoutFrame = requestAnimationFrame(() => {
      state.relayoutFrame = requestAnimationFrame(() => {
        state.relayoutFrame = null;
        relayoutNow(reason);
      });
    });
  }

  function setSystemProfile(profile, reason = 'display-profile') {
    state.systemProfile = profile || null;
    relayout(reason);
  }

  function registerAdapter(id, onLayout, priority = 100) {
    if (!id || typeof onLayout !== 'function') return () => {};
    state.adapters.set(id, { id, onLayout, priority });
    return () => state.adapters.delete(id);
  }

  function subscribe(callback) {
    if (typeof callback !== 'function') return () => {};
    state.subscribers.add(callback);
    return () => state.subscribers.delete(callback);
  }

  function setViewportOverride(width, height) {
    if (width == null || height == null) {
      state.viewportOverride = null;
    } else {
      state.viewportOverride = {
        width: Math.round(Number(width) || 0),
        height: Math.round(Number(height) || 0),
      };
    }
    return relayoutNow('viewport-override');
  }

  async function setUiScale(nextScale) {
    state.uiScale = Math.round(clamp(Number(nextScale) || 1, 0.75, 1.5) * 100) / 100;
    document.documentElement.style.setProperty('--ui-scale', `${state.uiScale}`);
    document.documentElement.dataset.uiScale = String(state.uiScale);
    if (state.bridge?.setUiScale) {
      try { await state.bridge.setUiScale(state.uiScale); } catch (_) {}
    } else {
      document.body.style.zoom = String(state.uiScale);
    }
    relayout('ui-scale');
    return state.uiScale;
  }

  async function init(options = {}) {
    if (state.initialized) {
      relayout('reinit');
      return state.context;
    }
    state.initialized = true;
    state.bridge = options.bridge || window.synbio || null;
    state.uiScale = clamp(Number(options.uiScale || 1), 0.75, 1.5);

    const onResize = () => relayout('viewport-resize');
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener?.('resize', onResize);
    state.disposers.push(() => window.removeEventListener('resize', onResize));
    state.disposers.push(() => window.visualViewport?.removeEventListener?.('resize', onResize));

    if (state.bridge?.onDisplayProfileChanged) {
      const off = state.bridge.onDisplayProfileChanged((profile) => setSystemProfile(profile));
      if (typeof off === 'function') state.disposers.push(off);
    }

    try {
      state.systemProfile = state.bridge?.getDisplayProfile
        ? await state.bridge.getDisplayProfile()
        : null;
    } catch (_) {
      state.systemProfile = null;
    }
    const context = applyContext(computeContext());
    state.context = { ...context, reason: 'init' };
    runAdapters(state.context);
    scheduleAudit('init');
    return state.context;
  }

  function destroy() {
    state.disposers.splice(0).forEach((dispose) => {
      try { dispose(); } catch (_) {}
    });
    if (state.auditFrame) cancelAnimationFrame(state.auditFrame);
    if (state.relayoutFrame) cancelAnimationFrame(state.relayoutFrame);
    state.adapters.clear();
    state.subscribers.clear();
    state.initialized = false;
  }

  return {
    init,
    destroy,
    relayout,
    relayoutNow,
    audit,
    scheduleAudit,
    setSystemProfile,
    setViewportOverride,
    setUiScale,
    registerAdapter,
    subscribe,
    computeContext,
    getContext: () => state.context,
    getProfile: () => state.context,
    getLastAudit: () => state.lastAudit,
    getUiScale: () => state.uiScale,
  };
})();
