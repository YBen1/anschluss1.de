// The preview selects an isolated storage adapter before loading the signed-in workspace.
// Never fall back to a shared browser project after entering a private session.
let selected;
export function isTabProject() {
  return globalThis.document?.documentElement?.hasAttribute('data-a1-tab') === true;
}

export function startTabProject(adapter) {
  if (
    selected ||
    !isTabProject() ||
    !['getItem', 'setItem', 'removeItem'].every((name) => typeof adapter?.[name] === 'function')
  )
    throw Error('Speicher für diese Sitzung prüfen.');
  selected = adapter;
}

export function projectStorage() {
  if (selected) return selected;
  if (isTabProject()) throw Error('Diese Sitzung ist noch nicht bereit.');
  return globalThis.localStorage;
}
