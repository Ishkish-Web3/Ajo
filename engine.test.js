/* Run with:  node --test tests/
 * Exercises the rules the AjoCircle contract enforces, through the demo engine. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/config.js');
const Engine = require('../js/engine.js');

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 7, 12, 0, 0);

function fresh(opts) {
  opts = opts || {};
  const clock = { t: T0 };
  const e = Engine.create({ clock: () => clock.t, persist: false });
  e.startSession({ name: 'Tunde Adewale', sample: !!opts.sample });
  return { e, clock };
}

function newCircle(e, over) {
  return e.createCircle(Object.assign({ name: 'Test Ajo', contribution: 10000, size: 3, cycle: 'weekly' }, over || {}));
}

function fillCircle(e, id) {
  while (e.circleView(id).status === 'forming') e.addDemoMember(id);
}

test('creating a circle needs funds for the security deposit', () => {
  const { e } = fresh();
  assert.throws(() => newCircle(e), (err) => err.userMessage === 'NEED_FUNDS');
  e.addDemoFunds();
  const id = newCircle(e);
  const v = e.circleView(id);
  assert.equal(v.status, 'forming');
  assert.equal(v.deposit, 10000);
  assert.equal(e.getState().wallet.balance, C.fundsDrip - 10000);
  assert.equal(e.lockedDeposits(), 10000);
});

test('validates circle inputs', () => {
  const { e } = fresh();
  e.addDemoFunds();
  assert.throws(() => newCircle(e, { name: '  ' }), /name/i);
  assert.throws(() => newCircle(e, { size: 1 }), /members/i);
  assert.throws(() => newCircle(e, { size: 99 }), /members/i);
  assert.throws(() => newCircle(e, { contribution: 10 }), /at least/i);
  assert.throws(() => newCircle(e, { cycle: 'daily' }), /how often/i);
});

test('circle starts automatically once full and draws a payout order', () => {
  const { e } = fresh();
  e.addDemoFunds();
  const id = newCircle(e, { size: 4 });
  assert.equal(e.addDemoMember(id), true);
  assert.equal(e.circleView(id).status, 'forming');
  assert.equal(e.circleView(id).waiting, 2);
  e.addDemoMember(id);
  e.addDemoMember(id);
  const v = e.circleView(id);
  assert.equal(v.status, 'active');
  assert.equal(v.order.length, 4);
  assert.equal(new Set(v.order.map((r) => r.id)).size, 4);
  assert.equal(e.addDemoMember(id), false);
});

test('payout order is reproducible from the circle code', () => {
  const a = fresh(); const b = fresh();
  [a, b].forEach((x) => x.e.addDemoFunds());
  const ida = newCircle(a.e, { code: 'SAMECODE' });
  const idb = newCircle(b.e, { code: 'SAMECODE' });
  fillCircle(a.e, ida); fillCircle(b.e, idb);
  assert.deepEqual(a.e.circleView(ida).order.map((r) => r.name), b.e.circleView(idb).order.map((r) => r.name));
});

test('contribution debits the wallet and cannot be repeated in a round', () => {
  const { e } = fresh();
  e.addDemoFunds();
  const id = newCircle(e);
  fillCircle(e, id);
  const before = e.getState().wallet.balance;
  e.contribute(id);
  assert.equal(e.getState().wallet.balance, before - 10000);
  assert.throws(() => e.contribute(id), /already contributed/i);
});

test('round pays out early once every member has paid', () => {
  const { e } = fresh();
  e.addDemoFunds();
  const id = newCircle(e);
  fillCircle(e, id);
  e.contribute(id);
  assert.equal(e.circleView(id).roundSettled, false);
  e.friendsContribute(id);
  const v = e.circleView(id);
  assert.equal(v.roundSettled, true);
  const paid = v.order.filter((r) => r.status === 'paid');
  assert.equal(paid.length, 1);
  const receipt = e.payoutReceipt(id, 0);
  assert.equal(receipt.amount, 30000);
  assert.equal(receipt.shortBy, 0);
  assert.throws(() => e.contribute(id), /already contributed|round is complete/i);
});

test('the recipient receives the whole pot in their wallet', () => {
  // Find a code where the user is paid in round one, so the check is deterministic.
  let code = null;
  for (let i = 0; i < 200 && !code; i++) {
    const { e } = fresh();
    e.addDemoFunds();
    const id = newCircle(e, { code: 'TRY' + i });
    fillCircle(e, id);
    if (e.circleView(id).order[0].isMe) code = 'TRY' + i;
  }
  assert.ok(code, 'expected some code to put the user first');
  const { e } = fresh();
  e.addDemoFunds();
  const id = newCircle(e, { code });
  fillCircle(e, id);
  const before = e.getState().wallet.balance;
  e.contribute(id);
  e.friendsContribute(id);
  assert.equal(e.getState().wallet.balance, before - 10000 + 30000);
  assert.equal(e.takeNotices().filter((n) => n.type === 'payout_me').length, 1);
});

test('a missed round is covered by the security deposit', () => {
  const { e, clock } = fresh();
  e.addDemoFunds();
  const id = newCircle(e);
  fillCircle(e, id);
  e.friendsContribute(id); // everyone but the user pays
  clock.t += 8 * DAY;       // the weekly round ends
  e.tick();
  const v = e.circleView(id);
  assert.equal(v.deposit, 0);
  const s = e.stats();
  assert.equal(s.late, 1);
  assert.equal(s.defaults, 0);
  assert.ok(s.score < 60);
  assert.equal(e.payoutReceipt(id, 0).shortBy, 0);
  assert.ok(e.feed('all').some((x) => x.type === 'covered'));
});

test('a second miss with no deposit left marks the member defaulted', () => {
  const { e, clock } = fresh();
  e.addDemoFunds();
  const id = newCircle(e, { size: 4 });
  fillCircle(e, id);
  e.friendsContribute(id);
  clock.t += 8 * DAY; e.tick();           // round 1 missed, deposit spent
  e.friendsContribute(id);
  clock.t += 8 * DAY; e.tick();           // round 2 missed, nothing left to cover
  const state = e.getState();
  const me = state.circles[id].members.find((m) => m.id === 'me');
  assert.equal(me.status, 'defaulted');
  const receipt = e.payoutReceipt(id, 1);
  assert.equal(receipt.shortBy, 10000);
  assert.equal(receipt.amount, 30000);
  assert.equal(e.stats().defaults, 1);
  assert.throws(() => e.contribute(id), /not an active member|round is complete/i);
});

test('a defaulted member loses their payout turn', () => {
  const { e, clock } = fresh();
  e.addDemoFunds();
  const id = newCircle(e, { size: 4, code: 'DFLT' });
  fillCircle(e, id);
  e.friendsContribute(id); clock.t += 8 * DAY; e.tick();
  e.friendsContribute(id); clock.t += 8 * DAY; e.tick();
  const v = e.circleView(id);
  const me = v.order.find((r) => r.isMe);
  assert.equal(me.status === 'out' || me.status === 'paid', true);
  const recipients = [0, 1].map((k) => e.payoutReceipt(id, k).recipientId);
  assert.equal(new Set(recipients).size, 2);
});

test('finishing every round completes the circle and returns the deposit', () => {
  const { e } = fresh();
  e.addDemoFunds();
  const id = newCircle(e);
  fillCircle(e, id);
  const start = e.getState().wallet.balance;
  for (let r = 0; r < 3; r++) {
    e.contribute(id);
    e.friendsContribute(id);
    if (r < 2) e.skipToNextRound();
  }
  const v = e.circleView(id);
  assert.equal(v.status, 'completed');
  // Paid 3 x 10,000 in, received one 30,000 pot, deposit of 10,000 came back.
  assert.equal(e.getState().wallet.balance, start + 10000);
  assert.equal(e.lockedDeposits(), 0);
  assert.ok(e.feed('payouts').some((x) => x.type === 'circle_completed'));
});

test('quick demo rounds settle on their own as the clock moves', () => {
  const { e, clock } = fresh();
  e.addDemoFunds();
  const id = newCircle(e, { cycle: 'quick' });
  fillCircle(e, id);
  e.friendsContribute(id);
  clock.t += 3 * 60 * 1000;
  e.tick();
  assert.equal(e.circleView(id).roundSettled === true || e.circleView(id).k >= 1, true);
  assert.equal(e.payoutReceipt(id, 0).recipientId !== null, true);
});

test('skipToNextRound moves the clock to the next boundary', () => {
  const { e } = fresh({ sample: true });
  const before = e.now();
  assert.equal(e.skipToNextRound(), true);
  assert.ok(e.now() > before);
});

test('joining a circle needs a deposit and fills a seat', () => {
  const { e } = fresh({ sample: true });
  const open = e.findByCode('demo2026');
  assert.ok(open);
  assert.throws(() => e.joinCircle(open.id), (err) => err.userMessage === 'NEED_FUNDS');
  e.addDemoFunds();
  e.joinCircle(open.id);
  assert.equal(e.circleView(open.id).memberCount, 4);
  assert.throws(() => e.joinCircle(open.id), /already in/i);
});

test('sample data gives the profile a consistent history', () => {
  const { e } = fresh({ sample: true });
  const views = e.myCircleViews();
  assert.deepEqual(views.map((v) => v.name).sort(), ['Family Ajo', 'Friends Circle', 'Rent Helper', 'Weekend Flex', 'Work Squad']);
  const s = e.stats();
  assert.equal(s.circles, 5);
  assert.equal(s.late, 0);
  assert.equal(s.score, 92);
  assert.equal(s.label, 'Excellent');
  const weekend = views.find((v) => v.name === 'Weekend Flex');
  assert.equal(weekend.progress, 60);
  assert.equal(weekend.myTurnNext, true);
  assert.equal(views.find((v) => v.name === 'Rent Helper').progress, 43);
  assert.equal(e.totalSaved(), 185000);
  assert.equal(e.circleView('family').order[0].status, 'paid');
  assert.equal(e.circleView('family').nextRecipientName, 'Bolanle Fatoki');
  assert.equal(e.circleView('friends').status, 'completed');
  assert.equal(e.getState().wallet.balance, 0);
});

test('sample circles are tidy at the start: reminders and unread counts', () => {
  const { e } = fresh({ sample: true });
  assert.equal(e.unreadCount(), 0);
  e.tick();
  const types = e.feed('all').map((x) => x.type);
  assert.ok(types.includes('contributed'));
  assert.ok(types.includes('payout'));
});

test('new members start with a neutral trust score', () => {
  const { e } = fresh();
  const s = e.stats();
  assert.equal(s.label, 'New member');
  assert.equal(s.score, 60);
});

test('state survives a JSON round trip', () => {
  const { e } = fresh({ sample: true });
  const copy = JSON.parse(JSON.stringify(e.getState()));
  assert.equal(copy.circleOrder.length, e.getState().circleOrder.length);
  assert.equal(copy.v, 1);
});
