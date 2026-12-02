'use strict';

/**
 * Sidecar consequential events: draw / choose / advanceDay journal.
 * event-choose writes stock tags into the live kernel (appliedToKernel true).
 * Does not break advance / accept-crew.
 */

const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const {
  createSidecarSession,
  createSidecarServer,
  LIVE_EVENT_PATH,
} = require('../games/the-last-100/host/sidecar');

const ROOT = path.resolve(__dirname, '..');
const EVENT_SCRIPT = path.join(
  ROOT,
  'games',
  'the-last-100',
  'godot',
  'scripts',
  'event_decision.gd',
);
const CLIENT = path.join(
  ROOT,
  'games',
  'the-last-100',
  'godot',
  'scripts',
  'host_sidecar_client.gd',
);

function requestJson(port, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1',
      port,
      path: urlPath,
      method,
      headers: payload
        ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
        : {},
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try {
          json = text.trim() ? JSON.parse(text) : null;
        } catch (err) {
          reject(err);
          return;
        }
        resolve({ status: res.statusCode, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('event-draw schedules a Godot payload and keeps appliedToKernel false', () => {
  const session = createSidecarSession({ seed: 7, writeLiveEvent: true, eventDrawChance: 0 });
  const snap = session.snapshot();
  assert.strictEqual(snap.pendingEvent, null);
  assert.strictEqual(snap.eventJournal.appliedToKernel, false);
  assert.strictEqual(snap.eventJournal.pendingCount, 0);

  const drawn = session.command({
    type: 'event-draw',
    eventId: 'event.refugee-at-door',
  });
  assert.strictEqual(drawn.command.type, 'event-draw');
  assert.strictEqual(drawn.command.detail.appliedToKernel, false);
  assert.ok(drawn.pendingEvent);
  assert.strictEqual(drawn.pendingEvent.eventId, 'event.refugee-at-door');
  assert.strictEqual(drawn.pendingEvent.appliedToKernel, false);
  assert.ok(drawn.pendingEvent.title);
  assert.ok(drawn.pendingEvent.prompt);
  assert.ok(Array.isArray(drawn.pendingEvent.choices));
  assert.ok(drawn.pendingEvent.choices.length >= 2);
  assert.ok(Array.isArray(drawn.pendingEvent.choices[0].immediateTags));
  assert.match(drawn.feedback, /event-draw/);
  assert.ok(fs.existsSync(LIVE_EVENT_PATH));
  const live = JSON.parse(fs.readFileSync(LIVE_EVENT_PATH, 'utf8'));
  assert.strictEqual(live.eventId, 'event.refugee-at-door');
  assert.strictEqual(live.appliedToKernel, false);
});

test('event-choose queues delayed consequences that fire on event-advance-day', () => {
  const session = createSidecarSession({ seed: 3, writeLiveEvent: false, eventDrawChance: 0 });
  session.command({ type: 'event-draw', eventId: 'event.refugee-at-door' });
  const chosen = session.command({
    type: 'event-choose',
    eventId: 'event.refugee-at-door',
    choiceId: 'admit',
  });
  assert.strictEqual(chosen.command.detail.chosen, true);
  assert.strictEqual(chosen.command.detail.appliedToKernel, true);
  assert.strictEqual(chosen.appliedToKernel, true);
  assert.strictEqual(chosen.pendingEvent, null);
  assert.ok(chosen.command.detail.pendingConsequences.length >= 1);
  assert.strictEqual(chosen.eventJournal.flags['flag.admitted-unknowns'], true);
  assert.ok(chosen.eventJournal.attraction > 0);
  assert.match(chosen.feedback, /event-choose/);
  assert.match(chosen.feedback, /appliedToKernel/);

  const advanced = session.command({ type: 'event-advance-day', days: 4 });
  assert.strictEqual(advanced.command.detail.day, 4);
  assert.ok(advanced.command.detail.fired.length >= 1);
  assert.ok(advanced.command.detail.fired[0].tags.includes('loyalty-reveal-risk'));
  assert.strictEqual(advanced.eventJournal.flags['flag.probation-ended'], true);
  assert.strictEqual(advanced.command.detail.appliedToKernel, false);
  assert.match(advanced.feedback, /event-advance-day/);
});

test('advance day cycle can force-draw and still accepts crew', () => {
  const session = createSidecarSession({ seed: 1, writeLiveEvent: false, eventDrawChance: 0 });
  session.command({ type: 'resume' });
  const start = session.snapshot().tick;
  const toBoundary = ((24 - (start % 24)) % 24) || 24;
  const dayStep = session.command({ type: 'advance', ticks: toBoundary, drawEvent: true });
  assert.ok(dayStep.command.detail.daysApplied >= 1);
  assert.strictEqual(dayStep.command.detail.chanceDrawn, true);
  assert.ok(dayStep.pendingEvent);
  assert.strictEqual(dayStep.pendingEvent.appliedToKernel, false);

  const accepted = session.command({ type: 'accept-crew', templateId: 'crew.shape.mixed' });
  assert.strictEqual(accepted.crew.crewSize, 8);
  assert.strictEqual(accepted.paused, true);
  assert.strictEqual(accepted.pendingEvent, null);
  assert.strictEqual(accepted.eventJournal.pendingCount, 0);
  assert.strictEqual(accepted.eventJournal.day, 0);
});

test('HTTP GET /event and event-choose over /command', async () => {
  const sidecar = createSidecarServer({
    seed: 11,
    port: 0,
    session: createSidecarSession({ seed: 11, writeLiveEvent: false, eventDrawChance: 0 }),
  });
  const info = await sidecar.listen();
  try {
    const empty = await requestJson(info.port, 'GET', '/event');
    assert.strictEqual(empty.status, 200);
    assert.strictEqual(empty.json.pendingEvent, null);
    assert.strictEqual(empty.json.appliedToKernel, false);

    await requestJson(info.port, 'POST', '/command', {
      type: 'event-draw',
      eventId: 'event.raid-warning',
    });
    const pending = await requestJson(info.port, 'GET', '/event');
    assert.strictEqual(pending.json.pendingEvent.eventId, 'event.raid-warning');
    assert.ok(pending.json.pendingEvent.choices.length >= 2);

    const chosen = await requestJson(info.port, 'POST', '/command', {
      type: 'event-choose',
      occurrenceId: pending.json.pendingEvent.occurrenceId,
      choiceId: 'deterrent',
    });
    assert.strictEqual(chosen.status, 200);
    assert.strictEqual(chosen.json.command.detail.choiceId, 'deterrent');
    assert.strictEqual(chosen.json.pendingEvent, null);
    assert.strictEqual(chosen.json.eventJournal.flags['flag.showed-teeth'], true);
  } finally {
    await sidecar.close();
  }
});

test('Godot event_decision posts event-choose when sidecar is connected', () => {
  const script = fs.readFileSync(EVENT_SCRIPT, 'utf8');
  const client = fs.readFileSync(CLIENT, 'utf8');
  assert.match(script, /fetch_pending_event|pendingEvent/);
  assert.match(script, /event_choose/);
  assert.match(script, /event_decision_stub\.json/);
  assert.match(script, /appliedToKernel/);
  assert.match(script, /appliedToKernel true|last_applied_to_kernel|_kernel_post_pending/);
  assert.match(script, /LIVE_EVENT_PATH|pending_event\.json/);
  assert.doesNotMatch(script, /simulation\/kernel|createKernel|OS\.execute/);
  assert.match(client, /event-draw/);
  assert.match(client, /event-choose/);
  assert.match(client, /event-advance-day/);
  assert.match(client, /\/event/);
});

test('event-choose with gold-spend depletes kernel gold', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false, eventDrawChance: 0 });
  session.command({ type: 'event-draw', eventId: 'event.raid-warning' });
  const goldBefore = session.snapshot().hud.resources.gold;
  const chosen = session.command({
    type: 'event-choose',
    eventId: 'event.raid-warning',
    choiceId: 'bribe',
  });
  assert.strictEqual(chosen.command.detail.appliedToKernel, true);
  assert.ok(chosen.command.detail.stockChanges);
  assert.ok(chosen.command.detail.stockChanges.gold < 0);
  assert.ok(chosen.hud.resources.gold < goldBefore);
  assert.ok(chosen.chipDeltas.gold < 0);
});

test('event edge cases: choose without draw, double-choose, unknown choice, empty advance-day', () => {
  const { SidecarSessionError } = require('../games/the-last-100/host/sidecar');
  const session = createSidecarSession({ seed: 21, writeLiveEvent: false, eventDrawChance: 0 });

  assert.throws(
    () => session.command({ type: 'event-choose', eventId: 'event.refugee-at-door', choiceId: 'admit' }),
    (error) => error instanceof SidecarSessionError && error.code === 'event-not-pending',
  );
  assert.strictEqual(session.snapshot().eventJournal.pendingCount, 0);
  assert.strictEqual(session.snapshot().eventJournal.appliedToKernel, false);

  const emptyDay = session.command({ type: 'event-advance-day', days: 2 });
  assert.strictEqual(emptyDay.command.detail.day, 2);
  assert.deepStrictEqual(emptyDay.command.detail.fired, []);
  assert.strictEqual(emptyDay.command.detail.appliedToKernel, false);

  session.command({ type: 'event-draw', eventId: 'event.refugee-at-door' });
  assert.throws(
    () => session.command({ type: 'event-choose', eventId: 'event.refugee-at-door', choiceId: 'nope' }),
    (error) => error instanceof SidecarSessionError && error.code === 'unknown-choice',
  );
  assert.strictEqual(session.snapshot().pendingEvent.eventId, 'event.refugee-at-door');
  assert.strictEqual(session.snapshot().eventJournal.pendingCount, 1);

  session.command({ type: 'event-choose', eventId: 'event.refugee-at-door', choiceId: 'admit' });
  assert.throws(
    () => session.command({ type: 'event-choose', eventId: 'event.refugee-at-door', choiceId: 'admit' }),
    (error) => error instanceof SidecarSessionError && error.code === 'event-not-pending',
  );
  assert.strictEqual(session.snapshot().pendingEvent, null);
  assert.ok(session.snapshot().eventJournal.pendingConsequenceCount >= 1);
});

test('nested payload event commands and drawEvent force/skip on advance', () => {
  const nested = createSidecarSession({ seed: 22, writeLiveEvent: false, eventDrawChance: 0 });
  const drawn = nested.command({
    type: 'event-draw',
    payload: { eventId: 'event.raid-warning' },
  });
  assert.strictEqual(drawn.pendingEvent.eventId, 'event.raid-warning');
  assert.strictEqual(drawn.pendingEvent.appliedToKernel, false);

  const chosen = nested.command({
    type: 'event-choose',
    payload: { eventId: 'event.raid-warning', choiceId: 'deterrent' },
  });
  assert.strictEqual(chosen.command.detail.choiceId, 'deterrent');
  assert.strictEqual(chosen.pendingEvent, null);
  assert.strictEqual(chosen.eventJournal.flags['flag.showed-teeth'], true);

  const advanced = nested.command({
    type: 'event-advance-day',
    payload: { days: 3 },
  });
  assert.strictEqual(advanced.command.detail.day, 3);
  assert.strictEqual(advanced.command.detail.days, 3);
  assert.strictEqual(advanced.command.detail.appliedToKernel, false);

  const forceSession = createSidecarSession({ seed: 1, writeLiveEvent: false, eventDrawChance: 0 });
  forceSession.command({ type: 'resume' });
  const start = forceSession.snapshot().tick;
  const toBoundary = ((24 - (start % 24)) % 24) || 24;
  const forced = forceSession.command({
    type: 'advance',
    payload: { ticks: toBoundary, drawEvent: true },
  });
  assert.ok(forced.command.detail.daysApplied >= 1);
  assert.strictEqual(forced.command.detail.chanceDrawn, true);
  assert.ok(forced.pendingEvent);
  assert.strictEqual(forced.pendingEvent.appliedToKernel, false);
  assert.strictEqual(forced.commandCount, 2);

  const skipSession = createSidecarSession({ seed: 1, writeLiveEvent: false, eventDrawChance: 1 });
  skipSession.command({ type: 'resume' });
  const skipStart = skipSession.snapshot().tick;
  const skipBoundary = ((24 - (skipStart % 24)) % 24) || 24;
  const skipped = skipSession.command({ type: 'advance', ticks: skipBoundary, drawEvent: false });
  assert.ok(skipped.command.detail.daysApplied >= 1);
  assert.strictEqual(skipped.command.detail.chanceDrawn, false);
  assert.strictEqual(skipped.pendingEvent, null);

  const accepted = forceSession.command({ type: 'accept-crew', templateId: 'crew.shape.mixed' });
  assert.strictEqual(accepted.crew.crewSize, 8);
  assert.strictEqual(accepted.pendingEvent, null);
  assert.strictEqual(accepted.eventJournal.pendingCount, 0);
  forceSession.command({ type: 'resume' });
  const after = forceSession.command({ type: 'advance', ticks: 1 });
  assert.strictEqual(after.command.detail.advanced, 1);
});
