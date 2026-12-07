import type {
  AdvertisingCatalog,
  CreativeSelection,
  NavigationCreativeType,
} from "./model";

export interface AdvertisingGateway {
  getCatalog(type?: NavigationCreativeType): Promise<AdvertisingCatalog>;
  resolveSelections(selections: CreativeSelection[]): Promise<AdvertisingCatalog>;
}

export class HttpAdvertisingGateway implements AdvertisingGateway {
  private readonly apiBase: string;

  constructor(apiBase = "/ads-api/v1") {
    this.apiBase = apiBase;
  }

  async getCatalog(type?: NavigationCreativeType): Promise<AdvertisingCatalog> {
    const query = type ? `?type=${encodeURIComponent(type)}` : "";
    return this.request(`/creatives${query}`);
  }

  async resolveSelections(selections: CreativeSelection[]): Promise<AdvertisingCatalog> {
    return this.request("/creatives/resolve", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ selections }),
    });
  }

  private async request(path: string, init?: RequestInit): Promise<AdvertisingCatalog> {
    const response = await fetch(`${this.apiBase}${path}`, {
      credentials: "include",
      ...init,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(payload?.error?.message || `广告中心请求失败（${response.status}）`);
    }
    return payload.data;
  }
}
