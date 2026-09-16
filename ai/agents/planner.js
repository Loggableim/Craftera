'use strict';

/**
 * Craftera Planner (AP-12.4).
 *
 * Übersetzt eine Architektur (Scenes, Entities, Components aus AP-12.3) in
 * einen Task Graph (Master Prompt §45): eine Liste von Tasks mit
 * Dependencies, die Worker-Agents (AP-12.7) ausführen können.
 *
 * Der Planner arbeitet in zwei fokussierten AI-Schritten (robust gegen
 * Token-Limits); die Task-Verdrahtung (Dependencies) erfolgt deterministisch
 * im Code.
 *
 * Verifikation (DoD): "Task Graph erzeugt" — aus einer Architektur entstehen
 * Tasks mit Dependencies.
 */

const { createTask, AGENTS } = require('../../engine/task.js');
const { OpenAICompatibleProvider } = require('../providers/openaiCompatibleProvider.js');

// System-Prompt für Gameplay-Tasks.
const GAMEPLAY_PROMPT = `Du bist der Planner einer AI-Spieleplattform.
Erzeuge aus dem GDD die Gameplay-Tasks. Erzeuge höchstens 3 Tasks.
Erlaubte Agent-Typen: ${AGENTS.join(', ')}.
Antworte ausschließlich mit gültigem JSON: {"tasks":[{"title":"...","agent":"gameplay","priority":"high","description":"..."}]}`;

// System-Prompt für Scene/Asset-Tasks.
const SCENE_PROMPT = `Du bist der Planner einer AI-Spieleplattform.
Erzeuge aus der Architektur die Scene- und Asset-Tasks. Erzeuge höchstens 3 Tasks.
Erlaubte Agent-Typen: ${AGENTS.join(', ')}.
Antworte ausschließlich mit gültigem JSON: {"tasks":[{"title":"...","agent":"scene","priority":"medium","description":"..."}]}`;

// Gültige Agent-Typen als Set für die Validierung.
const VALID_AGENTS = new Set(AGENTS);

/**
 * Planner — erzeugt einen Task Graph aus einer Architektur.
 */
class Planner {
  /**
   * @param {object} options - { provider?, model? }
   */
  constructor(options = {}) {
    this.provider = options.provider || new OpenAICompatibleProvider({ model: options.model });
  }

  /**
   * Erzeugt einen Task Graph aus einer Architektur.
   * @param {object} architecture - { scenes, entities, components } (AP-12.3).
   * @param {object} opts - { gdd?, model? }
   * @returns {Promise<object>} { tasks } — Tasks mit Dependencies.
   */
  async plan(architecture, opts = {}) {
    if (!architecture || !Array.isArray(architecture.scenes) || architecture.scenes.length === 0) {
      throw new Error('Planner.plan: "architecture" mit scenes ist erforderlich');
    }

    const gdd = opts.gdd || {};
    const gddJson = JSON.stringify(gdd);
    const archSummary = JSON.stringify({
      scenes: (architecture.scenes || []).map((s) => s.name),
      entities: (architecture.entities || []).map((e) => e.name),
    });

    // Schritt 1: Gameplay-Tasks.
    const gameplayResult = await this.provider.generateStructured({
      messages: [
        { role: 'system', content: GAMEPLAY_PROMPT },
        { role: 'user', content: `GDD: ${gddJson}` },
        { role: 'user', content: `Architektur: ${archSummary}` },
      ],
      model: opts.model,
      maxTokens: 1500,
    });

    // Schritt 2: Scene/Asset-Tasks.
    const sceneResult = await this.provider.generateStructured({
      messages: [
        { role: 'system', content: SCENE_PROMPT },
        { role: 'user', content: `Architektur: ${archSummary}` },
      ],
      model: opts.model,
      maxTokens: 1500,
    });

    // Tasks normalisieren und validieren (Agent-Typ muss gültig sein).
    const rawTasks = [
      ...(Array.isArray(gameplayResult.tasks) ? gameplayResult.tasks : []),
      ...(Array.isArray(sceneResult.tasks) ? sceneResult.tasks : []),
    ];

    const tasks = [];
    const taskByTitle = {};
    for (const def of rawTasks) {
      if (!def || !def.title) continue;
      // Ungültige Agent-Typen auf 'code' mappen (Fallback, ehrlich dokumentiert).
      const agent = VALID_AGENTS.has(def.agent) ? def.agent : 'code';
      const task = createTask({
        title: String(def.title),
        agent,
        priority: def.priority,
        description: def.description,
      });
      // Duplikate per Titel vermeiden.
      if (taskByTitle[task.title]) continue;
      taskByTitle[task.title] = task;
      tasks.push(task);
    }

    if (tasks.length === 0) {
      throw new Error('Planner.plan: AI hat keine Tasks erzeugt');
    }

    // Deterministische Verdrahtung: Scene-Tasks hängen von den Gameplay-Tasks ab
    // (Szene muss existieren, bevor Gameplay darauf aufbaut). Gameplay-Tasks
    // untereinander haben keine Dependencies; Scene-Tasks hängen vom letzten
    // Gameplay-Task ab.
    const gameplayTasks = tasks.filter((t) => t.agent === 'gameplay');
    const sceneTasks = tasks.filter((t) => t.agent !== 'gameplay');
    const lastGameplay = gameplayTasks[gameplayTasks.length - 1];
    for (const sceneTask of sceneTasks) {
      sceneTask.dependencies = lastGameplay ? [lastGameplay.id] : [];
    }

    return { tasks };
  }
}

module.exports = { Planner, GAMEPLAY_PROMPT, SCENE_PROMPT };