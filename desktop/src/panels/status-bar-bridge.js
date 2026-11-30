/* ============================================================================
   SynBio Studio — Status Bar Bridge (status-bar-bridge.js)

   Makes the existing status bar items interactive and adds a compile-
   freshness chip that links to the relevant bottom-panel tabs.

   • Click on #statusErrors / #statusWarnings → PROBLEMS tab (+ jump to first)
   • New #statusCompile chip → shows "compiled 12s ago" / "stale" / "never"
     and clicking it opens OUTPUT
   • New #statusBottom chip → shows "9 tabs" and opens a quick menu to jump
     directly to any bottom tab
   ============================================================================ */
(function () {
  'use strict';

  let lastCompileAt = null;

  function injectStyles() {
    if (document.getElementById('statusBarBridgeStyles')) return;
    const style = document.createElement('style');
    style.id = 'statusBarBridgeStyles';
    style.textContent = `
      #statusErrors, #statusWarnings, #statusCompile, #statusBottom {
        cursor:pointer; transition:background .12s;
      }
      #statusErrors:hover, #statusWarnings:hover,
      #statusCompile:hover, #statusBottom:hover {
        background:rgba(255,255,255,0.08);
      }
      #statusCompile.fresh   { color:#3fb950; }
      #statusCompile.stale   { color:#d29922; }
      #statusCompile.never   { color:#8b949e; }
      .sbb-menu {
        position:fixed; z-index:99999; background:#161b22; border:1px solid #30363d;
        border-radius:6px; padding:4px; min-width:180px; box-shadow:0 8px 24px rgba(0,0,0,.45);
        font-family:'Segoe UI',system-ui,sans-serif; font-size:12px;
      }
      .sbb-menu-item {
        display:flex; justify-content:space-between; gap:10px; padding:6px 10px;
        border-radius:4px; cursor:pointer; color:#c9d1d9;
      }
      .sbb-menu-item:hover { background:#21262d; color:#fff; }
      .sbb-menu-item .sbb-kbd { font-size:10px; color:#8b949e; font-family:monospace; }
    `;
    document.head.appendChild(style);
  }

  function ensureChips() {
    const right = document.querySelector('.statusbar-right');
    if (!right) return;
    if (!document.getElementById('statusCompile')) {
      const chip = document.createElement('span');
      chip.id = 'statusCompile';
      chip.className = 'status-item never';
      chip.title = 'Última compilación — click para abrir OUTPUT';
      chip.textContent = '⚙ never';
      right.insertBefore(chip, right.firstChild);
      chip.addEventListener('click', () => {
        document.querySelector('.bottom-tab[data-tab="output"]')?.click();
      });
    }
    if (!document.getElementById('statusBottom')) {
      const chip = document.createElement('span');
      chip.id = 'statusBottom';
      chip.className = 'status-item';
      chip.title = 'Saltar a una pestaña del panel inferior';
      chip.textContent = '▤ tabs';
      right.insertBefore(chip, right.firstChild);
      chip.addEventListener('click', (ev) => {
        ev.stopPropagation();
        toggleQuickMenu(chip);
      });
    }
  }

  function makeStatusItemsClickable() {
    const errors = document.getElementById('statusErrors');
    const warns  = document.getElementById('statusWarnings');
    if (errors && !errors.dataset.bridgeBound) {
      errors.dataset.bridgeBound = '1';
      errors.title = 'Click para ver Problems · F8 = next';
      errors.addEventListener('click', () => {
        document.querySelector('.bottom-tab[data-tab="problems"]')?.click();
        window.BottomPanelActions?.cycleProblem?.(+1);
      });
    }
    if (warns && !warns.dataset.bridgeBound) {
      warns.dataset.bridgeBound = '1';
      warns.title = 'Click para ver Problems';
      warns.addEventListener('click', () => {
        document.querySelector('.bottom-tab[data-tab="problems"]')?.click();
      });
    }
  }

  /* ────────── Quick menu ────────── */
  const TABS = [
    { id: 'output',    label: 'OUTPUT',    key: 'Ctrl+Alt+1' },
    { id: 'problems',  label: 'PROBLEMS',  key: 'Ctrl+Alt+2' },
    { id: 'terminal',  label: 'TERMINAL',  key: 'Ctrl+Alt+3' },
    { id: 'llvm-ir',   label: 'LLVM IR',   key: 'Ctrl+Alt+4' },
    { id: 'sbol-sbml', label: 'SBOL/SBML', key: 'Ctrl+Alt+5' },
    { id: 'opentrons', label: 'OPENTRONS', key: 'Ctrl+Alt+6' },
    { id: 'cost',      label: 'COST',      key: 'Ctrl+Alt+7' },
    { id: 'protocol',  label: 'PROTOCOL',  key: 'Ctrl+Alt+8' },
    { id: 'analysis',  label: 'ANALYSIS',  key: 'Ctrl+Alt+9' },
  ];

  let openMenu = null;
  function toggleQuickMenu(anchor) {
    if (openMenu) { openMenu.remove(); openMenu = null; return; }
    const menu = document.createElement('div');
    menu.className = 'sbb-menu';
    TABS.forEach(t => {
      const item = document.createElement('div');
      item.className = 'sbb-menu-item';
      item.innerHTML = `<span>${t.label}</span><span class="sbb-kbd">${t.key}</span>`;
      item.addEventListener('click', () => {
        document.querySelector(`.bottom-tab[data-tab="${t.id}"]`)?.click();
        menu.remove(); openMenu = null;
      });
      menu.appendChild(item);
    });
    document.body.appendChild(menu);
    const r = anchor.getBoundingClientRect();
    const rect = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, r.right - rect.width)}px`;
    menu.style.top  = `${r.top - rect.height - 6}px`;
    openMenu = menu;

    setTimeout(() => {
      const closer = (e) => {
        if (!menu.contains(e.target) && e.target !== anchor) {
          menu.remove(); openMenu = null;
          document.removeEventListener('click', closer);
        }
      };
      document.addEventListener('click', closer);
    }, 0);
  }

  /* ────────── Compile freshness ────────── */
  function refreshCompileChip() {
    const chip = document.getElementById('statusCompile');
    if (!chip) return;
    const comp = window._synbioState?.lastCompilation;
    if (!comp || !lastCompileAt) {
      chip.className = 'status-item never';
      chip.textContent = '⚙ never';
      return;
    }
    const text = window._synbioState?.lastCompilationSource;
    const editorText = window._synbioState?.editor?.getModel?.()?.getValue?.() || '';
    const stale = text != null && editorText && text !== editorText;
    const ageSec = Math.max(0, Math.round((Date.now() - lastCompileAt) / 1000));
    chip.className = `status-item ${stale ? 'stale' : 'fresh'}`;
    chip.textContent = `${stale ? '⚠ stale' : '✓ compiled'} · ${formatAge(ageSec)}`;
  }
  function formatAge(s) {
    if (s < 60) return `${s}s ago`;
    if (s < 3600) return `${Math.floor(s/60)}m ago`;
    return `${Math.floor(s/3600)}h ago`;
  }

  function init() {
    injectStyles();
    ensureChips();
    makeStatusItemsClickable();

    window.addEventListener('synbio:compile-updated', () => {
      lastCompileAt = Date.now();
      refreshCompileChip();
    });
    setInterval(refreshCompileChip, 1000);
    refreshCompileChip();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.StatusBarBridge = { init, refresh: refreshCompileChip };
})();
