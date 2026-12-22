// Tells whoever wants to know that the work on the page has changed. useHistory says so by itself.
// An app that keeps its work in another way calls edited() after each change.
const listeners = new Set<() => void>();

export function edited(): void {
  for (const listener of listeners) listener();
}

export function onEdit(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
