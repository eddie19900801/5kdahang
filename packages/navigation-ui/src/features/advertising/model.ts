export type NavigationCreativeType = "icon" | "banner" | "popup" | "floating";

export interface AdvertisingCreative {
  id: string;
  productId: string;
  productName: string;
  type: NavigationCreativeType;
  name: string;
  image: string;
  targetUrl: string;
  enabled: boolean;
  updatedAt: string;
}

export interface CreativeSelection {
  creativeId: string;
  type: NavigationCreativeType;
  enabled: boolean;
  sort: number;
}

export interface AdvertisingCatalog {
  version: string;
  creatives: AdvertisingCreative[];
}

export const creativesByType = (
  catalog: AdvertisingCatalog,
  type: NavigationCreativeType,
) => catalog.creatives.filter((creative) => creative.type === type && creative.enabled);
