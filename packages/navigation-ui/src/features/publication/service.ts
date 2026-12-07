import type {
  NavigationPublicationDraft,
  NavigationRelease,
  PublishResult,
} from "./model";

export interface PublicationGateway {
  publish(draft: NavigationPublicationDraft): Promise<PublishResult>;
  listReleases(): Promise<NavigationRelease[]>;
  rollback(releaseId: string): Promise<PublishResult>;
}

export class HttpPublicationGateway implements PublicationGateway {
  private readonly apiBase: string;

  constructor(apiBase = "/api/v1/admin/publications") {
    this.apiBase = apiBase;
  }

  publish(draft: NavigationPublicationDraft) {
    return this.request<PublishResult>("", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(draft),
    });
  }

  listReleases() {
    return this.request<NavigationRelease[]>("");
  }

  rollback(releaseId: string) {
    return this.request<PublishResult>(`/${encodeURIComponent(releaseId)}/rollback`, {
      method: "POST",
    });
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const token = localStorage.getItem("navigation_admin_token") || "";
    const response = await fetch(`${this.apiBase}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, ...init?.headers },
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(payload?.error?.message || `发布服务请求失败（${response.status}）`);
    }
    return payload.data;
  }
}
