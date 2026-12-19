/* Songwriting House — small DOM helpers: elements, toasts, dialogs, guides. */
(function () {
  'use strict';
  var SWH = window.SWH = window.SWH || {};

  function h(tag, props) {
    var el = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'style' && typeof v === 'object') {
          Object.keys(v).forEach(function (sk) {
            if (sk.indexOf('--') === 0) el.style.setProperty(sk, v[sk]);
            else el.style[sk] = v[sk];
          });
        } else if (k === 'html') el.innerHTML = v;
        else if (k === 'value') el.value = v;
        else if (k === 'checked') el.checked = !!v;
        else if (k === 'disabled') el.disabled = !!v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else el.setAttribute(k, v === true ? '' : String(v));
      });
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) { child.forEach(function (c) { append(el, c); }); return; }
    el.appendChild(child.nodeType ? child : document.createTextNode(String(child)));
  }
  function clear(el) { while (el && el.firstChild) el.removeChild(el.firstChild); return el; }

  var toastTimer = null;
  function toast(msg, kind) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast show' + (kind ? ' toast--' + kind : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast'; }, 3600);
  }

  var modalCount = 0;
  function focusables(root) {
    return Array.prototype.slice.call(root.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'));
  }
  /* Give focus back to what opened a dialog; if that is gone (the page changed), start on the page heading. */
  function restoreFocus(prev) {
    var t = prev && prev.focus && document.body.contains(prev) && prev !== document.body ? prev : null;
    if (!t && document.querySelector('[aria-modal="true"]')) return; // another dialog is still open and keeps focus
    if (!t) {
      var main = document.getElementById('main');
      t = main && (main.querySelector('h1, h2') || main);
      if (t && t !== main) t.setAttribute('tabindex', '-1');
    }
    if (t) { try { t.focus({ preventScroll: true }); } catch (e) { t.focus(); } }
  }
  function modal(opts) {
    var id = 'modal-title-' + (++modalCount);
    var prev = document.activeElement;
    var overlay = h('div', { class: 'modal-overlay' });
    var box = h('div', { class: 'modal ' + (opts.className || ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id });
    if (opts.character) box.appendChild(h('div', { class: 'modal-char', html: SWH.Characters.svg(opts.character) }));
    box.appendChild(h('h2', { id: id, class: 'modal-title' }, opts.title || ''));
    var body = h('div', { class: 'modal-body' });
    append(body, opts.body);
    box.appendChild(body);
    var actions = h('div', { class: 'modal-actions' });
    var closed = false;
    function close(result) {
      if (closed) return;
      closed = true;
      overlay.remove();
      document.removeEventListener('keydown', onKey, true);
      restoreFocus(prev);
      if (opts.onClose) opts.onClose(result);
    }
    (opts.actions || [{ label: 'Close', primary: true }]).forEach(function (a) {
      actions.appendChild(h('button', {
        type: 'button', class: 'btn' + (a.primary ? ' btn-primary' : '') + (a.danger ? ' btn-danger' : ''),
        'data-test': a.test || null,
        onclick: function () { var keep = a.onClick ? a.onClick(api) : false; if (keep !== true) close(a.value); }
      }, a.label));
    });
    box.appendChild(actions);
    overlay.appendChild(box);
    function onKey(e) {
      if (e.key === 'Escape' && opts.dismissible !== false) { e.preventDefault(); close(); return; }
      if (e.key === 'Tab') {
        var f = focusables(box);
        if (!f.length) return;
        var i = f.indexOf(document.activeElement); // -1 when focus is on a non-tabbable spot such as a heading
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && (i === f.length - 1 || i === -1 && !box.contains(document.activeElement))) { e.preventDefault(); f[0].focus(); }
      }
    }
    overlay.addEventListener('click', function (e) { if (e.target === overlay && opts.dismissible !== false) close(); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
    var api = { close: close, box: box, body: body };
    setTimeout(function () {
      if (box.contains(document.activeElement)) return; // the dialog's own code already chose where to start
      var target = opts.initialFocus ? box.querySelector(opts.initialFocus) : null;
      target = target || box.querySelector('input') || actions.querySelector('.btn-primary') || focusables(box)[0];
      if (target) target.focus();
    }, 30);
    return api;
  }

  function confirmBox(title, message, okLabel, onOk) {
    return modal({
      title: title, body: h('p', null, message),
      actions: [{ label: 'Cancel' }, { label: okLabel, primary: true, danger: true, onClick: onOk, test: 'confirm-ok' }]
    });
  }

  /* A guide character with a speech bubble. Tapping the character cycles tips. */
  function guide(charId, opts) {
    opts = opts || {};
    var info = SWH.Characters.list[charId];
    var tips = opts.tips || [];
    var tipIndex = 0;
    var text = h('span', { class: 'guide-text' }, opts.intro || '');
    var acts = h('div', { class: 'guide-actions' });
    var bubble = h('div', { class: 'guide-bubble', 'aria-live': 'polite' }, h('strong', { class: 'guide-name' }, info.name), text, acts);
    var avatar = h('button', {
      type: 'button', class: 'guide-avatar', 'aria-label': 'Talk to ' + info.name + ' for a tip',
      html: SWH.Characters.svg(charId),
      onclick: function () {
        if (!tips.length) return;
        say(tips[tipIndex % tips.length]);
        tipIndex++;
      }
    });
    var el = h('div', { class: 'guide guide--' + charId }, avatar, bubble);
    /* actions: optional [{ label, run, test }] buttons under the words; the next say() clears them */
    function say(msg, actions) {
      text.textContent = msg;
      clear(acts);
      (actions || []).forEach(function (a) { acts.appendChild(h('button', { type: 'button', class: 'btn btn-small', 'data-test': a.test || null, onclick: a.run }, a.label)); });
      el.classList.remove('talking');
      void el.offsetWidth;
      el.classList.add('talking');
    }
    return { el: el, say: say, setTips: function (t) { tips = t; tipIndex = 0; }, hasActions: function () { return acts.children.length > 0; } };
  }

  function downloadText(filename, text, mime) {
    if (SWH.NO_DOWNLOADS) { showTextBox(filename, text); return; }
    var blob = new Blob([text], { type: mime || 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = h('a', { href: url, download: filename, style: { display: 'none' } });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 2000);
  }

  /* Where the host blocks file downloads, show the file's text to copy instead. */
  function showTextBox(filename, text, intro) {
    var ta = h('textarea', { class: 'text-input export-box', id: 'export-text', readonly: 'readonly', rows: '10', 'aria-label': filename, 'data-test': 'export-text' });
    ta.value = text;
    var status = h('p', { class: 'small muted', role: 'status' }, intro || ('Downloads are not available on this page. Copy the text and paste it into a note or file named "' + filename + '".'));
    modal({
      title: 'Copy your file', className: 'modal--wide', initialFocus: '#export-text',
      body: [status, ta],
      actions: [{ label: 'Done' }, { label: 'Copy text', primary: true, test: 'export-copy', onClick: function () {
        copyText(text).then(function (ok) {
          if (!ok) { ta.focus(); ta.select(); }
          status.textContent = ok ? 'Copied. Paste it somewhere safe. You can import a .json backup from the Song Shelf later.' : 'Copy was blocked here. The text is selected; copy it with your device\u2019s Copy command.';
        });
        return true;
      } }]
    });
  }

  function downloadBlob(filename, blob) {
    if (SWH.NO_DOWNLOADS) return false;
    var url = URL.createObjectURL(blob);
    var a = h('a', { href: url, download: filename, style: { display: 'none' } });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
    return true;
  }

  /* Read text aloud with the browser's built-in voice, where available. */
  function canSpeak() { return typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined'; }
  function speak(lines, onEnd) {
    if (!canSpeak()) return false;
    window.speechSynthesis.cancel();
    var text = lines.filter(function (l) { return l && l.trim(); }).join('. ');
    if (!text) return false;
    var u = new SpeechSynthesisUtterance(text);
    u.rate = 0.92;
    if (onEnd) { u.onend = onEnd; u.onerror = onEnd; }
    window.speechSynthesis.speak(u);
    return true;
  }
  function stopSpeaking() { if (canSpeak()) window.speechSynthesis.cancel(); }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    var ta = h('textarea', { style: { position: 'fixed', top: '-1000px', opacity: '0' } });
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  function reducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function confetti() {
    if (reducedMotion()) return;
    var colors = ['#ff7a59', '#f6c453', '#1fa99a', '#7b5cd6', '#ff6f9a', '#4cc9f0'];
    var layer = h('div', { class: 'confetti', 'aria-hidden': 'true' });
    for (var i = 0; i < 60; i++) {
      layer.appendChild(h('span', { style: {
        left: (Math.random() * 100) + '%', background: colors[i % colors.length],
        animationDelay: (Math.random() * 0.8) + 's', animationDuration: (2 + Math.random() * 1.5) + 's',
        transform: 'rotate(' + Math.round(Math.random() * 360) + 'deg)'
      } }));
    }
    document.body.appendChild(layer);
    setTimeout(function () { layer.remove(); }, 4200);
  }

  function formatDate(ts) {
    try {
      return new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    } catch (e) { return new Date(ts).toISOString(); }
  }

  /* Radio-style button group. options: [{value,label,sub?}] */
  function choiceGroup(label, options, value, onChange, cls) {
    var group = h('div', { class: 'choice-group ' + (cls || ''), role: 'radiogroup', 'aria-label': label });
    options.forEach(function (o) {
      var on = o.value === value;
      group.appendChild(h('button', {
        type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', class: 'choice' + (on ? ' on' : ''),
        'data-value': String(o.value), 'data-test': o.test || null,
        onclick: function () { onChange(o.value); }
      }, h('span', { class: 'choice-label' }, o.label), o.sub ? h('span', { class: 'choice-sub' }, o.sub) : null));
    });
    return group;
  }

  var ICONS = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor"/></svg>',
    stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>',
    replay: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z" fill="currentColor"/></svg>',
    home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" fill="currentColor"/></svg>',
    shelf: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="currentColor"/><circle cx="12" cy="12" r="2.5" fill="#fffaf2"/></svg>',
    undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7H5V3M5.5 7.5A8 8 0 1 1 4 13" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>',
    redo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 7h4V3M18.5 7.5A8 8 0 1 0 20 13" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>',
    gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm8.4 4.6-.1-2.2 2-1.6-2-3.4-2.4.9a8 8 0 0 0-1.9-1.1L15.6 3h-4l-.4 2.6a8 8 0 0 0-1.9 1.1l-2.4-.9-2 3.4 2 1.6a8 8 0 0 0 0 2.2l-2 1.6 2 3.4 2.4-.9a8 8 0 0 0 1.9 1.1l.4 2.6h4l.4-2.6a8 8 0 0 0 1.9-1.1l2.4.9 2-3.4z" fill="currentColor"/></svg>',
    loop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a6 6 0 0 1 6-6h8m0 0-3-3m3 3-3 3M20 12a6 6 0 0 1-6 6H6m0 0 3 3m-3-3 3-3" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    speak: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z" fill="currentColor"/></svg>'
  };
  function icon(name) { return h('span', { class: 'ico', html: ICONS[name] || '' }); }

  SWH.UI = {
    h: h, clear: clear, toast: toast, modal: modal, confirmBox: confirmBox, guide: guide,
    downloadText: downloadText, downloadBlob: downloadBlob, showTextBox: showTextBox, copyText: copyText, canSpeak: canSpeak, speak: speak, stopSpeaking: stopSpeaking, confetti: confetti, formatDate: formatDate,
    choiceGroup: choiceGroup, icon: icon, reducedMotion: reducedMotion, restoreFocus: restoreFocus
  };
})();
