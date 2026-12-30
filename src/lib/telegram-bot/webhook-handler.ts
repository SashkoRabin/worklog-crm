import { createHash, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { createAdminClient, telegramApi } from "@/lib/telegram-server";
import { ADMIN_TELEGRAM_ID, ADMIN_USERNAME, copy, getLanguage, type Lang, type Update } from "./config";
import { escapeHtml } from "./utils";
import { menuKeyboard, sendMenu } from "./menu";
import { showStaffHome, showStaffScheduleHome, showStaffLocations, showStaffDates, showStaffForDate, showStaffAllDates, showStaffAllForDate, showStaffEmployees, showStaffEmployeeWeek, showStaffScheduleLocations, showStaffScheduleShifts, showConnecteamSessionPrompt } from "./features/staff";
import { showSchedule, showMonthShifts, showEarnings, showGuide, showScheduleMenu, showUpcomingShifts, toggleReminders } from "./features/dashboard";
import { showStaffLeaderboard } from "./features/staff-leaderboard";
import { reconcileCurrentMonth } from "./features/shift-reconciliation";
import { saveConnecteamStaffSession, syncConnecteamStaffSchedule } from "@/lib/connecteam-staff-sync";
import { toggleNeedShifts, answerNeedShiftsInlineQuery, showWaitingShifts, handleNeedShiftsCallback } from "./features/need-shifts";

function matchSecret(received: string | null, expected: string) {
  if (!received) return false;
  const actual = Buffer.from(received), target = Buffer.from(expected);
  return actual.length === target.length && timingSafeEqual(actual, target);
}

export async function handleTelegramWebhook(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Telegram webhook is not configured." }, { status: 503 });
  if (!matchSecret(request.headers.get("x-telegram-bot-api-secret-token"), secret)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const update = await request.json() as Update, db = createAdminClient(), msg = update.message;
    if (update.inline_query) {
      await answerNeedShiftsInlineQuery(update.inline_query);
      return NextResponse.json({ ok: true });
    }
    if (msg?.from && msg.chat.type !== "group" && msg.chat.type !== "supergroup") {
      const id = msg.from.id, chat = msg.chat.id;
      await db.from("telegram_accounts").upsert({ telegram_user_id: id, chat_id: chat }, { onConflict: "telegram_user_id", ignoreDuplicates: true });
      const { data: account, error } = await db.from("telegram_accounts").select("language,reminders_enabled,timezone,linked_user_id").eq("telegram_user_id", id).single();
      if (error) throw error;
      const lang = getLanguage(account.language), t = copy[lang];
      const connecteamSessionCommand = msg.text?.match(/^\/connecteam_session(?:@\w+)?(?:\r?\n([\s\S]*))?$/i);
      if (connecteamSessionCommand) {
        if (id !== ADMIN_TELEGRAM_ID) {
          await telegramApi("sendMessage", { chat_id: chat, text: "Эта команда доступна только администратору." });
          return NextResponse.json({ ok: true });
        }
        try { await telegramApi("deleteMessage", { chat_id: chat, message_id: msg.message_id }); }
        catch (deleteError) { console.warn("Could not delete Connecteam session message", deleteError); }
        const values = (connecteamSessionCommand[1] || "").trim().split(/\r?\n/).map(value => value.trim()).filter(Boolean);
        if (values.length !== 2) {
          await telegramApi("sendMessage", { chat_id: chat, text: "Неверный формат. Отправь /connecteam_session, затем на следующей строке Cookie header, а на следующей — CSRF token. Данные не должны содержать переносов строк." });
          return NextResponse.json({ ok: true });
        }
        try {
          await saveConnecteamStaffSession(values[0], values[1]);
          try {
            const result = await syncConnecteamStaffSchedule();
            await telegramApi("sendMessage", { chat_id: chat, text: `✅ Сессия Connecteam проверена и сохранена. Расписание синхронизировано: ${result.users} сотрудников, ${result.shifts} смен.` });
          } catch (syncError) {
            console.error("Connecteam session saved but staff sync failed", syncError);
            await telegramApi("sendMessage", { chat_id: chat, text: "✅ Сессия сохранена и проверена. Но обновить расписание сейчас не удалось. Повтори синхронизацию позже." });
          }
        } catch (sessionError) {
          console.error("Telegram Connecteam session update failed", sessionError);
          await telegramApi("sendMessage", { chat_id: chat, text: "❌ Не удалось обновить сессию. Проверь Cookie header и CSRF token и попробуй ещё раз." });
        }
        return NextResponse.json({ ok: true });
      }
      if (id === ADMIN_TELEGRAM_ID && /^\/broadcast(?:@\w+)?$/i.test(msg.text?.trim() || "")) {
        await telegramApi("sendMessage", { chat_id: chat, text: "Использование: /broadcast текст сообщения" });
        return NextResponse.json({ ok: true });
      }
      const broadcastCommand = msg.text?.match(/^\/broadcast(?:@\w+)?\s+([\s\S]+)$/i);
      if (id === ADMIN_TELEGRAM_ID && broadcastCommand) {
        const message = broadcastCommand[1].trim();
        if (!message || message.length > 4000) {
          await telegramApi("sendMessage", { chat_id: chat, text: "Текст рассылки должен содержать от 1 до 4000 символов." });
        } else {
          const { data: draft, error: draftError } = await db.from("telegram_broadcasts")
            .insert({ message, created_by: id, status: "draft" }).select("id").single();
          if (draftError) {
            console.error("Telegram broadcast table is unavailable", draftError);
            await telegramApi("sendMessage", {
              chat_id: chat,
              text: "Функция рассылки пока не настроена в Supabase. Выполни миграцию supabase/telegram-admin-migration.sql.",
            });
            return NextResponse.json({ ok: true });
          }
          await telegramApi("sendMessage", {
            chat_id: chat,
            text: `Предпросмотр рассылки от @${ADMIN_USERNAME}:\n\n${message}\n\nОтправить всем пользователям с привязанным Telegram?`,
            reply_markup: { inline_keyboard: [[
              { text: "📢 Отправить", callback_data: `broadcast:send:${draft.id}` },
              { text: "Отмена", callback_data: `broadcast:cancel:${draft.id}` },
            ]] },
          });
        }
        return NextResponse.json({ ok: true });
      }
      const payload = msg.text?.match(/^\/start(?:\s+(.+))?/i)?.[1];
      if (payload?.startsWith("link_")) {
        const hash = createHash("sha256").update(payload.slice(5)).digest("hex");
        const { data: link } = await db.from("telegram_link_tokens").select("id,user_id").eq("token_hash", hash).is("used_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
        if (!link) await telegramApi("sendMessage", { chat_id: chat, text: t.badLink });
        else {
          const { data: claimed, error: claimError } = await db.from("telegram_link_tokens").update({ used_at: new Date().toISOString() }).eq("id", link.id).is("used_at", null).select("id").maybeSingle();
          if (claimError) throw claimError;
          if (!claimed) await telegramApi("sendMessage", { chat_id: chat, text: t.badLink });
          else {
            const { error: linkError } = await db.from("telegram_accounts").update({ linked_user_id: link.user_id, linked_at: new Date().toISOString(), reminders_enabled: true, reminder_minutes: 120 }).eq("telegram_user_id", id);
            if (linkError) throw linkError;
            await telegramApi("sendMessage", { chat_id: chat, text: t.linked, parse_mode: "HTML" });
            await sendMenu(chat, lang, true, true, id);
          }
        }
      } else if (msg.text?.startsWith("/start")) {
        await telegramApi("sendMessage", { chat_id: chat, text: copy.en.choose, reply_markup: { inline_keyboard: [[{ text: "🇬🇧 English", callback_data: "lang:en" }, { text: "🇷🇺 Русский", callback_data: "lang:ru" }, { text: "🇨🇿 Čeština", callback_data: "lang:cs" }]] } });
      } else if (msg.text?.startsWith("/menu") || msg.text?.startsWith("/help")) {
        await sendMenu(chat, lang, account.reminders_enabled, true, id);
      } else if (msg.text === "🆘 Нужны смены" || msg.text === "🆘 Нужны смены (отменить)" || msg.text === "🆘 Need shifts" || msg.text === "🆘 Need shifts (cancel)" || msg.text === "🆘 Potřebuji směny" || msg.text === "🆘 Potřebuji směny (zrušit)") {
        try {
          await toggleNeedShifts(chat, msg.from, lang, account.reminders_enabled);
        } catch (needShiftsError) {
          console.error("Need shifts toggle failed", needShiftsError);
          await telegramApi("sendMessage", {
            chat_id: chat,
            text: "⚠️ Возникли технические неполадки. Не удалось обработать заявку на смены. Пожалуйста, обратитесь к администратору @onesandred.",
          });
        }
      } else if (msg.text === t.open) {
        await sendMenu(chat, lang, account.reminders_enabled, false, id);
      } else if (msg.text === t.guideMenu) {
        await showGuide(chat, lang);
      } else if (msg.text === t.scheduleMenu || msg.text === t.schedule) {
        await showScheduleMenu(chat, lang);
      } else if (msg.text === t.monthShifts) {
        await sendMenu(chat, lang, account.reminders_enabled);
        await showScheduleMenu(chat, lang);
      } else if (msg.text === t.earnings) {
        if (!account.linked_user_id) await telegramApi("sendMessage", { chat_id: chat, text: lang === "ru" ? "Сначала привяжите Telegram к аккаунту WorkLog на сайте → Telegram." : "Connect your Telegram account to WorkLog first." });
        else await showEarnings(chat, account.linked_user_id, lang, account.timezone || "Europe/Prague");
      } else if (msg.text === "/staff" || msg.text === t.staffMenu) {
        if (id !== ADMIN_TELEGRAM_ID) await telegramApi("sendMessage", { chat_id: chat, text: "Эта команда доступна только администратору." });
        else await showStaffHome(chat);
      } else if (msg.text === t.remindersOn || msg.text === t.remindersOff) {
        await toggleReminders(chat, id, account);
      }
    }
    if (update.callback_query) {
      const q = update.callback_query, chat = q.message?.chat.id;
      if (q.data?.startsWith("needshifts:")) {
        try {
          await telegramApi("answerCallbackQuery", { callback_query_id: q.id });
          if (q.message?.chat.id !== undefined) {
            await handleNeedShiftsCallback(q.message.chat.id, q.message.message_id, q.from.id, q.data);
          }
        } catch (needShiftsError) {
          console.error("Need shifts callback failed", needShiftsError);
          try {
            await telegramApi("answerCallbackQuery", {
              callback_query_id: q.id,
              text: "⚠️ Возникли технические неполадки. Не удалось сохранить настройки смен. Обратитесь к администратору @onesandred.",
              show_alert: true,
            });
          } catch (ackError) {
            console.warn("Could not report Need shifts callback error", ackError);
          }
        }
        return NextResponse.json({ ok: true });
      }
      if (chat === undefined) return NextResponse.json({ ok: true });
      // Staff callbacks are acknowledged and dispatched before any Supabase account lookup.
      // This prevents a slow or missing account query from leaving every staff button spinning.
      if (q.data?.startsWith("staff:")) {
        try {
          await telegramApi("answerCallbackQuery", { callback_query_id: q.id });
        } catch (ackError) {
          console.warn("Could not acknowledge staff callback", ackError);
        }
        if (q.from.id !== ADMIN_TELEGRAM_ID) {
          try { await telegramApi("sendMessage", { chat_id: chat, text: "Недостаточно прав." }); } catch {}
          return NextResponse.json({ ok: true });
        }
        const parts = q.data.split(":");
        const messageId = q.message?.message_id;
        try {
          switch (parts[1]) {
            case "session": await showConnecteamSessionPrompt(chat, messageId); break;
            case "home": await showStaffHome(chat, messageId); break;
            case "schedule": await showStaffScheduleHome(chat, messageId); break;
            case "loc": await showStaffDates(chat, Number(parts[2]), messageId); break;
            case "date": await showStaffForDate(chat, Number(parts[2]), parts[3], messageId); break;
            case "all":
              if (parts[2] === "dates") await showStaffAllDates(chat, messageId);
              else if (parts[2] === "date") await showStaffAllForDate(chat, parts[3], messageId);
              else console.warn("Unknown staff all callback", q.data);
              break;
            case "back":
              if (parts[2] === "loc") await showStaffLocations(chat, messageId);
              else if (parts[2] === "dates") await showStaffDates(chat, Number(parts[3]), messageId);
              else console.warn("Unknown staff back callback", q.data);
              break;
            case "shiftloc": {
              const mode = parts[2] as "upcoming" | "month" | "week";
              const locationIndex = parts[3] === "all" ? "all" : Number(parts[3]);
              if (["upcoming", "month", "week"].includes(mode) && (locationIndex === "all" || Number.isInteger(locationIndex))) {
                await showStaffScheduleShifts(chat, mode, locationIndex, messageId);
              } else console.warn("Invalid staff shift location callback", q.data);
              break;
            }
            case "shifts": {
              const mode = parts[2] as "upcoming" | "month" | "week";
              if (["upcoming", "month", "week"].includes(mode)) await showStaffScheduleLocations(chat, mode, messageId);
              else console.warn("Invalid staff shifts callback", q.data);
              break;
            }
            case "leaderboard": await showStaffLeaderboard(chat, messageId); break;
            case "waiting": await showWaitingShifts(chat, messageId); break;
            case "employees": await showStaffEmployees(chat, Number(parts[2] || 0), messageId); break;
            case "person": await showStaffEmployeeWeek(chat, parts[2] || "", Number(parts[3] || 0), messageId); break;
            case "noop": break;
            case "menu": {
              if (messageId) {
                try { await telegramApi("deleteMessage", { chat_id: chat, message_id: messageId }); }
                catch (deleteError) { console.warn("Could not remove staff flow message", deleteError); }
              }
              const { data: adminAccount, error: adminAccountError } = await db.from("telegram_accounts")
                .select("language,reminders_enabled").eq("telegram_user_id", q.from.id).maybeSingle();
              if (adminAccountError) throw adminAccountError;
              await sendMenu(chat, getLanguage(adminAccount?.language), Boolean(adminAccount?.reminders_enabled), true, q.from.id);
              break;
            }
            default: console.warn("Unknown staff callback action", q.data);
          }
        } catch (staffCallbackError) {
          console.error("Staff callback failed", { data: q.data, error: staffCallbackError });
          try {
            await telegramApi("sendMessage", { chat_id: chat, text: "⚠️ Не удалось выполнить действие. Проверь журналы Vercel для /api/telegram/webhook." });
          } catch (notifyError) {
            console.error("Could not notify about staff callback failure", notifyError);
          }
        }
        return NextResponse.json({ ok: true });
      }
      if (q.data?.startsWith("broadcast:")) {
        if (q.from.id !== ADMIN_TELEGRAM_ID) {
          await telegramApi("answerCallbackQuery", { callback_query_id: q.id, text: "Недостаточно прав.", show_alert: true });
          return NextResponse.json({ ok: true });
        }
        const [, action, broadcastId] = q.data.split(":");
        if (!/^[0-9a-f-]{36}$/i.test(broadcastId || "") || action !== "send" && action !== "cancel") {
          await telegramApi("answerCallbackQuery", { callback_query_id: q.id, text: "Некорректная команда.", show_alert: true });
          return NextResponse.json({ ok: true });
        }
        if (action === "cancel") {
          const { data: cancelled, error: cancelError } = await db.from("telegram_broadcasts")
            .update({ status: "cancelled", finished_at: new Date().toISOString() })
            .eq("id", broadcastId).eq("created_by", ADMIN_TELEGRAM_ID).eq("status", "draft").select("id").maybeSingle();
          if (cancelError) throw cancelError;
          await telegramApi("answerCallbackQuery", { callback_query_id: q.id, text: cancelled ? "Рассылка отменена." : "Рассылка уже обработана." });
          return NextResponse.json({ ok: true });
        }
        const { data: broadcast, error: claimError } = await db.from("telegram_broadcasts")
          .update({ status: "sending" }).eq("id", broadcastId).eq("created_by", ADMIN_TELEGRAM_ID)
          .eq("status", "draft").select("id,message").maybeSingle();
        if (claimError) throw claimError;
        if (!broadcast) {
          await telegramApi("answerCallbackQuery", { callback_query_id: q.id, text: "Рассылка уже обработана или отменена.", show_alert: true });
          return NextResponse.json({ ok: true });
        }
        await telegramApi("answerCallbackQuery", { callback_query_id: q.id, text: "Рассылка запущена." });
        const { data: recipients, error: recipientsError } = await db.from("telegram_accounts")
          .select("chat_id").not("linked_user_id", "is", null);
        if (recipientsError) throw recipientsError;
        let sent = 0, failed = 0;
        for (const recipient of recipients || []) {
          try {
            await telegramApi("sendMessage", {
              chat_id: recipient.chat_id,
              text: `📢 Сообщение от администратора @${ADMIN_USERNAME}\n\n${broadcast.message}`,
            });
            sent++;
          } catch (sendError) {
            failed++;
            console.error("Telegram broadcast delivery failed", sendError);
          }
        }
        const status = failed === 0 ? "sent" : sent === 0 ? "failed" : "partial";
        const { error: finishError } = await db.from("telegram_broadcasts").update({
          status, sent_count: sent, failed_count: failed, finished_at: new Date().toISOString(),
        }).eq("id", broadcast.id);
        if (finishError) throw finishError;
        await telegramApi("sendMessage", {
          chat_id: chat,
          text: `Рассылка завершена.\nУспешно: ${sent}\nОшибок: ${failed}`,
        });
        return NextResponse.json({ ok: true });
      }

      const { data: account, error } = await db.from("telegram_accounts").select("language,reminders_enabled,timezone,linked_user_id").eq("telegram_user_id", q.from.id).single();
      if (error) throw error;
      const lang = getLanguage(account.language);
      if (q.data === "shiftcheck:run") {
        await telegramApi("answerCallbackQuery", { callback_query_id: q.id, text: "Сверяю расписания за текущий месяц…" });
        if (!account.linked_user_id) {
          await telegramApi("sendMessage", { chat_id: chat, text: "Сначала привяжи Telegram к аккаунту WorkLog на сайте → Telegram." });
        } else {
          try {
            await reconcileCurrentMonth(chat, account.linked_user_id, lang);
          } catch (reconcileError) {
            console.error("Monthly shift reconciliation failed", reconcileError);
            await telegramApi("sendMessage", {
              chat_id: chat,
              text: "⚠️ Не удалось сверить смены из-за технической ошибки. Проверь подключение Connecteam и обратись к администратору @onesandred.",
            });
          }
        }
      } else if (q.data?.startsWith("schedule:")) {
        await telegramApi("answerCallbackQuery", { callback_query_id: q.id });
        const action = q.data.split(":")[1];
        if (action === "close") {
          if (q.message?.message_id) {
            try { await telegramApi("deleteMessage", { chat_id: chat, message_id: q.message.message_id }); }
            catch (deleteError) { console.warn("Could not close schedule submenu", deleteError); }
          }
        } else if (["upcoming", "month", "week"].includes(action)) {
          if (!account.linked_user_id) {
            await telegramApi("sendMessage", { chat_id: chat, text: lang === "ru" ? "Сначала привяжите Telegram к аккаунту WorkLog на сайте → Telegram." : "Connect your Telegram account to WorkLog first." });
          } else if (action === "upcoming") {
            await showUpcomingShifts(chat, account.linked_user_id, lang, account.timezone || "Europe/Prague");
          } else if (action === "month") {
            await showMonthShifts(chat, account.linked_user_id, lang, account.timezone || "Europe/Prague");
          } else {
            await showSchedule(chat, account.linked_user_id, lang, account.timezone || "Europe/Prague");
          }
        }
      } else if (q.data?.startsWith("staff:")) {
        if (q.from.id !== ADMIN_TELEGRAM_ID) { await telegramApi("answerCallbackQuery", { callback_query_id: q.id, text: "Недостаточно прав.", show_alert: true }); return NextResponse.json({ ok: true }); }
        const parts = q.data.split(":");
        try {
          await telegramApi("answerCallbackQuery", { callback_query_id: q.id });
        } catch (callbackError) {
          // Telegram callbacks expire quickly. A stale acknowledgement must not
          // prevent handling the action or cause webhook retry storms.
          console.warn("Telegram callback acknowledgement failed", callbackError);
        }
        try {
          const messageId = q.message?.message_id;
          if (parts[1] === "home") await showStaffHome(chat, messageId);
          else if (parts[1] === "schedule") await showStaffScheduleHome(chat, messageId);
          else if (parts[1] === "loc") await showStaffDates(chat, Number(parts[2]), messageId);
          else if (parts[1] === "date") await showStaffForDate(chat, Number(parts[2]), parts[3], messageId);
          else if (parts[1] === "all" && parts[2] === "dates") await showStaffAllDates(chat, messageId);
          else if (parts[1] === "all" && parts[2] === "date") await showStaffAllForDate(chat, parts[3], messageId);
          else if (parts[1] === "back" && parts[2] === "loc") await showStaffLocations(chat, messageId);
          else if (parts[1] === "back" && parts[2] === "dates") await showStaffDates(chat, Number(parts[3]), messageId);
          else if (parts[1] === "leaderboard") await showStaffLeaderboard(chat, messageId);
          else if (parts[1] === "waiting") await showWaitingShifts(chat, messageId);
          else if (parts[1] === "employees") await showStaffEmployees(chat, Number(parts[2] || 0), messageId);
          else if (parts[1] === "person") await showStaffEmployeeWeek(chat, parts[2] || "", Number(parts[3] || 0), messageId);
          else if (parts[1] === "noop") { /* Pagination indicator only. */ }
          else if (parts[1] === "menu") {
            if (messageId) {
              try { await telegramApi("deleteMessage", { chat_id: chat, message_id: messageId }); }
              catch (deleteError) { console.warn("Could not remove staff flow message", deleteError); }
            }
            await sendMenu(chat, lang, account.reminders_enabled, true, q.from.id);
          } else {
            console.warn("Unknown staff callback action", q.data);
          }
        } catch (staffCallbackError) {
          console.error("Staff callback failed", { data: q.data, error: staffCallbackError });
          try {
            await telegramApi("sendMessage", {
              chat_id: chat,
              text: "⚠️ Не удалось выполнить действие. Ошибка записана в журнал, попробуйте ещё раз или обратитесь к администратору.",
            });
          } catch (notifyError) {
            console.error("Could not notify about staff callback failure", notifyError);
          }
        }
      } else if (q.data?.startsWith("lang:")) {
        const value = q.data.slice(5) as Lang;
        if (value in copy) {
          const { error: languageError } = await db.from("telegram_accounts").update({ language: value }).eq("telegram_user_id", q.from.id);
          if (languageError) throw languageError;
          await telegramApi("answerCallbackQuery", { callback_query_id: q.id });
          await sendMenu(chat, value, account.reminders_enabled, true, q.from.id);
        }
      } else if (q.data === "language:choose") {
        await telegramApi("answerCallbackQuery", { callback_query_id: q.id });
        await telegramApi("sendMessage", { chat_id: chat, text: copy.en.choose, reply_markup: { inline_keyboard: [[{ text: "🇬🇧 English", callback_data: "lang:en" }, { text: "🇷🇺 Русский", callback_data: "lang:ru" }, { text: "🇨🇿 Čeština", callback_data: "lang:cs" }]] } });
      } else if (q.data?.startsWith("guide:")) {
        await telegramApi("answerCallbackQuery", { callback_query_id: q.id });
        await showGuide(chat, lang);
      } else {
        await telegramApi("answerCallbackQuery", { callback_query_id: q.id });
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Telegram webhook failed", error);
    return NextResponse.json({ error: "Unable to process Telegram update." }, { status: 500 });
  }
}