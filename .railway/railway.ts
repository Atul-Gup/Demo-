import { defineRailway, preserve, project, service, volume } from "railway/iac";

export default defineRailway(() => {
  const apiVolume = volume("api-volume", { alerts: { usage: { "100": {}, "80": {}, "95": {} } }, allowOnlineResize: true, region: "iad", sizeMB: 500 });
  const api = service("api", {
    healthcheck: "/health",
    replicas: { "iad": 1 },
    volumeMounts: { "/data": apiVolume },
    env: { ADMIN_EMAILS: preserve(), ALLOWED_EMAILS: preserve(), ALLOWED_ORIGINS: preserve(), ANTHROPIC_API_KEY: preserve(), APP_PASSWORD: preserve(), SARVAM_API_KEY: preserve(), SUPABASE_ANON_KEY: preserve(), SUPABASE_URL: preserve() },
  });

  return project("demoforge", {
    resources: [api, apiVolume],
  });
});
