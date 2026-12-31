// Moduly z Macu, které telefon nepotřebuje. Kdo je zavolá, dostane srozumitelnou chybu.
module.exports = new Proxy({}, { get: (_t, jmeno) => (jmeno === '__esModule' ? true : jmeno === 'then' ? undefined : () => { throw new Error(`Tohle umí jen počítač (${String(jmeno)}).`); }) });
