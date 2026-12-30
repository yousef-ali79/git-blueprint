/* ============================================================
   خطة GIT — متابعة التغطية
   ============================================================ */
(function () {
  'use strict';

  window.APP_BUILD = '4';

  var SEED = window.SEED || { rows: [], facts: [], labels: {} };
  var KEY = 'git-blueprint:v1';
  var LABELS = { done: 'متغطي', partial: 'جزئي', left: 'فاضل' };

  /* مفيش أي رابط مخزن ولا توكن هنا، ومفيش حاجة منهم بتتنزّل مع الصفحة.
     الصفحة شغالة على الجهاز لوحدها. لو حبيت تزامن بين أجهزة، الإعداد بيتحط
     على الجهاز نفسه في localStorage تحت المفتاح git-blueprint:store
     بالشكل {url, token} — ومش بيتكتب في أي ملف هنا. */
  var STORE = (function () {
    try {
      var raw = localStorage.getItem('git-blueprint:store');
      var c = raw ? JSON.parse(raw) : null;
      if (c && c.url && c.token) return { url: String(c.url), token: String(c.token), coll: c.coll || 'gitRows' };
    } catch (e) {}
    return null;
  })();
  var LOCAL_ONLY = 'محفوظ على الجهاز';

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function uid(p) { return p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  var state;
  try {
    var raw = localStorage.getItem(KEY);
    state = raw ? JSON.parse(raw) : { rows: clone(SEED.rows) };
  } catch (e) { state = { rows: clone(SEED.rows) }; }
  if (!state || !Array.isArray(state.rows) || !state.rows.length) state = { rows: clone(SEED.rows) };

  var ui = { chip: 'all', open: {} };
  var lastSynced = null, syncTimer = null;

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    queueSync();
  }

  /* ---------- المخزن ---------- */

  function storeUrl(ops) {
    if (!STORE) return '';
    var u = STORE.url + '?t=' + encodeURIComponent(STORE.token) + '&n=' + Date.now();
    if (ops) u += '&q=' + encodeURIComponent(JSON.stringify({ ops: ops }));
    return u;
  }

  function fromStore(doc) {
    var c = (doc && doc.collections) || {};
    return { rows: Array.isArray(c[STORE.coll]) ? c[STORE.coll] : [] };
  }

  function diffOps(prev, next) {
    var a = (prev && prev.rows) || [], b = next.rows || [];
    var old = {}, cur = {}, ops = [];
    a.forEach(function (x) { if (x && x.id) old[x.id] = x; });
    b.forEach(function (x) { if (x && x.id) cur[x.id] = x; });
    b.forEach(function (x) {
      if (!x || !x.id) return;
      if (!old[x.id]) ops.push({ op: 'add', c: STORE.coll, id: x.id, props: x });
      else if (JSON.stringify(old[x.id]) !== JSON.stringify(x)) ops.push({ op: 'update', c: STORE.coll, id: x.id, props: x });
    });
    a.forEach(function (x) { if (x && x.id && !cur[x.id]) ops.push({ op: 'remove', c: STORE.coll, id: x.id }); });
    return ops;
  }

  function badge(t) { var el = document.getElementById('sync-state'); if (el) el.textContent = t; }

  function pushChanges() {
    if (!STORE) { badge(LOCAL_ONLY); return; }
    var ops = diffOps(lastSynced, state);
    if (!ops.length) { badge(LOCAL_ONLY); return; }
    var batches = [];
    for (var i = 0; i < ops.length; i += 10) batches.push(ops.slice(i, i + 10));
    badge('بيتحفظ…');
    var chain = Promise.resolve();
    batches.forEach(function (b) {
      chain = chain.then(function () {
        return fetch(storeUrl(b), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (doc) {
          if (!doc || !doc.ok) throw new Error('store');
          lastSynced = fromStore(doc);
        });
      });
    });
    chain.then(function () {
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
      badge(STORE ? 'محفوظ على كل أجهزتك' : LOCAL_ONLY);
    }).catch(function () { badge('مش قادر أوصل للمخزن'); });
  }

  function queueSync() {
    if (!STORE) { badge(LOCAL_ONLY); return; }
    clearTimeout(syncTimer); syncTimer = setTimeout(pushChanges, 500);
  }

  function bootSync() {
    if (!STORE) { badge(LOCAL_ONLY); return; }
    fetch(storeUrl(null), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (doc) {
        if (!doc || !doc.ok) { badge('مش قادر أوصل للمخزن'); return; }
        var remote = fromStore(doc);
        if (!remote.rows.length) { lastSynced = { rows: [] }; pushChanges(); return; }
        state = remote;
        lastSynced = clone(remote);
        try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
        render();
        badge(STORE ? 'محفوظ على كل أجهزتك' : LOCAL_ONLY);
      })
      .catch(function () { badge('مش قادر أوصل للمخزن'); });
  }

  /* ---------- أدوات ---------- */

  var nf = new Intl.NumberFormat('ar-EG');
  function num(n) { return nf.format(Number(n) || 0); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg; el.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { el.hidden = true; }, 2000);
  }

  function totals() {
    var w = { done: 0, partial: 0, left: 0 }, c = { done: 0, partial: 0, left: 0 };
    state.rows.forEach(function (r) {
      var k = r.status === 'done' ? 'done' : r.status === 'partial' ? 'partial' : 'left';
      c[k] += 1; w[k] += Number(r.weight) || 0;
    });
    var all = w.done + w.partial + w.left;
    return { w: w, c: c, all: all };
  }

  /* ---------- الرسم ---------- */

  function renderHero() {
    var t = totals();
    var pctDone = t.all ? Math.round((t.w.done / t.all) * 100) : 0;
    var pctPart = t.all ? Math.round((t.w.partial / t.all) * 100) : 0;
    var html = '<p class="hero-eyebrow">خطة المادة</p>' +
      '<h1 class="hero-title">خطة GIT</h1>' +
      '<p class="hero-line">' + num(t.c.done) + ' متغطي · ' + num(t.c.partial) + ' جزئي · ' + num(t.c.left) + ' فاضل — من ' + num(state.rows.length) + ' صف.</p>' +
      '<div class="counts">' +
      '<div class="count count-done"><b>' + num(t.w.done) + '</b><span>وزن متغطي</span></div>' +
      '<div class="count count-part"><b>' + num(t.w.partial) + '</b><span>وزن جزئي</span></div>' +
      '<div class="count count-left"><b>' + num(t.w.left) + '</b><span>وزن فاضل</span></div>' +
      '</div>' +
      '<div class="bar"><i style="width:' + pctDone + '%"></i></div>' +
      '<p class="bar-note">' + num(t.w.done) + ' من ' + num(t.all) + ' وزن (' + num(pctDone) + '%)' +
      (pctPart ? ' · وجزئي ' + num(pctPart) + '%' : '') + '</p>';
    document.getElementById('hero').innerHTML = html;
  }

  function renderChips() {
    var t = totals();
    var opts = [
      ['all', 'الكل', state.rows.length],
      ['left', 'فاضل', t.c.left],
      ['partial', 'جزئي', t.c.partial],
      ['done', 'متغطي', t.c.done]
    ];
    document.getElementById('chips').innerHTML = opts.map(function (o) {
      return '<button class="chip" data-chip="' + o[0] + '" aria-pressed="' + (ui.chip === o[0]) + '">' + o[1] +
        '<span class="chip-n">' + num(o[2]) + '</span></button>';
    }).join('');
  }

  function statusOf(r) { return r.status === 'done' ? 'is-done' : r.status === 'partial' ? 'is-part' : ''; }

  function renderList() {
    var rows = state.rows.slice().sort(function (a, b) {
      var x = parseInt(String(a.n), 10), y = parseInt(String(b.n), 10);
      if (isNaN(x)) x = 9999; if (isNaN(y)) y = 9999;
      return x - y;
    }).filter(function (r) { return ui.chip === 'all' || r.status === ui.chip; });
    if (!rows.length) {
      document.getElementById('view').innerHTML = '<div class="empty">مفيش صفوف في الحالة دي.</div>' + fab();
      return;
    }
    var html = '<div class="list">';
    rows.forEach(function (r) {
      var open = !!ui.open[r.id];
      var topics = Array.isArray(r.topic) ? r.topic : [String(r.topic || '')];
      html += '<article class="card' + (open ? ' is-open' : '') + '">';
      html += '<button class="row-head" data-toggle="' + esc(r.id) + '" aria-expanded="' + open + '">' +
        '<span class="num ' + statusOf(r) + '">' + esc(r.n) + '</span>' +
        '<span class="row-main"><span class="row-topic" dir="auto">' + topics.map(esc).join('<br>') + '</span>' +
        '<span class="row-meta">' +
        '<span class="tag">وزن ' + num(r.weight) + '</span>' +
        (Number(r.end) ? '<span class="tag">إند ' + num(r.end) + '</span>' : '') +
        (r.saq ? '<span class="tag tag-saq">SAQ</span>' : '') +
        '<span class="tag">' + (LABELS[r.status] || 'فاضل') + '</span>' +
        ((r.sources || []).length ? '<span class="tag">' + num(r.sources.length) + ' مصدر</span>' : '') +
        '</span></span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>' +
        '</button>';

      if (open) {
        html += '<div class="body">';
        if (r.note) html += '<p class="note">' + esc(r.note) + '</p>';
        html += '<div class="status-row">' + ['left', 'partial', 'done'].map(function (s) {
          return '<button class="st" data-status="' + s + '" data-row="' + esc(r.id) + '" aria-pressed="' + (r.status === s) + '">' + LABELS[s] + '</button>';
        }).join('') + '</div>';
        if ((r.sources || []).length) {
          html += '<ul class="sources">' + r.sources.map(function (s) {
            return '<li class="src"><span class="src-main"><p class="src-line">' + esc(s.line) + '</p>' +
              (s.date ? '<p class="src-date">' + esc(s.date) + '</p>' : '') + '</span>' +
              '<span class="src-actions">' +
              '<button class="mini" data-src-edit="' + esc(r.id) + ':' + esc(s.id) + '">تعديل</button>' +
              '<button class="mini mini-danger" data-src-del="' + esc(r.id) + ':' + esc(s.id) + '">حذف</button>' +
              '</span></li>';
          }).join('') + '</ul>';
        } else {
          html += '<p class="note">مفيش مصادر مسجلة.</p>';
        }
        html += '<div class="actions">' +
          '<button class="mini mini-gold" data-src-add="' + esc(r.id) + '">+ مصدر</button>' +
          '<button class="mini" data-row-edit="' + esc(r.id) + '">تعديل الصف</button>' +
          '<button class="mini mini-danger" data-row-del="' + esc(r.id) + '">حذف</button>' +
          '</div></div>';
      }
      html += '</article>';
    });
    html += '</div>' + fab();
    document.getElementById('view').innerHTML = html;
  }

  function fab() {
    return '<button class="add-fab" data-row-add="1">' +
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>صف</button>';
  }

  function render() {
    renderHero();
    renderChips();
    renderList();
    var f = document.getElementById('foot-count');
    if (f) f.textContent = 'خطة GIT · ' + num(state.rows.length) + ' صف';
  }

  /* ---------- الورقة ---------- */

  var sheet = document.getElementById('sheet');
  var backdrop = document.getElementById('sheet-backdrop');
  var sheetTitle = document.getElementById('sheet-title');
  var sheetBody = document.getElementById('sheet-body');
  var editingRow = null;

  function openSheet(title, html) {
    sheetTitle.textContent = title;
    sheetBody.innerHTML = html;
    sheet.hidden = false; backdrop.hidden = false;
    document.body.style.overflow = 'hidden';
    var first = sheetBody.querySelector('input, textarea, select, button');
    if (first) setTimeout(function () { first.focus(); }, 60);
  }
  function closeSheet() {
    sheet.hidden = true; backdrop.hidden = true; document.body.style.overflow = '';
    editingRow = null;
  }

  function todayArabic() {
    try { return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()); }
    catch (e) { return ''; }
  }

  function openRowForm(id) {
    var r = id ? state.rows.filter(function (x) { return x.id === id; })[0] : null;
    editingRow = id || null;
    var topics = r ? (Array.isArray(r.topic) ? r.topic : [r.topic]).join('\n') : '';
    var html =
      '<div class="field-row">' +
      '<div class="field"><label for="f-n">رقم الصف</label><input id="f-n" name="n" value="' + esc(r ? r.n : '') + '" placeholder="مثال: 41 أو 35-38" /></div>' +
      '<div class="field"><label for="f-status">الحالة</label><select id="f-status" name="status">' +
      ['left', 'partial', 'done'].map(function (s) { return '<option value="' + s + '"' + (r && r.status === s ? ' selected' : (!r && s === 'left' ? ' selected' : '')) + '>' + LABELS[s] + '</option>'; }).join('') +
      '</select></div></div>' +
      '<div class="field"><label for="f-topic">الموضوع (سطر لكل موضوع)</label><textarea id="f-topic" name="topic" rows="3">' + esc(topics) + '</textarea></div>' +
      '<div class="field-row">' +
      '<div class="field"><label for="f-weight">الوزن</label><input id="f-weight" name="weight" type="number" min="0" step="1" value="' + esc(r ? r.weight : 0) + '" /></div>' +
      '<div class="field"><label for="f-end">درجات الإند</label><input id="f-end" name="end" type="number" min="0" step="1" value="' + esc(r ? r.end : 0) + '" /></div>' +
      '</div>' +
      '<div class="field"><label for="f-saq">سؤال SAQ</label><select id="f-saq" name="saq"><option value="0"' + (r && r.saq ? '' : ' selected') + '>لأ</option><option value="1"' + (r && r.saq ? ' selected' : '') + '>أيوه</option></select></div>' +
      '<div class="field"><label for="f-note">ملاحظة على الصف</label><input id="f-note" name="note" value="' + esc(r ? r.note : '') + '" placeholder="اختياري" /></div>' +
      '<div class="sheet-actions"><button class="btn btn-gold" data-save-row="1">حفظ</button>' +
      '<button class="btn" data-cancel="1">إلغاء</button>' +
      (r ? '<button class="btn btn-danger" data-row-del="' + esc(r.id) + '">حذف الصف</button>' : '') + '</div>';
    openSheet(r ? 'تعديل صف' : 'صف جديد', html);
  }

  function openSourceForm(rowId, srcId) {
    var r = state.rows.filter(function (x) { return x.id === rowId; })[0];
    if (!r) return;
    var s = srcId ? (r.sources || []).filter(function (x) { return x.id === srcId; })[0] : null;
    var html =
      '<div class="field"><label for="f-line">المصدر</label><input id="f-line" name="line" value="' + esc(s ? s.line : '') + '" placeholder="مثال: Physiology of bile (Dr/ Elmatary)" /></div>' +
      '<div class="field"><label for="f-date">التاريخ</label><input id="f-date" name="date" value="' + esc(s ? s.date : todayArabic()) + '" /></div>' +
      '<div class="sheet-actions"><button class="btn btn-gold" data-save-src="' + esc(rowId) + ':' + esc(srcId || '') + '">حفظ</button>' +
      '<button class="btn" data-cancel="1">إلغاء</button></div>';
    openSheet(s ? 'تعديل مصدر' : 'مصدر جديد', html);
  }

  function readFields() {
    var out = {};
    sheetBody.querySelectorAll('input[name], textarea[name], select[name]').forEach(function (el) { out[el.name] = el.value.trim(); });
    return out;
  }

  /* ---------- الأحداث ---------- */

  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var el, parts;

    if ((el = t.closest('[data-chip]'))) { ui.chip = el.getAttribute('data-chip'); render(); return; }

    if ((el = t.closest('[data-toggle]'))) {
      var k = el.getAttribute('data-toggle');
      if (ui.open[k]) delete ui.open[k]; else ui.open[k] = true;
      render(); return;
    }

    if ((el = t.closest('[data-status]'))) {
      var sid = el.getAttribute('data-row'), st = el.getAttribute('data-status');
      state.rows.forEach(function (r) { if (r.id === sid) r.status = st; });
      save(); render(); toast('الحالة بقت ' + LABELS[st]); return;
    }

    if ((el = t.closest('[data-row-add]'))) { openRowForm(null); return; }
    if ((el = t.closest('[data-row-edit]'))) { openRowForm(el.getAttribute('data-row-edit')); return; }

    if ((el = t.closest('[data-row-del]'))) {
      var rid = el.getAttribute('data-row-del');
      if (confirm('أحذف الصف ده؟')) {
        state.rows = state.rows.filter(function (r) { return r.id !== rid; });
        save(); closeSheet(); render(); toast('اتحذف');
      }
      return;
    }

    if ((el = t.closest('[data-src-add]'))) { openSourceForm(el.getAttribute('data-src-add'), null); return; }
    if ((el = t.closest('[data-src-edit]'))) {
      parts = el.getAttribute('data-src-edit').split(':');
      openSourceForm(parts[0], parts[1]);
      return;
    }
    if ((el = t.closest('[data-src-del]'))) {
      parts = el.getAttribute('data-src-del').split(':');
      var row = state.rows.filter(function (r) { return r.id === parts[0]; })[0];
      if (row && confirm('أحذف المصدر ده؟')) {
        row.sources = (row.sources || []).filter(function (s) { return s.id !== parts[1]; });
        save(); render(); toast('اتحذف');
      }
      return;
    }

    if ((el = t.closest('[data-save-row]'))) {
      var v = readFields();
      var topics = String(v.topic || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
      if (!topics.length) { toast('اكتب الموضوع'); return; }
      var row2 = {
        id: editingRow || uid('r'),
        n: v.n || String(state.rows.length + 1),
        topic: topics,
        weight: Number(v.weight) || 0,
        end: Number(v.end) || 0,
        saq: v.saq === '1',
        status: v.status || 'left',
        note: v.note || '',
        sources: editingRow ? (state.rows.filter(function (r) { return r.id === editingRow; })[0] || {}).sources || [] : []
      };
      if (editingRow) state.rows = state.rows.map(function (r) { return r.id === editingRow ? row2 : r; });
      else state.rows.push(row2);
      save(); closeSheet(); render(); toast('اتحفظ');
      return;
    }

    if ((el = t.closest('[data-save-src]'))) {
      parts = el.getAttribute('data-save-src').split(':');
      var rowId = parts[0], srcId = parts[1];
      var f = readFields();
      if (!f.line) { toast('اكتب المصدر'); return; }
      var target = state.rows.filter(function (r) { return r.id === rowId; })[0];
      if (!target) return;
      target.sources = target.sources || [];
      if (srcId) {
        target.sources = target.sources.map(function (s) { return s.id === srcId ? { id: srcId, line: f.line, date: f.date } : s; });
      } else {
        target.sources.push({ id: uid('s'), line: f.line, date: f.date });
      }
      save(); closeSheet(); render(); toast('اتحفظ');
      return;
    }

    if ((el = t.closest('[data-cancel]'))) { closeSheet(); return; }
    if (t.closest('#sheet-close') || t.closest('#sheet-backdrop')) { closeSheet(); return; }
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !sheet.hidden) closeSheet();
  });

  var refreshBtn = document.getElementById('refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', function () {
      toast('بيجيب أحدث نسخة…');
      var done = false;
      var go = function () { if (done) return; done = true; location.replace(location.pathname + '?r=' + Date.now()); };
      var step = Promise.resolve();
      if ('serviceWorker' in navigator) {
        step = navigator.serviceWorker.getRegistration().then(function (reg) {
          if (!reg) return;
          return reg.update().then(function () {
            if (reg.waiting) { reg.waiting.postMessage({ type: 'SKIP_WAITING' }); return new Promise(function (r) { setTimeout(r, 600); }); }
          });
        }).catch(function () {});
      }
      step.then(function () { setTimeout(go, 150); });
      setTimeout(go, 3500);
    });
  }

  /* ---------- تشغيل ---------- */

  render();
  bootSync();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('./sw.js').catch(function () {}); });
  }
})();
