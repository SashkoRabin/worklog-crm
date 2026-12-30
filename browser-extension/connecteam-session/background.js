const CONNECTEAM_HOST = "app.connecteam.com";

chrome.webRequest.onBeforeSendHeaders.addListener(
  async (details) => {
    try {
      const url = new URL(details.url);
      if (url.hostname !== CONNECTEAM_HOST || !url.pathname.startsWith("/api/")) return;
      const headers = details.requestHeaders || [];
      const cookie = headers.find((header) => header.name.toLowerCase() === "cookie")?.value;
      const csrf = headers.find((header) => header.name.toLowerCase() === "x-csrf-token")?.value;
      if (!cookie || !csrf) return;
      await chrome.storage.session.set({
        capturedSession: { cookie, csrf, capturedAt: Date.now(), url: details.url }
      });
    } catch (error) {
      console.warn("WorkLog session capture failed", error);
    }
  },
  { urls: ["https://app.connecteam.com/api/*"] },
  ["requestHeaders", "extraHeaders"]
);
