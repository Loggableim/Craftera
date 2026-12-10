'use strict';

/**
 * Craftera Commands: AddInputAction / RemoveInputAction (MCP-07).
 *
 * Fügen InputActions zu `project.inputActions` hinzu bzw. entfernen sie,
 * jeweils invertierbar (undo stellt den vorherigen Zustand wieder her)
 * und vollständig kompatibel mit `runtime/godot/inputBridge.js`.
 *
 * Command-Formate:
 *   { "command": "AddInputAction", "name": "move_left", "keys": ["A", "Left"] }
 *   { "command": "RemoveInputAction", "name": "move_left" }
 */

const crypto = require('node:crypto');

/**
 * Erzeugt eine eindeutige, präfixierte Action-ID im Craftera-Format (`act_<base36>`).
 * @returns {string}
 */
function createActionId() {
  const random = crypto.randomBytes(16).toString('hex');
  return `act_${BigInt('0x' + random).toString(36)}`;
}

/**
 * Normalisiert das `keys`-Array einer InputAction (dedupliziert, getrimmt).
 * @param {*} keys
 * @returns {string[]}
 */
function normalizeKeys(keys) {
  if (keys === undefined) return [];
  if (!Array.isArray(keys)) {
    throw new Error('AddInputAction: "keys" muss ein Array von Key-Namen sein');
  }
  const seen = new Set();
  const normalized = [];
  for (const key of keys) {
    const trimmed = String(key ?? '').trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      normalized.push(trimmed);
    }
  }
  return normalized;
}

/**
 * Führt den AddInputAction-Command aus.
 * Legt `project.inputActions` an, falls noch nicht vorhanden. Existiert bereits
 * eine Action mit demselben `name`, werden ihre `keys` sauber aktualisiert.
 *
 * @param {object} project - GameProject-Objekt.
 * @param {object} command - { name, keys?, actionId? }.
 * @returns {object} { action, undo }.
 */
function executeAddInputAction(project, command) {
  if (!project || typeof project !== 'object') {
    throw new Error('AddInputAction: Projekt muss ein Objekt sein');
  }
  if (project.inputActions !== undefined && !Array.isArray(project.inputActions)) {
    throw new Error('AddInputAction: project.inputActions muss ein Array sein');
  }

  const name = String(command?.name ?? '').trim();
  if (!name) {
    throw new Error('AddInputAction: "name" ist erforderlich');
  }

  const keys = normalizeKeys(command.keys);

  if (!Array.isArray(project.inputActions)) {
    project.inputActions = [];
  }

  const existingIdx = project.inputActions.findIndex((a) => a && a.name === name);
  if (existingIdx !== -1) {
    const existing = project.inputActions[existingIdx];
    const previous = {
      ...existing,
      keys: Array.isArray(existing.keys) ? [...existing.keys] : [],
    };
    const updated = {
      ...existing,
      actionId: existing.actionId || command.actionId || createActionId(),
      name,
      keys,
    };
    project.inputActions[existingIdx] = updated;

    function undo() {
      const idx = project.inputActions.indexOf(updated);
      if (idx !== -1) {
        project.inputActions[idx] = previous;
      }
    }

    return { action: updated, undo };
  }

  const action = {
    actionId: command.actionId || createActionId(),
    name,
    keys,
  };
  project.inputActions.push(action);

  function undo() {
    const idx = project.inputActions.indexOf(action);
    if (idx !== -1) {
      project.inputActions.splice(idx, 1);
    }
  }

  return { action, undo };
}

/**
 * Führt den RemoveInputAction-Command aus.
 * Entfernt eine InputAction anhand von `name` (oder optional `actionId`)
 * und liefert ein invertierbares `undo`.
 *
 * @param {object} project - GameProject-Objekt.
 * @param {object} command - { name?, actionId? }.
 * @returns {object} { action, undo }.
 */
function executeRemoveInputAction(project, command) {
  if (!project || !Array.isArray(project.inputActions)) {
    throw new Error('RemoveInputAction: Projekt benötigt ein inputActions-Array');
  }

  const name = String(command?.name ?? '').trim();
  const actionId = String(command?.actionId ?? '').trim();
  if (!name && !actionId) {
    throw new Error('RemoveInputAction: "name" ist erforderlich');
  }

  const idx = project.inputActions.findIndex((a) => {
    if (!a) return false;
    if (name && a.name === name) return true;
    if (actionId && a.actionId === actionId) return true;
    return false;
  });

  if (idx === -1) {
    throw new Error(`RemoveInputAction: InputAction "${name || actionId}" nicht gefunden`);
  }

  const [action] = project.inputActions.splice(idx, 1);

  function undo() {
    project.inputActions.splice(idx, 0, action);
  }

  return { action, undo };
}

module.exports = {
  executeAddInputAction,
  executeRemoveInputAction,
};
