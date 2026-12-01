export function normalizePaperSVGFragments(root, {unwrap = false} = {}) {
  // Each Paper.js item export starts its definition IDs again at 1. Nested
  // SVG elements do not scope those IDs in the combined SVG document.
  const fragments = [...root.querySelectorAll('svg > defs')].filter(defs => {
    const svg = defs.parentElement;
    return svg !== root && svg.firstElementChild === defs && svg.childElementCount === 2 &&
      [...svg.attributes].every(attribute => attribute.name === 'id' && attribute.value.startsWith('vector-lab-build-'));
  });
  if (!fragments.length) return;

  const usedIds = new Set(), duplicateIds = new Set();
  for (const node of root.querySelectorAll('[id]')) {
    if (usedIds.has(node.id)) duplicateIds.add(node.id);
    usedIds.add(node.id);
  }
  // A Paper.js wrapper has no intended viewport. Keep the root artboard as
  // the only viewport so translated groups are clipped in page coordinates.
  const sharedDefs = unwrap ? root.ownerDocument.createElementNS(root.namespaceURI, 'defs') : null;
  let nextId = 0;
  for (const defs of fragments) {
    const ids = new Map();
    for (const definition of defs.children) {
      if (!definition.id || (!unwrap && !duplicateIds.has(definition.id))) continue;
      let id;
      do {
        id = `vector-lab-def-${++nextId}`;
      } while (usedIds.has(id));
      ids.set(definition.id, id);
      definition.id = id;
    }
    const svg = defs.parentElement;
    if (ids.size) {
      for (const node of svg.querySelectorAll('*')) {
        for (const attribute of node.attributes) {
          const url = /^url\(#([^)]+)\)$/.exec(attribute.value);
          if (url && ids.has(url[1])) {
            attribute.value = `url(#${ids.get(url[1])})`;
          } else if (attribute.localName === 'href' && attribute.value.startsWith('#')) {
            const id = ids.get(attribute.value.slice(1));
            if (id) attribute.value = `#${id}`;
          }
        }
      }
    }
    if (sharedDefs) {
      const item = defs.nextElementSibling;
      if (svg.id) item.id = svg.id;
      sharedDefs.append(...defs.children);
      svg.replaceWith(item);
    }
  }
  if (sharedDefs) root.prepend(sharedDefs);
}
