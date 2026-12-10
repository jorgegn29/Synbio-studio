(function (factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof document !== 'undefined') api.boot();
})(function () {
  function withEdges(original, mapped) {
    var lead = (original.match(/^\s*/) || [''])[0];
    var trail = (original.match(/\s*$/) || [''])[0];
    if (lead.length + trail.length >= original.length) return original;
    return lead + mapped + trail;
  }

  function applyLineRule(text, rule, phrases) {
    var trimmed = text.trim();
    var match = trimmed.match(new RegExp(rule.pattern));
    if (!match) return null;
    var mapped = rule.template.replace(/\$(\d+)/g, function (_, group) {
      var index = Number(group);
      var value = match[index] || '';
      if (rule.phraseGroups && rule.phraseGroups.indexOf(index) >= 0 && phrases[value]) value = phrases[value];
      var table = rule.maps && rule.maps[String(index)];
      if (table && table[value]) value = table[value];
      return value;
    });
    return withEdges(text, mapped);
  }

  function translateLine(text, lang, phrases, rules) {
    if (lang !== 'en' || !text) return text;
    var trimmed = text.trim();
    var exact = phrases[trimmed];
    if (exact) return withEdges(text, exact);
    for (var i = 0; i < rules.length; i++) {
      var next = applyLineRule(text, rules[i], phrases);
      if (next != null) return next;
    }
    return text;
  }

  function translateBlock(text, lang, phrases, rules) {
    return String(text).split('\n').map(function (line) {
      return translateLine(line, lang, phrases, rules);
    }).join('\n');
  }

  function boot() {
    var lang = new URLSearchParams(location.search).get('lang');
    if (lang !== 'en') return;

    var SKIP = 'textarea, input, script, style, code';

    function skip(node) {
      var el = node.parentElement;
      return !el || Boolean(el.closest(SKIP));
    }

    function apply(phrases, rules) {
      var walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
      var texts = [];
      var current = walker.nextNode();
      while (current) {
        texts.push(current);
        current = walker.nextNode();
      }
      texts.forEach(function (text) {
        if (skip(text)) return;
        var next = translateBlock(text.data, 'en', phrases, rules);
        if (next !== text.data) text.data = next;
      });
      document.querySelectorAll('[placeholder], [title], [aria-label]').forEach(function (el) {
        ['placeholder', 'title', 'aria-label'].forEach(function (attr) {
          var value = el.getAttribute(attr);
          if (!value) return;
          var next = translateLine(value, 'en', phrases, rules);
          if (next !== value) el.setAttribute(attr, next);
        });
      });
      document.querySelectorAll('input, textarea').forEach(function (el) {
        if (el.closest('code')) return;
        var next = translateBlock(el.value, 'en', phrases, rules);
        if (next !== el.value) el.value = next;
      });
      if (document.title) {
        var title = translateLine(document.title, 'en', phrases, rules);
        if (title !== document.title) document.title = title;
      }
      document.documentElement.lang = 'en';
    }

    Promise.all([
      fetch(new URL('en-phrases.json', location.href)).then(function (response) { return response.json(); }),
      fetch(new URL('en-line-rules.json', location.href)).then(function (response) { return response.json(); }).catch(function () { return []; }),
    ]).then(function (pair) {
      var phrases = pair[0];
      var rules = pair[1] || [];
      var applying = false;
      var run = function () {
        if (applying) return;
        applying = true;
        try { apply(phrases, rules); } finally { applying = false; }
      };
      run();
      new MutationObserver(run).observe(document.documentElement, {
        subtree: true,
        childList: true,
        characterData: true,
      });
    }).catch(function () {});
  }

  return { translateLine: translateLine, translateBlock: translateBlock, applyLineRule: applyLineRule, boot: boot };
});
