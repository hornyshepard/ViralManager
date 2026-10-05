// Profile activation: the Endpoint's configuration in hypit.runtime.json, checked before anything runs.
import {
  createRuntimeEndpointAdapterFacet, runtimeConfigCredentialRef, runtimeConfigExact,
  runtimeConfigObject, runtimeConfigPositiveInteger, runtimeConfigString,
} from "@hypit/hypit/runtime-kit";
import { createCloudflareProvider, providerModule } from "./provider.js";

export default {
  format: "hypit.node-package@1",
  hostFacets: [createRuntimeEndpointAdapterFacet({
    use: providerModule.name,
    activate(context) {
      const config = runtimeConfigObject(context.config, "Cloudflare Workers AI");
      runtimeConfigExact(config, ["accountId", "apiToken", "concurrency", "imageTimeoutMs", "videoTimeoutMs", "speechTimeoutMs"], "Cloudflare Workers AI");
      const accountId = runtimeConfigString(config.accountId, "Cloudflare accountId");
      const apiToken = runtimeConfigCredentialRef(config.apiToken, "Cloudflare apiToken");
      if (!accountId || !apiToken || !context.pool) throw new Error("Cloudflare Workers AI requires accountId, apiToken and pool");
      return { endpoint: createCloudflareProvider({
        instance: context.instance, pool: context.pool, accountId, apiToken,
        concurrency: runtimeConfigPositiveInteger(config.concurrency, "concurrency") ?? 1,
        imageTimeoutMs: runtimeConfigPositiveInteger(config.imageTimeoutMs, "imageTimeoutMs"),
        videoTimeoutMs: runtimeConfigPositiveInteger(config.videoTimeoutMs, "videoTimeoutMs"),
        speechTimeoutMs: runtimeConfigPositiveInteger(config.speechTimeoutMs, "speechTimeoutMs"),
      }) };
    },
  })],
};
