import { type FeatureCollection } from 'geojson';

export interface CustomMapSummary {
  IndoorMapId: string;
  Name: string;
  Description: string;
  MapType: CustomMapType;
  CenterLatitude: number | null;
  CenterLongitude: number | null;
  DefaultFloorId: string | null;
}

export interface CustomMapResultData extends CustomMapSummary {
  Layers: CustomMapLayerResultData[];
}

export interface CustomMapLayerResultData {
  IndoorMapFloorId: string;
  Name: string;
  FloorOrder: number;
  Opacity: number;
  HasImage: boolean;
  IsTiled: boolean;
  BoundsNELat: number | null;
  BoundsNELon: number | null;
  BoundsSWLat: number | null;
  BoundsSWLon: number | null;
  MercatorTileUrl: string | null;
  signedImageUrl?: string;
  regions?: FeatureCollection;
}

export enum CustomMapType {
  Indoor = 0,
  Outdoor = 1,
  Event = 2,
  Custom = 3,
}
