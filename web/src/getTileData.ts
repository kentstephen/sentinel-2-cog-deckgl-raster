import type { GetTileDataOptions } from "@developmentseed/deck.gl-geotiff";
import type { DecoderPool, GeoTIFF, Overview } from "@developmentseed/geotiff";
import type { Texture } from "@luma.gl/core";
import type { LoadBoard } from "./loadStats";

async function fetchTileWithRetry(
  image: GeoTIFF | Overview,
  x: number,
  y: number,
  signal: AbortSignal | undefined,
  pool: DecoderPool,
  board: LoadBoard,
  itemId: string,
  attempts = 3,
) {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await image.fetchTile(x, y, { signal, pool, boundless: false });
    } catch (err) {
      if (signal?.aborted) throw err;
      lastErr = err;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 200 * 2 ** i + Math.random() * 150));
      }
    }
  }
  console.error(`[tile] giving up on tile ${x},${y}`, lastErr);
  // Surface it on the in-panel scoreboard too, not just the console.
  board.tileFailed(`${itemId} tile ${x},${y} (${image.width}px wide level)`, lastErr);
  throw lastErr;
}

export type S2TileData = {
  width: number;
  height: number;
  byteLength: number;
  texture: Texture;
};

export async function getTileData(
  image: GeoTIFF | Overview,
  options: GetTileDataOptions,
  { board, itemId }: { board: LoadBoard; itemId: string },
  // Texture magnification filter. "nearest" = honest 10 m blocks past native
  // zoom; "linear" = smooth (interpolated, no added detail). Toggleable from
  // the panel so the two can be compared at the same zoom.
  filter: "nearest" | "linear" = "nearest",
): Promise<S2TileData> {
  const { device, x, y, signal, pool } = options;
  const tile = await fetchTileWithRetry(image, x, y, signal, pool, board, itemId);
  const { array } = tile;
  const { width, height } = array;

  if (array.layout === "band-separate") {
    throw new Error("Sentinel-2 TCI expected pixel-interleaved");
  }

  const src = array.data;
  if (!(src instanceof Uint8Array)) {
    throw new Error(`expected Uint8Array, got ${src?.constructor?.name}`);
  }
  const pixels = width * height;
  const rgba = new Uint8Array(pixels * 4);
  for (let i = 0; i < pixels; i++) {
    rgba[i * 4] = src[i * 3];
    rgba[i * 4 + 1] = src[i * 3 + 1];
    rgba[i * 4 + 2] = src[i * 3 + 2];
    rgba[i * 4 + 3] = 255;
  }

  const texture = device.createTexture({
    data: rgba,
    format: "rgba8unorm",
    width,
    height,
    sampler: {
      minFilter: filter,
      magFilter: filter,
      addressModeU: "clamp-to-edge",
      addressModeV: "clamp-to-edge",
    },
  });

  return { width, height, byteLength: rgba.byteLength, texture };
}
