import { supabase } from "@/lib/supabase";
import { normalizeStoreName, type Shift } from "@/lib/worklog";

export async function isConnecteamConnected() {
  const response = await fetch("/api/connecteam/sync", { credentials: "same-origin" });
  if (!response.ok) return false;
  const data = await response.json();
  if (data.code === "SETUP_REQUIRED") return false;
  return Boolean(data.connected);
}

export async function syncConnecteamCalendar(calendarUrl?: string) {
  const response = await fetch("/api/connecteam/sync", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(calendarUrl ? { calendarUrl } : {}),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(
      data.code === "SETUP_REQUIRED"
        ? "CONNECTEAM_SETUP_REQUIRED"
        : data.error || "Unable to sync Connecteam.",
    );
  }
  return data as { imported: number };
}

export async function syncConnecteamDay(date: string) {
  const response = await fetch("/api/connecteam/sync", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ forceDate: date }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Unable to sync this day from Connecteam.");
  invalidateUserShiftsCache();
  return data as { imported: number };
}

let backgroundSyncRequest: Promise<{ synced: false } | { synced: true; imported: number }> | null = null;
let lastBackgroundSyncAt = 0;
const BACKGROUND_SYNC_COOLDOWN_MS = 45_000;

/**
 * Share one background sync across routes and avoid repeating the same
 * Connecteam check/import every time a user navigates between dashboard pages.
 */
export function syncConnecteamIfConnected() {
  if (backgroundSyncRequest) return backgroundSyncRequest;
  if (Date.now() - lastBackgroundSyncAt < BACKGROUND_SYNC_COOLDOWN_MS) {
    return Promise.resolve({ synced: false as const });
  }

  backgroundSyncRequest = (async () => {
    try {
      const connected = await isConnecteamConnected();
      if (!connected) return { synced: false as const };
      const result = await syncConnecteamCalendar();
      invalidateUserShiftsCache();
      return { synced: true as const, imported: result.imported };
    } catch {
      return { synced: false as const };
    } finally {
      lastBackgroundSyncAt = Date.now();
      backgroundSyncRequest = null;
    }
  })();

  return backgroundSyncRequest;
}

const SHIFT_CACHE_TTL_MS = 20_000;
const shiftCache = new Map<string, { rows: Shift[]; expiresAt: number }>();
const shiftRequests = new Map<string, Promise<Shift[]>>();
const shiftCacheVersions = new Map<string, number>();

export function invalidateUserShiftsCache(userId?: string) {
  if (userId) {
    shiftCache.delete(userId);
    shiftRequests.delete(userId);
    shiftCacheVersions.set(userId, (shiftCacheVersions.get(userId) ?? 0) + 1);
    return;
  }
  shiftCache.clear();
  shiftRequests.clear();
  for (const [key, version] of shiftCacheVersions) shiftCacheVersions.set(key, version + 1);
}

/**
 * Reuse fresh shift data between dashboard routes and deduplicate concurrent
 * requests. Mutations and successful Connecteam imports invalidate this cache.
 */
export async function loadUserShifts(userId: string, options: { force?: boolean } = {}) {
  if (!supabase) return [] as Shift[];
  const cached = shiftCache.get(userId);
  if (!options.force && cached && cached.expiresAt > Date.now()) return cached.rows;
  const pending = shiftRequests.get(userId);
  if (!options.force && pending) return pending;

  const requestVersion = shiftCacheVersions.get(userId) ?? 0;
  const request = (async () => {
    const { data: rows, error } = await supabase
      .from("shifts")
      .select("id,work_date,store,shift_name,shift_type,hours,hourly_rate,notes,source,external_id")
      .eq("user_id", userId)
      .order("work_date", { ascending: false });
    if (error) throw error;
    const normalized = ((rows as Shift[]) || []).map((shift) => ({
      ...shift,
      store: normalizeStoreName(shift.store),
    }));
    if ((shiftCacheVersions.get(userId) ?? 0) === requestVersion) {
      shiftCache.set(userId, { rows: normalized, expiresAt: Date.now() + SHIFT_CACHE_TTL_MS });
    }
    return normalized;
  })();

  shiftRequests.set(userId, request);
  try {
    return await request;
  } finally {
    if (shiftRequests.get(userId) === request) shiftRequests.delete(userId);
  }
}

export async function dismissConnecteamShift(userId: string, externalId: string) {
  if (!supabase) return;
  await supabase.from("connecteam_dismissed_shifts").upsert(
    { user_id: userId, external_id: externalId },
    { onConflict: "user_id,external_id" },
  );
}
