export const legacyIndoorZoneFeatures = (zones: Record<string, unknown>[]) => {
  const features = (zones ?? []).flatMap((zone) => {
    if (typeof zone.PixelGeometry !== 'string' || !zone.PixelGeometry.trim()) return [];
    const latitude = zone.CenterLatitude,
      longitude = zone.CenterLongitude;
    if (
      typeof latitude !== 'number' ||
      typeof longitude !== 'number' ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180 ||
      (latitude === 0 && longitude === 0)
    )
      return [];
    let ring: number[][];
    try {
      ring = JSON.parse(zone.PixelGeometry);
    } catch {
      return [];
    }
    if (
      !Array.isArray(ring) ||
      ring.length < 3 ||
      !ring.every(
        (point) =>
          Array.isArray(point) &&
          point.length === 2 &&
          point.every(Number.isFinite) &&
          Math.abs(point[0]) <= 180 &&
          Math.abs(point[1]) <= 90 &&
          Math.abs(point[0] - longitude) <= 0.02 &&
          Math.abs(point[1] - latitude) <= 0.02
      )
    )
      return [];
    const distinct = [...new Map(ring.map((point) => [point.join(','), point])).values()];
    if (distinct.length < 3) return [];
    const [a, b] = distinct;
    if (!distinct.some((c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) > 1e-14)) return [];
    const coordinates = ring.map((point) => [...point]);
    if (coordinates[0][0] !== coordinates[coordinates.length - 1][0] || coordinates[0][1] !== coordinates[coordinates.length - 1][1]) coordinates.push([...coordinates[0]]);
    return [
      {
        type: 'Feature' as const,
        id: String(zone.IndoorMapZoneId),
        geometry: { type: 'Polygon' as const, coordinates: [coordinates] },
        properties: {
          id: zone.IndoorMapZoneId,
          name: zone.Name,
          description: zone.Description,
          zoneType: zone.ZoneType,
          color: zone.Color || '#3388ff',
          isSearchable: zone.IsSearchable === true,
          isDispatchable: zone.IsDispatchable === true,
        },
      },
    ];
  });
  return features;
};
