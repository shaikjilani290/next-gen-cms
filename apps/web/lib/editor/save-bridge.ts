/**
 * Bridge between the toolbar (which needs to save/publish/preview on demand)
 * and the builder root (which owns the autosave machinery and the store's
 * version state). The builder root registers its save function once; callers
 * await the real result instead of guessing with timers.
 */

export type SaveFn = (options?: { blocking?: boolean }) => Promise<boolean>;

let saveFn: SaveFn | null = null;

export function registerSave(fn: SaveFn): () => void {
  saveFn = fn;
  return () => {
    if (saveFn === fn) saveFn = null;
  };
}

export async function triggerSave(options?: { blocking?: boolean }): Promise<boolean> {
  if (!saveFn) return false;
  return saveFn(options);
}