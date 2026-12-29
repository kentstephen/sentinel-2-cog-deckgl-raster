/**
 * Load scoreboard for one set of sources: how many COGs are open, failed, or
 * opening right now, plus per-failure detail for the "copy all" debug list.
 *
 * It lives outside React because the events come from async, non-render code:
 * the MosaicLayer `getSource` promise and `getTileData`'s give-up branch. App
 * makes a new board whenever the source set or render mode changes, so a late
 * result from the previous set lands on the previous board and can't skew the
 * counts on screen.
 *
 * MosaicLayer opens only the items in view, so `loaded` can stay below the
 * number of sources found.
 */

export type Failure = { url: string; err: string };
export type StatsSnapshot = {
  loaded: number;
  failed: number;
  /** Opens in flight. */
  loading: number;
  /** Failed source opens and failed tiles. */
  failures: Failure[];
};

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export class LoadBoard {
  // Keyed by item id: an item that is evicted and opened again counts once.
  private loaded = new Set<string>();
  private failedSources = new Map<string, Failure>();
  private failedTiles = new Map<string, Failure>();
  private loading = 0;
  private listeners = new Set<() => void>();
  private emitQueued = false;
  private snapshot: StatsSnapshot = { loaded: 0, failed: 0, loading: 0, failures: [] };

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getSnapshot = (): StatsSnapshot => this.snapshot;

  /** Count one source open from start to finish. Aborted opens leave no mark. */
  async track<T>(id: string, url: string, signal: AbortSignal | undefined, open: () => Promise<T>): Promise<T> {
    this.loading += 1;
    this.emit();
    try {
      const source = await open();
      this.failedSources.delete(id);
      this.loaded.add(id);
      return source;
    } catch (err) {
      if (!signal?.aborted) this.failedSources.set(id, { url, err: message(err) });
      throw err;
    } finally {
      this.loading -= 1;
      this.emit();
    }
  }

  tileFailed(tile: string, err: unknown) {
    this.failedTiles.set(tile, { url: tile, err: message(err) });
    this.emit();
  }

  // Deferred, because deck.gl can start an open while React is rendering, and
  // batched, because opens arrive in bursts.
  private emit() {
    if (this.emitQueued) return;
    this.emitQueued = true;
    setTimeout(() => {
      this.emitQueued = false;
      this.snapshot = {
        loaded: this.loaded.size,
        failed: this.failedSources.size,
        loading: this.loading,
        failures: [...this.failedSources.values(), ...this.failedTiles.values()],
      };
      for (const l of this.listeners) l();
    }, 0);
  }
}
