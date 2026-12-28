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

  /* Toasts queue so a warning is never wiped by the next message before it can be read.
     Routine messages may replace a routine one; warnings and stamps wait their turn,
     stay longer, can be closed, and pause while hovered or focused. Errors stay until closed. */
  var toastTimer = null, toastCur = null, toastQueue = [], toastBound = false;
  /* What the player just pressed is answered at once (1.0.3): "Deleted" must not wait six seconds behind an older warning.
     The message it interrupts comes back afterwards if there was no time to read it, or if it is an error. Stamps always wait. */
  var pressedAt = -1e9, PRESS_MS = 1500, READ_MS = 2000;
  ['click', 'change', 'keydown'].forEach(function (type) {
    document.addEventListener(type, function (e) { if (type !== 'keydown' || /^(Enter| |Escape|Delete)$/.test(e.key)) pressedAt = Date.now(); }, true);
  });
  function answersPress(kind) { return kind !== 'stamp' && !!toastCur && toastCur.at < pressedAt && Date.now() - pressedAt < PRESS_MS; }
  var TOAST_MS = { warn: 6000, stamp: 5000 };
  function toastSticky(kind) { return kind === 'warn' || kind === 'stamp' || kind === 'error'; }
  function toastHide() {
    var el = document.getElementById('toast');
    clearTimeout(toastTimer);
    toastCur = null;
    if (el) el.className = 'toast';
    if (toastQueue.length) { var n = toastQueue.shift(); toastShow(n.msg, n.kind); }
  }
  function toastArm() {
    clearTimeout(toastTimer);
    if (!toastCur || toastCur.kind === 'error') return;
    toastTimer = setTimeout(toastHide, TOAST_MS[toastCur.kind] || 3600);
  }
  function toastShow(msg, kind) {
    var el = document.getElementById('toast');
    if (!el) return;
    if (!toastBound) {
      toastBound = true;
      var pause = function () { clearTimeout(toastTimer); };
      el.addEventListener('mouseenter', pause);
      el.addEventListener('focusin', pause);
      el.addEventListener('mouseleave', toastArm);
      el.addEventListener('focusout', toastArm);
    }
    toastCur = { msg: msg, kind: kind || '', at: Date.now() };
    clear(el);
    el.appendChild(h('span', { class: 'toast-msg' }, msg));
    if (toastSticky(kind)) el.appendChild(h('button', { type: 'button', class: 'toast-close', 'aria-label': 'Close message', onclick: toastHide }, '×'));
    el.className = 'toast show' + (kind ? ' toast--' + kind : '') + (toastSticky(kind) ? ' has-close' : '');
    toastPlace();
    toastArm();
  }
  /* A message stays clear of the room's Next button (1.0.6): when that button is on screen where the message would be, it goes just above it. */
  function toastPlace() {
    var el = document.getElementById('toast'), next = document.querySelector('[data-test="next-room"]');
    if (!el) return;
    el.style.bottom = '';
    if (!next || !toastCur) return;
    var r = next.getBoundingClientRect(), gap = parseFloat(getComputedStyle(el).bottom) || 18, top = window.innerHeight - gap - el.offsetHeight;
    if (r.bottom > top && r.top < window.innerHeight - gap) el.style.bottom = Math.round(window.innerHeight - r.top + 8) + 'px';
  }
  window.addEventListener('scroll', function () { if (toastCur) toastPlace(); }, { passive: true });
  window.addEventListener('resize', function () { if (toastCur) toastPlace(); });
  function toast(msg, kind) {
    msg = String(msg);
    kind = kind || '';
    if (toastCur && toastCur.msg === msg && toastCur.kind === kind) { toastArm(); return; }
    if (toastQueue.some(function (t) { return t.msg === msg && t.kind === kind; })) return;
    if (toastCur && toastSticky(toastCur.kind) && answersPress(kind)) {
      if (toastCur.kind === 'error' || Date.now() - toastCur.at < READ_MS) toastQueue.unshift({ msg: toastCur.msg, kind: toastCur.kind });
      toastShow(msg, kind);
      return;
    }
    // A stamp earned by the same press waits until the answer to that press has been read.
    if (kind === 'stamp' && toastCur && !toastSticky(toastCur.kind) && Date.now() - toastCur.at < READ_MS) { toastQueue.push({ msg: msg, kind: kind }); return; }
    if (!toastCur || !toastSticky(toastCur.kind)) {
      // Nothing important on screen: show now. A routine message waits if a warning is queued ahead of it.
      if (!toastSticky(kind) && toastQueue.length) { toastQueue.push({ msg: msg, kind: kind }); return; }
      toastShow(msg, kind);
      return;
    }
    toastQueue.push({ msg: msg, kind: kind });
    if (toastQueue.length > 5) {
      // Keep the queue short: drop the oldest routine message first.
      var i = -1;
      toastQueue.some(function (t, k) { if (!toastSticky(t.kind)) { i = k; return true; } return false; });
      toastQueue.splice(i === -1 ? 0 : i, 1);
    }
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
  /* Open dialogs (modals and the sing-along stage) form a stack. Only the top one handles
     Escape and Tab, so one Escape closes one dialog and Tab never leaves the top dialog. */
  var layers = [];
  function trapFocus(box, opts) {
    opts = opts || {};
    layers.push(box);
    function onKey(e) {
      if (layers[layers.length - 1] !== box) return;
      if (e.key === 'Escape') {
        if (!opts.onEscape) return;
        e.preventDefault(); e.stopPropagation();
        opts.onEscape();
        return;
      }
      if (e.key === 'Tab') {
        var f = focusables(box);
        if (!f.length) return;
        var i = f.indexOf(document.activeElement); // -1 when focus is on a non-tabbable spot such as a heading
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && (i === f.length - 1 || i === -1 && !box.contains(document.activeElement))) { e.preventDefault(); f[0].focus(); }
      }
    }
    document.addEventListener('keydown', onKey, true);
    return {
      release: function () {
        var k = layers.indexOf(box);
        if (k !== -1) layers.splice(k, 1);
        document.removeEventListener('keydown', onKey, true);
      }
    };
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
      if (opts.beforeClose && !opts.beforeClose()) return;
      closed = true;
      overlay.remove();
      trap.release();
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
    // a drag that began inside the box (selecting text) and ended outside it is not a tap outside
    var downOutside = false;
    overlay.addEventListener('pointerdown', function (e) { downOutside = e.target === overlay; });
    overlay.addEventListener('click', function (e) { if (e.target === overlay && downOutside && opts.dismissible !== false) close(); });
    var trap = trapFocus(box, { onEscape: opts.dismissible !== false ? function () { close(); } : null });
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

  /* SWH.NO_DOWNLOADS: nothing in this game sets it. A page that embeds the game where file downloads
     are blocked (for example a sandboxed frame) can set window.SWH = { NO_DOWNLOADS: true } before the
     scripts load. Then backups and lyric sheets open as text to copy, and the WAV button is replaced by
     a short note. Left unset, downloads work normally. */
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

  /* True for the device setting or the game's own Options > Animation > Reduced. */
  function reducedMotion() {
    if (document.body && document.body.classList.contains('motion-reduced')) return true;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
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
  /* Arrow keys for radio groups and tab lists, with one tab stop per group (roving tabindex).
     Moving with the arrows also chooses the item, like native radio buttons. Rooms usually redraw
     after a choice, so focus is put back on the same item in the redrawn group. */
  function rovingKeys(group, attr, vertical) {
    function items(g) { return Array.prototype.filter.call(g.children, function (c) { return c.hasAttribute && c.hasAttribute(attr); }); }
    var all = items(group);
    var cur = all.filter(function (c) { return c.getAttribute('aria-checked') === 'true' || c.getAttribute('aria-selected') === 'true'; })[0] || all[0];
    all.forEach(function (c) { c.setAttribute('tabindex', c === cur ? '0' : '-1'); });
    group.addEventListener('keydown', function (e) {
      var list = items(group).filter(function (c) { return !c.disabled; });
      var i = list.indexOf(document.activeElement);
      if (i === -1 || e.altKey || e.ctrlKey || e.metaKey) return;
      var k = e.key, j;
      if (k === 'ArrowRight' || (vertical && k === 'ArrowDown')) j = (i + 1) % list.length;
      else if (k === 'ArrowLeft' || (vertical && k === 'ArrowUp')) j = (i - 1 + list.length) % list.length;
      else if (k === 'Home') j = 0;
      else if (k === 'End') j = list.length - 1;
      else return;
      e.preventDefault();
      var target = list[j], val = target.getAttribute(attr), role = group.getAttribute('role'), label = group.getAttribute('aria-label');
      list.forEach(function (c) { c.setAttribute('tabindex', c === target ? '0' : '-1'); });
      target.focus();
      target.click();
      setTimeout(function () {
        if (document.body.contains(target)) { if (document.activeElement !== target) target.focus(); return; }
        var groups = document.querySelectorAll('[role="' + role + '"]');
        for (var g = 0; g < groups.length; g++) {
          if (groups[g].getAttribute('aria-label') !== label) continue;
          var hit = items(groups[g]).filter(function (c) { return c.getAttribute(attr) === val; })[0];
          if (hit) { hit.focus(); return; }
        }
      }, 0);
    });
    return group;
  }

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
    return rovingKeys(group, 'data-value', true);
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
    h: h, clear: clear, toast: toast, modal: modal, trapFocus: trapFocus, rovingKeys: rovingKeys, confirmBox: confirmBox, guide: guide,
    downloadText: downloadText, downloadBlob: downloadBlob, showTextBox: showTextBox, copyText: copyText, canSpeak: canSpeak, speak: speak, stopSpeaking: stopSpeaking, confetti: confetti, formatDate: formatDate,
    choiceGroup: choiceGroup, icon: icon, reducedMotion: reducedMotion, restoreFocus: restoreFocus
  };
})();
