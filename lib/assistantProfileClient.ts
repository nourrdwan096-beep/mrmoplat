import { fetchMyAssistantProfileServerAction } from '@/app/actions/assistantActions';
import { cachedFetch, getCachedValue, invalidateCache } from '@/lib/clientCache';
import type { AssistantPermissionsConfig } from '@/lib/assistantPermissions';

export interface AssistantProfilePayload {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  assistantRoleTitle?: string;
  isFrozen: boolean;
  isActive?: boolean;
  permissions: AssistantPermissionsConfig;
}

export interface AssistantProfileResult {
  success: boolean;
  data?: AssistantProfilePayload;
  error?: string;
}

const ASSISTANT_PROFILE_CACHE_KEY = 'assistant:my-profile';
const ASSISTANT_PROFILE_TTL_MS = 45_000;

export function getCachedAssistantProfileSnapshot(): AssistantProfileResult | undefined {
  return getCachedValue<AssistantProfileResult>(ASSISTANT_PROFILE_CACHE_KEY, true);
}

export async function fetchMyAssistantProfileCached(
  forceRefresh = false
): Promise<AssistantProfileResult> {
  return cachedFetch<AssistantProfileResult>(
    ASSISTANT_PROFILE_CACHE_KEY,
    async () => {
      const res = await fetchMyAssistantProfileServerAction();
      return res as AssistantProfileResult;
    },
    { ttlMs: ASSISTANT_PROFILE_TTL_MS, forceRefresh }
  );
}

export function invalidateAssistantProfileCache(): void {
  invalidateCache(ASSISTANT_PROFILE_CACHE_KEY);
}
