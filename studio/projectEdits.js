'use strict';

(function () {
  const collectionIds = {
    scenes: 'sceneId',
    entities: 'entityId',
    assets: 'assetId',
    components: 'componentId',
  };

  function equal(left, right) {
    return left === right || JSON.stringify(left) === JSON.stringify(right);
  }

  function record(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function conflict(path) {
    throw new Error('Das Projekt wurde an derselben Stelle geändert (' + path + '). Der Entwurf bleibt geöffnet.');
  }

  function index(items, idField, path) {
    const byId = new Map();
    for (const item of items) {
      const id = item?.[idField];
      if (typeof id !== 'string' || byId.has(id)) conflict(path);
      byId.set(id, item);
    }
    return byId;
  }

  function mergeCollection(base, local, remote, idField, path) {
    const before = index(base, idField, path);
    const edited = index(local, idField, path);
    const current = index(remote, idField, path);
    const retained = [...before.keys()].filter((id) => edited.has(id));
    const appended = [...edited.keys()].filter((id) => !before.has(id));
    // Studio additions append to existing collections. A competing reorder needs a decision.
    if (!equal([...retained, ...appended], [...edited.keys()])) conflict(path);
    const ids = new Set([...current.keys(), ...edited.keys(), ...before.keys()]);
    return [...ids].map((id) =>
      mergeValue(before.get(id), edited.get(id), current.get(id), path + '/' + id)
    ).filter((value) => value !== undefined);
  }

  function mergeValue(base, local, remote, path, key) {
    if (equal(base, local) || equal(local, remote)) return remote;
    if (equal(base, remote)) return local;
    if ([base, local, remote].every(record)) {
      const keys = new Set([...Object.keys(remote), ...Object.keys(local), ...Object.keys(base)]);
      return Object.fromEntries([...keys].map((field) => {
        const get = (value) => Object.hasOwn(value, field) ? value[field] : undefined;
        return [field, mergeValue(get(base), get(local), get(remote), path + '/' + field, field)];
      }).filter(([, value]) => value !== undefined));
    }
    const idField = Object.hasOwn(collectionIds, key) ? collectionIds[key] : null;
    if (idField && [base, local, remote].every(Array.isArray)) {
      return mergeCollection(base, local, remote, idField, path);
    }
    return conflict(path);
  }

  /** Reapplies local Studio edits where the persisted project permits an unambiguous merge. */
  function mergeProjectEdits(base, local, remote) {
    const merged = mergeValue(base, local, remote, 'Projekt');
    const scenes = new Set((merged.scenes || []).map((scene) => scene.sceneId));
    const assets = new Set((merged.assets || []).map((asset) => asset.assetId));
    for (const entity of merged.entities || []) {
      if (entity.sceneId && !scenes.has(entity.sceneId)) conflict('Szene der Entity ' + entity.entityId);
      for (const component of entity.components || []) {
        const assetId = component.props?.assetId;
        if (component.type?.toLowerCase() === 'sprite' && assetId && !assets.has(assetId)) {
          conflict('Sprite-Asset der Entity ' + entity.entityId);
        }
      }
    }
    return merged;
  }

  if (typeof module !== 'undefined') {
    module.exports = { mergeProjectEdits };
  } else {
    window.craftera = window.craftera || {};
    window.craftera.mergeProjectEdits = mergeProjectEdits;
  }
})();
