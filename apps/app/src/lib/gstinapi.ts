import {
  GstinApiClient,
  GstinApiError,
  createGstinApiClient,
  isGstinApiConfigured,
  resolveGstinApiBaseUrl,
  shouldUseLiveGstinApi,
  type EwayGenerateResult,
  type GstinApiClientConfig,
  type GstinSearchResult,
  type GstrTrackResult,
  type HsnSacLookupResult,
  type IrnGenerateResult,
  type PanGstinDiscoveryItem,
  type WatchlistCreateResult,
} from "@coridawn/services/gst";

if (typeof window !== "undefined") {
  throw new Error("src/lib/gstinapi.ts must only be imported on the server.");
}

export {
  GstinApiClient,
  GstinApiError,
  createGstinApiClient,
  isGstinApiConfigured,
  resolveGstinApiBaseUrl,
  shouldUseLiveGstinApi,
  type EwayGenerateResult,
  type GstinApiClientConfig,
  type GstinSearchResult,
  type GstrTrackResult,
  type HsnSacLookupResult,
  type IrnGenerateResult,
  type PanGstinDiscoveryItem,
  type WatchlistCreateResult,
};
