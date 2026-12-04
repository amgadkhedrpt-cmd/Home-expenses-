(function () {
  'use strict';

  // GAS: التطبيق شغال من جوه Google Apps Script (الوضع الحقيقي). غير كده: وضع التجربة ببيانات وهمية.
  const GAS = !!(window.google && google.script && google.script.run);
  const DEMO = !GAS;
  const POLL_MS = 25000;
  const LS_CACHE = DEMO ? 'hh_cache_demo' : 'hh_cache';

  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];

  const METHODS = {
    handover: ['cash', 'bank', 'instapay'],
    wife: ['cash', 'fromHusband'],
    mine: ['cash', 'visa', 'bank', 'instapay'],
    maid: ['bank', 'cash', 'instapay']
  };

  const ERR = {
    auth: 'انتهت الجلسة، سجّل دخول تاني',
    not_allowed: 'الإيميل ده مش مسموح له يدخل التطبيق',
    forbidden: 'مش مسموح لك تعمل التعديل ده',
    invalid_amount: 'المبلغ مش صحيح',
    invalid_date: 'التاريخ مش صحيح',
    invalid_method: 'اختار طريقة الدفع',
    not_found: 'الحركة دي مش موجودة (يمكن اتحذفت)',
    setup_required: 'لازم تشغّل setup() في Apps Script الأول',
    network: 'مفيش اتصال بالإنترنت',
    bad_image: 'الصورة دي مش مدعومة، جرّب صورة تانية'
  };

  /* ---------------------------------------------------------------- */
  /* icons                                                             */
  /* ---------------------------------------------------------------- */
  const P = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
    list: '<path d="M9 6h12M9 12h12M9 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
    chart: '<path d="M3 3v18h18"/><path d="M8 16v-3M13 16V9M18 16V6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    next: '<path d="m15 6-6 6 6 6"/>',
    prev: '<path d="m9 6 6 6-6 6"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    handover: '<path d="M20 12V8H6a2 2 0 0 1 0-4h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>',
    wife: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L21 8H6"/>',
    mine: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
    maid: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>'
  };
  const icon = (n) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + P[n] + '</svg>';

  /* ---------------------------------------------------------------- */
  /* utils                                                             */
  /* ---------------------------------------------------------------- */
  const $ = (s) => document.querySelector(s);
  const pad = (n) => String(n).padStart(2, '0');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const money = (n) => '<span class="num">' + fmt(n) + '</span>';
  const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => iso(new Date());
  const ym = (s) => String(s).slice(0, 7);
  const parse = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / 86400000);
  const addMonths = (p, n) => { const [y, m] = p.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
  const daysIn = (p) => { const [y, m] = p.split('-').map(Number); return new Date(y, m, 0).getDate(); };
  const monthName = (p) => { const [y, m] = p.split('-').map(Number); return MONTHS[m - 1] + ' ' + y; };
  const dateLabel = (s) => { const d = parse(s); return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); };
  const shortDate = (s) => { const d = parse(s); return d.getDate() + ' ' + MONTHS[d.getMonth()]; };
  const dayHeader = (s) => {
    const diff = diffDays(today(), s);
    if (diff === 0) return 'النهارده';
    if (diff === 1) return 'امبارح';
    const d = parse(s);
    return DAYS[d.getDay()] + '، ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '');
  };
  const sum = (arr) => arr.reduce((a, t) => a + (Number(t.amount) || 0), 0);
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* ignore */ } };

  /* ---------------------------------------------------------------- */
  /* state                                                             */
  /* ---------------------------------------------------------------- */
  const S = {
    fatal: '',
    data: null,
    tab: 'home',
    month: ym(today()),
    filters: { year: String(new Date().getFullYear()), month: '', type: '', by: '', method: '' },
    reportYear: String(new Date().getFullYear()),
    reportMonth: ym(today()),
    sync: 'ok',
    sheet: null,
  };

  try { const c = lsGet(LS_CACHE); if (c) S.data = JSON.parse(c); } catch (e) { /* ignore */ }

  const me = () => S.data.me;
  const names = () => S.data.names;
  const isH = () => me() === 'husband';

  function methodLabel(m) {
    return {
      cash: 'كاش', visa: 'فيزا', bank: 'تحويل بنكي', instapay: 'إنستاباي',
      fromHusband: isH() ? 'تحويل من حسابي' : 'تحويل من حساب ' + names().husband
    }[m] || m;
  }
  function personLabel(role) { return role === me() ? 'أنا' : names()[role]; }
  const L = {
    remaining: () => isH() ? 'المتبقي مع ' + names().wife : 'المتبقي معايا',
    received: () => isH() ? 'إجمالي اللي سلّمته' : 'إجمالي اللي استلمته',
    spentCustody: () => isH() ? 'صرفته من العهدة' : 'صرفته من العهدة',
    handoverMonth: () => isH() ? 'سلّمت ' + names().wife : 'استلمت',
    wifeExp: () => isH() ? 'مصروفات ' + names().wife : 'مصروفاتي',
    wifeHus: () => isH() ? 'مصروفات ' + names().wife + ' بالتحويل من حسابي' : 'مصروفاتي بالتحويل من حساب ' + names().husband,
    mine: () => isH() ? 'مصاريفي المباشرة' : 'مصاريف ' + names().husband + ' المباشرة',
    maids: () => 'رواتب الشغالات'
  };
  const typeName = (t) => ({
    handover: isH() ? 'تسليم لـ' + names().wife : 'استلام من ' + names().husband,
    wife: L.wifeExp(), mine: L.mine(), maid: 'قبض شغالة'
  }[t]);

  /* ---------------------------------------------------------------- */
  /* calculations                                                      */
  /* ---------------------------------------------------------------- */
  function breakdown(txs) {
    const r = { handover: 0, wifeCash: 0, wifeHus: 0, mine: 0, maid: 0 };
    txs.forEach((t) => {
      const a = Number(t.amount) || 0;
      if (t.type === 'handover') r.handover += a;
      else if (t.type === 'wife') { if (t.method === 'fromHusband') r.wifeHus += a; else r.wifeCash += a; }
      else if (t.type === 'mine') r.mine += a;
      else if (t.type === 'maid') r.maid += a;
    });
    r.wife = r.wifeCash + r.wifeHus;
    r.household = r.wife + r.mine + r.maid;
    return r;
  }

  function maidStatus(m) {
    const pays = S.data.tx.filter((t) => t.type === 'maid' && t.maidId === m.id);
    const t0 = today();
    let due, from, lastPaid = '', period = '';
    if (m.mode === 'cycle') {
      const dates = pays.map((p) => p.date).concat(m.lastPaid ? [m.lastPaid] : []).sort();
      lastPaid = dates[dates.length - 1] || '';
      if (!lastPaid) return { needsSetup: true };
      due = addDays(lastPaid, Number(m.cycleDays) || 26);
      from = lastPaid;
    } else {
      const periods = pays.map((p) => p.period || ym(p.date)).sort();
      const lastPeriod = periods[periods.length - 1];
      period = lastPeriod ? addMonths(lastPeriod, 1) : (m.firstPeriod || ym(t0));
      const day = Math.min(Number(m.payDay) || 10, daysIn(period));
      due = period + '-' + pad(day);
      const prevP = addMonths(period, -1);
      from = prevP + '-' + pad(Math.min(Number(m.payDay) || 10, daysIn(prevP)));
      const lp = pays.map((p) => p.date).sort();
      lastPaid = lp[lp.length - 1] || '';
    }
    const left = diffDays(due, t0);
    const total = Math.max(1, diffDays(due, from));
    const warnDays = m.mode === 'cycle' ? 2 : 3;
    const state = left < 0 ? 'late' : left === 0 ? 'due' : left <= warnDays ? 'soon' : 'ok';
    const progress = Math.min(100, Math.max(0, ((total - left) / total) * 100));
    return { due, left, state, progress, lastPaid, period };
  }

  /* ---------------------------------------------------------------- */
  /* API                                                               */
  /* ---------------------------------------------------------------- */
  function api(action, payload) {
    if (DEMO) return window.MockAPI.call(action, payload);
    return new Promise((resolve) => {
      google.script.run
        .withSuccessHandler((txt) => { try { resolve(JSON.parse(txt)); } catch (e) { resolve({ ok: false, error: 'network' }); } })
        .withFailureHandler((err) => resolve({ ok: false, error: /network|NetworkError|Failed to fetch/i.test(String(err && err.message || err)) ? 'network' : String(err && err.message || err) }))
        .api(JSON.stringify(Object.assign({ action: action, key: window.APP_KEY || '' }, payload || {})));
    });
  }

  function handleError(res) {
    if (res.error === 'auth' || res.error === 'not_allowed' || res.error === 'no_email' || res.error === 'bad_key') {
      fatal(res.error);
      return;
    }
    toast(ERR[res.error] || ('حصل خطأ: ' + res.error), true);
  }

  function setData(res) {
    const d = { me: res.me, names: res.names, categories: res.categories, tx: res.tx, maids: res.maids, sheetUrl: res.sheetUrl || '' };
    d.tx.sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')));
    S.data = d;
    lsSet(LS_CACHE, JSON.stringify(d));
    updateBadge();
  }

  let syncing = false;
  async function refresh(silent) {
    if (S.fatal || syncing) return;
    syncing = true;
    S.sync = 'busy'; paintSync();
    const res = await api('data');
    syncing = false;
    if (res.ok) {
      setData(res);
      S.sync = 'ok';
      if (!S.sheet) render(); else paintSync();
    } else {
      S.sync = 'off'; paintSync();
      if (res.error !== 'network' || !silent) handleError(res);
      if (!S.data) render();
    }
  }

  async function mutate(action, payload, okMsg) {
    const res = await api(action, payload);
    if (!res.ok) { handleError(res); return false; }
    setData(res);
    closeSheet();
    render();
    if (okMsg) toast(okMsg);
    return true;
  }

  function fatal(code) {
    S.fatal = code; S.data = null; S.sheet = null;
    lsSet(LS_CACHE, null);
    renderSheet();
    render();
  }

  /* ---------------------------------------------------------------- */
  /* render: shell                                                     */
  /* ---------------------------------------------------------------- */
  function render() {
    const root = $('#app');
    if (S.fatal) { root.innerHTML = fatalView(); return; }
    if (!S.data) { root.innerHTML = '<div class="boot"><div class="spinner"></div></div>'; return; }
    const tabs = { home: homeView, log: logView, reports: reportsView };
    root.innerHTML =
      '<div class="shell">' +
        '<header class="topbar">' +
          '<h1>مصاريف البيت<span class="who">' + esc(names()[me()]) + '<span class="sync-dot" id="sync-dot"></span></span></h1>' +
          '<button class="icon-btn" data-act="refresh" aria-label="تحديث">' + icon('refresh') + '</button>' +
          '<button class="icon-btn" data-act="settings" aria-label="الإعدادات">' + icon('settings') + '</button>' +
        '</header>' +
        (DEMO ? '<div class="demo-banner"><span>وضع التجربة — بيانات وهمية على جهازك بس</span><button data-act="switch-user">بدّل لـ' + (isH() ? names().wife : names().husband) + '</button></div>' : '') +
        tabs[S.tab]() +
      '</div>' +
      '<nav class="tabbar"><div class="in">' +
        tabBtn('home', 'الرئيسية') + tabBtn('log', 'السجل') +
        '<button class="fab" data-act="add" aria-label="إضافة">' + icon('plus') + '</button>' +
        tabBtn('reports', 'التقارير') +
        '<button class="tab" data-act="settings">' + icon('settings') + 'الإعدادات</button>' +
      '</div></nav>';
    paintSync();
  }
  const tabBtn = (id, label) => '<button class="tab' + (S.tab === id ? ' on' : '') + '" data-act="tab" data-v="' + id + '">' + icon(id === 'home' ? 'home' : id === 'log' ? 'list' : 'chart') + label + '</button>';

  function paintSync() {
    const d = document.getElementById('sync-dot');
    if (d) d.className = 'sync-dot' + (S.sync === 'busy' ? ' busy' : S.sync === 'off' ? ' off' : '');
  }

  /* ---------------------------------------------------------------- */
  /* home                                                              */
  /* ---------------------------------------------------------------- */
  function homeView() {
    const all = breakdown(S.data.tx);
    const remaining = all.handover - all.wifeCash;
    const monthTx = S.data.tx.filter((t) => ym(t.date) === S.month);
    const mb = breakdown(monthTx);
    const curMonth = ym(today());

    const maids = S.data.maids.map((m) => ({ m: m, st: maidStatus(m) }))
      .sort((a, b) => (a.st.needsSetup ? 99 : a.st.left) - (b.st.needsSetup ? 99 : b.st.left));

    return (
      '<section class="card hero">' +
        '<div class="label">' + L.remaining() + '</div>' +
        '<div class="big' + (remaining < 0 ? ' neg' : '') + '">' + money(remaining) + '<small>جنيه</small></div>' +
        '<div class="split">' +
          '<div><span>' + L.received() + '</span><b>' + money(all.handover) + '</b></div>' +
          '<div><span>' + L.spentCustody() + '</span><b>' + money(all.wifeCash) + '</b></div>' +
        '</div>' +
        (remaining < 0 ? '<div class="foot">العهدة بالسالب — المصروف أكتر من المبالغ المسلّمة</div>' : '') +
      '</section>' +

      '<div class="section-title">الشغالات</div>' +
      maids.map((x) => maidCard(x.m, x.st)).join('') +

      '<div class="section-title">ملخص الشهر</div>' +
      '<section class="card">' +
        '<div class="month-nav">' +
          '<button data-act="month" data-v="-1" aria-label="الشهر السابق">' + icon('prev') + '</button>' +
          '<b>' + monthName(S.month) + '</b>' +
          '<button data-act="month" data-v="1" aria-label="الشهر التالي"' + (S.month >= curMonth ? ' disabled' : '') + '>' + icon('next') + '</button>' +
        '</div>' +
        '<div class="stat-row" style="border-bottom:1px solid var(--line);padding-top:0"><i class="dot" style="background:var(--in)"></i><span class="name">' + L.handoverMonth() + '</span><span class="val" style="color:var(--in)">' + money(mb.handover) + '</span></div>' +
        '<div class="stat-rows">' +
          statRow('var(--out)', L.wifeExp() + (mb.wifeHus ? ' (من العهدة)' : ''), mb.wifeCash) +
          (mb.wifeHus ? statRow('var(--out)', L.wifeHus(), mb.wifeHus) : '') +
          statRow('var(--mine)', L.mine(), mb.mine) +
          statRow('var(--maid)', L.maids(), mb.maid) +
        '</div>' +
        '<div class="stat-total"><span>إجمالي مصاريف البيت</span><b>' + money(mb.household) + '</b></div>' +
      '</section>' +

      '<div class="section-title">آخر الحركات<button class="link-btn" data-act="tab" data-v="log">عرض الكل</button></div>' +
      txList(S.data.tx.slice(0, 6), false)
    );
  }
  const statRow = (c, name, v) => '<div class="stat-row"><i class="dot" style="background:' + c + '"></i><span class="name">' + esc(name) + '</span><span class="val">' + money(v) + '</span></div>';

  function maidCard(m, st) {
    const modeTxt = m.mode === 'cycle' ? 'كل ' + m.cycleDays + ' يوم' : 'شهري يوم ' + m.payDay;
    const head =
      '<div class="head">' +
        '<div class="avatar">' + icon('maid') + '</div>' +
        '<div class="title"><b>' + esc(m.name) + '</b><span>' + modeTxt + ' · <span class="num">' + fmt(m.salary) + '</span> جنيه</span></div>';
    if (st.needsSetup) {
      return '<section class="card maid">' + head + '</div>' +
        '<div class="alert" style="background:var(--surface-2);color:var(--ink-2)">حدد تاريخ آخر قبض عشان العداد يبدأ</div>' +
        (isH() ? '<div class="actions"><button class="btn soft block" data-act="maid-edit" data-id="' + m.id + '">ضبط تاريخ آخر قبض</button></div>' : '') +
        '</section>';
    }
    let countTop, countSub, alert = '';
    if (st.left > 0) { countTop = st.left; countSub = st.left === 1 ? 'يوم باقي' : 'يوم باقي'; }
    else if (st.left === 0) { countTop = '!'; countSub = 'النهارده'; }
    else { countTop = -st.left; countSub = 'يوم تأخير'; }
    if (st.state === 'soon') alert = icon('bell') + (st.left === 1 ? 'معاد القبض بكرة' : 'معاد القبض بعد ' + st.left + ' أيام') + ' — ' + shortDate(st.due);
    if (st.state === 'due') alert = icon('bell') + 'النهارده معاد القبض';
    if (st.state === 'late') alert = icon('bell') + 'متأخر ' + (-st.left) + ' يوم عن معاد القبض (' + shortDate(st.due) + ')';
    const btnCls = st.state === 'ok' ? 'soft' : st.state === 'soon' ? 'warn' : 'red';
    return (
      '<section class="card maid ' + st.state + '">' + head +
        '<div class="count"><b class="num">' + countTop + '</b><span>' + countSub + '</span></div>' +
      '</div>' +
      '<div class="bar"><i style="width:' + st.progress.toFixed(1) + '%"></i></div>' +
      '<div class="meta"><span>' + (st.lastPaid ? 'آخر قبض: ' + shortDate(st.lastPaid) : 'لم يُسجل قبض بعد') + '</span><span>المعاد: ' + dateLabel(st.due) + '</span></div>' +
      (alert ? '<div class="alert">' + alert + '</div>' : '') +
      (isH() ? '<div class="actions"><button class="btn ' + btnCls + ' block" data-act="maid-pay" data-id="' + m.id + '">تسجيل دفع القبض</button></div>' : '') +
      '</section>'
    );
  }

  /* ---------------------------------------------------------------- */
  /* transactions list                                                 */
  /* ---------------------------------------------------------------- */
  function txTitle(t) {
    if (t.type === 'handover') return typeName('handover');
    if (t.type === 'maid') { const m = S.data.maids.find((x) => x.id === t.maidId); return 'قبض ' + (m ? m.name : 'شغالة'); }
    return t.category || typeName(t.type);
  }
  function txList(list, grouped) {
    if (!list.length) return '<div class="tx-list"><div class="empty">مفيش حركات لسه</div></div>';
    let html = '<div class="tx-list">', last = '';
    list.forEach((t) => {
      if (grouped && t.date !== last) { html += '<div class="tx-day">' + dayHeader(t.date) + '</div>'; last = t.date; }
      const sub = [];
      if (!grouped) sub.push(shortDate(t.date));
      if (t.type === 'wife' || t.type === 'mine') sub.push(t.type === 'wife' ? (t.by === me() ? 'مصروفي' : names().wife) : (t.by === me() ? 'مباشر مني' : names().husband + ' مباشر'));
      sub.push(methodLabel(t.method));
      if (t.type === 'maid' && t.period) sub.push('عن ' + monthName(t.period));
      if (t.note) sub.push(t.note);
      html +=
        '<button class="tx" data-act="tx" data-id="' + esc(t.id) + '">' +
          '<span class="ic ' + t.type + '">' + icon(t.type) + '</span>' +
          '<span class="body"><b>' + esc(txTitle(t)) + (t.receipt ? ' <small>🧾</small>' : '') + '</b><span>' + esc(sub.join(' · ')) + '</span></span>' +
          '<span class="amt' + (t.type === 'handover' ? ' plus' : '') + '">' + money(t.amount) + '</span>' +
        '</button>';
    });
    return html + '</div>';
  }

  /* ---------------------------------------------------------------- */
  /* log (السجل)                                                       */
  /* ---------------------------------------------------------------- */
  function years() {
    const ys = new Set(S.data.tx.map((t) => t.date.slice(0, 4)));
    ys.add(String(new Date().getFullYear()));
    return Array.from(ys).sort().reverse();
  }
  function filtered() {
    const f = S.filters;
    return S.data.tx.filter((t) =>
      (!f.year || t.date.slice(0, 4) === f.year) &&
      (!f.month || t.date.slice(5, 7) === f.month) &&
      (!f.type || t.type === f.type) &&
      (!f.by || t.by === f.by) &&
      (!f.method || t.method === f.method));
  }
  function sel(name, label, opts) {
    const v = S.filters[name];
    return '<select data-filter="' + name + '" class="' + (v ? 'on' : '') + '" aria-label="' + label + '">' +
      '<option value="">' + label + '</option>' +
      opts.map((o) => '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') +
      '</select>';
  }
  function logView() {
    const list = filtered();
    const b = breakdown(list);
    const exp = b.household;
    const f = S.filters;
    const anyFilter = f.month || f.type || f.by || f.method || f.year !== String(new Date().getFullYear());
    return (
      '<div class="filters">' +
        sel('year', 'كل السنين', years().map((y) => [y, y])) +
        sel('month', 'كل الشهور', MONTHS.map((m, i) => [pad(i + 1), m])) +
        sel('type', 'كل الأنواع', [['handover', typeName('handover')], ['wife', L.wifeExp()], ['mine', L.mine()], ['maid', 'رواتب الشغالات']]) +
        sel('by', 'الكل (أنا وهي)', [[me(), 'أنا'], [isH() ? 'wife' : 'husband', isH() ? names().wife : names().husband]]) +
        sel('method', 'كل طرق الدفع', [['cash', 'كاش'], ['visa', 'فيزا'], ['bank', 'تحويل بنكي'], ['instapay', 'إنستاباي'], ['fromHusband', methodLabel('fromHusband')]]) +
        '<button class="btn ghost" data-act="export" style="padding:9px 12px;font-size:14px">' + icon('download') + 'تصدير Excel</button>' +
      '</div>' +
      '<div class="filter-sum"><span><span class="num">' + list.length + '</span> حركة' +
        (anyFilter ? '<button class="link-btn" data-act="clear-filters">مسح الفلاتر</button>' : '') + '</span>' +
        '<span>مصروفات: <b>' + money(exp) + '</b>' + (b.handover ? ' · تسليم: <b style="color:var(--in)">' + money(b.handover) + '</b>' : '') + '</span></div>' +
      txList(list, true)
    );
  }

  function exportCSV() {
    const list = filtered();
    const rows = [['التاريخ', 'النوع', 'البند', 'المبلغ', 'طريقة الدفع', 'سجّلها', 'ملاحظة']];
    list.forEach((t) => rows.push([t.date, typeName(t.type), txTitle(t), t.amount, methodLabel(t.method), names()[t.by], t.note || '']));
    const csv = '﻿' + rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'مصاريف-البيت-' + today() + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ---------------------------------------------------------------- */
  /* reports                                                           */
  /* ---------------------------------------------------------------- */
  function reportsView() {
    const y = S.reportYear;
    const cur = ym(today());
    const rows = [];
    for (let i = 12; i >= 1; i--) {
      const p = y + '-' + pad(i);
      if (p > cur) continue;
      const b = breakdown(S.data.tx.filter((t) => ym(t.date) === p));
      if (p < cur && !b.handover && !b.household) continue;
      rows.push({ p: p, b: b });
    }
    const tot = breakdown(S.data.tx.filter((t) => t.date.slice(0, 4) === y));

    const monthOpts = rows.map((r) => r.p);
    if (monthOpts.indexOf(S.reportMonth) < 0 && monthOpts.length) S.reportMonth = monthOpts[0];
    const mtx = S.data.tx.filter((t) => ym(t.date) === S.reportMonth && t.type !== 'handover');
    const byCat = {};
    mtx.forEach((t) => { const k = t.type === 'maid' ? 'شغالات' : (t.category || 'أخرى'); byCat[k] = (byCat[k] || 0) + Number(t.amount); });
    const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    const maxCat = cats.length ? cats[0][1] : 1;
    const byM = {};
    mtx.forEach((t) => { const k = methodLabel(t.method); byM[k] = (byM[k] || 0) + Number(t.amount); });
    const meths = Object.entries(byM).sort((a, b) => b[1] - a[1]);
    const mTotal = sum(mtx) || 1;

    return (
      '<div class="filters" style="grid-template-columns:1fr">' +
        '<select data-act-change="report-year">' + years().map((v) => '<option' + (v === y ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>' +
      '</div>' +
      '<div class="section-title" style="margin-top:6px">الملخص الشهري — ' + y + '</div>' +
      '<section class="card"><div class="table-wrap"><table class="report">' +
        '<thead><tr><th>الشهر</th><th>' + (isH() ? 'سلّمتها' : 'استلمت') + '</th><th>' + (isH() ? 'مصروفها' : 'مصروفي') + '</th><th>' + (isH() ? 'مصاريفي' : 'مصاريفه') + '</th><th>الشغالات</th><th>إجمالي البيت</th></tr></thead>' +
        '<tbody>' + (rows.length ? rows.map((r) =>
          '<tr class="' + (r.p === cur ? 'cur' : '') + '"><td>' + MONTHS[Number(r.p.slice(5)) - 1] + '</td>' +
          '<td class="hl">' + money(r.b.handover) + '</td><td>' + money(r.b.wife) + '</td><td>' + money(r.b.mine) + '</td><td>' + money(r.b.maid) + '</td><td><b>' + money(r.b.household) + '</b></td></tr>').join('')
          : '<tr><td colspan="6" class="muted">مفيش بيانات للسنة دي</td></tr>') + '</tbody>' +
        '<tfoot><tr><td>الإجمالي</td><td class="hl">' + money(tot.handover) + '</td><td>' + money(tot.wife) + '</td><td>' + money(tot.mine) + '</td><td>' + money(tot.maid) + '</td><td>' + money(tot.household) + '</td></tr></tfoot>' +
      '</table></div></section>' +

      '<div class="section-title">توزيع المصاريف حسب البند</div>' +
      '<section class="card">' +
        (monthOpts.length ? '<div class="filters" style="grid-template-columns:1fr;margin-bottom:14px"><select data-act-change="report-month">' + monthOpts.map((p) => '<option value="' + p + '"' + (p === S.reportMonth ? ' selected' : '') + '>' + monthName(p) + '</option>').join('') + '</select></div>' : '') +
        (cats.length ? '<div class="bars">' + cats.map((c) =>
          '<div class="bar-row"><div class="top"><span>' + esc(c[0]) + '</span><b>' + money(c[1]) + '</b></div><div class="track"><i style="width:' + (c[1] / maxCat * 100).toFixed(1) + '%"></i></div></div>').join('') + '</div>'
          : '<div class="empty" style="padding:16px">مفيش مصاريف في الشهر ده</div>') +
      '</section>' +

      (meths.length ? '<div class="section-title">حسب طريقة الدفع</div><section class="card settings-list">' +
        meths.map((m) => '<div class="kv"><span>' + esc(m[0]) + '</span><b>' + money(m[1]) + ' <small class="muted">(' + Math.round(m[1] / mTotal * 100) + '%)</small></b></div>').join('') +
      '</section>' : '')
    );
  }

  /* ---------------------------------------------------------------- */
  /* sheets                                                            */
  /* ---------------------------------------------------------------- */
  function openSheet(sheet) { S.sheet = sheet; renderSheet(); }
  function closeSheet() { S.sheet = null; renderSheet(); }
  function renderSheet() {
    const root = $('#sheet-root');
    if (!S.sheet) { root.innerHTML = ''; document.body.style.overflow = ''; return; }
    document.body.style.overflow = 'hidden';
    root.innerHTML = '<div class="sheet-backdrop" data-act="close"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>' + SHEETS[S.sheet.kind]() + '</div>';
  }
  const sheetHead = (title) => '<h2>' + title + '<button class="x" data-act="close" aria-label="إغلاق">' + icon('x') + '</button></h2>';
  const chips = (field, opts, val) => '<div class="chips">' + opts.map((o) => '<button type="button" class="' + (o[0] === val ? 'on' : '') + '" data-act="pick" data-f="' + field + '" data-v="' + esc(o[0]) + '">' + esc(o[1]) + '</button>').join('') + '</div>';

  function newTx(type, extra) {
    const base = { id: '', type: type, amount: '', date: today(), category: '', method: METHODS[type][0], note: '', maidId: '', period: '', receipt: '' };
    return Object.assign(base, extra || {});
  }

  function openAdd() {
    if (isH()) openSheet({ kind: 'tx', f: newTx('handover') });
    else openSheet({ kind: 'tx', f: newTx('wife') });
  }

  function openTx(id) {
    const t = S.data.tx.find((x) => x.id === id);
    if (!t) return;
    if (t.by !== me()) { openSheet({ kind: 'view', t: t }); return; }
    openSheet({ kind: 'tx', f: Object.assign({}, t, { amount: String(t.amount) }) });
  }

  function openMaidPay(id) {
    const m = S.data.maids.find((x) => x.id === id);
    const st = maidStatus(m);
    openSheet({ kind: 'tx', f: newTx('maid', { maidId: m.id, amount: String(m.salary), category: 'شغالات', period: m.mode === 'monthly' ? st.period : '' }) });
  }

  const SHEETS = {
    tx: function () {
      const f = S.sheet.f;
      const editing = !!f.id;
      let title;
      if (f.type === 'maid') { const m = S.data.maids.find((x) => x.id === f.maidId); title = (editing ? 'تعديل قبض ' : 'دفع قبض ') + (m ? m.name : ''); }
      else title = editing ? 'تعديل حركة' : (isH() ? 'إضافة حركة' : 'إضافة مصروف');

      let html = sheetHead(esc(title));
      if (!editing && isH() && f.type !== 'maid') {
        html += '<div class="seg">' +
          '<button class="' + (f.type === 'handover' ? 'on' : '') + '" data-act="type" data-v="handover">تسليم لـ' + esc(names().wife) + '</button>' +
          '<button class="' + (f.type === 'mine' ? 'on' : '') + '" data-act="type" data-v="mine">مصروف مباشر</button>' +
          '</div>';
      }
      if (f.type === 'wife' || f.type === 'mine') html += receiptBlock(f);
      html += '<div class="amount-input"><input type="text" inputmode="decimal" placeholder="0" data-model="amount" value="' + esc(f.amount) + '" aria-label="المبلغ"><span>ج.م</span></div>';

      if (f.type === 'wife' || f.type === 'mine') {
        html += '<div class="field"><label>البند</label>' + chips('category', S.data.categories.map((c) => [c, c]), f.category) + '</div>';
      }
      if (f.type === 'maid') {
        const m = S.data.maids.find((x) => x.id === f.maidId);
        if (m && m.mode === 'monthly') {
          const base = f.period || ym(today());
          const opts = [];
          for (let i = -3; i <= 2; i++) opts.push(addMonths(base, i));
          html += '<div class="field"><label>قبض شهر</label><select data-model="period">' + opts.map((p) => '<option value="' + p + '"' + (p === f.period ? ' selected' : '') + '>' + monthName(p) + '</option>').join('') + '</select></div>';
        }
        if (m && !editing) html += '<div class="field hint" style="margin-top:-6px">الراتب الأساسي <span class="num">' + fmt(m.salary) + '</span> جنيه — عدّل المبلغ لو في خصم أو زيادة</div>';
      }

      html += '<div class="field"><label>طريقة ' + (f.type === 'handover' ? 'التسليم' : 'الدفع') + '</label>' + chips('method', METHODS[f.type].map((m) => [m, methodLabel(m)]), f.method) + '</div>';
      if (f.type === 'wife' && f.method === 'fromHusband') html += '<div class="field hint" style="margin-top:-6px">هيتحسب في مصاريف البيت ومش هيتخصم من العهدة</div>';

      html += '<div class="field"><label>' + (f.type === 'maid' ? 'تاريخ الدفع الفعلي' : 'التاريخ') + '</label><input type="date" data-model="date" value="' + esc(f.date) + '" max="' + addDays(today(), 31) + '"></div>';
      html += '<div class="field"><label>ملاحظة <span class="muted small">(اختياري)</span></label><textarea data-model="note" rows="2" placeholder="مثلاً: كارفور، فاتورة الكهرباء...">' + esc(f.note) + '</textarea></div>';

      html += '<div class="actions">' +
        (editing ? '<button class="btn danger" data-act="delete" style="flex:0 0 auto">' + icon('trash') + 'حذف</button>' : '') +
        '<button class="btn primary" data-act="save-tx">' + (editing ? 'حفظ التعديل' : 'تسجيل') + '</button>' +
        '</div>';
      return html;
    },

    view: function () {
      const t = S.sheet.t;
      return sheetHead(esc(txTitle(t))) +
        '<div class="settings-list">' +
          '<div class="kv"><span>المبلغ</span><b>' + money(t.amount) + ' جنيه</b></div>' +
          '<div class="kv"><span>النوع</span><b>' + esc(typeName(t.type)) + '</b></div>' +
          '<div class="kv"><span>التاريخ</span><b>' + dateLabel(t.date) + '</b></div>' +
          (t.category && t.type !== 'maid' ? '<div class="kv"><span>البند</span><b>' + esc(t.category) + '</b></div>' : '') +
          (t.period ? '<div class="kv"><span>عن شهر</span><b>' + monthName(t.period) + '</b></div>' : '') +
          '<div class="kv"><span>طريقة الدفع</span><b>' + esc(methodLabel(t.method)) + '</b></div>' +
          '<div class="kv"><span>سجّلها</span><b>' + esc(names()[t.by]) + '</b></div>' +
          (t.note ? '<div class="kv"><span>ملاحظة</span><b>' + esc(t.note) + '</b></div>' : '') +
        '</div>' +
        (t.receipt ? '<button class="btn soft" style="width:100%;margin-top:12px" data-act="show-receipt" data-id="' + esc(t.receipt) + '">🧾 عرض الفاتورة</button>' : '') +
        '<div class="readonly-note">الحركة دي مسجّلة باسم ' + esc(names()[t.by]) + '، وهو بس اللي يقدر يعدّلها أو يحذفها.</div>';
    },

    maid: function () {
      const f = S.sheet.f;
      let html = sheetHead('بيانات ' + esc(f.name));
      html += '<div class="field"><label>الاسم</label><input type="text" data-model="name" value="' + esc(f.name) + '"></div>';
      html += '<div class="field"><label>الراتب (جنيه)</label><input type="text" inputmode="decimal" data-model="salary" value="' + esc(f.salary) + '"></div>';
      if (f.mode === 'cycle') {
        html += '<div class="row2"><div class="field"><label>الدورة (يوم)</label><input type="text" inputmode="numeric" data-model="cycleDays" value="' + esc(f.cycleDays) + '"></div>' +
          '<div class="field"><label>تاريخ آخر قبض</label><input type="date" data-model="lastPaid" value="' + esc(f.lastPaid) + '"></div></div>' +
          '<div class="field hint">تاريخ آخر قبض بيتستخدم بس لو مفيش قبض متسجل في التطبيق. بعد كده العداد بيمشي من آخر دفعة تتسجل.</div>';
      } else {
        html += '<div class="row2"><div class="field"><label>يوم القبض في الشهر</label><input type="text" inputmode="numeric" data-model="payDay" value="' + esc(f.payDay) + '"></div>' +
          '<div class="field"><label>أول شهر مستحق</label><input type="month" data-model="firstPeriod" value="' + esc(f.firstPeriod) + '"></div></div>' +
          '<div class="field hint">"أول شهر مستحق" بيتستخدم بس لو مفيش قبض متسجل. بعد كده كل دفعة بتغطي شهرها والعداد ينقل للشهر اللي بعده.</div>';
      }
      html += '<div class="actions"><button class="btn primary" data-act="save-maid">حفظ</button></div>';
      return html;
    },

    settings: function () {
      const n = names();
      let html = sheetHead('الإعدادات');
      html += '<div class="settings-list card" style="padding:4px 14px">' +
        '<div class="kv"><span>مسجّل باسم</span><b>' + esc(n[me()]) + '</b></div>' +
        '<div class="kv"><span>الحساب التاني</span><b>' + esc(n[isH() ? 'wife' : 'husband']) + '</b></div>' +
        '<div class="kv"><span>المزامنة</span><b>' + (DEMO ? 'وضع التجربة' : 'Google Sheets') + '</b></div>' +
        '</div>';

      if (isH()) {
        html += '<div class="section-title">الشغالات</div><div class="card settings-list" style="padding:4px 14px">' +
          S.data.maids.map((m) => '<div class="kv"><span>' + esc(m.name) + ' — ' + (m.mode === 'cycle' ? 'كل ' + m.cycleDays + ' يوم' : 'يوم ' + m.payDay) + '</span><button class="link-btn" data-act="maid-edit" data-id="' + m.id + '">تعديل</button></div>').join('') +
          '</div>';
        html += '<div class="section-title">البنود (بند في كل سطر)</div>' +
          '<div class="field"><textarea data-model="cats" rows="6">' + esc(S.sheet.cats) + '</textarea></div>' +
          '<button class="btn soft block" data-act="save-cats">حفظ البنود</button>';
      }

      html += '<div class="section-title">تثبيت على الموبايل</div><div class="card small muted" style="line-height:1.8">' +
        '<b style="color:var(--ink)">آيفون:</b> افتح الرابط من Safari ← زرار المشاركة ← "إضافة إلى الصفحة الرئيسية".<br>' +
        '<b style="color:var(--ink)">أندرويد:</b> افتح من Chrome ← القائمة ⋮ ← "تثبيت التطبيق" أو "إضافة إلى الشاشة الرئيسية".</div>';

      if (DEMO) {
        html += '<div class="actions"><button class="btn ghost" data-act="switch-user">بدّل المستخدم</button><button class="btn danger" data-act="demo-reset">إعادة بيانات التجربة</button></div>';
      } else if (S.data.sheetUrl) {
        html += '<div class="actions"><button class="btn ghost" data-act="open-sheet">افتح شيت جوجل</button></div>';
      }
      return html;
    }
  };

  function receiptBlock(f) {
    if (S.sheet.scanning) return '<div class="receipt-box busy"><span class="spinner" style="width:18px;height:18px;border-width:2px"></span> بيقرا الفاتورة… ثواني</div>';
    if (f.receipt) {
      return '<div class="receipt-box"><span>🧾 الفاتورة مرفقة</span>' +
        '<button type="button" class="link-btn" data-act="show-receipt" data-id="' + esc(f.receipt) + '">عرض</button>' +
        '<button type="button" class="link-btn danger" data-act="remove-receipt">إزالة</button></div>';
    }
    return '<label class="receipt-box pick">📷 صوّر الفاتورة وهو يملا المبلغ والبند<input type="file" accept="image/*" data-receipt hidden></label>';
  }

  function shrinkImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const max = 1600;
        const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k);
        c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.82).split(',')[1]);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad_image')); };
      img.src = url;
    });
  }

  async function scanReceipt(file) {
    const sheet = S.sheet;
    if (!sheet || !file) return;
    sheet.scanning = true; renderSheet();
    let image;
    try { image = await shrinkImage(file); } catch (e) { sheet.scanning = false; renderSheet(); return toast(ERR.bad_image, true); }
    const res = await api('scan', { image: image, mime: 'image/jpeg' });
    sheet.scanning = false;
    if (S.sheet !== sheet) return;
    if (!res.ok) { renderSheet(); return handleError(res); }
    const f = sheet.f;
    f.receipt = res.receipt;
    const g = res.guess;
    if (g) {
      if (g.amount > 0) f.amount = String(g.amount);
      if (g.category) f.category = g.category;
      if (g.date && g.date <= addDays(today(), 1) && g.date >= addDays(today(), -120)) f.date = g.date;
      if (g.note && !String(f.note || '').trim()) f.note = g.note;
    }
    renderSheet();
    if (g && g.amount > 0) toast('راجع البيانات قبل التسجيل ✓');
    else if (res.aiError === 'no_ai_key') toast('الفاتورة اتحفظت، بس القراءة التلقائية لسه مش متفعّلة', true);
    else toast('الفاتورة اتحفظت، بس مقدرتش أقرا المبلغ — اكتبه بنفسك', true);
  }

  async function showReceipt(id) {
    const box = document.createElement('div');
    box.className = 'receipt-view';
    box.innerHTML = '<div class="spinner"></div>';
    box.addEventListener('click', () => box.remove());
    document.body.appendChild(box);
    const res = await api('receipt', { id: id });
    if (!document.body.contains(box)) return;
    if (!res.ok) { box.remove(); return handleError(res); }
    box.innerHTML = '<img alt="الفاتورة" src="data:' + esc(res.mime) + ';base64,' + res.image + '"><span class="close-hint">اضغط في أي مكان للإغلاق</span>';
  }

  async function saveTx(btn) {
    const f = S.sheet.f;
    const amount = Number(String(f.amount).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/,/g, ''));
    if (!(amount > 0)) return toast('اكتب المبلغ', true);
    if ((f.type === 'wife' || f.type === 'mine') && !f.category) return toast('اختار البند', true);
    if (!f.method) return toast('اختار طريقة الدفع', true);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) return toast('اختار التاريخ', true);
    busy(btn, true);
    const ok = await mutate('save', { tx: { id: f.id, type: f.type, date: f.date, amount: amount, category: f.category, method: f.method, note: (f.note || '').trim(), maidId: f.maidId, period: f.period, receipt: f.receipt || '' } }, f.id ? 'اتعدّلت ✓' : 'اتسجّلت ✓');
    if (!ok) busy(btn, false);
  }

  function busy(btn, on) {
    if (!btn) return;
    btn.disabled = on;
    if (on) { btn.dataset.txt = btn.innerHTML; btn.innerHTML = '<span class="spinner" style="width:18px;height:18px;border-width:2px"></span>'; }
    else if (btn.dataset.txt) btn.innerHTML = btn.dataset.txt;
  }

  /* ---------------------------------------------------------------- */
  /* access errors                                                     */
  /* ---------------------------------------------------------------- */
  function fatalView() {
    const msg = {
      not_allowed: 'الحساب ده مش مسموح له يدخل التطبيق. لازم تفتحه بالجيميل اللي متسجل في الشيت (تبويب Config).',
      bad_key: 'الرابط ده مش صحيح. افتح الرابط الشخصي اللي اتبعتلك بالظبط.',
      no_email: 'جوجل مش قادر يعرف إنت مين. اتأكد إنك داخل على حساب الجيميل في المتصفح، وإن الشيت متشارك معاك.'
    }[S.fatal] || ('حصل خطأ: ' + S.fatal);
    return '<div class="login"><div><h1>مصاريف البيت</h1><p class="err" style="line-height:1.8">' + esc(msg) + '</p>' +
      '<button class="btn soft" data-act="reload">جرّب تاني</button></div></div>';
  }

  /* ---------------------------------------------------------------- */
  /* events                                                            */
  /* ---------------------------------------------------------------- */
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act, v = el.dataset.v, id = el.dataset.id;
    switch (act) {
      case 'tab': S.tab = v; closeSheet(); render(); window.scrollTo(0, 0); break;
      case 'add': openAdd(); break;
      case 'close': closeSheet(); break;
      case 'refresh': refresh(); break;
      case 'month': S.month = addMonths(S.month, Number(v)); render(); break;
      case 'tx': openTx(id); break;
      case 'type': S.sheet.f.type = v; S.sheet.f.method = METHODS[v][0]; S.sheet.f.category = ''; renderSheet(); break;
      case 'pick': S.sheet.f[el.dataset.f] = v; renderSheet(); break;
      case 'save-tx': saveTx(el); break;
      case 'show-receipt': showReceipt(id); break;
      case 'remove-receipt': S.sheet.f.receipt = ''; renderSheet(); break;
      case 'delete': {
        if (!confirm('متأكد إنك عايز تحذف الحركة دي؟')) return;
        busy(el, true);
        if (!(await mutate('delete', { id: S.sheet.f.id }, 'اتحذفت'))) busy(el, false);
        break;
      }
      case 'maid-pay': openMaidPay(id); break;
      case 'maid-edit': {
        const m = S.data.maids.find((x) => x.id === id);
        openSheet({ kind: 'maid', f: Object.assign({}, m) });
        break;
      }
      case 'save-maid': {
        const f = S.sheet.f;
        busy(el, true);
        if (!(await mutate('saveMaid', { maid: { id: f.id, name: f.name, salary: Number(f.salary), cycleDays: Number(f.cycleDays), payDay: Number(f.payDay), lastPaid: f.lastPaid || '', firstPeriod: f.firstPeriod || '' } }, 'اتحفظ ✓'))) busy(el, false);
        break;
      }
      case 'settings': openSheet({ kind: 'settings', cats: S.data.categories.join('\n') }); break;
      case 'save-cats': {
        const cats = String(S.sheet.cats).split('\n').map((s) => s.trim()).filter(Boolean);
        if (!cats.length) return toast('لازم بند واحد على الأقل', true);
        busy(el, true);
        if (!(await mutate('saveCategories', { categories: cats }, 'البنود اتحفظت ✓'))) busy(el, false);
        break;
      }
      case 'clear-filters': S.filters = { year: String(new Date().getFullYear()), month: '', type: '', by: '', method: '' }; render(); break;
      case 'export': exportCSV(); break;
      case 'reload': S.fatal = ''; render(); refresh(); break;
      case 'open-sheet': if (S.data && S.data.sheetUrl) window.open(S.data.sheetUrl, '_blank'); break;
      case 'switch-user': { const r = await window.MockAPI.call('switchUser'); setData(r); closeSheet(); render(); toast('دلوقتي إنت: ' + names()[me()]); break; }
      case 'demo-reset': { const r = await window.MockAPI.call('reset'); setData(r); closeSheet(); render(); toast('رجعت بيانات التجربة'); break; }
    }
  });

  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.model && S.sheet) {
      if (S.sheet.kind === 'settings') S.sheet[el.dataset.model] = el.value;
      else S.sheet.f[el.dataset.model] = el.value;
    }
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.model && S.sheet) { S.sheet.f && (S.sheet.f[el.dataset.model] = el.value); }
    if (el.hasAttribute('data-receipt')) { const file = el.files && el.files[0]; el.value = ''; scanReceipt(file); return; }
    if (el.dataset.filter) { S.filters[el.dataset.filter] = el.value; render(); }
    if (el.dataset.actChange === 'report-year') { S.reportYear = el.value; render(); }
    if (el.dataset.actChange === 'report-month') { S.reportMonth = el.value; render(); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.sheet) closeSheet(); });

  /* ---------------------------------------------------------------- */
  /* misc                                                              */
  /* ---------------------------------------------------------------- */
  let toastT;
  function toast(msg, err) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'show' + (err ? ' err' : '');
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.className = ''; }, 2600);
  }

  function updateBadge() {
    if (!S.data || !('setAppBadge' in navigator)) return;
    const n = S.data.maids.map(maidStatus).filter((s) => !s.needsSetup && s.state !== 'ok').length;
    try { n ? navigator.setAppBadge(n) : navigator.clearAppBadge(); } catch (e) { /* ignore */ }
  }

  setInterval(() => { if (document.visibilityState === 'visible' && !S.sheet) refresh(true); }, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(true); });
  window.addEventListener('online', () => refresh(true));

  if (DEMO && 'serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  // البيانات الأولية بتيجي مع الصفحة نفسها من السيرفر (أسرع فتح)
  const boot = window.INITIAL_DATA;
  if (boot) { if (boot.ok) setData(boot); else S.fatal = boot.error; }
  render();
  if (!boot) refresh(true);
})();
