/** Tiny shared open/closed state for the global tool search dialog. */
let open = false;
const listeners = new Set<() => void>();

export function isPaletteOpen() {
  return open;
}

export function setPaletteOpen(value: boolean) {
  open = value;
  listeners.forEach((l) => l());
}

export function subscribePalette(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
