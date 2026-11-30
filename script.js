'use strict';

(function () {
  const KEY = 'm3-todo-v2';
  const PREFS = 'm3-todo-v2-prefs';
  const LEAVE_MS = 380;
  const $ = (id) => document.getElementById(id);

  const el = {
    list: $('list'), empty: $('empty'), emptyTxt: $('empty-txt'), count: $('count'), countLabel: $('count-label'),
    prog: $('prog'), progFill: $('prog-fill'), today: $('today'),
    net: $('net'), netIco: $('net-ico'), netTxt: $('net-txt'),
    notif: $('btn-notif'), speak: $('btn-speak'), focus: $('btn-focus'),
    dlg: $('dlg'), title: $('in-title'), loc: $('btn-loc'), locInfo: $('loc-info'),
    rec: $('btn-rec'), prev: $('aud-prev'), save: $('btn-save'), snack: $('snack')
  };

  let tasks = [];
  let prefs = { notif: true };
  let filter = 'all';
  let focusOn = false;
  let draft = { loc: null, audio: null };
  let recorder = null;
  let recording = false;
  let snackTimer = null;

  /* ---------- Utilidades ---------- */
  function ms(name) {
    const s = document.createElement('span');
    s.className = 'ms';
    s.textContent = name;
    return s;
  }

  function setToggle(btn, on, iconOn, iconOff, textOn, textOff) {
    btn.setAttribute('aria-pressed', String(on));
    btn.querySelector('.ms').textContent = on ? iconOn : iconOff;
    btn.querySelector('.lbl').textContent = on ? textOn : textOff;
  }

  function toast(msg, type) {
    try {
      const icons = { err: 'error', ok: 'check_circle', info: 'info' };
      const kind = type || 'info';
      el.snack.className = 'snack ' + (kind === 'info' ? '' : kind);
      el.snack.replaceChildren(ms(icons[kind] || 'info'), document.createTextNode(msg));
      if (typeof el.snack.showPopover === 'function') {
        if (el.snack.matches(':popover-open')) el.snack.hidePopover();
        el.snack.showPopover();
      } else {
        el.snack.style.display = 'flex';
      }
      clearTimeout(snackTimer);
      snackTimer = setTimeout(hideToast, 3800);
    } catch (e) { /* toast nunca deve quebrar o app */ }
  }

  function hideToast() {
    try {
      if (typeof el.snack.hidePopover === 'function') { if (el.snack.matches(':popover-open')) el.snack.hidePopover(); }
      else el.snack.style.display = 'none';
    } catch (e) { /* ignora */ }
  }

  /* ---------- Ripple ---------- */
  document.addEventListener('pointerdown', (e) => {
    try {
      const t = e.target.closest && e.target.closest('.ripple');
      if (!t || t.disabled) return;
      const r = t.getBoundingClientRect();
      const d = Math.max(r.width, r.height) * 2.2;
      const s = document.createElement('span');
      s.className = 'rip';
      s.style.cssText = 'width:' + d + 'px;height:' + d + 'px;left:' + (e.clientX - r.left - d / 2) + 'px;top:' + (e.clientY - r.top - d / 2) + 'px';
      t.appendChild(s);
      s.addEventListener('animationend', () => s.remove());
    } catch (err) { /* efeito visual opcional */ }
  });

  /* ---------- 1. LocalStorage ---------- */
  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(KEY) || '[]');
      tasks = Array.isArray(data) ? data : [];
    } catch (e) { tasks = []; toast('Não foi possível ler as tarefas salvas.', 'err'); }
    try {
      const p = JSON.parse(localStorage.getItem(PREFS) || '{}');
      if (p && typeof p.notif === 'boolean') prefs.notif = p.notif;
    } catch (e) { /* usa padrão */ }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(tasks)); return true; }
    catch (e) { toast('Armazenamento cheio ou bloqueado. Alterações não foram salvas.', 'err'); return false; }
  }

  function savePrefs() {
    try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch (e) { /* ignora */ }
  }

  /* ---------- 2. Vibration ---------- */
  function vibrate(p) {
    try { if ('vibrate' in navigator) navigator.vibrate(p); } catch (e) { /* sem suporte */ }
  }

  /* ---------- 3. SpeechSynthesis ---------- */
  function paintSpeak(on) {
    setToggle(el.speak, on, 'stop_circle', 'volume_up', 'Parar leitura', 'Ouvir tarefas');
  }

  function toggleSpeak() {
    try {
      if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
        toast('Seu navegador não suporta leitura em voz alta.', 'err');
        return;
      }
      vibrate(15);
      if (el.speak.getAttribute('aria-pressed') === 'true') {
        window.speechSynthesis.cancel();
        paintSpeak(false);
        return;
      }
      const pend = tasks.filter((t) => !t.done);
      const text = pend.length
        ? 'Você tem ' + pend.length + (pend.length === 1 ? ' tarefa pendente. ' : ' tarefas pendentes. ') +
          pend.map((t, i) => (i + 1) + '. ' + t.title + '.').join(' ')
        : 'Você não tem tarefas pendentes.';
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'pt-BR';
      try {
        const v = window.speechSynthesis.getVoices().find((x) => /^pt/i.test(x.lang));
        if (v) u.voice = v;
      } catch (e) { /* usa voz padrão */ }
      u.onend = () => paintSpeak(false);
      u.onerror = () => paintSpeak(false);
      window.speechSynthesis.speak(u);
      paintSpeak(true);
    } catch (e) {
      paintSpeak(false);
      toast('Erro ao usar a síntese de voz.', 'err');
    }
  }

  /* ---------- 4. Notifications ---------- */
  function notifSupported() { return 'Notification' in window; }
  function notifActive() { return notifSupported() && Notification.permission === 'granted' && prefs.notif; }

  function paintNotif() {
    setToggle(el.notif, notifActive(), 'notifications_active', 'notifications_off', 'Notificações ativadas', 'Notificações desativadas');
  }

  function notify(title, body) {
    try {
      if (notifActive() && document.hidden) new Notification(title, { body: body });
    } catch (e) { /* alguns navegadores móveis exigem service worker: silencioso */ }
  }

  async function toggleNotif() {
    try {
      vibrate(15);
      if (!notifSupported()) { toast('Notificações não são suportadas neste navegador.', 'err'); return; }
      if (Notification.permission === 'denied') {
        paintNotif();
        toast('Notificações bloqueadas. Libere nas configurações do navegador.', 'err');
        return;
      }
      if (Notification.permission === 'default') {
        const res = await Notification.requestPermission();
        if (res !== 'granted') { paintNotif(); toast('Permissão de notificação não concedida.', 'err'); return; }
        prefs.notif = true;
      } else {
        prefs.notif = !prefs.notif;
      }
      savePrefs();
      paintNotif();
      toast(prefs.notif ? 'Notificações ativadas.' : 'Notificações desativadas.', prefs.notif ? 'ok' : 'info');
    } catch (e) {
      paintNotif();
      toast('Não foi possível alterar as notificações.', 'err');
    }
  }

  /* ---------- Modo foco (Fullscreen opcional) ---------- */
  function paintFocus() {
    document.body.classList.toggle('focus', focusOn);
    setToggle(el.focus, focusOn, 'fullscreen_exit', 'fullscreen', 'Modo foco ligado', 'Modo foco desligado');
  }

  async function toggleFocus() {
    focusOn = !focusOn;
    vibrate(15);
    paintFocus();
    try {
      if (focusOn && document.fullscreenEnabled && !document.fullscreenElement) await document.documentElement.requestFullscreen();
      else if (!focusOn && document.fullscreenElement) await document.exitFullscreen();
    } catch (e) {
      toast('Tela cheia indisponível. Modo foco ativo sem ela.', 'info');
    }
  }

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && focusOn) { focusOn = false; paintFocus(); }
  });

  /* ---------- 5. MediaRecorder ---------- */
  function paintRec() {
    el.rec.classList.toggle('rec', recording);
    if (recording) setToggle(el.rec, true, 'stop', 'mic', 'Parar gravação', 'Gravar nota');
    else if (draft.audio) setToggle(el.rec, true, 'mic', 'mic', 'Nota gravada · regravar', 'Gravar nota');
    else setToggle(el.rec, false, 'mic', 'mic', 'Gravar nota', 'Gravar nota');
  }

  function blobToDataURL(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }

  async function toggleRecording() {
    try {
      vibrate(20);
      if (recording && recorder) { recorder.stop(); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
        toast('Gravação de áudio não suportada neste navegador.', 'err');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      const rec = new MediaRecorder(stream);
      recorder = rec;
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onerror = () => {
        stream.getTracks().forEach((t) => t.stop());
        recording = false; paintRec();
        toast('Erro durante a gravação.', 'err');
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        recording = false;
        try {
          if (chunks.length) {
            draft.audio = await blobToDataURL(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
            el.prev.src = draft.audio;
            el.prev.hidden = false;
            toast('Nota de áudio gravada.', 'ok');
          }
        } catch (e) { toast('Não foi possível processar o áudio.', 'err'); }
        paintRec();
      };
      rec.start();
      recording = true;
      paintRec();
    } catch (e) {
      recording = false; paintRec();
      toast(e && e.name === 'NotAllowedError' ? 'Permissão de microfone negada.' : 'Microfone indisponível.', 'err');
    }
  }

  function stopRecordingIfActive() {
    try { if (recording && recorder && recorder.state === 'recording') recorder.stop(); } catch (e) { recording = false; }
  }

  /* ---------- 6. Geolocation ---------- */
  function paintLoc() {
    setToggle(el.loc, !!draft.loc, 'location_on', 'location_off', 'Local registrado', 'Sem local');
    if (draft.loc) {
      el.locInfo.textContent = 'Coordenadas: ' + draft.loc.lat + ', ' + draft.loc.lng + ' (±' + draft.loc.acc + ' m)';
      el.locInfo.hidden = false;
    } else {
      el.locInfo.hidden = true;
    }
  }

  async function toggleLoc() {
    vibrate(20);
    if (draft.loc) { draft.loc = null; paintLoc(); return; }
    el.loc.disabled = true;
    try {
      if (!('geolocation' in navigator)) throw new Error('unsupported');
      const p = await new Promise((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }));
      draft.loc = {
        lat: Number(p.coords.latitude.toFixed(5)),
        lng: Number(p.coords.longitude.toFixed(5)),
        acc: Math.round(p.coords.accuracy)
      };
      paintLoc();
      toast('Localização registrada.', 'ok');
    } catch (e) {
      toast(e && e.message === 'unsupported' ? 'Geolocalização não suportada.'
        : e && e.code === 1 ? 'Permissão de localização negada.'
        : 'Não foi possível obter sua localização.', 'err');
    } finally {
      el.loc.disabled = false;
    }
  }

  /* ---------- 7. Network Information ---------- */
  function paintNet(announce) {
    let online = true;
    try { online = navigator.onLine !== false; } catch (e) { /* assume online */ }
    let type = '';
    try {
      const c = navigator.connection;
      if (online && c && c.effectiveType) type = ' · ' + c.effectiveType;
    } catch (e) { /* opcional */ }
    el.net.classList.toggle('is-on', online);
    el.net.classList.toggle('is-off', !online);
    el.netIco.textContent = online ? 'wifi' : 'wifi_off';
    el.netTxt.textContent = online ? 'Online' + type : 'Offline';
    if (announce) toast(online ? 'Conexão restabelecida.' : 'Você está offline. As tarefas continuam salvas.', online ? 'ok' : 'err');
  }

  /* ---------- Tarefas / UI ---------- */
  function matches(t) { return filter === 'all' || (filter === 'done' ? t.done : !t.done); }

  function updateHero() {
    const total = tasks.length;
    const done = tasks.filter((t) => t.done).length;
    const pend = total - done;
    const pct = total ? Math.round((done / total) * 100) : 0;
    if (el.count.textContent !== String(pend)) {
      el.count.textContent = pend;
      el.count.classList.remove('bump');
      void el.count.offsetWidth;
      el.count.classList.add('bump');
    }
    el.countLabel.textContent = pend === 1 ? 'pendente' : 'pendentes';
    el.progFill.style.width = pct + '%';
    el.prog.setAttribute('aria-valuenow', String(pct));
  }

  function updateEmpty() {
    const visible = el.list.querySelectorAll('.item:not(.leaving)').length;
    el.empty.hidden = visible > 0;
    el.emptyTxt.textContent = !tasks.length ? 'Nenhuma tarefa ainda. Toque em "Nova tarefa" para começar.'
      : filter === 'done' ? 'Nenhuma tarefa concluída ainda.' : 'Tudo em dia. Nenhuma pendência!';
  }

  function buildItem(t, index) {
    const li = document.createElement('li');
    li.className = 'item enter' + (t.done ? ' done' : '');
    li.dataset.id = t.id;
    li.style.setProperty('--i', String(Math.min(index || 0, 8)));
    li.addEventListener('animationend', (e) => { if (e.target === li) li.classList.remove('enter'); });

    const inner = document.createElement('div');
    inner.className = 'inner';
    const card = document.createElement('article');
    card.className = 'card';

    const check = document.createElement('button');
    check.className = 'check ripple';
    check.setAttribute('aria-label', t.done ? 'Marcar como pendente' : 'Concluir tarefa');
    check.appendChild(ms('check'));
    check.addEventListener('click', () => toggleTask(t.id));

    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = t.title;

    const del = document.createElement('button');
    del.className = 'del ripple';
    del.setAttribute('aria-label', 'Excluir tarefa');
    del.appendChild(ms('delete'));
    del.addEventListener('click', () => removeTask(t.id));

    card.append(check, title, del);

    if (t.loc) {
      const meta = document.createElement('div');
      meta.className = 'meta';
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.append(ms('location_on'), document.createTextNode(t.loc.lat + ', ' + t.loc.lng));
      meta.appendChild(tag);
      card.appendChild(meta);
    }
    if (t.audio) {
      const a = document.createElement('audio');
      a.controls = true;
      a.preload = 'none';
      a.src = t.audio;
      card.appendChild(a);
    }
    inner.appendChild(card);
    li.appendChild(inner);
    return li;
  }

  function render() {
    el.list.replaceChildren();
    tasks.filter(matches).forEach((t, i) => el.list.appendChild(buildItem(t, i)));
    updateHero();
    updateEmpty();
  }

  function dropNode(li) {
    li.classList.remove('enter');
    li.classList.add('leaving');
    updateEmpty();
    setTimeout(() => { li.remove(); updateEmpty(); }, LEAVE_MS + 40);
  }

  function nodeFor(id) {
    return Array.prototype.find.call(el.list.children, (n) => n.dataset.id === id) || null;
  }

  function toggleTask(id) {
    const t = tasks.find((x) => x.id === id);
    if (!t) return;
    t.done = !t.done;
    save();
    vibrate(t.done ? [30, 40, 30] : 20);
    const li = nodeFor(id);
    if (li) {
      li.classList.remove('enter');
      li.classList.toggle('done', t.done);
      li.querySelector('.check').setAttribute('aria-label', t.done ? 'Marcar como pendente' : 'Concluir tarefa');
      if (!matches(t)) setTimeout(() => dropNode(li), 450);
    }
    updateHero();
    if (t.done) notify('Tarefa concluída', t.title);
  }

  function removeTask(id) {
    vibrate(25);
    tasks = tasks.filter((t) => t.id !== id);
    save();
    const li = nodeFor(id);
    if (li) dropNode(li);
    updateHero();
  }

  /* ---------- Diálogo ---------- */
  function openSheet() {
    vibrate(20);
    draft = { loc: null, audio: null };
    el.title.value = '';
    el.prev.hidden = true;
    el.prev.removeAttribute('src');
    recording = false;
    paintLoc();
    paintRec();
    try { el.dlg.classList.remove('closing'); el.dlg.showModal(); }
    catch (e) { el.dlg.setAttribute('open', ''); }
    setTimeout(() => { try { el.title.focus(); } catch (e) { /* ignora */ } }, 150);
  }

  function closeSheet() {
    stopRecordingIfActive();
    if (!el.dlg.open) return;
    el.dlg.classList.add('closing');
    setTimeout(() => {
      try { el.dlg.close(); } catch (e) { el.dlg.removeAttribute('open'); }
      el.dlg.classList.remove('closing');
    }, 230);
  }

  function saveTask() {
    const title = el.title.value.trim();
    if (!title) { vibrate([20, 40, 20]); toast('Digite o nome da tarefa.', 'err'); el.title.focus(); return; }
    if (recording) { toast('Pare a gravação antes de salvar.', 'err'); return; }
    const t = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title: title, done: false, loc: draft.loc, audio: draft.audio, created: Date.now()
    };
    tasks.unshift(t);
    if (!save()) { tasks.shift(); return; }
    closeSheet();
    setTimeout(() => {
      if (matches(t)) el.list.prepend(buildItem(t, 0));
      updateHero();
      updateEmpty();
      vibrate(30);
      toast('Tarefa criada.', 'ok');
      notify('Tarefa criada', title);
    }, 240);
  }

  /* ---------- Inicialização ---------- */
  function setFilter(f) {
    filter = f;
    document.querySelectorAll('#seg button').forEach((b) => b.classList.toggle('on', b.dataset.f === f));
    render();
  }

  function init() {
    try { el.today.textContent = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }); }
    catch (e) { /* opcional */ }
    if (typeof el.snack.showPopover !== 'function') el.snack.style.display = 'none';

    load();
    render();
    paintNotif();
    paintFocus();
    paintSpeak(false);
    paintNet(false);

    window.addEventListener('online', () => paintNet(true));
    window.addEventListener('offline', () => paintNet(true));
    try { if (navigator.connection && navigator.connection.addEventListener) navigator.connection.addEventListener('change', () => paintNet(false)); }
    catch (e) { /* opcional */ }
    try {
      if (navigator.permissions && navigator.permissions.query && notifSupported()) {
        navigator.permissions.query({ name: 'notifications' }).then((s) => { s.onchange = paintNotif; }).catch(() => {});
      }
    } catch (e) { /* opcional */ }

    document.addEventListener('visibilitychange', () => {
      try {
        if (document.hidden) {
          save();
          stopRecordingIfActive();
          if ('speechSynthesis' in window) { window.speechSynthesis.cancel(); paintSpeak(false); }
        } else {
          paintNet(false);
          paintNotif();
        }
      } catch (e) { /* não derruba o app */ }
    });

    $('fab').addEventListener('click', openSheet);
    $('btn-cancel').addEventListener('click', closeSheet);
    el.save.addEventListener('click', saveTask);
    el.loc.addEventListener('click', toggleLoc);
    el.rec.addEventListener('click', toggleRecording);
    el.speak.addEventListener('click', toggleSpeak);
    el.notif.addEventListener('click', toggleNotif);
    el.focus.addEventListener('click', toggleFocus);
    el.title.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveTask(); });
    el.dlg.addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(); });
    el.dlg.addEventListener('click', (e) => { if (e.target === el.dlg) closeSheet(); });
    document.querySelectorAll('#seg button').forEach((b) => b.addEventListener('click', () => { vibrate(10); setFilter(b.dataset.f); }));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
