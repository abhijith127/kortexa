export function offerUndo(label: string, undo: () => void | Promise<void>) {
  window.dispatchEvent(new CustomEvent("kortexa-undoable", { detail: { label, undo } }));
}
