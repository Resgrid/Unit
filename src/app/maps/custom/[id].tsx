import { useLocalSearchParams } from 'expo-router';
import { ChevronDown, Eye, EyeOff, Layers, X } from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, View } from 'react-native';

import { Loading } from '@/components/common/loading';
import ZeroState from '@/components/common/zero-state';
import Mapbox from '@/components/maps/mapbox';
import { Box } from '@/components/ui/box';
import { Card } from '@/components/ui/card';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { useDepartmentMapStyle } from '@/lib/map-style';
import { type CustomMapLayerResultData } from '@/models/v4/mapping/customMapResultData';
import { useMapsStore } from '@/stores/maps/store';

export default function CustomMapViewer() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const currentCustomMap = useMapsStore((state) => state.currentCustomMap);
  const isLoading = useMapsStore((state) => state.isLoading);
  const error = useMapsStore((state) => state.error);
  const fetchCustomMap = useMapsStore((state) => state.fetchCustomMap);
  const clearCurrentMap = useMapsStore((state) => state.clearCurrentMap);
  const mapStyle = useDepartmentMapStyle();

  const [layerVisibility, setLayerVisibility] = useState<Record<string, boolean>>({});
  const [showLayerSheet, setShowLayerSheet] = useState(false);
  const [selectedFeature, setSelectedFeature] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    if (id) {
      fetchCustomMap(id);
    }
    return () => {
      clearCurrentMap();
    };
  }, [id, fetchCustomMap, clearCurrentMap]);

  // Initialize layer visibility from defaults
  useEffect(() => {
    if (currentCustomMap?.Layers) {
      const visibility: Record<string, boolean> = {};
      currentCustomMap.Layers.forEach((layer) => {
        visibility[layer.IndoorMapFloorId] = !currentCustomMap.DefaultFloorId || layer.IndoorMapFloorId === currentCustomMap.DefaultFloorId;
      });
      setLayerVisibility(visibility);
    }
  }, [currentCustomMap]);

  const toggleLayerVisibility = useCallback((layerId: string) => {
    setLayerVisibility((prev) => ({ ...prev, [layerId]: !prev[layerId] }));
  }, []);

  const handleFeaturePress = useCallback((event: { features?: { properties?: Record<string, unknown> }[] }) => {
    if (event.features && event.features.length > 0) {
      const feature = event.features[0];
      setSelectedFeature(feature.properties ?? null);
    }
  }, []);

  const visibleLayers = useMemo(() => {
    if (!currentCustomMap?.Layers) return [];
    return currentCustomMap.Layers.filter((layer) => layerVisibility[layer.IndoorMapFloorId]);
  }, [currentCustomMap, layerVisibility]);

  const renderVectorLayer = (layer: CustomMapLayerResultData) => {
    if (!layer.regions?.features.length) return null;

    return (
      <Mapbox.ShapeSource key={`shape-${layer.IndoorMapFloorId}`} id={`shape-${layer.IndoorMapFloorId}`} shape={layer.regions} onPress={handleFeaturePress as any}>
        <Mapbox.FillLayer
          id={`fill-${layer.IndoorMapFloorId}`}
          style={{
            fillColor: '#3B82F6',
            fillOpacity: layer.Opacity * 0.3,
          }}
        />
        <Mapbox.LineLayer
          id={`line-${layer.IndoorMapFloorId}`}
          style={{
            lineColor: '#3B82F6',
            lineWidth: 2,
            lineOpacity: layer.Opacity,
          }}
        />
        <Mapbox.SymbolLayer
          id={`symbol-${layer.IndoorMapFloorId}`}
          style={{
            textField: ['get', 'name'],
            textSize: 12,
            textColor: '#1F2937',
            textHaloColor: '#FFFFFF',
            textHaloWidth: 1,
          }}
        />
      </Mapbox.ShapeSource>
    );
  };

  const renderImageLayer = (layer: CustomMapLayerResultData) => {
    const { signedImageUrl: imageUrl, BoundsNELat: north, BoundsNELon: east, BoundsSWLat: south, BoundsSWLon: west } = layer;
    if (!imageUrl || north == null || east == null || south == null || west == null || ![north, east, south, west].every(Number.isFinite) || north <= south || east <= west) return null;

    return (
      <Mapbox.ImageSource
        key={`img-${layer.IndoorMapFloorId}`}
        id={`img-${layer.IndoorMapFloorId}`}
        url={imageUrl}
        coordinates={[
          [west, north], // NW (top-left)
          [east, north], // NE (top-right)
          [east, south], // SE (bottom-right)
          [west, south], // SW (bottom-left)
        ]}
      >
        <Mapbox.RasterLayer id={`raster-img-${layer.IndoorMapFloorId}`} style={{ rasterOpacity: layer.Opacity }} />
      </Mapbox.ImageSource>
    );
  };

  const renderTiledLayer = (layer: CustomMapLayerResultData) => {
    const tileUrl = layer.MercatorTileUrl;
    if (!tileUrl) return null;

    return (
      <Mapbox.RasterSource key={`tile-${layer.IndoorMapFloorId}`} id={`tile-${layer.IndoorMapFloorId}`} tileUrlTemplates={[tileUrl]} tileSize={256}>
        <Mapbox.RasterLayer id={`raster-tile-${layer.IndoorMapFloorId}`} style={{ rasterOpacity: layer.Opacity }} />
      </Mapbox.RasterSource>
    );
  };

  const renderLayer = (layer: CustomMapLayerResultData) => (
    <React.Fragment key={layer.IndoorMapFloorId}>
      {layer.MercatorTileUrl ? renderTiledLayer(layer) : renderImageLayer(layer)}
      {renderVectorLayer(layer)}
    </React.Fragment>
  );

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-gray-50 dark:bg-gray-900">
        <Loading text={t('maps.loading')} />
      </View>
    );
  }

  if (error || !currentCustomMap) {
    return (
      <View className="flex-1 items-center justify-center bg-gray-50 dark:bg-gray-900">
        <ZeroState heading={t('maps.error_loading')} description={error || t('maps.error_loading')} isError />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-gray-50 dark:bg-gray-900">
      {/* Map */}
      <View className="flex-1">
        <Mapbox.MapView style={{ flex: 1 }} styleURL={mapStyle} logoEnabled={false} attributionEnabled={false}>
          <Mapbox.Camera
            zoomLevel={currentCustomMap.CenterLongitude != null && currentCustomMap.CenterLatitude != null ? 14 : undefined}
            centerCoordinate={currentCustomMap.CenterLongitude != null && currentCustomMap.CenterLatitude != null ? [currentCustomMap.CenterLongitude, currentCustomMap.CenterLatitude] : undefined}
            animationMode="flyTo"
            animationDuration={1000}
          />

          {visibleLayers.map(renderLayer)}
        </Mapbox.MapView>

        {/* Feature detail popover */}
        {selectedFeature ? (
          <Box className="absolute bottom-24 left-4 right-4">
            <Card className="rounded-xl bg-white p-4 shadow-lg dark:bg-gray-800">
              <HStack className="items-start justify-between">
                <VStack className="flex-1" space="xs">
                  <Text className="text-base font-bold text-gray-900 dark:text-white">{(selectedFeature.name as string) || (selectedFeature.Name as string) || t('maps.region')}</Text>
                  {selectedFeature.description || selectedFeature.Description ? (
                    <Text className="text-sm text-gray-600 dark:text-gray-400">{(selectedFeature.description as string) || (selectedFeature.Description as string)}</Text>
                  ) : null}
                  {selectedFeature.type || selectedFeature.Type ? <Text className="text-xs text-gray-500">Type: {(selectedFeature.type as string) || (selectedFeature.Type as string)}</Text> : null}
                </VStack>
                <Pressable onPress={() => setSelectedFeature(null)} className="p-1">
                  <Icon as={X} size="sm" className="text-gray-400" />
                </Pressable>
              </HStack>
            </Card>
          </Box>
        ) : null}

        {/* Layer toggle button */}
        <Pressable onPress={() => setShowLayerSheet(!showLayerSheet)} className="absolute right-4 top-4 rounded-full bg-white p-3 shadow-md dark:bg-gray-800">
          <Icon as={Layers} size="md" className="text-gray-700 dark:text-gray-300" />
        </Pressable>
      </View>

      {/* Bottom sheet for layer toggles */}
      {showLayerSheet ? (
        <Box className="absolute bottom-0 left-0 right-0 max-h-[50%] rounded-t-3xl bg-white shadow-lg dark:bg-gray-800">
          <VStack className="p-4">
            <HStack className="mb-4 items-center justify-between">
              <Text className="text-lg font-bold text-gray-900 dark:text-white">{t('maps.layer_toggles')}</Text>
              <Pressable onPress={() => setShowLayerSheet(false)} className="p-1">
                <Icon as={ChevronDown} size="md" className="text-gray-400" />
              </Pressable>
            </HStack>
            <ScrollView>
              {currentCustomMap.Layers.map((layer) => (
                <Pressable key={layer.IndoorMapFloorId} onPress={() => toggleLayerVisibility(layer.IndoorMapFloorId)}>
                  <HStack className="items-center justify-between border-b border-gray-100 py-3 dark:border-gray-700">
                    <HStack className="flex-1 items-center" space="sm">
                      <Box className="size-4 rounded" style={{ backgroundColor: '#3B82F6' }} />
                      <VStack>
                        <Text className="text-sm font-medium text-gray-900 dark:text-white">{layer.Name}</Text>
                      </VStack>
                    </HStack>
                    <Icon as={layerVisibility[layer.IndoorMapFloorId] ? Eye : EyeOff} size="sm" className={layerVisibility[layer.IndoorMapFloorId] ? 'text-blue-600 dark:text-blue-400' : 'text-gray-400'} />
                  </HStack>
                </Pressable>
              ))}
            </ScrollView>
          </VStack>
        </Box>
      ) : null}
    </View>
  );
}
