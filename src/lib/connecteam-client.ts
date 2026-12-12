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

type BackgroundSyncResult = { synced: false } | { synced: true; imported: number };
const backgroundSyncRequests = new Map<string, Promise<BackgroundSyncResult>>();
const lastBackgroundSyncAt = new Map<string, number>();
const BACKGROUND_SYNC_COOLDOWN_MS = 45_000;

/** Share a background sync per account across route navigation. */
export function syncConnecteamIfConnected(userId = "current-session") {
  const pending = backgroundSyncRequests.get(userId);
  if (pending) return pending;
  if (Date.now() - (lastBackgroundSyncAt.get(userId) ?? 0) < BACKGROUND_SYNC_COOLDOWN_MS) {
    return Promise.resolve({ synced: false as const });
  }

  const request = (async (): Promise<BackgroundSyncResult> => {
    try {
      const connected = await isConnecteamConnected();
      if (!connected) return { synced: false as const };
      const result = await syncConnecteamCalendar();
      invalidateUserShiftsCache(userId === "current-session" ? undefined : userId);
      return { synced: true as const, imported: result.imported };
    } catch {
      return { synced: false as const };
    } finally {
      lastBackgroundSyncAt.set(userId, Date.now());
      backgroundSyncRequests.delete(userId);
    }
  })();

  backgroundSyncRequests.set(userId, request);
  return request;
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
  if (options.force) {
    shiftCache.delete(userId);
    shiftRequests.delete(userId);
    shiftCacheVersions.set(userId, (shiftCacheVersions.get(userId) ?? 0) + 1);
  }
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
    const { data: rateRows, error: rateError } = await supabase
      .from("hourly_rate_history")
      .select("hourly_rate,effective_from")
      .eq("user_id", userId)
      .order("effective_from", { ascending: true });
    if (rateError && rateError.code !== "42P01" && rateError.code !== "PGRST205") throw rateError;
    const rates = (rateRows || []) as { hourly_rate: number; effective_from: string }[];
    const normalized = ((rows as Shift[]) || []).map((shift) => {
      const effectiveRate = rates.filter((item) => item.effective_from <= shift.work_date).at(-1)?.hourly_rate;
      return {
        ...shift,
        hourly_rate: effectiveRate ?? shift.hourly_rate,
        store: normalizeStoreName(shift.store),
      };
    });
    const shiftKey = (shift: Shift) => {
      const match = shift.shift_name.match(/(\d{1,2}:\d{2})\s*[–—-]\s*(\d{1,2}:\d{2})/);
      const time = match ? `${match[1].padStart(5, "0")}-${match[2].padStart(5, "0")}` : shift.shift_name.trim().toLocaleLowerCase();
      return `${shift.work_date}|${shift.store.trim().replace(/\s+/g, " ").toLocaleLowerCase()}|${time}`;
    };
    const manualKeys = new Set(normalized.filter((shift) => shift.source === "manual").map(shiftKey));
    const visibleKeys = new Set<string>();
    const visible = normalized.filter((shift) => {
      const key = shiftKey(shift);
      if (shift.source === "connecteam" && manualKeys.has(key)) return false;
      if (visibleKeys.has(key)) return false;
      visibleKeys.add(key);
      return true;
    });
    if ((shiftCacheVersions.get(userId) ?? 0) === requestVersion) {
      shiftCache.set(userId, { rows: visible, expiresAt: Date.now() + SHIFT_CACHE_TTL_MS });
    }
    return visible;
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
