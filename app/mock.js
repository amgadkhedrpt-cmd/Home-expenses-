// وضع التجربة: نسخة محلية من منطق السيرفر (backend/Code.gs) بتخزن في localStorage.
// بتشتغل بس لما API_URL في config.js يكون فاضي.
(function () {
  const KEY = 'hh_demo_db';
  const ALLOWED = { husband: ['handover', 'mine', 'maid'], wife: ['wife'] };
  const METHODS = {
    handover: ['cash', 'bank', 'instapay'],
    wife: ['cash', 'fromHusband'],
    mine: ['cash', 'visa', 'bank', 'instapay'],
    maid: ['bank', 'cash', 'instapay']
  };

  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function daysAgo(n) { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); }
  function uid() { return Math.random().toString(36).slice(2, 14); }

  function seed() {
    const now = new Date();
    const thisMonth = now.getFullYear() + '-' + pad(now.getMonth() + 1);
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonth = prev.getFullYear() + '-' + pad(prev.getMonth() + 1);
    const t = (type, ago, amount, category, method, note, by, extra) =>
      Object.assign({ id: uid(), type, date: daysAgo(ago), amount, category, method, note: note || '', by, maidId: '', period: '', createdAt: '', updatedAt: '' }, extra || {});
    return {
      names: { husband: 'الزوج', wife: 'الزوجة' },
      categories: ['سوبر ماركت', 'خضار وفاكهة', 'لحوم وفراخ', 'فواتير', 'أطفال', 'صيدلية', 'صيانة', 'أخرى'],
      maids: [
        { id: 'm1', name: 'الشغالة الأولى', mode: 'cycle', salary: 9500, cycleDays: 26, payDay: 10, lastPaid: daysAgo(24), firstPeriod: '' },
        { id: 'm2', name: 'الشغالة الثانية', mode: 'monthly', salary: 2000, cycleDays: 26, payDay: 10, lastPaid: '', firstPeriod: prevMonth }
      ],
      tx: [
        t('handover', 40, 6000, '', 'instapay', 'مصروف الشهر', 'husband'),
        t('handover', 3, 5000, '', 'cash', '', 'husband'),
        t('handover', 18, 2000, '', 'bank', 'زيادة', 'husband'),
        t('wife', 1, 845, 'سوبر ماركت', 'cash', 'كارفور', 'wife'),
        t('wife', 2, 320, 'خضار وفاكهة', 'cash', '', 'wife'),
        t('wife', 4, 1250, 'أطفال', 'cash', 'لبس المدرسة', 'wife'),
        t('wife', 6, 410, 'صيدلية', 'cash', '', 'wife'),
        t('wife', 9, 1800, 'فواتير', 'fromHusband', 'فاتورة الكهرباء — إنستاباي', 'wife'),
        t('wife', 35, 2600, 'سوبر ماركت', 'cash', '', 'wife'),
        t('wife', 38, 900, 'لحوم وفراخ', 'cash', '', 'wife'),
        t('mine', 5, 3200, 'صيانة', 'visa', 'تكييف', 'husband'),
        t('mine', 20, 1450, 'فواتير', 'bank', 'إنترنت + موبايل', 'husband'),
        t('maid', 24, 9500, 'شغالات', 'bank', '', 'husband', { maidId: 'm1' }),
        t('maid', 22, 2000, 'شغالات', 'bank', '', 'husband', { maidId: 'm2', period: prevMonth })
      ],
      me: 'husband'
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    const db = seed();
    save(db);
    return db;
  }
  function save(db) { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* ignore */ } }

  function view(db) {
    return { ok: true, me: db.me, names: db.names, categories: db.categories, tx: db.tx.slice(), maids: db.maids.slice() };
  }

  function handle(action, p) {
    const db = load();
    const role = db.me;
    switch (action) {
      case 'login': return { ok: true, token: 'demo' };
      case 'data': return view(db);
      case 'switchUser': db.me = db.me === 'husband' ? 'wife' : 'husband'; save(db); return view(db);
      case 'reset': localStorage.removeItem(KEY); return view(load());
      case 'save': {
        const t = p.tx;
        if (!(Number(t.amount) > 0)) throw new Error('invalid_amount');
        if (t.id) {
          const ex = db.tx.find(x => x.id === t.id);
          if (!ex) throw new Error('not_found');
          if (ex.by !== role) throw new Error('forbidden');
          if (METHODS[ex.type].indexOf(t.method) < 0) throw new Error('invalid_method');
          Object.assign(ex, { date: t.date, amount: Number(t.amount), category: t.category || '', method: t.method, note: t.note || '', maidId: t.maidId || '', period: t.period || '', receipt: t.receipt || '', updatedAt: new Date().toISOString() });
        } else {
          if (ALLOWED[role].indexOf(t.type) < 0) throw new Error('forbidden');
          if (METHODS[t.type].indexOf(t.method) < 0) throw new Error('invalid_method');
          db.tx.push({ id: uid(), type: t.type, date: t.date, amount: Number(t.amount), category: t.category || '', method: t.method, note: t.note || '', by: role, maidId: t.maidId || '', period: t.period || '', receipt: t.receipt || '', createdAt: new Date().toISOString(), updatedAt: '' });
        }
        save(db); return view(db);
      }
      case 'delete': {
        const ex = db.tx.find(x => x.id === p.id);
        if (ex && ex.by !== role) throw new Error('forbidden');
        db.tx = db.tx.filter(x => x.id !== p.id);
        save(db); return view(db);
      }
      case 'saveMaid': {
        if (role !== 'husband') throw new Error('forbidden');
        const m = db.maids.find(x => x.id === p.maid.id);
        if (!m) throw new Error('not_found');
        ['name', 'lastPaid', 'firstPeriod'].forEach(k => { if (p.maid[k] !== undefined) m[k] = p.maid[k]; });
        ['salary', 'cycleDays', 'payDay'].forEach(k => { if (Number(p.maid[k]) > 0) m[k] = Number(p.maid[k]); });
        save(db); return view(db);
      }
      case 'saveCategories': {
        if (role !== 'husband') throw new Error('forbidden');
        db.categories = p.categories.filter(Boolean);
        save(db); return view(db);
      }
      case 'scan': return { ok: true, receipt: 'demo-receipt-' + uid(), aiError: '', guess: { amount: 345.5, date: iso(new Date()), category: db.categories[0], note: 'كارفور — تجربة' } };
      case 'receipt': {
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="300" height="400" fill="#fff"/><text x="150" y="200" font-size="22" text-anchor="middle">فاتورة تجربة</text></svg>';
        return { ok: true, mime: 'image/svg+xml', image: btoa(unescape(encodeURIComponent(svg))) };
      }
      case 'logout': return { ok: true };
      default: throw new Error('unknown_action');
    }
  }

  window.MockAPI = {
    call: function (action, payload) {
      return new Promise(function (resolve) {
        setTimeout(function () {
          try { resolve(handle(action, payload || {})); }
          catch (e) { resolve({ ok: false, error: e.message }); }
        }, 250);
      });
    }
  };
})();
