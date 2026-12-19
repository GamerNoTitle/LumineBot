import type { Config } from "../env";
import { captchaProvider } from "./providers/captcha";
import { githubProvider } from "./providers/github";
import type { VerifyProvider } from "./types";

/**
 * 默认只开启人机验证（Cap.js / Turnstile）。
 * GitHub SSH / OAuth 作为可选能力保留，在设置页分别由 GITHUB_SSH_ENABLED / GITHUB_OAUTH_ENABLED 控制。
 */
function buildAll(config?: Config): VerifyProvider[] {
  const all: VerifyProvider[] = [];
  if (config?.captchaEnabled && config.captchaProvider) all.push(captchaProvider);
  if (config?.githubSshEnabled) all.push(githubProvider);
  return all;
}

export interface ProviderRegistry {
  get(id: string): VerifyProvider | undefined;
  list(): VerifyProvider[];
}

export function createProviderRegistry(config?: Config): ProviderRegistry {
  const all = buildAll(config);
  return {
    get: (id) => all.find((p) => p.id === id),
    list: () => all,
  };
}
