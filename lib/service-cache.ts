/**
 * Service cache utility for storing downpayment percentage information.
 * Caches services by branch to avoid repeated API calls.
 */

type CachedService = {
  id: string;
  name: string;
  price: number;
  downpaymentPercentage: number;
  durationMinutes?: number;
};

type CacheEntry = {
  services: CachedService[];
  timestamp: number;
};

const CACHE_DURATION_MS = 60 * 60 * 1000; // 1 hour
const CACHE_PREFIX = "service_cache_";

/**
 * Get services for a branch from cache or API
 */
export async function getCachedServices(branchId: string): Promise<CachedService[]> {
  if (typeof window === "undefined") {
    // Server-side: just fetch from API
    return fetchServicesFromAPI(branchId);
  }

  // Client-side: check cache first
  const cacheKey = `${CACHE_PREFIX}${branchId}`;
  const cached = localStorage.getItem(cacheKey);

  if (cached) {
    try {
      const entry: CacheEntry = JSON.parse(cached);
      const isExpired = Date.now() - entry.timestamp > CACHE_DURATION_MS;

      if (!isExpired) {
        return entry.services;
      }
    } catch {
      // Invalid cache, continue to fetch
    }
  }

  // Fetch from API and cache
  const services = await fetchServicesFromAPI(branchId);
  try {
    localStorage.setItem(
      cacheKey,
      JSON.stringify({
        services,
        timestamp: Date.now(),
      } satisfies CacheEntry),
    );
  } catch {
    // Ignore cache write errors (quota exceeded, etc)
  }

  return services;
}

/**
 * Fetch services from API
 */
async function fetchServicesFromAPI(branchId: string): Promise<CachedService[]> {
  try {
    const response = await fetch(`/api/services?branchId=${encodeURIComponent(branchId)}`);
    if (!response.ok) {
      return [];
    }

    const data = (await response.json()) as unknown;
    if (!Array.isArray(data)) {
      return [];
    }

    const services: CachedService[] = [];
    for (const service of data) {
      if (
        typeof service !== "object" ||
        service === null ||
        !("id" in service) ||
        !("name" in service) ||
        !("price" in service)
      ) {
        continue;
      }

      const s = service as Record<string, unknown>;
      services.push({
        id: String(s.id ?? ""),
        name: String(s.name ?? ""),
        price: Number(s.price ?? 0),
        downpaymentPercentage: Number(s.downpaymentPercentage ?? 50),
        durationMinutes: s.durationMinutes ? Number(s.durationMinutes) : undefined,
      });
    }

    return services;
  } catch {
    return [];
  }
}

/**
 * Get downpayment percentage for a service (from cache or API)
 */
export async function getDownpaymentPercentage(
  branchId: string,
  serviceId: string,
): Promise<number> {
  const services = await getCachedServices(branchId);
  const service = services.find((s) => s.id === serviceId);
  return service?.downpaymentPercentage ?? 50; // Default to 50% if not found
}

/**
 * Clear cache for a specific branch (useful after updates)
 */
export function clearBranchCache(branchId: string): void {
  if (typeof window !== "undefined") {
    const cacheKey = `${CACHE_PREFIX}${branchId}`;
    localStorage.removeItem(cacheKey);
  }
}

/**
 * Clear all service caches
 */
export function clearAllServiceCaches(): void {
  if (typeof window !== "undefined") {
    const keys = Object.keys(localStorage).filter((key) => key.startsWith(CACHE_PREFIX));
    keys.forEach((key) => localStorage.removeItem(key));
  }
}
