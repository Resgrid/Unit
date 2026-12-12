import { legacyIndoorZoneFeatures } from '../indoor-map-geometry';
const valid = {
  IndoorMapZoneId: 'room-1',
  Name: 'Training room',
  CenterLatitude: 41.85,
  CenterLongitude: -87.69,
  PixelGeometry: JSON.stringify([
    [-87.69, 41.85],
    [-87.689, 41.85],
    [-87.689, 41.851],
  ]),
  IsSearchable: true,
  IsDispatchable: false,
};
it('closes a genuine local geographic ring and preserves explicit permissions', () => {
  const feature = legacyIndoorZoneFeatures([valid])[0];
  expect(feature.geometry.coordinates[0]).toHaveLength(4);
  expect(feature.properties.isSearchable).toBe(true);
  expect(feature.properties.isDispatchable).toBe(false);
});
it.each([
  { ...valid, CenterLatitude: null },
  { ...valid, PixelGeometry: '[[0,0],[100,0],[100,100]]' },
  {
    ...valid,
    PixelGeometry: JSON.stringify([
      [-87.69, 41.85],
      [-87.69, 41.85],
      [-87.69, 41.85],
    ]),
  },
  {
    ...valid,
    PixelGeometry: JSON.stringify([
      [-87.69, 41.85],
      [-87.689, 41.85],
      [-87.688, 41.85],
    ]),
  },
  { ...valid, PixelGeometry: 'invalid JSON' },
])('refuses missing centres, image pixels and degenerate geometry %#', (zone) => expect(legacyIndoorZoneFeatures([zone])).toEqual([]));
