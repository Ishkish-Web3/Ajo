/* Ajo demo engine.
 *
 * A faithful in-browser model of the AjoCircle contract rules, so the whole
 * app can be demonstrated without a wallet or real money:
 *
 *   - a circle has `size` members who each pay `contribution` per round
 *   - every round one member receives the whole pot, in a fixed random order
 *   - every member locks a security deposit when joining
 *   - a member who misses a round is covered from their deposit; once the
 *     deposit is spent they are marked defaulted and lose their payout turn
 *   - when the last round settles, remaining deposits are returned
 *
 * Amounts are whole naira. Time comes from now(), which a demo can fast-forward.
 * The engine has no DOM dependency, so tests/engine.test.js runs it in Node. */
(function (root) {
  'use strict';

  const C = root.AJO_CONFIG || require('./config.js');
  const U = root.AjoUtil || require('./util.js');

  const DAY = 24 * 60 * 60 * 1000;
  const HOUR = 60 * 60 * 1000;
  const MIN = 60 * 1000;

  const DEMO_NAMES = [
    'Ada Nwosu', 'Kunle Bello', 'Chioma Eze', 'Segun Ajayi', 'Halima Musa', 'Emeka Nwankwo',
    'Funke Alabi', 'David Etim', 'Blessing Okafor', 'Yinka Ojo', 'Amaka Obi', 'Femi Adeoye',
    'Zainab Sani', 'Tobi Williams', 'Ifeoma Uche', 'Musa Danjuma', 'Folake Bakare', 'Obinna Okeke',
    'Hauwa Garba', 'Tayo Coker'
  ];

  function blank() {
    return {
      v: 1,
      clockOffset: 0,
      user: null,
      wallet: { balance: 0 },
      txs: [],
      circles: {},
      circleOrder: [],
      events: [],
      seq: 0,
      seenAt: 0,
      settings: { onboarded: false, theme: 'system' }
    };
  }

  function createEngine(opts) {
    opts = opts || {};
    const clock = opts.clock || (() => Date.now());
    const persist = opts.persist !== false;
    let state = blank();
    let seeding = false;
    const listeners = [];
    const notices = [];

    /* ---------- time, storage, subscriptions ---------- */

    function now() { return clock() + state.clockOffset; }

    function save() {
      if (!persist) return;
      U.storage.set(C.storageKey, JSON.stringify(state));
    }

    function load() {
      if (!persist) return false;
      const raw = U.storage.get(C.storageKey);
      if (!raw) return false;
      try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.v === 1) { state = parsed; return true; }
      } catch (e) { /* fall through to a fresh state */ }
      return false;
    }

    function emit() {
      save();
      listeners.slice().forEach((fn) => { try { fn(); } catch (e) { /* a bad listener must not break the engine */ } });
    }
    function subscribe(fn) { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; }

    function notify(n) { if (!seeding) notices.push(n); }
    function takeNotices() { return notices.splice(0, notices.length); }

    /* ---------- small helpers ---------- */

    function fail(message) { const e = new Error(message); e.userMessage = message; throw e; }

    function cycleMs(c) { return C.cycles[c.cycle].ms; }
    function memberOf(c, id) { return c.members.find((m) => m.id === id) || null; }
    function nameOf(c, id) { const m = memberOf(c, id); return m ? m.name : 'Someone'; }
    function isMine(c) { return !!memberOf(c, 'me'); }

    function addEvent(type, c, extra) {
      const e = Object.assign({ id: U.uid('e'), seq: ++state.seq, type, circleId: c.id, at: now() }, extra || {});
      state.events.push(e);
      return e;
    }

    function addTx(type, amount, label, circleId, at) {
      state.txs.push({ id: U.uid('t'), type, amount, label, circleId: circleId || null, at: at || now() });
    }

    function requireUser() { if (!state.user) fail('Please sign in first.'); }

    function depositFor(contribution) { return Math.round(contribution * C.depositRatio); }

    function paidRecipients(c) {
      const set = {};
      c.cycles.forEach((cy) => { if (cy.settled && cy.payout && cy.payout.recipientId) set[cy.payout.recipientId] = true; });
      return set;
    }

    /** Who receives the next unsettled payout: first in order who is unpaid and not defaulted. */
    function plannedRecipient(c) {
      const paid = paidRecipients(c);
      for (let i = 0; i < c.order.length; i++) {
        const id = c.order[i];
        const m = memberOf(c, id);
        if (!paid[id] && m && m.status === 'ok') return id;
      }
      return null;
    }

    function currentIndex(c) {
      if (c.status === 'forming') return -1;
      const idx = Math.floor((now() - c.startedAt) / cycleMs(c));
      return U.clamp(idx, 0, c.size - 1);
    }

    function firstUnsettled(c) {
      for (let i = 0; i < c.cycles.length; i++) if (!c.cycles[i].settled) return i;
      return -1;
    }

    /* ---------- circle lifecycle ---------- */

    function startCircle(c) {
      c.order = U.shuffle(c.members.map((m) => m.id), c.code);
      c.status = 'active';
      c.startedAt = now();
      c.cycles = [];
      for (let k = 0; k < c.size; k++) {
        c.cycles.push({
          index: k,
          start: c.startedAt + k * cycleMs(c),
          due: c.startedAt + (k + 1) * cycleMs(c),
          contributions: {},
          settled: false,
          payout: null,
          reminded: false,
          soonNotified: false
        });
      }
      addEvent('circle_started', c);
    }

    function refundDeposits(c) {
      c.members.forEach((m) => {
        m.depositReturned = m.deposit;
        if (m.id === 'me' && m.deposit > 0) {
          state.wallet.balance += m.deposit;
          addTx('deposit_refund', m.deposit, 'Security deposit returned · ' + c.name, c.id);
        }
        m.deposit = 0;
      });
    }

    function settleCycle(c, k, reason) {
      const cy = c.cycles[k];
      if (!cy || cy.settled) return;
      const amount = c.contribution;
      let pot = 0;
      let shortBy = 0;

      c.members.forEach((m) => {
        if (m.status === 'defaulted') { shortBy += amount; return; }
        const rec = cy.contributions[m.id];
        if (rec) { pot += rec.amount; return; }
        // Missed this round: cover from the security deposit.
        m.missed = (m.missed || 0) + 1;
        const use = Math.min(m.deposit, amount);
        m.deposit -= use;
        pot += use;
        cy.contributions[m.id] = { amount: use, at: cy.due, source: 'deposit' };
        if (use < amount) {
          m.status = 'defaulted';
          shortBy += amount - use;
          addEvent('defaulted', c, { memberId: m.id, cycle: k });
        } else {
          addEvent('covered', c, { memberId: m.id, cycle: k, amount: use });
        }
      });

      const at = Math.min(now(), cy.due);
      const recipientId = plannedRecipient(c);
      cy.settled = true;
      cy.payout = { recipientId, amount: pot, shortBy, at, reason: reason || 'due' };

      if (recipientId) {
        if (recipientId === 'me') {
          state.wallet.balance += pot;
          addTx('payout', pot, 'Payout · ' + c.name, c.id, at);
        }
      } else {
        // Nobody eligible: share the pot between members still in good standing.
        const ok = c.members.filter((m) => m.status === 'ok');
        const share = ok.length ? Math.floor(pot / ok.length) : 0;
        if (ok.some((m) => m.id === 'me') && share > 0) {
          state.wallet.balance += share;
          addTx('payout', share, 'Pot shared · ' + c.name, c.id, at);
        }
      }

      addEvent('payout', c, { memberId: recipientId, amount: pot, cycle: k, at });
      if (recipientId === 'me') notify({ type: 'payout_me', circleId: c.id, cycle: k });

      if (c.cycles.every((x) => x.settled)) {
        c.status = 'completed';
        refundDeposits(c);
        addEvent('circle_completed', c);
      }
    }

    /** Settles overdue rounds and posts reminders. Safe to call as often as you like. */
    function tick() {
      let changed = false;
      const t = now();
      state.circleOrder.forEach((id) => {
        const c = state.circles[id];
        if (!c || c.status !== 'active') return;
        for (let k = 0; k < c.cycles.length; k++) {
          const cy = c.cycles[k];
          if (cy.settled) continue;
          if (cy.due <= t) { settleCycle(c, k, 'due'); changed = true; continue; }
          break; // later rounds have not started yet
        }
        if (c.status !== 'active') return;
        const k = firstUnsettled(c);
        if (k < 0) return;
        const cy = c.cycles[k];
        if (cy.start > t) return;
        const left = cy.due - t;
        const remindWithin = c.cycle === 'quick' ? 45 * 1000 : DAY;
        const soonWithin = c.cycle === 'quick' ? 60 * 1000 : 3 * DAY + HOUR;
        if (!cy.contributions.me && !cy.reminded && left <= remindWithin && isMine(c)) {
          cy.reminded = true; addEvent('reminder', c, { cycle: k }); changed = true;
        }
        if (plannedRecipient(c) === 'me' && !cy.soonNotified && left <= soonWithin) {
          cy.soonNotified = true; addEvent('payout_soon', c, { cycle: k, amount: c.contribution * c.size }); changed = true;
        }
      });
      if (changed) emit();
      return changed;
    }

    function everyoneHasPaid(c, k) {
      const cy = c.cycles[k];
      return c.members.every((m) => m.status !== 'ok' || !!cy.contributions[m.id]);
    }

    /* ---------- public actions ---------- */

    function startSession(info) {
      info = info || {};
      state = blank();
      state.user = {
        id: 'me',
        name: (info.name || 'Friend').trim(),
        phone: info.phone || '',
        email: info.email || '',
        verified: true,
        joinedAt: now()
      };
      state.settings.onboarded = true;
      if (info.sample !== false) seedSample();
      state.seenAt = now();
      emit();
    }

    function signOut() {
      const theme = state.settings.theme;
      state = blank();
      state.settings.theme = theme;
      state.settings.onboarded = true;
      emit();
    }

    function resetDemo(withSample) {
      requireUser();
      const user = state.user;
      const theme = state.settings.theme;
      state = blank();
      state.user = user;
      state.settings.onboarded = true;
      state.settings.theme = theme;
      if (withSample) seedSample();
      state.seenAt = now();
      emit();
    }

    function setOnboarded() { state.settings.onboarded = true; emit(); }
    function setTheme(t) { state.settings.theme = t; emit(); }

    function updateProfile(patch) {
      requireUser();
      if (patch.name && patch.name.trim()) {
        state.user.name = patch.name.trim();
        state.circleOrder.forEach((id) => {
          const member = memberOf(state.circles[id], 'me');
          if (member) member.name = state.user.name;
        });
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'avatar')) state.user.avatar = patch.avatar || '';
      emit();
    }

    function addDemoFunds() {
      requireUser();
      state.wallet.balance += C.fundsDrip;
      addTx('demo_funds', C.fundsDrip, 'Demo funds added');
      emit();
      return C.fundsDrip;
    }

    function createCircle(input) {
      requireUser();
      const name = String(input.name || '').trim();
      const contribution = Math.round(Number(input.contribution) || 0);
      const size = Math.round(Number(input.size) || 0);
      const cycle = input.cycle;
      const L = C.limits;
      if (!name) fail('Give your circle a name.');
      if (name.length > L.nameMax) fail('Circle names can be up to ' + L.nameMax + ' characters.');
      if (contribution < L.minContribution) fail('The contribution must be at least ' + U.naira(L.minContribution) + '.');
      if (contribution > L.maxContribution) fail('The contribution can be at most ' + U.naira(L.maxContribution) + '.');
      if (size < L.minMembers || size > L.maxMembers) fail('A circle needs between ' + L.minMembers + ' and ' + L.maxMembers + ' members.');
      if (!C.cycles[cycle]) fail('Choose how often members contribute.');
      const deposit = depositFor(contribution);
      if (state.wallet.balance < deposit) fail('NEED_FUNDS');

      const c = {
        id: 'c' + U.uid('').slice(0, 7).toLowerCase().replace(/[^a-z0-9]/g, 'x'),
        code: input.code || U.inviteCode(8),
        name, icon: input.icon || 'users', contribution, cycle, size,
        creatorId: 'me', createdAt: now(), status: 'forming',
        members: [], order: [], startedAt: 0, cycles: [], tagline: input.tagline || ''
      };
      c.members.push({ id: 'me', name: state.user.name, deposit, joinedAt: now(), status: 'ok', missed: 0 });
      state.wallet.balance -= deposit;
      addTx('deposit', -deposit, 'Security deposit · ' + name, c.id);
      state.circles[c.id] = c;
      state.circleOrder.unshift(c.id);
      addEvent('circle_created', c, { memberId: 'me' });
      emit();
      return c.id;
    }

    function findByCode(code) {
      const want = String(code || '').trim().toUpperCase();
      if (!want) return null;
      const id = state.circleOrder.find((cid) => state.circles[cid].code === want);
      return id ? state.circles[id] : null;
    }

    function joinCircle(id) {
      requireUser();
      const c = state.circles[id];
      if (!c) fail('We could not find that circle.');
      if (isMine(c)) fail('You are already in this circle.');
      if (c.status !== 'forming' || c.members.length >= c.size) fail('This circle is already full.');
      const deposit = depositFor(c.contribution);
      if (state.wallet.balance < deposit) fail('NEED_FUNDS');
      state.wallet.balance -= deposit;
      addTx('deposit', -deposit, 'Security deposit · ' + c.name, c.id);
      c.members.push({ id: 'me', name: state.user.name, deposit, joinedAt: now(), status: 'ok', missed: 0 });
      addEvent('member_joined', c, { memberId: 'me' });
      if (c.members.length === c.size) startCircle(c);
      emit();
      return c.id;
    }

    /** Demo helper: a friend accepts the invite. */
    function addDemoMember(id) {
      const c = state.circles[id];
      if (!c || c.status !== 'forming' || c.members.length >= c.size) return false;
      const used = {};
      c.members.forEach((m) => { used[m.name] = true; });
      const name = DEMO_NAMES.find((n) => !used[n]) || ('Friend ' + (c.members.length + 1));
      c.members.push({
        id: 'm' + U.hashStr(c.id + name).toString(36), name,
        deposit: depositFor(c.contribution), joinedAt: now(), status: 'ok', missed: 0
      });
      addEvent('member_joined', c, { memberId: c.members[c.members.length - 1].id });
      if (c.members.length === c.size) startCircle(c);
      emit();
      return true;
    }

    function contribute(id) {
      requireUser();
      tick();
      const c = state.circles[id];
      if (!c) fail('We could not find that circle.');
      if (c.status !== 'active') fail('This circle is not collecting contributions right now.');
      const me = memberOf(c, 'me');
      if (!me || me.status !== 'ok') fail('You are not an active member of this circle.');
      const k = currentIndex(c);
      const cy = c.cycles[k];
      if (cy.settled) fail('This round is complete. The next one opens soon.');
      if (cy.contributions.me) fail('You have already contributed this round.');
      if (state.wallet.balance < c.contribution) fail('NEED_FUNDS');

      state.wallet.balance -= c.contribution;
      cy.contributions.me = { amount: c.contribution, at: now(), source: 'wallet' };
      addTx('contribution', -c.contribution, 'Contribution · ' + c.name, c.id);
      addEvent('contributed', c, { memberId: 'me', amount: c.contribution, cycle: k });
      if (everyoneHasPaid(c, k)) settleCycle(c, k, 'early');
      emit();
      return { circleId: c.id, cycle: k };
    }

    /** Demo helper: everyone else pays for the current round. */
    function friendsContribute(id) {
      tick();
      const targets = id ? [state.circles[id]] : state.circleOrder.map((x) => state.circles[x]);
      let n = 0;
      targets.forEach((c) => {
        if (!c || c.status !== 'active' || !isMine(c)) return;
        const k = currentIndex(c);
        const cy = c.cycles[k];
        if (cy.settled) return;
        c.members.forEach((m) => {
          if (m.id === 'me' || m.status !== 'ok' || cy.contributions[m.id]) return;
          cy.contributions[m.id] = { amount: c.contribution, at: now(), source: 'wallet' };
          addEvent('contributed', c, { memberId: m.id, amount: c.contribution, cycle: k });
          n++;
        });
        if (everyoneHasPaid(c, k)) settleCycle(c, k, 'early');
      });
      emit();
      return n;
    }

    /** Demo helper: jump the clock to the next round boundary of any active circle. */
    function skipToNextRound() {
      tick();
      const t = now();
      let target = Infinity;
      state.circleOrder.forEach((cid) => {
        const c = state.circles[cid];
        if (!c || c.status !== 'active' || !isMine(c)) return;
        const k = currentIndex(c);
        const due = c.cycles[k].due;
        if (due > t && due < target) target = due;
      });
      if (!isFinite(target)) return false;
      state.clockOffset += (target - t) + 1000;
      tick();
      emit();
      return true;
    }

    function markSeen() { state.seenAt = now(); emit(); }

    /* ---------- selectors ---------- */

    function myCircles() {
      return state.circleOrder.map((id) => state.circles[id]).filter((c) => c && isMine(c));
    }

    function sumWalletContribs(c, memberId) {
      let n = 0;
      c.cycles.forEach((cy) => {
        const r = cy.contributions[memberId];
        if (r && r.source === 'wallet') n += r.amount;
      });
      return n;
    }

    function view(c) {
      const cfg = C.cycles[c.cycle];
      const me = memberOf(c, 'me');
      const v = {
        id: c.id, code: c.code, name: c.name, icon: c.icon, status: c.status,
        contribution: c.contribution, cycle: c.cycle, cycleLabel: cfg.label, cycleNoun: cfg.noun,
        size: c.size, memberCount: c.members.length, pot: c.contribution * c.size,
        isMember: !!me, deposit: me ? me.deposit : 0, tagline: c.tagline || '',
        members: c.members, creatorName: nameOf(c, c.creatorId)
      };
      v.target = c.contribution * c.size;
      v.saved = c.status === 'forming' ? 0 : sumWalletContribs(c, 'me');
      v.progress = v.target ? Math.round((v.saved / v.target) * 100) : 0;
      if (c.status === 'forming') { v.waiting = c.size - c.members.length; return v; }

      const k = currentIndex(c);
      const cy = c.cycles[k];
      const nextK = firstUnsettled(c);
      v.k = k;
      v.roundNumber = k + 1;
      v.due = cy.due;
      v.roundSettled = cy.settled;
      v.userContributed = !!cy.contributions.me && cy.contributions.me.source === 'wallet';
      v.activeMembers = c.members.filter((m) => m.status === 'ok').length;
      v.paidCount = c.members.filter((m) => m.status === 'ok' && !!cy.contributions[m.id]).length;
      v.nextPayoutAt = nextK >= 0 ? c.cycles[nextK].due : null;
      v.nextRecipientId = nextK >= 0 ? plannedRecipient(c) : null;
      v.nextRecipientName = v.nextRecipientId ? nameOf(c, v.nextRecipientId) : '';
      v.myTurnNext = v.nextRecipientId === 'me';

      const paid = paidRecipients(c);
      v.order = c.order.map((id, i) => {
        const m = memberOf(c, id);
        const payoutCycle = c.cycles.find((x) => x.settled && x.payout && x.payout.recipientId === id);
        let st = 'upcoming';
        if (paid[id]) st = 'paid';
        else if (m.status === 'defaulted') st = 'out';
        else if (id === v.nextRecipientId) st = 'next';
        const when = payoutCycle ? payoutCycle.payout.at : c.cycles[i].due;
        return { id, name: id === 'me' ? m.name : m.name, isMe: id === 'me', status: st, at: when, position: i + 1, missed: m.missed || 0 };
      });
      v.contributors = c.members.map((m) => {
        const r = cy.contributions[m.id];
        return { id: m.id, name: m.name, isMe: m.id === 'me', paid: !!r, source: r ? r.source : null, at: r ? r.at : null };
      });
      return v;
    }

    function circleView(id) { const c = state.circles[id]; return c ? view(c) : null; }
    function myCircleViews() { return myCircles().map(view); }

    function totalSaved() {
      let n = 0;
      myCircles().forEach((c) => { if (c.status === 'active') n += sumWalletContribs(c, 'me'); });
      return n;
    }

    function lockedDeposits() {
      let n = 0;
      myCircles().forEach((c) => { if (c.status !== 'completed') { const m = memberOf(c, 'me'); if (m) n += m.deposit; } });
      return n;
    }

    function stats(memberId) {
      memberId = memberId || 'me';
      let onTime = 0, late = 0, defaults = 0, payouts = 0, circles = 0;
      state.circleOrder.forEach((id) => {
        const c = state.circles[id];
        const m = memberOf(c, memberId);
        if (!m) return;
        circles++;
        if (m.status === 'defaulted') defaults++;
        c.cycles.forEach((cy) => {
          const r = cy.contributions[memberId];
          if (r) { if (r.source === 'wallet') onTime++; else late++; }
          if (cy.settled && cy.payout && cy.payout.recipientId === memberId) payouts++;
        });
      });
      const history = onTime + late + defaults;
      const raw = 60 + Math.min(32, onTime * 2.5) - late * 15 - defaults * 40;
      const score = U.clamp(Math.round(raw), 0, 100);
      let label = 'Fair';
      if (!history) label = 'New member';
      else if (score >= 85) label = 'Excellent';
      else if (score >= 70) label = 'Good';
      else if (score < 50) label = 'Needs work';
      let note = 'Keep paying on time to build your score.';
      if (!history) note = 'Make your first contribution to start building a score.';
      else if (score >= 85) note = "You're a reliable member. Keep it up!";
      else if (score >= 70) note = 'Nice work. A few more on-time rounds and you will be at the top.';
      return { onTime, late, defaults, payouts, circles, score, label, note };
    }

    /** The user's contributions across every circle, newest first. */
    function contributionHistory(limit) {
      const rows = [];
      state.circleOrder.forEach((id) => {
        const c = state.circles[id];
        c.cycles.forEach((cy) => {
          const r = cy.contributions.me;
          if (r) rows.push({ circleId: c.id, circleName: c.name, amount: r.amount, at: r.at, source: r.source });
        });
      });
      rows.sort((a, b) => b.at - a.at);
      return limit ? rows.slice(0, limit) : rows;
    }

    function feed(filter) {
      const mine = {};
      myCircles().forEach((c) => { mine[c.id] = c; });
      const kinds = {
        contributions: ['contributed', 'covered', 'reminder'],
        payouts: ['payout', 'payout_soon', 'circle_completed'],
        updates: ['circle_created', 'member_joined', 'circle_started', 'defaulted', 'reminder', 'payout_soon']
      };
      return state.events
        .filter((e) => mine[e.circleId])
        .filter((e) => !filter || filter === 'all' || (kinds[filter] || []).indexOf(e.type) >= 0)
        .sort((a, b) => (b.at - a.at) || (b.seq - a.seq));
    }

    function unreadCount() {
      const mine = {};
      myCircles().forEach((c) => { mine[c.id] = true; });
      return state.events.filter((e) => mine[e.circleId] && e.at > state.seenAt && e.type !== 'circle_created').length;
    }

    /** Everything needed for a payout receipt. */
    function payoutReceipt(circleId, k) {
      const c = state.circles[circleId];
      if (!c) return null;
      const cy = c.cycles[k];
      if (!cy || !cy.payout) return null;
      return {
        circleId: c.id, circleName: c.name, cycle: k, amount: cy.payout.amount, shortBy: cy.payout.shortBy,
        at: cy.payout.at, recipientId: cy.payout.recipientId, recipientName: cy.payout.recipientId ? nameOf(c, cy.payout.recipientId) : '',
        toMe: cy.payout.recipientId === 'me',
        contributors: c.members.map((m) => {
          const r = cy.contributions[m.id];
          return { id: m.id, name: m.name, isMe: m.id === 'me', amount: r ? r.amount : 0, source: r ? r.source : 'none' };
        })
      };
    }

    function latestPayoutToMe() {
      let best = null;
      myCircles().forEach((c) => c.cycles.forEach((cy) => {
        if (cy.settled && cy.payout && cy.payout.recipientId === 'me' && (!best || cy.payout.at > best.at)) best = { circleId: c.id, cycle: cy.index, at: cy.payout.at };
      }));
      return best;
    }

    /* ---------- sample data ---------- */

    function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, ''); }

    /** Builds a circle with a believable history ending at "now". */
    function seedCircle(spec) {
      const t = now();
      const dur = C.cycles[spec.cycle].ms;
      const size = spec.members.length;
      const completed = spec.currentCycle >= size;
      const startedAt = t - spec.currentCycle * dur - spec.elapsed;
      const members = spec.members.map((name, i) => ({
        id: i === 0 ? 'me' : 'm' + slug(name),
        name: i === 0 ? state.user.name : name,
        deposit: completed ? 0 : depositFor(spec.contribution),
        depositReturned: completed ? depositFor(spec.contribution) : 0,
        joinedAt: startedAt - DAY, status: 'ok', missed: 0
      }));
      const c = {
        id: spec.id, code: spec.code, name: spec.name, icon: spec.icon, contribution: spec.contribution,
        cycle: spec.cycle, size, creatorId: members[spec.creator || 0].id, createdAt: startedAt - 2 * DAY,
        status: completed ? 'completed' : 'active', members, order: spec.order.map((i) => members[i].id),
        startedAt, cycles: [], tagline: spec.tagline || ''
      };
      const rnd = U.mulberry32(U.hashStr(spec.id));
      for (let k = 0; k < size; k++) {
        const start = startedAt + k * dur;
        const cy = {
          index: k, start, due: start + dur, contributions: {}, settled: false, payout: null,
          reminded: false, soonNotified: k === spec.currentCycle
        };
        if (k < spec.currentCycle) {
          members.forEach((m) => {
            cy.contributions[m.id] = { amount: spec.contribution, at: start + Math.floor((0.15 + rnd() * 0.65) * dur), source: 'wallet' };
          });
          cy.settled = true;
          cy.payout = { recipientId: c.order[k], amount: spec.contribution * size, shortBy: 0, at: cy.due, reason: 'due' };
        } else if (k === spec.currentCycle) {
          (spec.contributedNow || []).forEach((mi, j) => {
            const ago = (spec.contributedAgo && spec.contributedAgo[j] != null) ? spec.contributedAgo[j] : (j + 1) * 5 * MIN;
            cy.contributions[members[mi].id] = { amount: spec.contribution, at: t - ago, source: 'wallet' };
          });
        }
        c.cycles.push(cy);
      }
      state.circles[c.id] = c;
      state.circleOrder.push(c.id);

      // Feed entries for the most recent activity only.
      const push = (type, at, extra) => { state.events.push(Object.assign({ id: U.uid('e'), seq: ++state.seq, type, circleId: c.id, at }, extra || {})); };
      push('circle_created', c.createdAt, { memberId: c.creatorId });
      c.cycles.forEach((cy) => {
        if (cy.settled) push('payout', cy.payout.at, { memberId: cy.payout.recipientId, amount: cy.payout.amount, cycle: cy.index });
        else if (cy.index === spec.currentCycle) {
          Object.keys(cy.contributions).forEach((mid) => push('contributed', cy.contributions[mid].at, { memberId: mid, amount: spec.contribution, cycle: cy.index }));
        }
      });
      if (completed) push('circle_completed', c.cycles[size - 1].due);
      return c;
    }

    function seedSample() {
      seeding = true;
      const t = now();
      const user = state.user.name;

      seedCircle({
        id: 'family', code: 'FAMILY24', name: 'Family Ajo', icon: 'users', tagline: 'Building our future, together',
        contribution: 50000, cycle: 'monthly',
        members: [user, 'Bolanle Fatoki', 'Chinedu Okoro', 'Ngozi Eze', 'Kunle Bello', 'Amina Yusuf', 'Ibrahim Lawal', 'Titilayo Martins'],
        order: [0, 1, 2, 3, 4, 5, 6, 7],
        currentCycle: 1, elapsed: 30 * DAY - (2 * DAY + 14 * HOUR + 37 * MIN + 12 * 1000),
        contributedNow: [4, 2, 5], contributedAgo: [27 * MIN, 32 * MIN, 5 * HOUR]
      });
      seedCircle({
        id: 'weekend', code: 'WKND2026', name: 'Weekend Flex', icon: 'sparkle', tagline: 'Small steps, every week',
        contribution: 20000, cycle: 'weekly',
        members: [user, 'Ada Nwosu', 'Kunle Bello', 'Blessing Okafor', 'Chioma Eze'],
        order: [1, 2, 3, 0, 4], creator: 1,
        currentCycle: 3, elapsed: 4 * DAY - 40 * MIN,
        contributedNow: [1, 2], contributedAgo: [3 * HOUR, 26 * HOUR]
      });
      seedCircle({
        id: 'rent', code: 'RENT2026', name: 'Rent Helper', icon: 'home', tagline: 'Rent sorted, no stress',
        contribution: 25000, cycle: 'monthly',
        members: [user, 'Amaka Obi', 'Segun Ajayi', 'Halima Musa', 'Emeka Nwankwo', 'Funke Alabi', 'David Etim'],
        order: [2, 1, 3, 0, 4, 5, 6],
        currentCycle: 2, elapsed: 12 * DAY,
        contributedNow: [0, 1, 3], contributedAgo: [4 * DAY, 3 * DAY, 8 * HOUR]
      });
      seedCircle({
        id: 'friends', code: 'FRND2026', name: 'Friends Circle', icon: 'users', tagline: '',
        contribution: 20000, cycle: 'weekly',
        members: [user, 'Blessing Okafor', 'Ada Nwosu', 'Kunle Bello'],
        order: [2, 0, 1, 3], currentCycle: 4, elapsed: 9 * DAY
      });
      seedCircle({
        id: 'work', code: 'WORK2026', name: 'Work Squad', icon: 'briefcase', tagline: '',
        contribution: 10000, cycle: 'weekly',
        members: [user, 'Chiamaka Eze', 'Femi Adeoye', 'Sade Bello', 'Yinka Ojo'],
        order: [3, 1, 4, 2, 0], currentCycle: 5, elapsed: 16 * DAY
      });

      // A circle someone else is still filling, so the invite flow can be tried.
      const open = {
        id: 'neighbours', code: 'DEMO2026', name: 'Neighbours Ajo', icon: 'home', contribution: 15000, cycle: 'monthly', size: 6,
        creatorId: 'mngozi', createdAt: t - 2 * DAY, status: 'forming', order: [], startedAt: 0, cycles: [], tagline: 'Street welfare fund',
        members: ['Ngozi Eze', 'Segun Ajayi', 'Funke Alabi'].map((n) => ({
          id: 'm' + slug(n), name: n, deposit: 15000, joinedAt: t - 2 * DAY, status: 'ok', missed: 0
        }))
      };
      open.creatorId = open.members[0].id;
      state.circles[open.id] = open;
      state.circleOrder.push(open.id);
      seeding = false;
    }

    /* ---------- boot ---------- */

    function init() { load(); tick(); }

    return {
      init, now, subscribe, takeNotices, tick, getState: () => state,
      hasSession: () => !!(state.user && state.user.verified),
      startSession, signOut, resetDemo, setOnboarded, setTheme, updateProfile,
      addDemoFunds, createCircle, findByCode, joinCircle, addDemoMember, contribute,
      friendsContribute, skipToNextRound, markSeen,
      myCircles, myCircleViews, circleView, totalSaved, lockedDeposits, stats,
      contributionHistory, feed, unreadCount, payoutReceipt, latestPayoutToMe,
      depositFor, DEMO_NAMES
    };
  }

  const API = { create: createEngine };
  root.AjoEngine = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);