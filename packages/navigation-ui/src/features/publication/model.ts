import type { CreativeSelection } from "../advertising/model";

export interface NavigationPublicationDraft {
  siteVersion: number;
  creativeSelections: CreativeSelection[];
  changedAt: string;
}

export interface NavigationRelease {
  id: string;
  version: string;
  status: "building" | "published" | "failed" | "rolled-back";
  createdAt: string;
  publishedAt?: string;
  error?: string;
}

export interface PublishResult {
  release: NavigationRelease;
  configUrl: string;
}
