import { readTerrarium } from '@constructive-3d/tiles';

export const terrariumUrl = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export function createDemLoader(fetchTile) {
  return async ({ bbox, origin: [lon, lat], zoom, spacingM, exaggeration = 1 }) => {
    let bytes = 0;
    const dem = await readTerrarium({
      url: terrariumUrl, bbox, origin: { lon, lat, elevation: 0 }, zoom, spacing: spacingM,
    }, {
      signal: AbortSignal.timeout(20000),
      async fetch(url, init) {
        const result = await (fetchTile ?? globalThis.fetch)(url, init);
        bytes += Number(result.headers.get('content-length')) || 0;
        return result;
      },
    });
    const { grid: { columns, rows, extent, heights }, datum, tileCount } = dem;
    const [west, south, east, north] = extent;
    return {
      datumM: datum, tiles: tileCount, bytes,
      grid: {
        columns, rows, origin: [west, south],
        spacing: [(east - west) / (columns - 1), (north - south) / (rows - 1)],
        heights: heights.map(height => height * exaggeration),
      },
    };
  };
}
