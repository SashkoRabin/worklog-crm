import { handleTelegramWebhook } from "@/lib/telegram-bot/webhook-handler";

export const runtime = "nodejs";
export const maxDuration = 60;
export const POST = handleTelegramWebhook;
