import { describe, it, expect, vi, afterEach } from 'vitest';

// Regression coverage for the PR #10 bug: the Content-Security-Policy in
// next.config.js must allow 'unsafe-eval' in development (React dev mode
// uses eval(); without it the CSP silently blocks the client bundle,
// hydration never completes, and forms degrade to native submissions),
// and must NOT allow it in production.

async function loadCsp(nodeEnv: string): Promise<string> {
  vi.resetModules();
  vi.stubEnv('NODE_ENV', nodeEnv);
  const mod = (await import('../next.config.js')) as {
    default?: { headers: () => Promise<{ headers: { key: string; value: string }[] }[]> };
    headers?: () => Promise<{ headers: { key: string; value: string }[] }[]>;
  };
  const config = mod.default ?? mod;
  const rules = await config.headers!();
  const header = rules
    .flatMap((r) => r.headers)
    .find((h) => h.key === 'Content-Security-Policy');
  return header?.value ?? '';
}

describe('Content-Security-Policy (next.config.js)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows 'unsafe-eval' in development so hydration works", async () => {
    const csp = await loadCsp('development');
    expect(csp).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
  });

  it("does not allow 'unsafe-eval' in production", async () => {
    const csp = await loadCsp('production');
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).not.toContain('unsafe-eval');
  });
});
