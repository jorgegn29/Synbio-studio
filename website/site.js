(function () {
  var KEY = "synbio-lang";
  var root = document.documentElement;

  var titles = {
    en: "SynBio Studio — open-source IDE for synthetic biology",
    es: "SynBio Studio — IDE de código abierto para biología sintética"
  };

  var descriptions = {
    en: "SynBio Studio is an open-source IDE for synthetic biology. Write genetic circuits in BioScript, simulate them, and export SBOL, SBML, FASTA, and GenBank. Download the v1.1.0 Windows installer.",
    es: "SynBio Studio es un IDE de código abierto para biología sintética. Escribe circuitos genéticos en BioScript, simúlalos y expórtalos a SBOL, SBML, FASTA y GenBank. Descarga el instalador de Windows v1.1.0."
  };

  function applyLang(lang) {
    if (lang !== "en" && lang !== "es") lang = "en";
    root.lang = lang;
    root.setAttribute("data-lang", lang);
    document.title = titles[lang];
    var desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute("content", descriptions[lang]);
    document.querySelectorAll("[data-set-lang]").forEach(function (btn) {
      var on = btn.getAttribute("data-set-lang") === lang;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var nav = document.getElementById("site-nav");
    if (nav) nav.setAttribute("aria-label", lang === "es" ? "Principal" : "Primary");
    var tabs = document.getElementById("feature-tabs");
    if (tabs) {
      tabs.setAttribute(
        "aria-label",
        lang === "es" ? "Grupos de funciones" : "Feature groups"
      );
    }
  }

  document.querySelectorAll("[data-set-lang]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var lang = btn.getAttribute("data-set-lang");
      try {
        localStorage.setItem(KEY, lang);
      } catch (err) {
        /* private mode */
      }
      applyLang(lang);
    });
  });

  applyLang(root.getAttribute("data-lang") || "en");

  var menu = document.getElementById("nav-links");
  var menuBtn = document.getElementById("menu-toggle");
  if (menu && menuBtn) {
    menuBtn.addEventListener("click", function () {
      var open = menu.classList.toggle("is-open");
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    menu.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        menu.classList.remove("is-open");
        menuBtn.setAttribute("aria-expanded", "false");
      });
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        menu.classList.remove("is-open");
        menuBtn.setAttribute("aria-expanded", "false");
      }
    });
  }

  var tabButtons = Array.prototype.slice.call(document.querySelectorAll('[role="tab"]'));
  function selectTab(btn) {
    tabButtons.forEach(function (other) {
      var on = other === btn;
      other.setAttribute("aria-selected", on ? "true" : "false");
      other.tabIndex = on ? 0 : -1;
      var panel = document.getElementById(other.getAttribute("aria-controls"));
      if (panel) panel.hidden = !on;
    });
  }

  tabButtons.forEach(function (btn, index) {
    btn.addEventListener("click", function () {
      selectTab(btn);
    });
    btn.addEventListener("keydown", function (event) {
      var next = null;
      if (event.key === "ArrowRight") next = tabButtons[(index + 1) % tabButtons.length];
      if (event.key === "ArrowLeft") {
        next = tabButtons[(index - 1 + tabButtons.length) % tabButtons.length];
      }
      if (event.key === "Home") next = tabButtons[0];
      if (event.key === "End") next = tabButtons[tabButtons.length - 1];
      if (next) {
        event.preventDefault();
        selectTab(next);
        next.focus();
      }
    });
  });

  var dialog = document.getElementById("lightbox");
  var lightboxImg = document.getElementById("lightbox-img");
  var lightboxCap = document.getElementById("lightbox-caption");
  document.querySelectorAll("[data-zoom]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var img = btn.querySelector("img");
      lightboxImg.src = img.getAttribute("src");
      lightboxImg.alt = img.alt;
      var lang = root.getAttribute("data-lang") === "es" ? "es" : "en";
      var caption = btn.parentElement.querySelector(".caption ." + lang);
      lightboxCap.textContent = caption ? caption.textContent : "";
      if (typeof dialog.showModal === "function") dialog.showModal();
    });
  });

  if (dialog) {
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) dialog.close();
    });
    var closeBtn = document.getElementById("lightbox-close");
    if (closeBtn) {
      closeBtn.addEventListener("click", function () {
        dialog.close();
      });
    }
  }

  document.querySelectorAll("[data-copy]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var source = document.getElementById(btn.getAttribute("data-copy"));
      var text = source ? source.textContent.replace(/^\n/, "").replace(/\s+$/, "") : "";
      var done = function () {
        btn.setAttribute("data-state", "copied");
        window.setTimeout(function () {
          btn.removeAttribute("data-state");
        }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(function () {
          fallbackCopy(text);
          done();
        });
      } else {
        fallbackCopy(text);
        done();
      }
    });
  });

  function fallbackCopy(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand("copy");
    } catch (err) {
      /* ignore */
    }
    document.body.removeChild(area);
  }
})();
