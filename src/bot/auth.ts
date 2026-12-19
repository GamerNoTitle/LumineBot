import type { Config } from "../env";

export function isSuperAdmin(config: Config, userId: number): boolean {
  return config.adminIds.includes(userId);
}
