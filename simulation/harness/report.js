'use strict';

/**
 * Fold a kernel world into a balance report.
 * Wall-clock fields are not part of stateHash.
 * A thrown command never appears here: the kernel rolls the batch back.
 */

function countEvents(journal, type) {
  let count = 0;
  for (let i = 0; i < journal.length; i += 1) {
    if (journal[i].type === type) count += 1;
  }
  return count;
}

function population(state) {
  const ids = Object.keys(state.lives);
  let living = 0;
  let dead = 0;
  for (let i = 0; i < ids.length; i += 1) {
    if (state.lives[ids[i]].alive) living += 1;
    else dead += 1;
  }
  return {
    entities: Object.keys(state.entities).length,
    records: ids.length,
    living,
    dead,
  };
}

function stocks(state) {
  const totals = {};
  const ids = Object.keys(state.inventories).sort();
  for (let i = 0; i < ids.length; i += 1) {
    const slot = state.inventories[ids[i]];
    const names = Object.keys(slot);
    for (let n = 0; n < names.length; n += 1) {
      const name = names[n];
      totals[name] = (totals[name] || 0) + slot[name];
    }
  }
  return totals;
}

function balanceReport(state, extra) {
  const notes = extra && extra.note ? extra.note : '';
  return {
    schemaVersion: state.schemaVersion,
    seed: state.seed,
    tick: state.tick,
    stateHash: extra && extra.stateHash ? extra.stateHash : null,
    population: population(state),
    stocks: stocks(state),
    knowledgeLosses: countEvents(state.journal, 'proficiency-forgotten'),
    teachings: countEvents(state.journal, 'knowledge-taught'),
    studies: countEvents(state.journal, 'record-studied'),
    decisions: countEvents(state.journal, 'decision-made'),
    dealsSettled: countEvents(state.journal, 'deal-settled'),
    wavesStruck: countEvents(state.journal, 'wave-struck'),
    repairs: countEvents(state.journal, 'integrity-repaired'),
    salaryEvents: countEvents(state.journal, 'salary-debited'),
    note: notes,
  };
}

module.exports = {
  balanceReport,
  population,
  stocks,
};
