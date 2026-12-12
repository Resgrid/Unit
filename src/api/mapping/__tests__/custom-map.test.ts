import { api } from '@/api/common/client';
import { getCustomMap, getCustomMapLayer } from '@/api/mapping/mapping';

jest.mock('@/api/common/client', () => ({
  api: { get: jest.fn(), post: jest.fn() },
  createApiEndpoint: jest.fn(),
}));
jest.mock('@/api/common/cached-client', () => ({ createCachedApiEndpoint: jest.fn() }));
jest.mock('@/lib/storage/app', () => ({ getBaseApiUrl: () => 'https://api.example.test/api/v4' }));

it('loads Core map IDs, signs only eligible image resources, and retains geographic regions', async () => {
  const image = 'https://api.example.test/api/v4/Mapping/GetCustomMapLayerImage/floor%201';
  const mercator = 'https://api.example.test/api/v4/Mapping/GetCustomMapMercatorTile/tiled/{z}/{x}/{y}?sig=fixture';
  const regions = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [-87.6, 41.8] }, properties: { name: 'Gate' } }] };
  jest
    .mocked(api.get)
    .mockResolvedValueOnce({
      data: {
        Data: {
          Map: { IndoorMapId: 'map 1', MapType: 2, DefaultFloorId: 'floor 1' },
          Layers: [
            { IndoorMapFloorId: 'floor 1', HasImage: true, IsTiled: false },
            { IndoorMapFloorId: 'tiled', HasImage: true, IsTiled: true, MercatorTileUrl: mercator },
            { IndoorMapFloorId: 'pixel-only', HasImage: true, IsTiled: true, MercatorTileUrl: null },
          ],
        },
      },
    })
    .mockResolvedValue({ data: regions });
  jest.mocked(api.post).mockResolvedValue({ data: { Data: [{ Url: image, SignedUrl: image + '?sig=fixture' }] } });

  const { Data } = await getCustomMap('map 1');

  expect(api.get).toHaveBeenNthCalledWith(1, '/Mapping/GetCustomMap/map%201');
  expect(api.get).toHaveBeenCalledWith('/Mapping/GetCustomMapRegionsGeoJSON/floor%201');
  expect(api.post).toHaveBeenCalledWith('/Mapping/SignMapResourceUrls', { Urls: [image] });
  expect(Data).toMatchObject({ IndoorMapId: 'map 1', MapType: 2, DefaultFloorId: 'floor 1' });
  expect(Data.Layers[0]).toMatchObject({ IndoorMapFloorId: 'floor 1', signedImageUrl: image + '?sig=fixture', regions });
  expect(Data.Layers[1].MercatorTileUrl).toBe(mercator);
  expect(Data.Layers[2]).toMatchObject({ MercatorTileUrl: null, signedImageUrl: undefined });
});

it('opens a layer by its encoded path parameter', async () => {
  jest.mocked(api.get).mockResolvedValueOnce({ data: { Data: { IndoorMapFloorId: 'floor 2' } } });
  expect((await getCustomMapLayer('floor 2')).Data.IndoorMapFloorId).toBe('floor 2');
  expect(api.get).toHaveBeenLastCalledWith('/Mapping/GetCustomMapLayer/floor%202');
});
