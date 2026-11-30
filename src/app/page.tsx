"use client";
import Link from "next/link";
import Image from "next/image";
import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  addDays,
  endOfMonth,
  format,
  getDay,
  isSameDay,
  isSameMonth,
  parseISO,
  startOfMonth,
  subMonths,
} from "date-fns";
import {
  BarChart3,
  UserRound,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ClipboardList,
  Globe2,
  LogOut,
  Link2,
  MapPin,
  Moon,
  Plus,
  Settings2,
  Send,
  Sun,
  WalletCards,
  X,
} from "lucide-react";
import { getStoreDisplayName, stores } from "@/lib/stores";
import {
  dismissConnecteamShift,
  loadUserShifts,
  syncConnecteamCalendar,
  syncConnecteamDay,
  syncConnecteamIfConnected,
} from "@/lib/connecteam-client";
import { supabase } from "@/lib/supabase";
import { copy, isWorkedShift, Lang, locales, money, Shift } from "@/lib/worklog";
import { MobileNav } from "@/components/mobile-nav";

const connecteamText = {
  en: { title: "Connecteam", intro: "Paste your personal Calendar Sync link. Planned shifts never affect earnings until you add actual hours.", link: "Personal calendar link", connect: "Connect & sync", sync: "Sync now", syncing: "Syncing…", disconnect: "Disconnect", connected: "Connected", planned: "Planned" },
  ru: { title: "Connecteam", intro: "Вставьте личную ссылку Calendar Sync. Запланированные смены не влияют на доход, пока вы не добавите фактические часы.", link: "Личная ссылка календаря", connect: "Подключить и синхронизировать", sync: "Синхронизировать", syncing: "Синхронизация…", disconnect: "Отключить", connected: "Подключено", planned: "Запланировано" },
  cs: { title: "Connecteam", intro: "Vložte osobní odkaz Calendar Sync. Plánované směny neovlivní výdělek, dokud nezadáte skutečné hodiny.", link: "Osobní odkaz kalendáře", connect: "Připojit a synchronizovat", sync: "Synchronizovat", syncing: "Synchronizace…", disconnect: "Odpojit", connected: "Připojeno", planned: "Plánováno" },
} as const;

const profileText = {
  en: { name: "Name", nameHint: "Shown in your greeting" },
  ru: { name: "Имя", nameHint: "Будет показано в заголовке" },
  cs: { name: "Jméno", nameHint: "Zobrazí se v pozdravu" },
} as const;

const current = new Date(),
  today = format(current, "yyyy-MM-dd");
async function withTimeout<T>(promise: Promise<T>, timeoutMs = 15000, timeoutMessage = "Request timed out"): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
const readThemeCookie = () => {
  if (typeof document === "undefined") return null;
  return document.cookie.match(
    /(?:^|; )worklog-theme=(light|dark)(?:;|$)/,
  )?.[1] as "light" | "dark" | undefined;
};
const demo: Shift[] = [
  {
    id: "demo-1",
    work_date: today,
    store: "Narodni",
    shift_name: "Day · 10:00–17:30",
    shift_type: "worked",
    hours: 7.5,
    hourly_rate: 150,
  },
  {
    id: "demo-2",
    work_date: format(addDays(current, -2), "yyyy-MM-dd"),
    store: "Opletalova",
    shift_name: "Day · 10:00–17:00",
    shift_type: "worked",
    hours: 7,
    hourly_rate: 150,
  },
  {
    id: "demo-3",
    work_date: format(addDays(current, -5), "yyyy-MM-dd"),
    store: "Kaprova",
    shift_name: "Evening · 17:00–00:00",
    shift_type: "replacement",
    hours: 7,
    hourly_rate: 150,
  },
];
function LangPicker({
  lang,
  setLang,
}: {
  lang: Lang;
  setLang: (x: Lang) => void;
}) {
  return (
    <label className="language">
      <Globe2 size={15} />
      <select
        aria-label="Language"
        value={lang}
        onChange={(e) => setLang(e.target.value as Lang)}
      >
        <option value="en">English</option>
        <option value="ru">Русский</option>
        <option value="cs">Čeština</option>
      </select>
    </label>
  );
}
function Sparkline({ values }: { values: number[] }) {
  const width = 112;
  const height = 36;
  const max = Math.max(...values, 1);
  const points = values.map((value, index) => ({
    x: values.length <= 1 ? width / 2 : (index / (values.length - 1)) * width,
    y: height - 5 - (value / max) * (height - 10),
  }));
  const line = points.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`;
    const previous = points[index - 1];
    const middleX = (previous.x + point.x) / 2;
    const middleY = (previous.y + point.y) / 2;
    return `${path} Q ${previous.x} ${previous.y} ${middleX} ${middleY}`;
  }, "") + (points.length ? ` T ${points[points.length - 1].x} ${points[points.length - 1].y}` : "");
  const area = points.length
    ? `${line} L ${width} ${height} L 0 ${height} Z`
    : "";
  return (
    <svg className="metric-sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={area} fill="currentColor" opacity=".09" />
      <path d={line} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      {points.length > 0 && <circle cx={points[points.length - 1].x} cy={points[points.length - 1].y} r="2.2" fill="currentColor" />}
    </svg>
  );
}

function Metric({
  icon,
  label,
  value,
  caption,
  potential,
  trend,
  storeStats,
  countLabel,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  caption: string;
  potential?: { label: string; value: string };
  trend?: number[];
  storeStats?: { name: string; count: number }[];
  countLabel?: string;
}) {
  return (
    <article className={`metric card ${storeStats ? "has-store-stats" : ""}`}>
      <div className="metric-heading">
        <span className="metric-icon" aria-hidden="true">{icon}</span>
        <p>{label}</p>
      </div>
      {storeStats ? (
        <div className="metric-store-list">
          {storeStats.slice(0, 3).map((store, index) => (
            <div className={`metric-store-row ${index === 0 ? "primary-store" : ""}`} key={store.name}>
              <span className="metric-store-rank">{index + 1}</span>
              <span className="metric-store-name" title={store.name}>{store.name}</span>
              <strong>{store.count} <small>{countLabel}</small></strong>
            </div>
          ))}
          {storeStats.length === 0 && <p className="metric-store-empty">{caption}</p>}
        </div>
      ) : (
        <>
          <h2>{value}</h2>
          {potential && (
            <p className="metric-potential">
              <span>{potential.label}</span> {potential.value}
            </p>
          )}
          <small>{caption}</small>
          {trend && trend.length > 0 && <Sparkline values={trend} />}
        </>
      )}
    </article>
  );
}

export default function Home() {
  const [lang, setLang] = useState<Lang>("en"),
    [theme, setTheme] = useState<"light" | "dark">(
      () => readThemeCookie() || "light",
    ),
    [user, setUser] = useState<{ id: string; email?: string } | null>(null),
    [shifts, setShifts] = useState<Shift[]>(demo),
    [dataState, setDataState] = useState<"loading" | "ready" | "error">("loading"),
    [dataError, setDataError] = useState(""),
    [reloadKey, setReloadKey] = useState(0),
    [rate, setRate] = useState(150),
    [name, setName] = useState(""),
    [month, setMonth] = useState(current),
    [dialog, setDialog] = useState<"settings" | "quick" | "connecteam" | null>(null),
    [date, setDate] = useState(today),
    [editing, setEditing] = useState<Shift | null>(null),
    [isShiftEditorOpen, setIsShiftEditorOpen] = useState(false),
    [isDaySyncing, setIsDaySyncing] = useState(false),
    [daySyncError, setDaySyncError] = useState("");
  const t = copy[lang];
  useEffect(() => {
    let active = true;
    const savedLang = localStorage.getItem("worklog-lang") as Lang | null,
      savedTheme = (readThemeCookie() ||
        localStorage.getItem("worklog-theme")) as "light" | "dark" | null,
      client = supabase;
    if (savedLang) setLang(savedLang);
    if (savedTheme) setTheme(savedTheme);
    document.documentElement.dataset.theme = savedTheme || "light";

    const load = async () => {
      setDataState("loading");
      setDataError("");
      try {
        if (!client) throw new Error(t.loadError);
        const { data, error: sessionError } = await withTimeout(client.auth.getSession(), 15000, t.loading);
        if (sessionError) throw sessionError;
        const sessionUser = data.session?.user;
        if (!sessionUser) {
          if (active) {
            setShifts([]);
            setDataState("ready");
          }
          return;
        }
        if (active) setUser(sessionUser);
        if ((sessionUser.email || "").trim().toLowerCase() === "admin@gmail.com") {
          window.location.replace("/admin");
          return;
        }
        const [profileResult, rows] = await withTimeout(Promise.all([
          client.from("profiles").select("hourly_rate,display_name").eq("id", sessionUser.id).single(),
          loadUserShifts(sessionUser.id),
        ]), 15000, t.loading);
        if (profileResult.error) console.warn("Unable to load profile settings", profileResult.error);
        if (!active) return;
        setShifts(rows);
        if (profileResult.data?.hourly_rate) setRate(Number(profileResult.data.hourly_rate));
        if (profileResult.data?.display_name) setName(profileResult.data.display_name);
        setDataState("ready");

        // Optional Connecteam sync runs in the background and cannot block the dashboard.
        void syncConnecteamIfConnected()
          .then((result) => result.synced ? loadUserShifts(sessionUser.id) : null)
          .then((freshRows) => { if (active && freshRows) setShifts(freshRows); })
          .catch((error) => console.error("Background Connecteam refresh failed", error));
      } catch (error) {
        console.error("Dashboard data loading failed", error);
        if (active) {
          setDataError(error instanceof Error ? error.message : t.loadError);
          setDataState("error");
        }
      }
    };
    void load();
    return () => { active = false; };
  }, [reloadKey]);
  useEffect(() => {
    localStorage.setItem("worklog-lang", lang);
  }, [lang]);
  useEffect(() => {
    localStorage.setItem("worklog-theme", theme);
    document.cookie = `worklog-theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`;
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const own = useMemo(
      () =>
        shifts.filter((shift) => isSameMonth(parseISO(shift.work_date), month)),
      [shifts, month],
    ),
    actualOwn = own.filter((shift) => isWorkedShift(shift)),
    hours = actualOwn.reduce((sum, shift) => sum + shift.hours, 0),
    potentialHours = own.reduce((sum, shift) => sum + shift.hours, 0),
    earned = actualOwn.reduce(
      (sum, shift) => sum + shift.hours * shift.hourly_rate,
      0,
    ),
    potentialEarned = own.reduce(
      (sum, shift) => sum + shift.hours * shift.hourly_rate,
      0,
    ),
    byStore = Object.entries(
      actualOwn.reduce<Record<string, number>>(
        (all, shift) => ({
          ...all,
          [shift.store]: (all[shift.store] || 0) + 1,
        }),
        {},
      ),
    )
      .map(([store, count]) => ({ name: store, count }))
      .sort((a, b) => b.count - a.count);
  const daysInMonth = endOfMonth(month).getDate();
  const dailyEarned = Array.from({ length: daysInMonth }, (_, index) =>
    actualOwn
      .filter((shift) => Number(shift.work_date.slice(8, 10)) === index + 1)
      .reduce((sum, shift) => sum + shift.hours * shift.hourly_rate, 0),
  );
  const dailyWorkedHours = Array.from({ length: daysInMonth }, (_, index) =>
    actualOwn
      .filter((shift) => Number(shift.work_date.slice(8, 10)) === index + 1)
      .reduce((sum, shift) => sum + shift.hours, 0),
  );
  // Group the complete calendar month into five readable 7-day trend points.
  // The final bucket contains only the remaining days of this month.
  const toWeeklyTrend = (dailyValues: number[]) =>
    Array.from({ length: Math.ceil(daysInMonth / 7) }, (_, index) =>
      dailyValues.slice(index * 7, (index + 1) * 7).reduce((sum, value) => sum + value, 0),
    );
  const earnedTrend = toWeeklyTrend(dailyEarned);
  const workedTrend = toWeeklyTrend(dailyWorkedHours);
  const calendarStart = addDays(startOfMonth(month), -((getDay(startOfMonth(month)) + 6) % 7));
  const calendarDays = Array.from({ length: 42 }, (_, index) => addDays(calendarStart, index));
  const upcomingShifts = useMemo(() => {
    const parseRange = (value: string) => {
      const normalized = value.replace(/[–—−]/g, "-").replace(/\s+/g, "");
      const match = normalized.match(/(\d{1,2}:\d{2})-(\d{1,2}:\d{2})/);
      if (!match) return null;
      const toMinutes = (time: string) => {
        const [hours, minutes] = time.split(":").map(Number);
        return hours * 60 + minutes;
      };
      return {
        start: toMinutes(match[1]),
        end: toMinutes(match[2]),
        startText: match[1],
        endText: match[2],
      };
    };
    type UpcomingGroup = {
      id: string;
      shift: Shift;
      shifts: Shift[];
      hours: number;
      amount: number;
      shiftName: string;
    };
    const sorted = shifts
      .filter((shift) => shift.work_date >= today)
      .sort((left, right) =>
        left.work_date.localeCompare(right.work_date) ||
        left.store.trim().localeCompare(right.store.trim()) ||
        (parseRange(left.shift_name)?.start ?? Number.MAX_SAFE_INTEGER) -
          (parseRange(right.shift_name)?.start ?? Number.MAX_SAFE_INTEGER),
      );
    const groups: UpcomingGroup[] = [];
    for (const shift of sorted) {
      const range = parseRange(shift.shift_name);
      const previous = groups[groups.length - 1];
      const previousRange = previous ? parseRange(previous.shiftName) : null;
      const sameDayAndStore =
        previous &&
        previous.shift.work_date === shift.work_date &&
        previous.shift.store.trim().toLocaleLowerCase() === shift.store.trim().toLocaleLowerCase();
      const isConsecutive =
        previousRange && range &&
        (previousRange.end === range.start ||
          (previousRange.end === 1440 && range.start === 0));
      if (sameDayAndStore && isConsecutive) {
        previous.shifts.push(shift);
        previous.hours += shift.hours;
        previous.amount += shift.hours * shift.hourly_rate;
        previous.shiftName = `${previousRange.startText}–${range.endText}`;
      } else {
        groups.push({
          id: shift.id,
          shift,
          shifts: [shift],
          hours: shift.hours,
          amount: shift.hours * shift.hourly_rate,
          shiftName: shift.shift_name,
        });
      }
    }
    return groups;
  }, [shifts]);
  const mostVisitedStore = useMemo(() => {
    const visits = new Map<string, number>();
    for (const shift of shifts) {
      const name = shift.store.trim();
      if (!name) continue;
      const key = name.toLocaleLowerCase();
      visits.set(key, (visits.get(key) ?? 0) + 1);
    }
    if (visits.size === 0) return "Narodni";
    const [topName] = [...visits.entries()].sort((a, b) => b[1] - a[1])[0];
    return shifts.find((shift) => shift.store.trim().toLocaleLowerCase() === topName)?.store ?? "Narodni";
  }, [shifts]);
  const upcomingShiftsTitle = {
    en: "Upcoming shifts",
    ru: "Предстоящие смены",
    cs: "Nadcházející směny",
  }[lang];
  async function saveShift(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = new FormData(e.currentTarget),
      row = {
        work_date: String(values.get("date")),
        store: String(values.get("store")),
        shift_name: String(values.get("schedule")),
        shift_type: String(values.get("type")) as Shift["shift_type"],
        hours: Number(values.get("hours")),
        // Editing a shift must not silently replace its historical rate with
        // today's default rate.
        hourly_rate: editing?.hourly_rate ?? rate,
        notes: String(values.get("note")),
        source: "manual" as const,
      };
    if (editing) {
      // A change to an imported shift turns it into a manual record. We also
      // remember its external id, so the next calendar sync cannot re-import it.
      const convertingConnecteam = editing.source === "connecteam",
        databaseRow = convertingConnecteam ? { ...row, external_id: null } : row,
        previousShift = editing;
      setShifts((all) =>
        all.map((item) =>
          item.id === editing.id ? { ...item, ...databaseRow } : item,
        ),
      );
      if (supabase && user) {
        const { error } = await supabase
          .from("shifts")
          .update(databaseRow)
          .eq("id", editing.id);
        if (error) {
          setShifts((all) =>
            all.map((item) => (item.id === previousShift.id ? previousShift : item)),
          );
          console.error("Unable to save shift", error);
          return;
        }
        if (convertingConnecteam && editing.external_id) {
          await dismissConnecteamShift(user.id, editing.external_id);
        }
      }
    } else {
      const newShift = { ...row, id: crypto.randomUUID() };
      setShifts((all) => [newShift, ...all]);
      if (supabase && user) {
        const { error } = await supabase
          .from("shifts")
          .insert({ ...newShift, user_id: user.id });
        if (error) {
          setShifts((all) => all.filter((item) => item.id !== newShift.id));
          console.error("Unable to create shift", error);
          return;
        }
      }
    }
    setEditing(null);
    setIsShiftEditorOpen(false);
  }
  async function deleteShift(shift: Shift) {
    setShifts((all) => all.filter((item) => item.id !== shift.id));
    setEditing(null);
    setIsShiftEditorOpen(false);
    if (supabase && user) {
      if (shift.source === "connecteam" && shift.external_id) {
        await dismissConnecteamShift(user.id, shift.external_id);
      }
      const { error } = await supabase.from("shifts").delete().eq("id", shift.id);
      if (error) {
        setShifts((all) => [shift, ...all]);
        console.error("Unable to delete shift", error);
      }
    }
  }
  async function syncSelectedDay() {
    if (!user || isDaySyncing) return;
    setIsDaySyncing(true);
    setDaySyncError("");
    try {
      await syncConnecteamDay(date);
      const freshRows = await loadUserShifts(user.id);
      setShifts(freshRows);
      setEditing(null);
    } catch (error) {
      console.error("Unable to sync selected day from Connecteam", error);
      setDaySyncError(error instanceof Error ? error.message : lang === "ru" ? "Не удалось синхронизировать день." : lang === "cs" ? "Den se nepodařilo synchronizovat." : "Could not sync this day.");
    } finally {
      setIsDaySyncing(false);
    }
  }
  async function refreshShifts() {
    if (!user) return;
    setShifts(await loadUserShifts(user.id));
  }
  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget),
      nextRate = rate,
      nextName = String(values.get("name") || "").trim();
    if (supabase && user) {
      const { error } = await supabase.from("profiles").upsert({
        id: user.id,
        hourly_rate: nextRate,
        display_name: nextName || null,
      });
      if (error) {
        console.error("Unable to save profile", error);
        return;
      }
    }
    setRate(nextRate);
    setName(nextName);
    setDialog(null);
  }
  const greeting = name
    ? lang === "ru"
      ? `Привет, ${name}! Вот твой месяц`
      : lang === "cs"
        ? `Ahoj, ${name}! Tady je tvůj měsíc`
        : `Hello, ${name}! Here is your month`
    : t.greeting;
  return (
    <main className={`app-shell ${theme === "dark" ? "theme-dark" : ""}`}>
      <aside className="sidebar">
        <div className="brand">
          <Image
            className="brand-logo"
            src="/yk-logo.png"
            alt="YK"
            width={36}
            height={36}
            priority
          />
          <span className="brand-name">YK WorkLog</span>
        </div>
        <nav>
          <a className="active">
            <CalendarDays />
            {t.calendar}
          </a>
          <Link href="/analytics">
            <BarChart3 />
            {t.analytics}
          </Link>
          <Link href="/profile">
            <UserRound />
            {lang === "ru" ? "Профиль" : lang === "cs" ? "Profil" : "Profile"}
          </Link>
        </nav>
        <div className="sidebar-bottom">
          <LangPicker lang={lang} setLang={setLang} />
          <button
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
          >
            {theme === "light" ? <Moon /> : <Sun />}
            {theme === "light" ? t.dark : t.light}
          </button>
          <button onClick={() => setDialog("settings")}>
            <Settings2 />
            {t.settings}
          </button>
          <Link href="/telegram">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <path
                d="M21.6 4.2 18.35 19.55c-.24 1.08-.87 1.35-1.76.84l-4.86-3.58-2.34 2.25c-.26.26-.48.48-.98.48l.35-4.95 9.02-8.15c.39-.35-.08-.55-.6-.2L6.03 13.3l-4.76-1.49c-1.04-.33-1.06-1.04.22-1.55L20.1 2.92c.87-.32 1.63.21 1.5 1.28Z"
                fill="currentColor"
              />
            </svg>
            Telegram
          </Link>
          {user && (
            <button onClick={() => supabase?.auth.signOut()}>
              <LogOut />
              {t.logout}
            </button>
          )}
          <small>{user?.email}</small>
        </div>
      </aside>
      <section className="content">
        <header>
          <div>
            <p className="eyebrow">{t.dashboard}</p>
            <h1>{greeting}</h1>
          </div>
          <button
            className="primary"
            onClick={() => {
              setDate(today);
              setEditing(null);
              setIsShiftEditorOpen(true);
            }}
          >
            <Plus />
            {t.add}
          </button>
        </header>
        {dataState === "loading" ? (
          <section className="card data-state-card" aria-live="polite">
            <span className="spinner" />
            <strong>{t.loadingAnalytics}</strong>
          </section>
        ) : dataState === "error" ? (
          <section className="card data-state-card data-state-error" role="alert">
            <strong>{t.loadError}</strong>
            <p>{dataError}</p>
            <button className="primary" onClick={() => setReloadKey((value) => value + 1)}>{t.retry}</button>
          </section>
        ) : <div className="metrics">
          <Metric
            icon={<WalletCards />}
            label={t.earned}
            value={money(earned)}
            caption={format(month, "LLLL", { locale: locales[lang] })}
            potential={{ label: t.potential, value: money(potentialEarned) }}
            trend={earnedTrend}
          />
          <Metric
            icon={<Clock3 />}
            label={t.worked}
            value={`${hours} h`}
            caption={`${actualOwn.length} ${t.shifts}`}
            potential={{ label: t.potential, value: `${potentialHours} h` }}
            trend={workedTrend}
          />
          <Metric
            icon={<MapPin />}
            label={t.mainStore}
            value=""
            caption={t.empty}
            storeStats={byStore.map((store) => ({
              name: getStoreDisplayName(store.name, lang),
              count: store.count,
            }))}
            countLabel={t.shifts}
          />
        </div>}
        <div className={`calendar-editor-layout ${isShiftEditorOpen ? "is-editing" : ""}`}>
        <section className="card calendar-card">
          {dataState === "loading" ? (
            <div className="calendar-data-state" aria-live="polite"><span className="spinner" /><strong>{t.loadingCalendar}</strong></div>
          ) : dataState === "error" ? (
            <div className="calendar-data-state data-state-error" role="alert">
              <strong>{t.loadError}</strong><p>{dataError}</p>
              <button className="primary" onClick={() => setReloadKey((value) => value + 1)}>{t.retry}</button>
            </div>
          ) : <>

          <div className="card-head">
            <div>
              <h2>{format(month, "LLLL yyyy", { locale: locales[lang] })}</h2>
              <p>{t.clickDay}</p>
            </div>
            <div className="month-nav">
              <button
                aria-label={t.previousMonthLabel}
                onClick={() => setMonth(subMonths(month, 1))}
              >
                <ChevronLeft />
              </button>
              <button
                aria-label={t.nextMonthLabel}
                onClick={() => setMonth(addDays(endOfMonth(month), 1))}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
          <div className="weekdays" aria-hidden="true">
            {(lang === "ru" ? ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"] : lang === "cs" ? ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]).map((item, index) => (
              <span key={index}>{item}</span>
            ))}
          </div>
          <div className="calendar" role="group" aria-label={format(month, "LLLL yyyy", { locale: locales[lang] })}>
            {calendarDays.map((day) => {
              const daily = shifts.filter((shift) => shift.work_date === format(day, "yyyy-MM-dd")),
                hasNote = daily.some((shift) => Boolean(shift.notes?.trim())),
                isPast = day < new Date(new Date().setHours(0, 0, 0, 0)),
                isToday = isSameDay(day, new Date()),
                isCurrentMonth = isSameMonth(day, month),
                isSelected = isCurrentMonth && date === format(day, "yyyy-MM-dd"),
                shiftSummary = daily.map((shift) => `${getStoreDisplayName(shift.store, lang)}, ${shift.hours} h`).join("; ");
              return (
                <button
                  type="button"
                  className={`day ${daily.length && isCurrentMonth ? "workday" : isPast ? "day-off" : ""} ${hasNote && isCurrentMonth ? "has-note" : ""} ${isToday ? "today" : ""} ${isSelected ? "selected" : ""} ${!isCurrentMonth ? "outside-month" : ""}`}
                  key={day.toString()}
                  disabled={!isCurrentMonth}
                  aria-pressed={isSelected}
                  aria-label={`${format(day, "d MMMM yyyy", { locale: locales[lang] })}. ${!isCurrentMonth ? "" : daily.length ? shiftSummary : isPast ? t.dayOff : ""}`}
                  onClick={() => {
                    if (!isCurrentMonth) return;
                    setDate(format(day, "yyyy-MM-dd"));
                    setEditing(null);
                    setIsShiftEditorOpen(true);
                  }}
                >
                  <b>{format(day, "d")}</b>
                  {isCurrentMonth && daily.length > 0 ? (
                    <span className="day-events">
                      {daily.map((shift) => {
                        const range = shift.shift_name.match(/\d{1,2}:\d{2}\s*[–—-]\s*\d{1,2}:\d{2}/)?.[0] ?? shift.shift_name;
                        const statusClass = shift.shift_type === "replacement" ? "replacement" : isWorkedShift(shift) ? "worked" : "upcoming";
                        return (
                          <span className={`event ${statusClass}`} key={shift.id} title={`${getStoreDisplayName(shift.store, lang)} · ${range} · ${shift.hours} h`}>
                            <span className="event-dot" aria-hidden="true" />
                            <span className="event-title">{getStoreDisplayName(shift.store, lang)}</span>
                            <span className="event-time">{range}</span>
                            <strong className="event-hours">{shift.hours} h</strong>
                          </span>
                        );
                      })}
                    </span>
                  ) : isCurrentMonth && isPast ? (
                    <span className="off-label"><CalendarDays size={13} />{t.dayOff}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
          </>}
        </section>
        {dataState === "ready" && isShiftEditorOpen && (
          <ShiftCard
            key={`${editing?.id ?? "new"}-${date}`}
            t={t}
            lang={lang}
            editing={editing}
            defaultStoreName={mostVisitedStore}
            date={date}
            dayShifts={shifts.filter((shift) => shift.work_date === date)}
            onSelectShift={setEditing}
            onClose={() => {
              setEditing(null);
              setIsShiftEditorOpen(false);
            }}
            onSave={saveShift}
            onDelete={deleteShift}
            onSyncDay={syncSelectedDay}
            isSyncingDay={isDaySyncing}
            syncDayError={daySyncError}
          />
        )}
        </div>
        {dataState === "ready" && (
        <section className="card recent">
          <div className="card-head">
            <div>
              <h2>{upcomingShiftsTitle}</h2>
              <p>
                {t.defaultRate}: {money(rate)}/h
              </p>
            </div>

          </div>
          {upcomingShifts.length ? (
            upcomingShifts.slice(0, 5).map((group) => {
              const shift = group.shift;
              return (
              <div className="shift-row" key={group.id}>
                <div className="date-box">
                  <b>{format(parseISO(shift.work_date), "dd")}</b>
                  <span>
                    {format(parseISO(shift.work_date), "MMM", {
                      locale: locales[lang],
                    })}
                  </span>
                </div>
                <div className="shift-info">
                  <b>{getStoreDisplayName(shift.store, lang)}</b>
                  <span>{group.shiftName}</span>
                </div>
                <span className={`pill ${isWorkedShift(shift) ? "worked" : "assigned"}`}>
                  {isWorkedShift(shift) ? t.workedType : t.upcoming}
                </span>
                <span className="shift-hours">{group.hours} h</span>
                <b className="shift-money">
                  {money(group.amount)}
                </b>
                <button
                  className="delete"
                  aria-label={t.delete}
                  onClick={() => group.shifts.forEach((item) => void deleteShift(item))}
                >
                  <X size={16} />
                </button>
              </div>
              );
            })
          ) : (
            <div className="empty">{t.empty}</div>
          )}
        </section>
        )}
      </section>
      <MobileNav
        active="calendar"
        calendar={t.calendar}
        analytics={t.analytics}
        profile={lang === "ru" ? "Профиль" : lang === "cs" ? "Profil" : "Profile"}
        settings={t.settings}
        onSettings={() => setDialog("quick")}
      />
      {dialog === "quick" && (
        <div className="overlay mobile-sheet-overlay" onMouseDown={() => setDialog(null)}>
          <section
            className="mobile-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={t.settings}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <span className="sheet-handle" />
            <div className="mobile-sheet-head">
              <h2>{t.settings}</h2>
              <button type="button" className="close" onClick={() => setDialog(null)} aria-label={t.close}>
                <X />
              </button>
            </div>
            <div className="mobile-setting-row">
              <span>{t.theme}</span>
              <button
                type="button"
                className="setting-action"
                onClick={() => setTheme(theme === "light" ? "dark" : "light")}
              >
                {theme === "light" ? <Moon /> : <Sun />}
                {theme === "light" ? t.dark : t.light}
              </button>
            </div>
            <div className="mobile-setting-row">
              <span>{t.language}</span>
              <LangPicker lang={lang} setLang={setLang} />
            </div>
            <Link href="/profile" className="setting-link">
              {lang === "ru" ? "Профиль" : lang === "cs" ? "Profil" : "Profile"}
            </Link>
            <Link href="/telegram" className="setting-link">
              Telegram Assistant
            </Link>
            <button type="button" className="connecteam-cta compact" onClick={() => setDialog("connecteam")}>
              <Link2 />
              <span><b>{connecteamText[lang].title}</b><small>Calendar Sync</small></span>
              <span aria-hidden="true">→</span>
            </button>
          </section>
        </div>
      )}
      {dialog === "settings" && (
        <div className="overlay" onMouseDown={() => setDialog(null)}>
          <form
            className="dialog"
            onMouseDown={(e) => e.stopPropagation()}
            onSubmit={saveSettings}
          >
            <button
              type="button"
              className="close"
              onClick={() => setDialog(null)}
            >
              <X />
            </button>
            <div className="dialog-body">
              <p className="eyebrow">{t.settings}</p>
              <h2>{t.settings}</h2>
              <label>
                {profileText[lang].name} <span className="subtle">{profileText[lang].nameHint}</span>
                <input name="name" type="text" maxLength={80} defaultValue={name} />
              </label>
              <Link href="/telegram" className="connecteam-cta">
                <span className="connecteam-cta-icon"><Send /></span>
                <span><b>{t.telegramAssistant}</b><small>{t.shiftReminders}</small></span>
                <span className="connecteam-cta-arrow" aria-hidden="true">→</span>
              </Link>
              <button type="button" className="connecteam-cta" onClick={() => setDialog("connecteam")}>
                <span className="connecteam-cta-icon"><Link2 /></span>
                <span>
                  <b>{connecteamText[lang].title}</b>
                  <small>{connecteamText[lang].planned}</small>
                </span>
                <span className="connecteam-cta-arrow" aria-hidden="true">→</span>
              </button>
              <button className="primary full">{t.save}</button>
            </div>
          </form>
        </div>
      )}
      {dialog === "connecteam" && (
        <ConnecteamDialog lang={lang} onClose={() => setDialog(null)} onSynced={refreshShifts} />
      )}
    </main>
  );
}

function ConnecteamDialog({
  lang,
  onClose,
  onSynced,
}: {
  lang: Lang;
  onClose: () => void;
  onSynced: () => void | Promise<void>;
}) {
  const text = connecteamText[lang];
  const [url, setUrl] = useState("");
  const [connected, setConnected] = useState(false);
  const [lastSynced, setLastSynced] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/connecteam/sync", { credentials: "same-origin" })
      .then(async (response) => {
        const data = await response.json();
        if (data.code === "SETUP_REQUIRED") throw new Error("CONNECTEAM_SETUP_REQUIRED");
        if (!response.ok) throw new Error(data.error || (lang === "ru" ? "Не удалось проверить подключение Connecteam." : lang === "cs" ? "Nepodařilo se ověřit připojení Connecteam." : "Unable to check Connecteam connection."));
        if (data.connected) {
          setConnected(true);
          setLastSynced(data.lastSyncedAt);
        }
      })
      .catch((reason) => setError(reason instanceof Error && reason.message === "CONNECTEAM_SETUP_REQUIRED" ? "Подключение пока не настроено на сервере. Добавьте серверные переменные из README — после этого ссылка будет синхронизироваться." : "Не удалось проверить подключение Connecteam."));
  }, []);
  async function sync(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await syncConnecteamCalendar(url || undefined);
      setConnected(true);
      setLastSynced(new Date().toISOString());
      setUrl("");
      await onSynced();
    } catch (reason) {
      setError(reason instanceof Error && reason.message === "CONNECTEAM_SETUP_REQUIRED" ? "Серверная часть Connecteam ещё не настроена. Добавьте SUPABASE_SERVICE_ROLE_KEY и CONNECTEAM_ENCRYPTION_KEY в .env.local или переменные деплоя." : reason instanceof Error ? reason.message : "Не удалось синхронизировать Connecteam.");
    } finally {
      setPending(false);
    }
  }
  async function disconnect() {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/connecteam/sync", { method: "DELETE", credentials: "same-origin" });
      if (!response.ok) throw new Error(lang === "ru" ? "Не удалось отключить Connecteam." : lang === "cs" ? "Nepodařilo se odpojit Connecteam." : "Unable to disconnect Connecteam.");
      setConnected(false);
      setLastSynced(null);
      await onSynced();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : lang === "ru" ? "Не удалось отключить Connecteam." : lang === "cs" ? "Nepodařilo se odpojit Connecteam." : "Unable to disconnect Connecteam.");
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="overlay" onMouseDown={onClose}>
      <form className="dialog connecteam-dialog" onMouseDown={(event) => event.stopPropagation()} onSubmit={sync}>
        <button type="button" className="close" onClick={onClose} aria-label={lang === "ru" ? "Закрыть" : lang === "cs" ? "Zavřít" : "Close"}><X /></button>
        <div className="dialog-body">
          <p className="eyebrow">{text.title}</p>
          <h2>{connected ? text.connected : text.title}</h2>
          <p>{text.intro}</p>
          {connected ? (
            <p className="connection-status">{lastSynced ? `${text.connected} · ${new Date(lastSynced).toLocaleString()}` : text.connected}</p>
          ) : (
            <label>
              {text.link}
              <input value={url} onChange={(event) => setUrl(event.target.value)} type="url" placeholder="https://…" required />
            </label>
          )}
          {error && <p className="error">{error}</p>}
          <div className="connecteam-actions">
            <button className="primary" disabled={pending}>{pending ? text.syncing : connected ? text.sync : text.connect}</button>
            {connected && <button type="button" className="disconnect" onClick={disconnect} disabled={pending}>{text.disconnect}</button>}
          </div>
        </div>
      </form>
    </div>
  );
}

function ShiftCard({
  t,
  lang,
  editing,
  defaultStoreName,
  date,
  dayShifts,
  onSelectShift,
  onClose,
  onSave,
  onDelete,
  onSyncDay,
  isSyncingDay,
  syncDayError,
}: {
  t: (typeof copy)[Lang];
  lang: Lang;
  editing: Shift | null;
  defaultStoreName: string;
  date: string;
  dayShifts: Shift[];
  onSelectShift: (shift: Shift | null) => void;
  onClose: () => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onDelete: (shift: Shift) => void;
  onSyncDay: () => void;
  isSyncingDay: boolean;
  syncDayError: string;
}) {
  const initialStore =
    stores.find((store) => store.name === editing?.store) ||
    stores.find((store) => store.name.toLocaleLowerCase() === defaultStoreName.toLocaleLowerCase()) ||
    stores.find((store) => store.name === "Narodni") ||
    stores[0];
  const initialShift = Math.max(
    0,
    initialStore.shifts.findIndex((shift) =>
      editing?.shift_name.includes(`${shift.start}–${shift.end}`),
    ),
  );
  const [storeId, setStoreId] = useState(initialStore.id),
    [storeName, setStoreName] = useState(editing?.store ?? initialStore.name),
    [shiftIndex, setShiftIndex] = useState(initialShift),
    [hours, setHours] = useState(
      editing?.hours ?? initialStore.shifts[initialShift].hours,
    ),
    [schedule, setSchedule] = useState(
      editing?.shift_name ?? `${initialStore.shifts[initialShift].start}–${initialStore.shifts[initialShift].end}`,
    );
  const store = stores.find((item) => item.id === storeId)!,
    shift = store.shifts[shiftIndex];
  const fromConnecteam = editing?.source === "connecteam";
  const selectedSchedule = `${shift.start}–${shift.end}`;
  const hasCustomSchedule = Boolean(
    schedule && !store.shifts.some((item) => `${item.start}–${item.end}` === schedule),
  );
  const hasCustomStore = Boolean(
    editing?.store && !stores.some((item) => item.name === editing.store),
  );
  const selectStore = (id: string) => {
    const next = stores.find((item) => item.id === id)!;
    setStoreId(id);
    setStoreName(next.name);
    setShiftIndex(0);
    setHours(next.shifts[0].hours);
    setSchedule(`${next.shifts[0].start}–${next.shifts[0].end}`);
  };
  const selectShift = (index: number) => {
    setShiftIndex(index);
    setHours(store.shifts[index].hours);
    setSchedule(`${store.shifts[index].start}–${store.shifts[index].end}`);
  };
  return (
      <form className="shift-editor card" onSubmit={onSave}>
        <div className="shift-editor-head">
          <span className="shift-editor-icon"><ClipboardList size={18} /></span>
          <div>
            <p className="eyebrow">{fromConnecteam ? t.connecteam : editing ? t.saveShift : t.newShift}</p>
            <h2>{fromConnecteam ? getStoreDisplayName(editing?.store ?? "", lang) : editing ? getStoreDisplayName(editing.store, lang) : t.add}</h2>
          </div>
          <button type="button" className="close" onClick={onClose} aria-label={t.close}>
          <X />
        </button>
        </div>
        <div className="shift-editor-body">
          <button type="button" className="connecteam-cta compact" onClick={onSyncDay} disabled={isSyncingDay}>
            <CalendarDays size={16} />
            <span><b>{isSyncingDay ? (lang === "ru" ? "Синхронизация…" : lang === "cs" ? "Synchronizuji…" : "Syncing…") : (lang === "ru" ? "Синхронизировать" : lang === "cs" ? "Synchronizovat" : "Sync from Connecteam")}</b><small>{lang === "ru" ? "Заменить смены этого дня графиком Connecteam" : lang === "cs" ? "Nahradit směny dne plánem Connecteam" : "Replace this day with Connecteam schedule"}</small></span>
          </button>
          {syncDayError && <p className="data-error" role="alert">{syncDayError}</p>}
          {dayShifts.length > 0 && (
            <section className="day-shift-list" aria-label="Shifts for selected day">
              <div className="day-shift-list-head">
                <span>{dayShifts.length} {t.shifts}</span>
                <button type="button" onClick={() => onSelectShift(null)}>
                  <Plus size={14} aria-hidden="true" /> {t.add}
                </button>
              </div>
              <div className="day-shift-options">
                {dayShifts.map((item) => (
                  <button
                    type="button"
                    className={`day-shift-option ${editing?.id === item.id ? "selected" : ""}`}
                    key={item.id}
                    onClick={() => onSelectShift(item)}
                    aria-pressed={editing?.id === item.id}
                    aria-label={`${getStoreDisplayName(item.store, lang)}, ${item.shift_name}, ${item.hours} h${item.notes?.trim() ? (lang === "ru" ? ", есть заметка" : lang === "cs" ? ", obsahuje poznámku" : ", has a note") : ""}`}
                  >
                    {item.notes?.trim() && (
                      <span
                        className="shift-note-indicator"
                        title={lang === "ru" ? "Есть заметка" : lang === "cs" ? "Obsahuje poznámku" : "Has a note"}
                        aria-label={lang === "ru" ? "Есть заметка" : lang === "cs" ? "Obsahuje poznámku" : "Has a note"}
                      />
                    )}
                    <span className="day-shift-option-copy">
                      <b>{getStoreDisplayName(item.store, lang)}</b>
                      <small>{item.shift_name}</small>
                    </span>
                    <strong>{item.hours} h</strong>
                  </button>
                ))}
              </div>
            </section>
          )}
          {fromConnecteam ? (
            <p className="shift-editor-summary">
              {editing?.shift_name} · {editing?.hours} h · {t.connecteam} → {t.manual}
            </p>
          ) : null}
          <div className="form-grid">
            <label>
              {t.date}
              <input
                name="date"
                type="date"
                defaultValue={editing?.work_date || date}
              />
            </label>
            <label>
              {t.type}
              <select
                name="type"
                defaultValue={editing?.shift_type || "worked"}
              >
                <option value="worked">{t.workedType}</option>
                <option value="replacement">{t.replacement}</option>
                <option value="assigned">{t.assigned}</option>
              </select>
            </label>
          </div>
          <label>
            {t.store}
            <select
              name="store"
              value={storeName}
              onChange={(event) =>
                selectStore(
                  stores.find((item) => item.name === event.target.value)!.id,
                )
              }
            >
              {hasCustomStore && <option value={editing!.store}>{editing!.store}</option>}
              {stores.map((item) => (
                <option value={item.name} key={item.id}>
                  {getStoreDisplayName(item.name, lang)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.schedule}
            <select
              name="schedule"
              value={schedule || selectedSchedule}
              onChange={(event) => {
                const nextIndex = store.shifts.findIndex(
                  (item) => `${item.start}–${item.end}` === event.target.value,
                );
                if (nextIndex >= 0) selectShift(nextIndex);
              }}
            >
              {hasCustomSchedule && <option value={schedule}>{schedule}</option>}
              {store.shifts.map((item) => (
                <option
                  value={`${item.start}–${item.end}`}
                  key={`${item.start}-${item.end}`}
                >
                  {item.start}–{item.end} · {item.hours} h
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.actual}
            <input
              name="hours"
              type="number"
              step="0.5"
              min="0"
              value={hours}
              onChange={(event) => setHours(Number(event.target.value))}
            />
          </label>
          <label>
            {t.note} <span className="subtle">{t.optional}</span>
            <input
              name="note"
              defaultValue={editing?.notes || ""}
            />
          </label>
          {editing && (
            <button
              type="button"
              className="delete-shift"
              onClick={() => onDelete(editing)}
            >
              {t.deleteShift}
            </button>
          )}
          <button className="primary full">{t.saveShift}</button>
        </div>
      </form>
  );
}
