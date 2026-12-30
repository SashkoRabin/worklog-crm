import { NextResponse } from "next/server";
import { createAdminClient, getAuthenticatedUser } from "@/lib/telegram-server";

export const runtime = "nodejs";
export const maxDuration = 60;

const SHIFTS_OBJECT_ID = "13957585";
const SHIFTS_COURSE_ID = "11889080";
const USERS_OBJECT_ID = "13957586";
const BASE_URL = "https://app.connecteam.com";

type ConnecteamShift = Record<string, unknown> & {
  id?: string | number;
  shiftId?: string | number;
  shift_id?: string | number;
  title?: string;
  name?: string;
  location?: unknown;
  startTime?: number | string;
  endTime?: number | string;
  startEpoch?: number | string;
  endEpoch?: number | string;
  start_time?: number | string;
  end_time?: number | string;
  timezone?: string;
  assignedUserIds?: unknown;
  assignedUsers?: unknown;
  userIds?: unknown;
  users?: unknown;
  userId?: string | number;
};
type ConnecteamUser = {
  userid: string | number;
  firstname?: string;
  lastname?: string;
  isArchived?: boolean;
};
type ApiResult<T> = { code?: number; data?: T; message?: string };

function repairMojibake(value: string) {
  // Some Connecteam responses arrive as UTF-8 bytes decoded as Latin-1.
  // Repair only strings that show typical mojibake markers and only when
  // the byte round-trip produces valid UTF-8.
  if (!/[ÃÂÐÑâ€]/.test(value)) return value;
  const repaired = Buffer.from(value, "latin1").toString("utf8");
  return repaired.includes("\uFFFD") ? value : repaired;
}

function localDate(epoch: number) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(epoch * 1000));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
function localTime(epoch: number, timezone = "Europe/Prague") {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(epoch * 1000));
}
function credentials() {
  const cookie = process.env.CONNECTEAM_COOKIE?.trim();
  const csrf = process.env.CONNECTEAM_CSRF_TOKEN?.trim();
  if (!cookie || !csrf) throw new Error("Connecteam session is not configured. Set CONNECTEAM_COOKIE and CONNECTEAM_CSRF_TOKEN.");
  if (/[\r\n]/.test(cookie) || /[\r\n]/.test(csrf)) throw new Error("Invalid Connecteam session configuration.");
  return { cookie, csrf };
}
async function requestConnecteam<T>(path: string, method: "GET" | "POST", body?: unknown): Promise<T> {
  const { cookie, csrf } = credentials();
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: {
          Accept: "application/json, */*",
          "Content-Type": "application/json",
          Cookie: cookie,
          "x-csrf-token": csrf,
          Referer: `${BASE_URL}/index.html`,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
      });
      const text = await response.text();
      if (response.status === 401 || response.status === 403 || response.status === 302) {
        throw new Error("Connecteam session expired or was rejected. Refresh CONNECTEAM_COOKIE and CONNECTEAM_CSRF_TOKEN.");
      }
      if ((response.status === 429 || response.status >= 500) && attempt < 2) {
        await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)));
        continue;
      }
      if (!response.ok) throw new Error(`Connecteam returned HTTP ${response.status}: ${text.slice(0, 300)}`);
      let parsed: unknown;
      try { parsed = JSON.parse(text); } catch { throw new Error(`Connecteam returned non-JSON data (HTTP ${response.status}, content-type ${response.headers.get("content-type") || "unknown"}).`); }
      if (!parsed || typeof parsed !== "object") throw new Error("Connecteam returned an empty or invalid JSON response.");
      const result = parsed as ApiResult<T>;
      if (result.code != null && String(result.code) !== "200") throw new Error(result.message || `Connecteam API error ${result.code}`);
      if (result.data !== undefined && result.data !== null) return result.data as T;
      return parsed as T;
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      if (/session expired|HTTP 4\d\d|HTTP 429|API error/i.test(message) || attempt >= 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Connecteam request failed after retries.");
}
function addDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function pragueMidnightEpoch(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day, 0, 0, 0);
  let candidate = target;
  const formatter = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(candidate)).map(p => [p.type, p.value]));
    const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
    const delta = target - represented;
    candidate += delta;
    if (delta === 0) break;
  }
  return Math.floor(candidate / 1000);
}

function extractShifts(payload: unknown, depth = 0): ConnecteamShift[] {
  if (depth > 8 || payload == null) return [];
  if (Array.isArray(payload)) {
    const records = payload.filter((item): item is ConnecteamShift => Boolean(item && typeof item === "object" && !Array.isArray(item)));
    if (records.length) return records;
    return payload.flatMap(item => extractShifts(item, depth + 1));
  }
  if (typeof payload !== "object") return [];
  const value = payload as Record<string, unknown>;
  for (const key of ["shifts", "items", "results", "rows", "shiftList", "shiftItems", "schedule", "data", "result", "payload", "response"]) {
    const nested = value[key];
    if (nested == null) continue;
    const records = extractShifts(nested, depth + 1);
    if (records.length) return records;
  }
  return [];
}

function epochSeconds(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const seconds = value > 1_000_000_000_000 ? value / 1000 : value;
    return seconds > 0 ? Math.floor(seconds) : null;
  }
  if (typeof value !== "string" || !value.trim()) return null;
  const raw = value.trim();
  if (/^\d{9,16}$/.test(raw)) return epochSeconds(Number(raw));
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : null;
}
function nestedLabel(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (!value || typeof value !== "object") return "";
  const record = value as Record<string, unknown>;
  for (const key of ["name", "title", "label", "value", "locationName", "displayName"]) {
    const result = nestedLabel(record[key]);
    if (result) return result;
  }
  return "";
}
function shiftTitle(shift: ConnecteamShift): string {
  for (const key of ["title", "name", "location", "locationName", "site", "workplace", "position", "job"]) {
    const value = nestedLabel(shift[key]);
    if (value) return repairMojibake(value);
  }
  return "";
}
function extractUsers(payload: unknown): ConnecteamUser[] {
  if (Array.isArray(payload)) return payload.filter((item): item is ConnecteamUser => Boolean(item && typeof item === "object" && ("userid" in item || "userId" in item || "id" in item)));
  if (!payload || typeof payload !== "object") return [];
  const value = payload as Record<string, unknown>;
  for (const key of ["users", "items", "results", "rows", "data", "result", "payload"]) {
    const users = extractUsers(value[key]);
    if (users.length) return users;
  }
  return [];
}
function extractAssignedUserIds(shift: ConnecteamShift): string[] {
  const values = [
    shift.assignedUserIds, shift.assignedUsers, shift.userIds, shift.users, shift.userId,
    shift.assignees, shift.assignments, shift.members, shift.employees, shift.user,
  ];
  const ids = new Set<string>();
  const visit = (value: unknown, depth = 0): void => {
    if (value == null || depth > 7) return;
    if (typeof value === "string" || typeof value === "number") {
      const id = String(value).trim();
      if (id) ids.add(id);
      return;
    }
    if (Array.isArray(value)) { value.forEach(item => visit(item, depth + 1)); return; }
    if (typeof value === "object") {
      const record = value as Record<string, unknown>;
      for (const key of ["userId", "userid", "userID", "employeeId", "employeeID", "id", "value"]) {
        const id = record[key];
        if (typeof id === "string" || typeof id === "number") {
          const normalized = String(id).trim();
          if (normalized) ids.add(normalized);
        }
      }
      for (const key of ["user", "users", "assignee", "assignees", "assignedUser", "assignedUsers", "employee", "employees", "members", "items"]) {
        if (record[key] != null) visit(record[key], depth + 1);
      }
    }
  };
  values.forEach(value => visit(value));
  return [...ids];
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const isCronRequest = Boolean(secret) && request.headers.get("authorization") === `Bearer ${secret}`;
  if (!isCronRequest) {
    const user = request.method === "POST" ? await getAuthenticatedUser() : null;
    if ((user?.email || "").trim().toLowerCase() !== "admin@gmail.com") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
  try {
    credentials();
    const requestedMonth = new URL(request.url).searchParams.get("month") || localDate(Date.now() / 1000).slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth)) {
      return NextResponse.json({ error: "Invalid month. Expected YYYY-MM." }, { status: 400 });
    }
    const [year, month] = requestedMonth.split("-").map(Number);
    // Sync complete calendar months: previous month (comparison) + selected month.
    const startDate = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
    const endDate = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    const startTime = pragueMidnightEpoch(startDate);
    const endTime = pragueMidnightEpoch(addDays(endDate, 1)) - 1;

    const [shiftData, userData] = await Promise.all([
      requestConnecteam<{ shifts: ConnecteamShift[] }>(
        "/api/UserDashboard/ShiftScheduler/Shifts/",
        "POST",
        {
          objectId: Number(SHIFTS_OBJECT_ID),
          courseId: Number(SHIFTS_COURSE_ID),
          startDate: new Date(startTime * 1000).toISOString(),
          endDate: new Date(endTime * 1000).toISOString(),
          timezone: "Europe/Prague",
          _spirit: credentials().csrf,
        },
      ),
      requestConnecteam<{ users: ConnecteamUser[] }>(
        `/api/UserDashboard/Directory/Users/?objectId=${USERS_OBJECT_ID}`,
        "GET",
      ),
    ]);

    const shifts = extractShifts(shiftData);
    const users = extractUsers(userData).map((user) => {
      const record = user as Record<string, unknown>;
      return {
        userid: (record.userid ?? record.userId ?? record.id) as string | number,
        firstname: String(record.firstname ?? record.firstName ?? record.first_name ?? ""),
        lastname: String(record.lastname ?? record.lastName ?? record.last_name ?? ""),
        isArchived: Boolean(record.isArchived ?? record.is_archived),
      };
    });
    if (!users.length) throw new Error("Connecteam directory returned no users; refusing to overwrite the current snapshot.");
    if (!shifts.length) {
      const payloadKeys = shiftData && typeof shiftData === "object" ? Object.keys(shiftData as object) : [];
      throw new Error("Connecteam returned zero shifts for " + startDate + ".." + endDate + ". Payload keys: " + (payloadKeys.join(", ") || "none") + ". Existing database snapshot was preserved.");
    }

    const db = createAdminClient();
    const syncedAt = new Date().toISOString();
    const userRows = users.filter((user) => user.userid != null).map((user) => ({
      connecteam_user_id: String(user.userid),
      first_name: repairMojibake(user.firstname || ""),
      last_name: repairMojibake(user.lastname || ""),
      is_archived: Boolean(user.isArchived),
      synced_at: syncedAt,
    }));
    for (let i = 0; i < userRows.length; i += 500) {
      const { error } = await db.from("connecteam_staff_users").upsert(userRows.slice(i, i + 500), { onConflict: "connecteam_user_id" });
      if (error) throw error;
    }

    const shiftRows = shifts.flatMap((shift) => {
      const id = shift.id ?? shift.shiftId ?? shift.shift_id ?? shift.uuid;
      const start = epochSeconds(shift.startTime ?? shift.startEpoch ?? shift.start_time ?? shift.start ?? shift.startsAt ?? shift.startDateTime);
      const end = epochSeconds(shift.endTime ?? shift.endEpoch ?? shift.end_time ?? shift.end ?? shift.endsAt ?? shift.endDateTime);
      const title = shiftTitle(shift);
      if (id == null || start == null || end == null || end <= start || !title) return [];
      return [{
        connecteam_shift_id: String(id),
        work_date: localDate(start),
        location: title,
        start_time: localTime(start, typeof shift.timezone === "string" ? shift.timezone : "Europe/Prague"),
        end_time: localTime(end, typeof shift.timezone === "string" ? shift.timezone : "Europe/Prague"),
        start_epoch: start,
        end_epoch: end,
        user_ids: extractAssignedUserIds(shift),
        synced_at: syncedAt,
      }];
    });

    if (!shiftRows.length) {
      throw new Error(`Connecteam returned ${shifts.length} raw shifts, but none had valid IDs, titles, and time ranges. Existing database snapshot was preserved.`);
    }

    // Replace only the fetched time window after successful upstream reads.
    const { error: deleteError } = await db.from("connecteam_staff_shifts")
      .delete().gte("start_epoch", startTime).lte("start_epoch", endTime);
    if (deleteError) throw deleteError;
    for (let i = 0; i < shiftRows.length; i += 500) {
      const { error } = await db.from("connecteam_staff_shifts").upsert(shiftRows.slice(i, i + 500), { onConflict: "connecteam_shift_id" });
      if (error) throw error;
    }

    return NextResponse.json({
      ok: true, shifts: shiftRows.length, users: userRows.length, startDate, endDate, syncedAt,
      locations: [...new Set(shiftRows.map(row => row.location))].sort(),
      shiftsWithAssignments: shiftRows.filter(row => row.user_ids.length > 0).length,
    });
  } catch (error) {
    console.error("Connecteam staff sync failed", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Connecteam sync failed." }, { status: 500 });
  }
}


export async function POST(request: Request) {
  return GET(request);
}
