import { createAdminClient, telegramApi } from "@/lib/telegram-server";
import { syncConnecteamStaffSchedule } from "@/lib/connecteam-staff-sync";

import { addDays, escapeHtml, formatDate } from "../utils";

const STAFF_LOCATIONS = ["Karlovy Lázně", "Revoluční", "Národní", "Opletalova", "Kaprova", "Karlák", "Karlova", "Karlín"];
const EMPLOYEES_PER_PAGE = 20;

export async function localizeStaff(chat: number, value: string): Promise<string> {
  const { data } = await createAdminClient().from("telegram_accounts").select("language").eq("chat_id", chat).maybeSingle();
  const lang = data?.language === "ru" || data?.language === "cs" ? data.language : "en";
  const translations: Record<string, [string, string]> = {
    "УПРАВЛЕНИЕ ПЕРСОНАЛОМ": ["STAFF MANAGEMENT", "SPRÁVA ZAMĚSTNANCŮ"],
    "Сотрудники и рабочие смены": ["Employees and work shifts", "Zaměstnanci a pracovní směny"],
    "Выбери раздел:": ["Choose a section:", "Vyber sekci:"],
    "Расписание": ["Schedule", "Rozvrh"],
    "Топ сотрудников": ["Top employees", "Nejlepší zaměstnanci"],
    "График сотрудника": ["Employee schedule", "Rozvrh zaměstnance"],
    "Ждут смену": ["Waiting for shifts", "Čekají na směnu"],
    "В главное меню": ["Main menu", "Hlavní nabídka"],
    "Предстоящие смены": ["Upcoming shifts", "Nadcházející směny"],
    "Список смен · за месяц": ["Shift list · this month", "Seznam směn · tento měsíc"],
    "Расписание · на неделю": ["Schedule · this week", "Rozvrh · tento týden"],
    "Выбери локацию:": ["Choose a location:", "Vyber místo:"],
    "Все локации": ["All locations", "Všechna místa"],
    "К расписанию": ["Back to schedule", "Zpět na rozvrh"],
    "РАСПИСАНИЕ СОТРУДНИКОВ": ["EMPLOYEE SCHEDULE", "ROZVRH ZAMĚSTNANCŮ"],
    "Обновление сессии Connecteam": ["Update Connecteam session", "Aktualizovat relaci Connecteam"],
    "Отправь одним сообщением команду в формате:": ["Send one message using this format:", "Pošli jednu zprávu v tomto formátu:"],
    "Первая строка после команды — полный Cookie header, вторая — значение x-csrf-token.": ["First line after the command: full Cookie header. Second line: x-csrf-token value.", "První řádek po příkazu: celý Cookie header. Druhý řádek: hodnota x-csrf-token."],
    "Используй только личный чат с ботом. После обработки сообщение с данными сессии будет удалено. Сессия проверяется и сохраняется в зашифрованном виде.": ["Use a private chat with the bot only. The message containing session data will be deleted after processing. The session is verified and stored encrypted.", "Použij pouze soukromý chat s botem. Zpráva s údaji relace bude po zpracování smazána. Relace se ověří a uloží šifrovaně."],
    "Сначала выбери точку, затем дату": ["Choose a store, then a date", "Nejprve vyber provozovnu a potom datum"],
    "Локация": ["Location", "Místo"],
    "ВСЕ ЛОКАЦИИ": ["ALL LOCATIONS", "VŠECHNA MÍSTA"],
    "Выбери дату:": ["Choose a date:", "Vyber datum:"],
    "Вчера": ["Yesterday", "Včera"], "Сегодня": ["Today", "Dnes"], "Завтра": ["Tomorrow", "Zítra"],
    "На какую дату показать смены?": ["Which date should shifts be shown for?", "Pro jaké datum zobrazit směny?"],
    "Другая дата": ["Another date", "Jiné datum"],
    "К локациям": ["Back to locations", "Zpět na místa"],
    "Смен не найдено.": ["No shifts found.", "Nebyly nalezeny žádné směny."],
    "Выбрать другую локацию": ["Choose another location", "Vybrat jiné místo"],
    "Локация не указана": ["Location not specified", "Místo není uvedeno"],
    "Сотрудники не назначены": ["No employees assigned", "Nejsou přiřazeni žádní zaměstnanci"],
    "Предстоящих смен не найдено.": ["No upcoming shifts found.", "Nebyly nalezeny žádné nadcházející směny."],
    "Смен за выбранный период не найдено.": ["No shifts found for the selected period.", "Pro vybrané období nebyly nalezeny žádné směny."],
    "Всего смен:": ["Total shifts:", "Celkem směn:"],
    "Смен на эту дату не найдено.": ["No shifts found for this date.", "Pro toto datum nebyly nalezeny žádné směny."],
    "Локации в синхронизации:": ["Locations in sync:", "Místa v synchronizaci:"],
    "В базе нет смен за эту дату. Проверь синхронизацию Connecteam.": ["There are no shifts for this date in the database. Check Connecteam sync.", "V databázi pro toto datum nejsou žádné směny. Zkontroluj synchronizaci Connecteam."],
    "Всего сотрудников:": ["Total employees:", "Celkem zaměstnanců:"],
    "Выбери сотрудника из списка.": ["Choose an employee from the list.", "Vyber zaměstnance ze seznamu."],
    "Всего активных сотрудников:": ["Active employees:", "Aktivní zaměstnanci:"],
    "Активные сотрудники не найдены. Проверь синхронизацию Connecteam.": ["No active employees found. Check Connecteam sync.", "Nebyli nalezeni žádní aktivní zaměstnanci. Zkontroluj synchronizaci Connecteam."],
    "Рабочая неделя и месячная статистика": ["Work week and monthly statistics", "Pracovní týden a měsíční statistiky"],
    "На этой неделе смен не запланировано.": ["No shifts scheduled this week.", "Na tento týden nejsou naplánovány žádné směny."],
    "Всего часов за месяц:": ["Total hours this month:", "Celkem hodin za měsíc:"],
    "К списку сотрудников": ["Back to employees", "Zpět na zaměstnance"],
    "Назад": ["Back", "Zpět"],
    "Список смен · МЕСЯЦ": ["SHIFT LIST · MONTH", "SEZNAM SMĚN · MĚSÍC"],
    "РАСПИСАНИЕ · НЕДЕЛЯ": ["SCHEDULE · WEEK", "ROZVRH · TÝDEN"],
    "ПРЕДСТОЯЩИЕ СМЕНЫ": ["UPCOMING SHIFTS", "NADCHÁZEJÍCÍ SMĚNY"],
    "СПИСОК СМЕН · МЕСЯЦ": ["SHIFT LIST · MONTH", "SEZNAM SMĚN · MĚSÍC"],
    "РАСПИСАНИЕ · ВСЕ ЛОКАЦИИ": ["SCHEDULE · ALL LOCATIONS", "ROZVRH · VŠECHNA MÍSTA"],
  };
  if (lang === "ru") return value;
  const entries = Object.entries(translations).sort((a, b) => b[0].length - a[0].length);
  return entries.reduce((text, [source, translated]) => text.split(source).join(translated[lang === "cs" ? 1 : 0]), value);
}


type StaffShift = {
  connecteam_shift_id?: string;
  work_date: string;
  location: string;
  start_time: string;
  end_time: string;
  start_epoch?: number | string;
  end_epoch?: number | string;
  user_ids: string[];
};
type StaffUser = {
  connecteam_user_id: string;
  first_name: string;
  last_name: string;
};

function staffToday() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
function pragueMidnightEpoch(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(guess)).map(part => [part.type, part.value]));
    const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
    const delta = target - represented;
    guess += delta;
    if (delta === 0) break;
  }
  return Math.floor(guess / 1000);
}
function pragueDateFromEpoch(value: number) {
  const seconds = value > 1_000_000_000_000 ? value / 1000 : value;
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(seconds * 1000)).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function staffNav(index?: number, backTo: "loc" | "dates" = "loc") {
  return [{ text: "⬅️ Назад", callback_data: backTo === "loc" ? "staff:back:loc" : `staff:back:dates:${index}` }, { text: "🏠 В меню", callback_data: "staff:menu" }];
}
async function renderStaff(chat: number, messageId: number | undefined, text: string, keyboard: { text: string; callback_data: string }[][]) {
  const localizedText = await localizeStaff(chat, text);
  const localizedKeyboard = await Promise.all(keyboard.map(async row => Promise.all(row.map(async button => ({ ...button, text: await localizeStaff(chat, button.text) })))));
  const payload = { chat_id: chat, text: localizedText, parse_mode: "HTML", reply_markup: { inline_keyboard: localizedKeyboard } };
  if (messageId) {
    try {
      await telegramApi("editMessageText", { ...payload, message_id: messageId });
      return;
    } catch (error) {
      console.warn("Could not edit staff flow message, sending replacement", error);
    }
  }
  await telegramApi("sendMessage", payload);
}

async function renderStaffChunks(chat: number, messageId: number | undefined, lines: string[], keyboard: { text: string; callback_data: string }[][]) {
  const chunks: string[] = [];
  let current = "";
  for (const line of lines) {
    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length > 3800 && current) {
      chunks.push(current);
      current = line;
    } else current = candidate;
  }
  if (current) chunks.push(current);
  if (!chunks.length) chunks.push("Смен не найдено.");
  for (let i = 0; i < chunks.length; i++) {
    await renderStaff(chat, i === 0 ? messageId : undefined, chunks[i], i === chunks.length - 1 ? keyboard : []);
  }
}

export async function showConnecteamSessionPrompt(chat: number, messageId?: number) {
  await renderStaff(chat, messageId,
    "🔐 <b>Обновление сессии Connecteam</b>\n\nОтправь одним сообщением команду в формате:\n<code>/connecteam_session\nCOOKIE_HEADER\nCSRF_TOKEN</code>\n\nПервая строка после команды — полный Cookie header, вторая — значение x-csrf-token.\n\nИспользуй только личный чат с ботом. После обработки сообщение с данными сессии будет удалено. Сессия проверяется и сохраняется в зашифрованном виде.",
    [[{ text: "⬅️ Назад", callback_data: "staff:home" }]]);
}

export async function showStaffHome(chat: number, messageId?: number) {
  await renderStaff(chat, messageId, "👥 <b>УПРАВЛЕНИЕ ПЕРСОНАЛОМ</b>\n<i>Сотрудники и рабочие смены</i>\n\nВыбери раздел:", [
    [{ text: "📅 Расписание", callback_data: "staff:schedule" }],
    [{ text: "🏆 Топ сотрудников", callback_data: "staff:leaderboard" }],
    [{ text: "🗓 График сотрудника", callback_data: "staff:employees" }],
    [{ text: "⏳ Ждут смену", callback_data: "staff:waiting" }],
    [{ text: "🔐 Обновить сессию Connecteam", callback_data: "staff:session" }],
    [{ text: "🏠 В главное меню", callback_data: "staff:menu" }],
  ]);
}

type ScheduleMode = "upcoming" | "month" | "week";

export async function showStaffScheduleHome(chat: number, messageId?: number) {
  await showStaffLocations(chat, messageId);
}

export async function showStaffScheduleLocations(chat: number, mode: ScheduleMode, messageId?: number) {
  const title = mode === "upcoming" ? "⏳ Предстоящие смены" : mode === "month" ? "📋 Список смен · за месяц" : "🗓 Расписание · на неделю";
  const rows: { text: string; callback_data: string }[][] = [];
  STAFF_LOCATIONS.forEach((name, i) => {
    const row = Math.floor(i / 2);
    rows[row] ||= [];
    rows[row].push({ text: name, callback_data: `staff:shiftloc:${mode}:${i}` });
  });
  await renderStaff(chat, messageId, `📅 <b>${title.toUpperCase()}</b>\n\nВыбери локацию:`, [
    ...rows,
    [{ text: "🌐 Все локации", callback_data: `staff:shiftloc:${mode}:all` }],
    [{ text: "⬅️ К расписанию", callback_data: "staff:schedule" }],
  ]);
}

export async function showStaffScheduleShifts(chat: number, mode: ScheduleMode, locationIndex: number | "all", messageId?: number) {
  const today = staffToday();
  const now = Math.floor(Date.now() / 1000);
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const monday = addDays(today, -((weekday + 6) % 7));
  const monthStart = `${today.slice(0, 7)}-01`;
  const from = mode === "month" ? monthStart : mode === "week" ? monday : today;
  const monthEnd = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const to = mode === "month" ? monthEnd : mode === "week" ? addDays(monday, 6) : addDays(today, 7);
  const location = locationIndex === "all" ? null : STAFF_LOCATIONS[locationIndex];
  if (locationIndex !== "all" && !location) return;

  const db = createAdminClient();
  const { data, error } = await db.from("connecteam_staff_shifts")
    .select("connecteam_shift_id,work_date,location,start_time,end_time,start_epoch,end_epoch,user_ids")
    .gte("work_date", from).lte("work_date", to)
    .order("work_date", { ascending: true }).order("start_time", { ascending: true });
  if (error) throw error;

  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("en").replace(/[^a-z0-9]+/g, " ").trim();
  const target = location ? normalize(location) : null;
  let shifts = ((data || []) as StaffShift[]).filter(shift => {
    if (!target) return true;
    const actual = normalize(shift.location || "");
    return actual === target || actual.startsWith(target + " ") || actual.includes(" " + target + " ") || actual.endsWith(" " + target);
  });
  if (mode === "upcoming") {
    shifts = shifts.filter(shift => Number(shift.start_epoch) > now);
  }

  const userIds = [...new Set(shifts.flatMap(shift => (shift.user_ids || []).map(String)))];
  const { data: users, error: usersError } = await db.from("connecteam_staff_users")
    .select("connecteam_user_id,first_name,last_name")
    .in("connecteam_user_id", userIds.length ? userIds : ["__none__"]);
  if (usersError) throw usersError;
  const names = new Map((users || []).map(user => [String(user.connecteam_user_id), `${user.first_name} ${user.last_name}`.trim()]));

  const title = mode === "upcoming" ? "⏳ ПРЕДСТОЯЩИЕ СМЕНЫ" : mode === "month" ? "📋 СПИСОК СМЕН · МЕСЯЦ" : "🗓 РАСПИСАНИЕ · НЕДЕЛЯ";
  const period = mode === "upcoming" ? `${formatDate(today, "ru")} – ${formatDate(to, "ru")}` : mode === "month" ? `${formatDate(from, "ru")} – ${formatDate(to, "ru")}` : `${formatDate(from, "ru")} – ${formatDate(to, "ru")}`;
  const lines = [title, `📍 ${location ? escapeHtml(location) : "Все локации"}`, `📆 ${period}`, "━━━━━━━━━━━━━━━━━━", ""];
  const seen = new Set<string>();
  let count = 0;
  for (const shift of shifts) {
    const key = shift.connecteam_shift_id || `${shift.work_date}:${shift.start_time}:${shift.end_time}:${shift.location}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const assigned = (shift.user_ids || []).map(String).map(id => names.get(id)).filter((name): name is string => Boolean(name));
    lines.push(`<b>${escapeHtml(formatDate(shift.work_date, "ru"))}</b> · ${escapeHtml(shift.start_time)}–${escapeHtml(shift.end_time)}`);
    lines.push(`📍 ${escapeHtml(shift.location || "Локация не указана")}`);
    lines.push(`👥 ${assigned.length ? assigned.map(escapeHtml).join(", ") : "Сотрудники не назначены"}`, "");
    count++;
  }
  if (!count) lines.push(mode === "upcoming" ? "🎉 Предстоящих смен не найдено." : "Смен за выбранный период не найдено.");
  else lines.push("━━━━━━━━━━━━━━━━━━", `Всего смен: <b>${count}</b>`);

  await renderStaff(chat, messageId, lines.join("\n"), [
    [{ text: "🔄 Выбрать другую локацию", callback_data: `staff:shifts:${mode}` }],
    [{ text: "⬅️ К расписанию", callback_data: "staff:schedule" }, { text: "🏠 В меню", callback_data: "staff:menu" }],
  ]);
}

export async function showStaffLocations(chat: number, messageId?: number) {
  const rows: { text: string; callback_data: string }[][] = [];
  STAFF_LOCATIONS.forEach((name, i) => {
    const row = Math.floor(i / 2);
    rows[row] ||= [];
    rows[row].push({ text: name, callback_data: `staff:loc:${i}` });
  });
  await renderStaff(chat, messageId,
    "📅 <b>РАСПИСАНИЕ СОТРУДНИКОВ</b>\n<i>Сначала выбери точку, затем дату</i>\n\n📍 <b>Локация</b>",
    [...rows, [{ text: "🌐 Все локации", callback_data: "staff:all:dates" }], [{ text: "⬅️ Сотрудники", callback_data: "staff:home" }]]);
}

export async function showStaffAllDates(chat: number, messageId?: number) {
  await renderStaff(chat, messageId, "🌐 <b>ВСЕ ЛОКАЦИИ</b>\n\nВыбери дату:", [
    [{ text: "Вчера", callback_data: "staff:all:date:y" }, { text: "Сегодня", callback_data: "staff:all:date:t" }, { text: "Завтра", callback_data: "staff:all:date:n" }],
    [{ text: "⬅️ К локациям", callback_data: "staff:back:loc" }, { text: "🏠 В меню", callback_data: "staff:menu" }],
  ]);
}

export async function showStaffAllForDate(chat: number, mode: string, messageId?: number) {
  const today = staffToday(), date = mode === "y" ? addDays(today, -1) : mode === "n" ? addDays(today, 1) : today;
  const db = createAdminClient();
  const { data, error } = await db.from("connecteam_staff_shifts")
    .select("connecteam_shift_id,work_date,location,start_time,end_time,user_ids")
    .eq("work_date", date).order("location", { ascending: true }).order("start_time", { ascending: true });
  if (error) throw error;
  const shifts = (data || []) as StaffShift[];
  const ids = [...new Set(shifts.flatMap(shift => (shift.user_ids || []).map(String)))];
  const { data: users, error: usersError } = await db.from("connecteam_staff_users")
    .select("connecteam_user_id,first_name,last_name")
    .in("connecteam_user_id", ids.length ? ids : ["__none__"]);
  if (usersError) throw usersError;
  const names = new Map((users || []).map(user => [String(user.connecteam_user_id), `${user.first_name} ${user.last_name}`.trim()]));
  const grouped = new Map<string, StaffShift[]>();
  for (const shift of shifts) {
    const location = shift.location || "Локация не указана";
    grouped.set(location, [...(grouped.get(location) || []), shift]);
  }
  const lines = [
    "🌐 <b>РАСПИСАНИЕ · ВСЕ ЛОКАЦИИ</b>",
    `📅 <b>${formatDate(date, "ru")}</b>`,
    "",
  ];
  let total = 0;
  for (const [location, locationShifts] of grouped) {
    if (total > 0) lines.push("");
    lines.push(`📍 <b>${escapeHtml(location)}</b>`);
    const seen = new Set<string>();
    for (const shift of locationShifts) {
      const key = shift.connecteam_shift_id || `${shift.start_time}:${shift.end_time}:${(shift.user_ids || []).join(",")}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const assigned = (shift.user_ids || []).map(String).map(id => names.get(id)).filter((name): name is string => Boolean(name));
      lines.push(`🕒 <b>${escapeHtml(shift.start_time)} – ${escapeHtml(shift.end_time)}</b>`);
      if (assigned.length) {
        for (const name of assigned) lines.push(`   👤 ${escapeHtml(name)}`);
      } else {
        lines.push("   👥 <i>Сотрудники не назначены</i>");
      }
      lines.push("");
      total++;
    }
  }
  if (!shifts.length) lines.push("Смен на эту дату не найдено.");
  else lines.push(`📊 <b>Всего смен: ${total}</b>`);
  await renderStaffChunks(chat, messageId, lines, [
    [{ text: "🔄 Другая дата", callback_data: "staff:all:dates" }],
    [{ text: "⬅️ К локациям", callback_data: "staff:back:loc" }, { text: "🏠 В меню", callback_data: "staff:menu" }],
  ]);
}

export async function showStaffDates(chat: number, index: number, messageId?: number) {
  const location = STAFF_LOCATIONS[index]; if (!location) return;
  await renderStaff(chat, messageId, `📍 <b>${escapeHtml(location)}</b>\n\nНа какую дату показать смены?`, [
    [{ text: "Вчера", callback_data: `staff:date:${index}:y` }, { text: "Сегодня", callback_data: `staff:date:${index}:t` }, { text: "Завтра", callback_data: `staff:date:${index}:n` }],
    staffNav(index, "loc"),
  ]);
}
async function syncStaffScheduleAutomatically(date: string, requestedLocation: string): Promise<string | null> {
  try {
    // Invoke the shared sync service directly. A self-fetch to Vercel can be
    // blocked by Deployment Protection before the route receives CRON_SECRET.
    const result = await syncConnecteamStaffSchedule(date.slice(0, 7));
    if (!result.shifts) return "Connecteam не вернул смены для выбранного периода.";
    const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("en").replace(/[^a-z0-9]+/g, " ").trim();
    const target = normalize(requestedLocation);
    const locationFound = result.locations.some(value => {
      const actual = normalize(value);
      return actual === target || actual.startsWith(target + " ") || actual.includes(" " + target + " ") || actual.endsWith(" " + target);
    });
    if (!locationFound) return `Синхронизация прошла (${result.shifts} смен), но точка «${requestedLocation}» не найдена в Connecteam. Локации: ${result.locations.slice(0, 15).join(", ") || "не переданы"}.`;
    return null;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Automatic Connecteam staff sync failed", { date, requestedLocation, error });
    return message;
  }
}
async function loadStaffShiftsForDate(db: ReturnType<typeof createAdminClient>, date: string) {
  const validDateFormat = typeof date === "string" && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date);
  const parsedDate = validDateFormat ? new Date(`${date}T00:00:00.000Z`) : null;
  const validCalendarDate = parsedDate !== null && !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date;
  if (!validCalendarDate) {
    throw new Error(`Invalid staff shift date: ${String(date)}`);
  }
  const { data, error } = await db.from("connecteam_staff_shifts")
    .select("work_date,location,start_time,end_time,user_ids,start_epoch")
    .eq("work_date", date)
    .order("start_time", { ascending: true });
  if (error) throw new Error(`Staff shift lookup failed for ${date}: ${error.message}`);
  const unique = new Map<string, StaffShift>();
  for (const raw of (data || []) as unknown[]) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const workDate = typeof row.work_date === "string" ? row.work_date : "";
    const location = typeof row.location === "string" ? row.location : "";
    const startTime = typeof row.start_time === "string" ? row.start_time : "";
    const endTime = typeof row.end_time === "string" ? row.end_time : "";
    if (!workDate || !startTime || !endTime) continue;
    const userIds = Array.isArray(row.user_ids) ? row.user_ids.map(value => String(value)).filter(Boolean) : [];
    const shift: StaffShift = {
      work_date: workDate, location, start_time: startTime, end_time: endTime, user_ids: userIds,
      ...(typeof row.start_epoch === "number" || typeof row.start_epoch === "string" ? { start_epoch: row.start_epoch } : {}),
    };
    unique.set(`${workDate}|${shift.start_epoch ?? ""}|${startTime}|${endTime}|${location}`, shift);
  }
  return [...unique.values()].sort((left, right) => left.start_time.localeCompare(right.start_time));
}

export async function showStaffForDate(chat: number, index: number, mode: string, messageId?: number) {
  const location = STAFF_LOCATIONS[index]; if (!location) return;
  const today = staffToday(), date = mode === "y" ? addDays(today, -1) : mode === "n" ? addDays(today, 1) : today;
  const db = createAdminClient();
  const normalizeLocation = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("en").replace(/[^a-z0-9]+/g, " ").trim();
  const normalizeTarget = normalizeLocation(location);
  const matchesLocation = (shift: StaffShift) => {
    const actual = normalizeLocation(shift.location || "");
    return actual === normalizeTarget || actual.startsWith(normalizeTarget + " ") || actual.includes(" " + normalizeTarget + " ") || actual.endsWith(" " + normalizeTarget);
  };
  let allDateShifts = await loadStaffShiftsForDate(db, date);
  let shifts = allDateShifts.filter(matchesLocation);
  let syncError: string | null = null;
  if (!shifts.length) {
    syncError = await syncStaffScheduleAutomatically(date, location);
    if (!syncError) {
      allDateShifts = await loadStaffShiftsForDate(db, date);
      shifts = allDateShifts.filter(matchesLocation);
    }
  }
  const ids = [...new Set(shifts.flatMap(shift => Array.isArray(shift.user_ids) ? shift.user_ids.map(String) : []))].filter(Boolean);
  let names = new Map<string, string>();
  if (ids.length) {
    const { data: users, error: usersError } = await db.from("connecteam_staff_users")
      .select("connecteam_user_id,first_name,last_name").in("connecteam_user_id", ids);
    if (usersError) throw new Error(`Staff employee lookup failed: ${usersError.message}`);
    names = new Map((users || []).map(user => [String(user.connecteam_user_id), `${String(user.first_name || "")} ${String(user.last_name || "")}`.trim()]));
  }
  const safeDate = typeof date === "string" ? date : String(date ?? "");
  const lines = [`📍 <b>${escapeHtml(String(location))}</b>`, `📅 ${formatDate(safeDate, "ru")}`, ""];
  if (!shifts.length) {
    const availableLocations = [...new Set(allDateShifts.map(shift => typeof shift.location === "string" ? shift.location : "").filter(Boolean))];
    lines.push("На выбранной точке смен на эту дату не найдено.");
    if (availableLocations.length) {
      lines.push("", "<i>Другие локации, для которых смены есть в базе:</i>", ...availableLocations.slice(0, 12).map(value => "• " + escapeHtml(value)));
    } else {
      lines.push("", "<i>Не удалось получить актуальное расписание. Администратор проверит подключение.</i>");
    }
  } else {
    let listedEmployees = 0;
    for (const shift of shifts) {
      const assignedIds = [...new Set((shift.user_ids || []).map(String))];
      const assignedNames = assignedIds.map(id => names.get(id)).filter((name): name is string => Boolean(name));
      lines.push(`🕒 <b>${escapeHtml(shift.start_time)} – ${escapeHtml(shift.end_time)}</b>`);
      if (assignedNames.length) {
        for (const name of assignedNames) {
          listedEmployees++;
          lines.push(`   👤 ${escapeHtml(name)}`);
        }
      } else if (assignedIds.length) {
        lines.push(`   ⚠️ Назначено ID: ${assignedIds.map(escapeHtml).join(", ")}, но эти ID отсутствуют в справочнике сотрудников`);
      } else {
        lines.push("   👥 Сотрудники не назначены в сохранённых данных");
      }
      lines.push("");
    }
    lines.push(`📊 Смен на точке: <b>${shifts.length}</b>`, `👥 Найдено сотрудников: <b>${listedEmployees}</b>`);
  }
  const keyboard = [
    ...(!shifts.length && syncError ? [[{ text: "🔐 Обновить сессию Connecteam", callback_data: "staff:session" }]] : []),
    [{ text: "🔄 Другая дата", callback_data: `staff:back:dates:${index}` }],
    staffNav(index, "loc"),
  ];
  await renderStaffChunks(chat, messageId, lines, keyboard);
}

export async function showStaffEmployees(chat: number, page = 0, messageId?: number) {
  const db = createAdminClient();
  const { data, error } = await db.from("connecteam_staff_users")
    .select("connecteam_user_id,first_name,last_name")
    .eq("is_archived", false)
    .order("first_name", { ascending: true })
    .order("last_name", { ascending: true });
  if (error) throw error;
  const employees = (data || []) as StaffUser[];
  const pageCount = Math.max(1, Math.ceil(employees.length / EMPLOYEES_PER_PAGE));
  const currentPage = Math.min(Math.max(0, page), pageCount - 1);
  const visible = employees.slice(currentPage * EMPLOYEES_PER_PAGE, (currentPage + 1) * EMPLOYEES_PER_PAGE);
  const keyboard: { text: string; callback_data: string }[][] = [];
  for (let i = 0; i < visible.length; i += 2) {
    keyboard.push(visible.slice(i, i + 2).map(user => ({
      text: `${user.first_name} ${user.last_name}`.trim().slice(0, 60) || `ID ${user.connecteam_user_id}`,
      callback_data: `staff:person:${user.connecteam_user_id}:${currentPage}`,
    })));
  }
  const navigation: { text: string; callback_data: string }[] = [];
  if (currentPage > 0) navigation.push({ text: "⬅️", callback_data: `staff:employees:${currentPage - 1}` });
  navigation.push({ text: `${currentPage + 1}/${pageCount}`, callback_data: "staff:noop" });
  if (currentPage < pageCount - 1) navigation.push({ text: "➡️", callback_data: `staff:employees:${currentPage + 1}` });
  if (navigation.length) keyboard.push(navigation);
  keyboard.push([{ text: "⬅️ Сотрудники", callback_data: "staff:home" }]);
  const description = employees.length
    ? `Выбери сотрудника из списка.\n👥 Всего активных сотрудников: ${employees.length}`
    : "Активные сотрудники не найдены. Проверь синхронизацию Connecteam.";
  await renderStaff(chat, messageId, `🗓 <b>ГРАФИК СОТРУДНИКА</b>\n<i>Рабочая неделя и месячная статистика</i>\n\n${description}`, keyboard);
}

export async function showStaffEmployeeWeek(chat: number, userId: string, page = 0, messageId?: number) {
  const db = createAdminClient();
  const { data: user, error: userError } = await db.from("connecteam_staff_users")
    .select("connecteam_user_id,first_name,last_name")
    .eq("connecteam_user_id", userId)
    .maybeSingle();
  if (userError) throw userError;
  if (!user) {
    await showStaffEmployees(chat, page, messageId);
    return;
  }

  const today = staffToday();
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const monday = addDays(today, -((weekday + 6) % 7));
  const sunday = addDays(monday, 6);
  const monthStart = `${today.slice(0, 7)}-01`;
  const [{ data, error }, { data: monthData, error: monthError }] = await Promise.all([
    db.from("connecteam_staff_shifts")
      .select("connecteam_shift_id,work_date,location,start_time,end_time,start_epoch,end_epoch,user_ids")
      .gte("work_date", monday)
      .lte("work_date", sunday)
      .order("work_date", { ascending: true })
      .order("start_time", { ascending: true }),
    db.from("connecteam_staff_shifts")
      .select("connecteam_shift_id,start_epoch,end_epoch,user_ids")
      .gte("work_date", monthStart)
      .lte("work_date", today),
  ]);
  if (error) throw error;
  if (monthError) throw monthError;

  const shifts = ((data || []) as StaffShift[])
    .filter(shift => (shift.user_ids || []).map(String).includes(userId))
    .sort((a, b) => a.work_date.localeCompare(b.work_date) || a.start_time.localeCompare(b.start_time));
  const seen = new Set<string>();
  const uniqueShifts = shifts.filter(shift => {
    const key = shift.connecteam_shift_id || `${shift.work_date}:${shift.start_time}:${shift.end_time}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const monthShifts = ((monthData || []) as StaffShift[])
    .filter(shift => (shift.user_ids || []).map(String).includes(userId));
  const seenMonthShifts = new Set<string>();
  const totalMonthHours = monthShifts.reduce((sum, shift) => {
    const key = shift.connecteam_shift_id || `${shift.start_epoch}:${shift.end_epoch}`;
    if (seenMonthShifts.has(key)) return sum;
    seenMonthShifts.add(key);
    const start = Number(shift.start_epoch), end = Number(shift.end_epoch);
    return Number.isFinite(start) && Number.isFinite(end) && end > start ? sum + (end - start) / 3600 : sum;
  }, 0);
  const number = (value: number) => value.toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fullName = `${user.first_name} ${user.last_name}`.trim() || `ID ${userId}`;
  const lines = [
    `🗓 <b>График сотрудника</b>`,
    `👤 <b>${escapeHtml(fullName)}</b>`,
    `📅 ${formatDate(monday, "ru")} – ${formatDate(sunday, "ru")}`,
    "",
  ];
  if (!uniqueShifts.length) {
    lines.push("На этой неделе смен не запланировано.");
  } else {
    let currentDate = "";
    for (const shift of uniqueShifts) {
      if (shift.work_date !== currentDate) {
        currentDate = shift.work_date;
        lines.push(`\n<b>${escapeHtml(formatDate(currentDate, "ru"))}</b>`);
      }
      lines.push(`• ${escapeHtml(shift.start_time)}–${escapeHtml(shift.end_time)} · ${escapeHtml(shift.location)}`);
    }
  }
  lines.push("", "━━━━━━━━━━━━━━━━━━", `⏱ <b>Всего часов за месяц: ${number(totalMonthHours)} ч</b>`);
  await renderStaff(chat, messageId, lines.join("\n"), [
    [{ text: "⬅️ К списку сотрудников", callback_data: `staff:employees:${page}` }],
    [{ text: "🏠 В меню", callback_data: "staff:menu" }],
  ]);
}
