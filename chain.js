/* Chain adapter.
 *
 * The screens never talk to the engine or to a blockchain directly. They call
 * the adapter, which today wraps the in-browser demo engine. To go on-chain,
 * implement the same methods against the contracts in /contracts and switch
 * AJO_CONFIG.mode to 'chain'.
 *
 * Method map for an EVM adapter (viem or ethers):
 *
 *   addDemoFunds()          MockNaira.faucet()                      testnet only
 *   createCircle(input)     AjoFactory.createCircle(...) then approve + AjoCircle.join()
 *   joinCircle(id)          token.approve(circle, deposit) then AjoCircle.join()
 *   contribute(id)          token.approve(circle, amount) then AjoCircle.contribute()
 *   (settlement)            AjoCircle.settle(round), called by anyone or a keeper bot
 *   (payout)                AjoCircle.claim(), batched by a smart wallet so the user
 *                           sees "paid to your wallet" without extra taps
 *   circleView(id)          reads: status, members, order, rounds, contributed(round, member)
 *   feed()                  event logs: MemberJoined, Contributed, Settled, Covered, Claimed
 *
 * Gasless use: pair an ERC-4337 smart account (Privy, Web3Auth, Biconomy,
 * ZeroDev) with a paymaster so people sign up with a phone number and never
 * hold gas tokens.
 */
(function (root) {
  'use strict';

  const REQUIRED = [
    'init', 'subscribe', 'tick', 'hasSession', 'startSession', 'signOut',
    'addDemoFunds', 'createCircle', 'findByCode', 'joinCircle', 'contribute',
    'myCircleViews', 'circleView', 'totalSaved', 'lockedDeposits', 'stats',
    'contributionHistory', 'feed', 'unreadCount', 'markSeen', 'payoutReceipt', 'getState'
  ];

  function assertAdapter(adapter) {
    REQUIRED.forEach((name) => {
      if (typeof adapter[name] !== 'function') throw new Error('Chain adapter is missing ' + name + '()');
    });
    return adapter;
  }

  function createDemoChain(engine) {
    const chain = Object.create(engine);
    Object.keys(engine).forEach((k) => { chain[k] = engine[k]; });
    chain.kind = 'demo';
    // Capabilities let the UI show demo-only controls, and hide them on a real chain.
    chain.capabilities = { faucet: true, simulate: true, fastForward: true, sampleData: true };
    return assertAdapter(chain);
  }

  function createChain(engine, config) {
    if (config.mode === 'demo') return createDemoChain(engine);
    throw new Error('Mode "' + config.mode + '" has no adapter yet. See the method map at the top of js/chain.js.');
  }

  root.AjoChain = { create: createChain, REQUIRED: REQUIRED };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.AjoChain;
})(typeof window !== 'undefined' ? window : globalThis);
