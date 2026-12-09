/* Ajo configuration.
 * Everything that changes between the demo and a real deployment lives here.
 * Going live later means editing this file and swapping the chain adapter
 * (see js/chain.js), not rewriting screens. */
(function (root) {
  'use strict';
  var DAY = 24 * 60 * 60 * 1000;

  var CONFIG = {
    appName: 'Ajo',
    tagline: 'Save together. Grow together.',

    // 'demo' runs the in-browser engine. 'chain' would use an EVM adapter.
    mode: 'demo',

    network: {
      name: 'Base Sepolia',
      chainId: 84532,
      explorer: 'https://sepolia.basescan.org',
      isTestnet: true
    },

    // The token savers pay with. In demo it is a free mock token shown 1:1
    // in naira. For a real stablecoin, set ngnPerUnit to the exchange rate.
    token: { symbol: 'dNGN', name: 'Demo Naira', decimals: 18, ngnPerUnit: 1 },

    // How much one tap on "Add demo funds" mints.
    fundsDrip: 500000,

    // Security deposit as a share of one contribution (1 = 100%).
    // Mirrors depositBps in the AjoCircle contract (10000 = 100%).
    depositRatio: 1,

    cycles: {
      monthly: { label: 'Monthly', hint: 'Contribute once every month', ms: 30 * DAY, noun: 'month' },
      weekly: { label: 'Weekly', hint: 'Contribute once every week', ms: 7 * DAY, noun: 'week' },
      quick: { label: 'Quick demo', hint: 'A new round every 2 minutes', ms: 2 * 60 * 1000, noun: 'round', demoOnly: true }
    },

    limits: {
      minMembers: 2,
      maxMembers: 20,
      minContribution: 1000,
      maxContribution: 5000000,
      nameMax: 30
    },

    storageKey: 'ajo.demo.v1'
  };

  root.AJO_CONFIG = CONFIG;
  if (typeof module !== 'undefined' && module.exports) module.exports = CONFIG;
})(typeof window !== 'undefined' ? window : globalThis);
