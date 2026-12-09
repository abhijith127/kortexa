export function kortiEvent(name: string, detail?: unknown) {
  window.dispatchEvent(new CustomEvent(`korti:${name}`, { detail }));
}
