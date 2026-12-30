export const DEV_DEFAULTS = {
  authJwtSecret: 'dev-auth-secret-change-me',
  qrSecret: 'dev-qr-secret-change-me',
  kisiWebhookSecret: 'dev-kisi-webhook-secret',
} as const;

export function validateProductionSecrets(cfg: {
  env: string;
  authJwtSecret: string;
  qrSecret: string;
  kisiWebhookSecret: string;
}): void {
  if (cfg.env !== 'production') return;
  const bad: string[] = [];
  if (cfg.authJwtSecret === DEV_DEFAULTS.authJwtSecret) bad.push('AUTH_JWT_SECRET');
  if (cfg.qrSecret === DEV_DEFAULTS.qrSecret) bad.push('QR_SECRET');
  if (cfg.kisiWebhookSecret === DEV_DEFAULTS.kisiWebhookSecret) bad.push('KISI_WEBHOOK_SECRET');
  if (bad.length > 0) {
    throw new Error(
      `Refusing to boot in production with dev-default secrets: ${bad.join(', ')}. ` +
        `Set real values via env vars.`
    );
  }
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  env: process.env.NODE_ENV ?? 'development',
  authJwtSecret: process.env.AUTH_JWT_SECRET ?? DEV_DEFAULTS.authJwtSecret,
  qrSecret: process.env.QR_SECRET ?? DEV_DEFAULTS.qrSecret,
  kisiWebhookSecret: process.env.KISI_WEBHOOK_SECRET ?? DEV_DEFAULTS.kisiWebhookSecret,
  kisiApiBaseUrl: process.env.KISI_API_BASE_URL ?? '',
  kisiApiKey: process.env.KISI_API_KEY ?? '',
  googlePlacesApiKey: process.env.GOOGLE_PLACES_API_KEY ?? '',
  // Volt Node device plane. There is deliberately no shared fleet secret and
  // no dev-default device secret: each node enrolls with a one-time pairing
  // code and gets its own secret (only its hash is stored).
  voltNodeHeartbeatFreshMs: Number(process.env.VOLT_NODE_HEARTBEAT_FRESH_MS ?? 45_000),
  voltNodeCommandTtlMs: Number(process.env.VOLT_NODE_COMMAND_TTL_MS ?? 15_000),
  voltNodeAckWaitMs: Number(process.env.VOLT_NODE_ACK_WAIT_MS ?? 8_000),
  voltNodeAckPollMs: Number(process.env.VOLT_NODE_ACK_POLL_MS ?? 100),
};

validateProductionSecrets(config);

export function isDev(): boolean {
  return config.env !== 'production' && config.env !== 'test';
}
