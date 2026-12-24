/*
 * Songwriting House — browser music engine (Web Audio API).
 * Simple synthesized instruments, scheduled up front for reliability.
 * The same voice code drives live playback and OfflineAudioContext renders
 * (used by the automated tests to confirm real, changing audio output).
 */
(function () {
  'use strict';
  var SWH = window.SWH = window.SWH || {};
  var M = SWH.Music;
  var AC = window.AudioContext || window.webkitAudioContext;
  var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;

  var masterVolume = 0.9;
  var LOOKAHEAD = 1.2, PUMP_MS = 150, KEEP_SECONDS = 8;
  var ctx = null, master = null, current = null, unlockedOnce = false, sessionCounter = 0, silentEl = null;
  var noiseBuffers = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  var stats = { plays: 0, previews: 0, lastEventCount: 0, lastTotalBeats: 0, lastTempo: 0, lastSound: null, lastKinds: {}, unlockCalls: 0, endedNaturally: 0, stopped: 0 };

  function buildChain(c) {
    var comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 3.5; comp.attack.value = 0.004; comp.release.value = 0.2;
    var g = c.createGain();
    g.gain.value = masterVolume;
    g.connect(comp);
    comp.connect(c.destination);
    return g;
  }

  function getCtx() {
    if (!ctx && AC) {
      try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { try { ctx = new AC(); } catch (e2) { ctx = null; } }
      if (ctx) master = buildChain(ctx);
    }
    return ctx;
  }

  /* Some browsers have no Web Audio (or block it): every Play says so; note previews say so once. */
  var warnedNoAudio = false;
  function noAudio(always) {
    stats.noAudio = (stats.noAudio || 0) + 1;
    if ((warnedNoAudio && !always) || !SWH.UI || !SWH.UI.toast) return;
    warnedNoAudio = true;
    SWH.UI.toast('This browser has sound turned off, so the music cannot play here. Your writing still works and saves.', 'warn');
  }

  function silentWavUri() {
    var n = 800, buf = new Uint8Array(44 + n), dv = new DataView(buf.buffer);
    function w(o, s) { for (var i = 0; i < s.length; i++) buf[o + i] = s.charCodeAt(i); }
    w(0, 'RIFF'); dv.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, 8000, true); dv.setUint32(28, 8000, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true);
    w(36, 'data'); dv.setUint32(40, n, true);
    for (var i = 0; i < n; i++) buf[44 + i] = 128;
    var bin = '';
    for (var j = 0; j < buf.length; j++) bin += String.fromCharCode(buf[j]);
    return 'data:audio/wav;base64,' + btoa(bin);
  }

  /* Call from a user gesture. Resumes audio and, on iPhone/iPad, asks for the
     "playback" audio session so sound is not muted by the ring/silent switch. */
  function unlock() {
    stats.unlockCalls++;
    var c = getCtx();
    if (!c) return;
    try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) { /* not supported */ }
    // iPhone/iPad can leave the context 'interrupted' (a call, Siri, another app), not only 'suspended'.
    if (c.state !== 'running' && c.resume) { try { var r = c.resume(); if (r && r.catch) r.catch(function () {}); } catch (e) { /* ignore */ } }
    if (!unlockedOnce) {
      unlockedOnce = true;
      try {
        var b = c.createBuffer(1, 1, 22050), src = c.createBufferSource();
        src.buffer = b; src.connect(c.destination); src.start(0);
      } catch (e) { /* ignore */ }
      var isAppleTouch = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && 'ontouchend' in document);
      if (isAppleTouch && !(navigator.audioSession)) {
        try {
          silentEl = new Audio(silentWavUri());
          silentEl.setAttribute('playsinline', '');
          var p = silentEl.play();
          if (p && p.catch) p.catch(function () {});
        } catch (e) { /* ignore */ }
      }
    }
  }

  /* ---------------- Voices ---------------- */
  function osc(c, type, f) { var o = c.createOscillator(); o.type = type; o.frequency.value = f; return o; }
  function noise(c) {
    var b = noiseBuffers && noiseBuffers.get(c);
    if (!b) {
      b = c.createBuffer(1, c.sampleRate, c.sampleRate);
      var d = b.getChannelData(0), seed = 12345;
      for (var i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = (seed / 2147483647) * 2 - 1; }
      if (noiseBuffers) noiseBuffers.set(c, b);
    }
    return b;
  }
  function adsr(param, t, dur, peak, a, d, s, r) {
    param.setValueAtTime(0.0001, t);
    param.linearRampToValueAtTime(peak, t + a);
    param.setTargetAtTime(peak * s, t + a, Math.max(0.01, d / 3));
    var end = t + Math.max(dur, a + 0.01);
    param.setTargetAtTime(0.0001, end, Math.max(0.01, r / 4));
    return end + r + 0.05;
  }
  function run(srcs, t, stopAt) { srcs.forEach(function (s) { s.start(t); s.stop(stopAt); }); return srcs; }

  function leadVoice(c, dest, t, dur, midi, kind) {
    var f = M.midiToFreq(midi), g = c.createGain(), stopAt, srcs;
    g.connect(dest);
    if (kind === 'musicbox') {
      var b1 = osc(c, 'sine', f), b2 = osc(c, 'sine', f * 4), bg = c.createGain();
      bg.gain.value = 0.16;
      b1.connect(g); b2.connect(bg); bg.connect(g);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.32, t + 0.004);
      g.gain.setTargetAtTime(0.0001, t + 0.01, 0.32);
      var rel = t + Math.max(dur, 0.2);
      g.gain.setTargetAtTime(0.0001, rel, 0.06);
      stopAt = rel + 0.4; srcs = [b1, b2];
    } else if (kind === 'reed') {
      var r1 = osc(c, 'square', f), lp = c.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 1500; lp.Q.value = 0.8;
      r1.connect(lp); lp.connect(g);
      stopAt = adsr(g.gain, t, dur, 0.09, 0.02, 0.15, 0.75, 0.08); srcs = [r1];
    } else if (kind === 'synth') {
      var s1 = osc(c, 'sawtooth', f), s2 = osc(c, 'sawtooth', f * 1.006), lp2 = c.createBiquadFilter();
      lp2.type = 'lowpass'; lp2.Q.value = 2;
      lp2.frequency.setValueAtTime(3200, t);
      lp2.frequency.exponentialRampToValueAtTime(1100, t + 0.35);
      s1.connect(lp2); s2.connect(lp2); lp2.connect(g);
      stopAt = adsr(g.gain, t, dur, 0.075, 0.015, 0.25, 0.65, 0.12); srcs = [s1, s2];
    } else if (kind === 'voice') {
      var v1 = osc(c, 'sawtooth', f), vmix = c.createGain(), f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), g2v = c.createGain();
      f1.type = 'bandpass'; f1.frequency.value = 320; f1.Q.value = 4;
      f2.type = 'bandpass'; f2.frequency.value = 800; f2.Q.value = 6;
      g2v.gain.value = 0.45; vmix.gain.value = 1;
      v1.connect(f1); v1.connect(f2); f1.connect(vmix); f2.connect(g2v); g2v.connect(vmix); vmix.connect(g);
      srcs = [v1];
      if (dur > 0.35) {
        var vl = osc(c, 'sine', 5.5), vg = c.createGain();
        vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.008, t + 0.35);
        vl.connect(vg); vg.connect(v1.frequency); srcs.push(vl);
      }
      stopAt = adsr(g.gain, t, dur, 0.55, 0.06, 0.2, 0.85, 0.12);
    } else if (kind === 'piano') {
      var p1 = osc(c, 'triangle', f), p2 = osc(c, 'sine', f * 2), p3 = osc(c, 'sine', f * 3), pg2 = c.createGain(), pg3 = c.createGain();
      pg2.gain.value = 0.3; pg3.gain.value = 0.08;
      p1.connect(g); p2.connect(pg2); pg2.connect(g); p3.connect(pg3); pg3.connect(g);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.3, t + 0.005);
      g.gain.setTargetAtTime(0.06, t + 0.01, 0.35);
      var pe = t + Math.max(dur, 0.1);
      g.gain.setTargetAtTime(0.0001, pe, 0.07);
      stopAt = pe + 0.4; srcs = [p1, p2, p3];
    } else if (kind === 'guitar') {
      var gt = osc(c, 'sawtooth', f), gt2 = osc(c, 'square', f * 1.003), glp = c.createBiquadFilter(), gm = c.createGain();
      gm.gain.value = 0.3;
      glp.type = 'lowpass'; glp.Q.value = 1.5;
      glp.frequency.setValueAtTime(3200, t); glp.frequency.exponentialRampToValueAtTime(700, t + 0.3);
      gt.connect(glp); gt2.connect(gm); gm.connect(glp); glp.connect(g);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.004);
      g.gain.setTargetAtTime(0.03, t + 0.01, 0.28);
      var ge = t + Math.max(dur, 0.1);
      g.gain.setTargetAtTime(0.0001, ge, 0.06);
      stopAt = ge + 0.35; srcs = [gt, gt2];
    } else {
      var fo = osc(c, 'triangle', f), fs = osc(c, 'sine', f * 2), gs = c.createGain();
      gs.gain.value = 0.12;
      fo.connect(g); fs.connect(gs); gs.connect(g);
      srcs = [fo, fs];
      if (dur > 0.45) {
        var lfo = osc(c, 'sine', 5.2), lg = c.createGain();
        lg.gain.setValueAtTime(0, t);
        lg.gain.linearRampToValueAtTime(f * 0.006, t + 0.4);
        lfo.connect(lg); lg.connect(fo.frequency);
        srcs.push(lfo);
      }
      stopAt = adsr(g.gain, t, dur, 0.26, 0.03, 0.2, 0.7, 0.12);
    }
    return run(srcs, t, stopAt);
  }

  function chordVoice(c, dest, t, dur, midis, style, dir) {
    var all = [];
    var order = dir === 'up' ? midis.slice().reverse() : midis;
    order.forEach(function (m, i) {
      var f = M.midiToFreq(m), g = c.createGain(), os, stopAt, tt = t;
      g.connect(dest);
      if (style === 'strum') {
        tt = t + i * 0.018;
        var o1 = osc(c, 'sawtooth', f), o2 = osc(c, 'triangle', f * 2.001), mix = c.createGain(), lp = c.createBiquadFilter();
        mix.gain.value = 0.5;
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(2600, tt);
        lp.frequency.exponentialRampToValueAtTime(700, tt + 0.4);
        o1.connect(lp); o2.connect(mix); mix.connect(lp); lp.connect(g);
        g.gain.setValueAtTime(0.0001, tt);
        g.gain.linearRampToValueAtTime(0.07, tt + 0.006);
        g.gain.setTargetAtTime(0.02, tt + 0.01, 0.18);
        g.gain.setTargetAtTime(0.0001, tt + dur, 0.05);
        stopAt = tt + dur + 0.3; os = [o1, o2];
      } else if (style === 'organ') {
        var o1o = osc(c, 'sine', f), o2o = osc(c, 'sine', f * 2), o3o = osc(c, 'sine', f * 3), og2 = c.createGain(), og3 = c.createGain();
        og2.gain.value = 0.5; og3.gain.value = 0.22;
        o1o.connect(g); o2o.connect(og2); og2.connect(g); o3o.connect(og3); og3.connect(g);
        stopAt = adsr(g.gain, t, dur, 0.05, 0.02, 0.1, 1, 0.08); os = [o1o, o2o, o3o];
      } else if (style === 'pad') {
        var p1 = osc(c, 'sawtooth', f * 0.997), p2 = osc(c, 'sawtooth', f * 1.003), lpp = c.createBiquadFilter();
        lpp.type = 'lowpass'; lpp.frequency.value = 900; lpp.Q.value = 0.7;
        p1.connect(lpp); p2.connect(lpp); lpp.connect(g);
        stopAt = adsr(g.gain, t, dur, 0.04, 0.25, 0.3, 0.85, 0.35); os = [p1, p2];
      } else {
        var k1 = osc(c, 'triangle', f), k2 = osc(c, 'sine', f * 2), kg = c.createGain();
        kg.gain.value = 0.25;
        k1.connect(g); k2.connect(kg); kg.connect(g);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.11, t + 0.006);
        g.gain.setTargetAtTime(0.035, t + 0.01, 0.3);
        g.gain.setTargetAtTime(0.0001, t + dur, 0.08);
        stopAt = t + dur + 0.45; os = [k1, k2];
      }
      run(os, tt, stopAt);
      all = all.concat(os);
    });
    return all;
  }

  function arpVoice(c, dest, t, dur, midi) {
    var f = M.midiToFreq(midi), g = c.createGain(), o1 = osc(c, 'sine', f), o2 = osc(c, 'triangle', f * 2), g2 = c.createGain();
    g2.gain.value = 0.3;
    g.connect(dest); o1.connect(g); o2.connect(g2); g2.connect(g);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.004);
    g.gain.setTargetAtTime(0.0001, t + 0.01, 0.22);
    return run([o1, o2], t, t + Math.max(dur, 0.2) + 0.9);
  }

  function bassVoice(c, dest, t, dur, midi) {
    var f = M.midiToFreq(midi), g = c.createGain(), o1 = osc(c, 'triangle', f), o2 = osc(c, 'sine', f), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 700;
    g.connect(dest); o1.connect(lp); o2.connect(lp); lp.connect(g);
    var stopAt = adsr(g.gain, t, dur, 0.2, 0.01, 0.2, 0.7, 0.08);
    return run([o1, o2], t, stopAt);
  }

  function noiseHit(c, dest, t, hp, peak, tau, len) {
    var src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = noise(c);
    f.type = 'highpass'; f.frequency.value = hp;
    src.connect(f); f.connect(g); g.connect(dest);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.002);
    g.gain.setTargetAtTime(0.0001, t + 0.004, tau);
    src.start(t, (Math.abs(Math.sin(t * 91.7)) * 0.8));
    src.stop(t + len);
    return [src];
  }

  function drumVoice(c, dest, t, sound) {
    if (sound === 'kick') {
      var o = c.createOscillator(), g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      o.connect(g); g.connect(dest);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.7, t + 0.003);
      g.gain.setTargetAtTime(0.0001, t + 0.01, 0.09);
      return run([o], t, t + 0.45);
    }
    if (sound === 'snare') {
      var srcs = noiseHit(c, dest, t, 1800, 0.28, 0.05, 0.3);
      var b = osc(c, 'triangle', 190), bg = c.createGain();
      b.connect(bg); bg.connect(dest);
      bg.gain.setValueAtTime(0.0001, t);
      bg.gain.linearRampToValueAtTime(0.15, t + 0.002);
      bg.gain.setTargetAtTime(0.0001, t + 0.004, 0.03);
      return srcs.concat(run([b], t, t + 0.2));
    }
    return noiseHit(c, dest, t, 7000, 0.08, 0.015, 0.12);
  }

  function clickVoice(c, dest, t, accent) {
    var o = osc(c, 'sine', accent ? 2200 : 1600), g = c.createGain();
    o.connect(g); g.connect(dest);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(accent ? 0.18 : 0.11, t + 0.002);
    g.gain.setTargetAtTime(0.0001, t + 0.004, 0.012);
    return run([o], t, t + 0.08);
  }

  function tickVoice(c, dest, t) {
    var o = osc(c, 'sine', 820), o2 = osc(c, 'triangle', 1640), g = c.createGain(), g2 = c.createGain();
    g2.gain.value = 0.4;
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(dest);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.25, t + 0.002);
    g.gain.setTargetAtTime(0.0001, t + 0.004, 0.03);
    return run([o, o2], t, t + 0.18);
  }

  /* One gain per part so the mixer can balance melody, chords, bass and drums. */
  function makeParts(c, out, mix) {
    mix = mix || {};
    var parts = { other: out };
    ['lead', 'chords', 'bass', 'drums'].forEach(function (p) {
      var g = c.createGain();
      var base = M.DEFAULT_MIX[p];
      var v = mix[p] == null ? base : mix[p];
      g.gain.value = base ? v / base : 1;
      g.connect(out);
      parts[p] = g;
    });
    return parts;
  }
  var PART_OF = { lead: 'lead', chord: 'chords', arp: 'chords', bass: 'bass', drum: 'drums' };

  function scheduleEvent(c, parts, ev, t, spb, sound) {
    var d = (ev.dur || 0) * spb;
    var dest = parts[PART_OF[ev.kind]] || parts.other || parts;
    switch (ev.kind) {
      case 'lead': return leadVoice(c, dest, t, Math.max(0.06, d - 0.025), ev.midi, sound.lead);
      case 'chord': return chordVoice(c, dest, t, Math.max(0.08, d - 0.02), ev.midis, ev.style, ev.dir);
      case 'arp': return arpVoice(c, dest, t, d, ev.midi);
      case 'bass': return bassVoice(c, dest, t, Math.max(0.08, d - 0.03), ev.midi);
      case 'drum': return drumVoice(c, dest, t, ev.sound);
      case 'click': return clickVoice(c, dest, t, ev.accent);
      case 'tick': return tickVoice(c, dest, t);
    }
    return [];
  }

  /* ---------------- Playback ---------------- */
  function finish(session, stopped, error) {
    if (session.done) return;
    session.done = true;
    clearTimeout(session.wake);
    if (session.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(session.raf);
    clearTimeout(session.timer);
    clearInterval(session.pump);
    var c = session.ctx, now = c.currentTime;
    if (stopped) {
      stats.stopped++;
      try { session.bus.gain.setTargetAtTime(0.0001, now, 0.02); } catch (e) { /* ignore */ }
      session.batches.forEach(function (bt) { bt.srcs.forEach(function (s) { try { s.stop(now + 0.12); } catch (e) { /* already stopped */ } }); });
    } else {
      stats.endedNaturally++;
    }
    setTimeout(function () { try { session.bus.disconnect(); } catch (e) { /* ignore */ } }, stopped ? 400 : 2500);
    if (current === session) current = null;
    if (session.opts.onEnd) { try { session.opts.onEnd(error ? { stopped: stopped, error: error } : { stopped: stopped }); } catch (e) { console.error(e); } }
  }

  function play(rendered, opts) {
    opts = opts || {};
    stop();
    var c = getCtx();
    if (!c) { noAudio(true); if (opts.onEnd) opts.onEnd({ stopped: true, error: 'no-audio' }); return null; }
    unlock();
    var tempo = opts.tempo || 92, spb = 60 / tempo;
    var from = Math.max(0, opts.fromBeat || 0);
    var sound = Object.assign({}, rendered.sound || {}, opts.sound || {});
    var bus = c.createGain();
    bus.connect(master);
    var parts = makeParts(c, bus, opts.mix || rendered.mix);
    var t0 = c.currentTime + 0.08;
    var kinds = {}, count = 0, held = [];
    var queue = rendered.events.filter(function (ev) {
      if (ev.beat < from - 1e-6) {
        // Starting partway through: a note or chord still sounding at the start point plays its remaining part.
        if (ev.dur && ev.kind !== 'drum' && ev.beat + ev.dur > from + 1e-6) held.push(Object.assign({}, ev, { beat: from, dur: ev.beat + ev.dur - from }));
        return false;
      }
      kinds[ev.kind] = (kinds[ev.kind] || 0) + 1;
      count++;
      return true;
    });
    if (held.length) {
      held.forEach(function (ev) { kinds[ev.kind] = (kinds[ev.kind] || 0) + 1; count++; });
      queue = held.concat(queue); // still in time order: every held event starts at the start point
    }
    stats.plays++;
    stats.lastEventCount = count;
    stats.lastTotalBeats = rendered.totalBeats;
    stats.lastTempo = tempo;
    stats.lastSound = sound;
    stats.lastKinds = kinds;
    stats.lastFrom = from;
    var session = { id: ++sessionCounter, ctx: c, t0: t0, from: from, spb: spb, total: rendered.totalBeats, bus: bus, batches: [], opts: opts, done: false, next: 0 };
    /* Look-ahead scheduling: create sound nodes only for the next moment of
       music, so long songs start instantly and use little memory on phones. */
    function pump() {
      if (session.done) return;
      var horizon = c.currentTime + LOOKAHEAD;
      var batch = null;
      while (session.next < queue.length) {
        var ev = queue[session.next];
        var t = t0 + (ev.beat - from) * spb;
        if (t > horizon) break;
        var made = scheduleEvent(c, parts, ev, t, spb, sound);
        if (!batch) { batch = { t: t, srcs: [] }; session.batches.push(batch); }
        for (var i = 0; i < made.length; i++) batch.srcs.push(made[i]);
        session.next++;
      }
      stats.scheduledAhead = session.next;
      // Forget batches that have certainly finished sounding.
      while (session.batches.length && session.batches[0].t < c.currentTime - KEEP_SECONDS) session.batches.shift();
    }
    session.pump = setInterval(pump, PUMP_MS);
    pump();
    var endT = t0 + (rendered.totalBeats - from) * spb;
    function checkEnd() {
      if (session.done) return;
      if (c.currentTime >= endT) finish(session, false);
      else session.timer = setTimeout(checkEnd, Math.max(40, (endT - c.currentTime) * 1000 + 30));
    }
    session.timer = setTimeout(checkEnd, Math.max(40, (endT - c.currentTime) * 1000 + 30));
    function tick() {
      if (session.done) return;
      var beat = from + Math.max(0, (c.currentTime - t0) / spb);
      if (opts.onProgress) { try { opts.onProgress(Math.min(beat, rendered.totalBeats - 1e-6)); } catch (e) { console.error(e); } }
      if (c.currentTime >= endT) { finish(session, false); return; }
      pump();
      session.raf = requestAnimationFrame(tick);
    }
    session.raf = requestAnimationFrame(tick);
    current = session;
    /* If the device still has sound paused a second later (for example after a phone call on
       iPhone), stop cleanly so the Play buttons reset instead of waiting forever. */
    if (c.state !== 'running') {
      session.wake = setTimeout(function () {
        if (session.done || c.state === 'running') return;
        stats.suspendedPlays = (stats.suspendedPlays || 0) + 1;
        finish(session, true, 'suspended');
        if (SWH.UI && SWH.UI.toast) SWH.UI.toast('The device has paused sound (maybe a call or another app). Tap Play again to try.', 'warn');
      }, 1000);
    }
    return session;
  }

  function stop() { if (current) finish(current, true); }
  function isPlaying() { return !!current; }
  function currentBeat() {
    if (!current) return null;
    return current.from + Math.max(0, (current.ctx.currentTime - current.t0) / current.spb);
  }

  function previewNote(midi, lead, durSec) {
    var c = getCtx();
    stats.lastPreview = { midi: midi };
    if (!c) { noAudio(); return; }
    unlock();
    stats.previews++;
    leadVoice(c, master, c.currentTime + 0.02, durSec || 0.35, midi, lead || 'flute');
  }

  function previewChord(name, style, key) {
    var c = getCtx();
    var off = key ? M.keyInfo(key).offset : 0;
    var midis = M.voiceChord(name).map(function (m) { return m + off; });
    stats.lastPreview = { chord: name, midis: midis };
    if (!c) { noAudio(); return; }
    unlock();
    stats.previews++;
    if (!midis.length) return;
    var t = c.currentTime + 0.02;
    if (style === 'arp') {
      midis.concat([midis[0] + 12]).forEach(function (m, i) { arpVoice(c, master, t + i * 0.12, 0.3, m); });
    } else {
      chordVoice(c, master, t, style === 'pad' ? 1.4 : 1.1, midis, style || 'piano', 'down');
    }
    bassVoice(c, master, t, 1.0, M.bassNote(name) + off);
  }

  /* ---------------- Offline rendering (tests & verification) ---------------- */
  function renderOffline(rendered, opts) {
    opts = opts || {};
    if (!OAC) return Promise.reject(new Error('OfflineAudioContext is not supported here.'));
    var tempo = opts.tempo || 92, spb = 60 / tempo, sr = opts.sampleRate || 22050;
    var frames = Math.ceil((rendered.totalBeats * spb + 1.5) * sr);
    var mix = opts.mix || rendered.mix;
    var sound = Object.assign({}, rendered.sound || {}, opts.sound || {});
    /* One offline context holding every note of a long song rendered very slowly in Chromium (an 88 s
       song took 90 s; in 2 s chunks, 19 s). So render the notes in short chunks and add them up (the
       per-part gains are linear), then run the master gain and compressor once over the whole mix. */
    var CHUNK = 2, chunks = [];
    /* opts.isCancelled() is checked between chunks, so a long render can be stopped part way. */
    function checkCancel() {
      if (opts.isCancelled && opts.isCancelled()) { var err = new Error('Rendering was cancelled.'); err.cancelled = true; throw err; }
    }
    rendered.events.forEach(function (ev) {
      var t = 0.05 + ev.beat * spb, k = Math.floor(t / CHUNK);
      (chunks[k] = chunks[k] || { start: k * CHUNK, end: 0, evs: [] }).evs.push(ev);
      chunks[k].end = Math.max(chunks[k].end, t + (ev.dur || 0) * spb + 1.5); // longest release tail is under 1.5 s
    });
    var raw = new Float32Array(frames);
    var count = chunks.filter(Boolean).length, finished = 0;
    var done = chunks.reduce(function (p, ch) {
      return !ch ? p : p.then(function () {
        checkCancel();
        var oc = new OAC(1, Math.max(1, Math.ceil((ch.end - ch.start) * sr)), sr);
        var parts = makeParts(oc, oc.destination, mix);
        ch.evs.forEach(function (ev) { scheduleEvent(oc, parts, ev, 0.05 + ev.beat * spb - ch.start, spb, sound); });
        return startRendering(oc).then(function (buf) {
          var d = buf.getChannelData(0), off = Math.round(ch.start * sr), n = Math.min(d.length, frames - off);
          for (var i = 0; i < n; i++) raw[off + i] += d[i];
          if (opts.onProgress) opts.onProgress(++finished / (count + 1)); // the final mix pass is the last step
        });
      });
    }, Promise.resolve());
    return done.then(function () {
      checkCancel();
      var oc = new OAC(1, frames, sr), buf = oc.createBuffer(1, frames, sr), src = oc.createBufferSource();
      buf.getChannelData(0).set(raw);
      src.buffer = buf;
      src.connect(buildChain(oc));
      src.start(0);
      return startRendering(oc);
    });
  }
  function startRendering(oc) {
    return new Promise(function (resolve, reject) {
      oc.oncomplete = function (e) { resolve(e.renderedBuffer); };
      var p = oc.startRendering();
      if (p && p.then) p.then(resolve, reject);
    });
  }

  function analyze(buffer, windowSec) {
    var d = buffer.getChannelData(0), sr = buffer.sampleRate, w = Math.max(1, Math.round((windowSec || 0.25) * sr));
    var windows = [], total = 0, peak = 0;
    for (var i = 0; i < d.length; i += w) {
      var s = 0, end = Math.min(d.length, i + w);
      for (var j = i; j < end; j++) { var v = d[j]; s += v * v; if (Math.abs(v) > peak) peak = Math.abs(v); }
      total += s;
      windows.push(Math.sqrt(s / (end - i)));
    }
    return { duration: buffer.duration, rms: Math.sqrt(total / d.length), peak: peak, windows: windows };
  }

  /* Render the song to a 44.1 kHz WAV file (a Blob). */
  function renderWav(rendered, opts) {
    opts = Object.assign({ sampleRate: 44100 }, opts || {});
    return renderOffline(rendered, opts).then(function (buf) {
      var bytes = M.encodeWav(buf.getChannelData(0), buf.sampleRate);
      return new Blob([bytes], { type: 'audio/wav' });
    });
  }

  function setVolume(v) {
    masterVolume = Math.max(0, Math.min(1, Number(v)));
    if (master && ctx) master.gain.setTargetAtTime(masterVolume, ctx.currentTime, 0.02);
  }

  SWH.Audio = {
    supported: !!AC,
    unlock: unlock, play: play, stop: stop, isPlaying: isPlaying, currentBeat: currentBeat,
    previewNote: previewNote, previewChord: previewChord,
    renderOffline: renderOffline, renderWav: renderWav, analyze: analyze, stats: stats, setVolume: setVolume,
    state: function () { return ctx ? ctx.state : 'none'; }
  };
})();
