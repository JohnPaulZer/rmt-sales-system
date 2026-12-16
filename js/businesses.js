'use strict';
// Stable identifiers: the original shop continues using its existing database document.
const ShopBusinesses = Object.freeze({
  meatshop: Object.freeze({ id: 'meatshop', name: "Ricky's Meatshop", documentId: 'main', filePrefix: 'RICKYS_MEATSHOP' }),
  trading: Object.freeze({ id: 'trading', name: 'Ricky Meatshop Trading', documentId: 'trading', filePrefix: 'RICKY_MEATSHOP_TRADING' })
});
if (typeof module !== 'undefined') module.exports = ShopBusinesses;
