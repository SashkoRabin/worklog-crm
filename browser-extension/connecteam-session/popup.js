const status = document.getElementById("status");
const statusText = status.querySelector("span");
const pairButton = document.getElementById("pair");
const codeInput = document.getElementById("code");
let captured = null;

function setStatus(message, kind = "") {
  status.className = kind;
  statusText.textContent = message;
}
function updateButton() {
  const validCode = /^[0-9A-F]{10}$/.test(codeInput.value.trim().toUpperCase());
  pairButton.disabled = !captured || !validCode;
}
async function refresh() {
  const result = await chrome.storage.session.get("capturedSession");
  captured = result.capturedSession || null;
  updateButton();
  if (captured) {
    const age = Math.max(0, Math.floor((Date.now() - captured.capturedAt) / 1000));
    setStatus(`Connecteam session captured ${age}s ago. Ready to connect.`, "ready");
  } else {
    setStatus("No session captured yet. Open Connecteam, sign in, then refresh the Connecteam page and wait for it to finish loading.");
  }
}
document.getElementById("open").addEventListener("click", async () => {
  await chrome.tabs.create({ url: "https://app.connecteam.com/" });
  setStatus("Connecteam opened. Sign in, wait for the page to load, then return here.");
});
codeInput.addEventListener("input", () => {
  codeInput.value = codeInput.value.toUpperCase().replace(/[^0-9A-F]/g, "").slice(0, 10);
  updateButton();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && changes.capturedSession) void refresh();
});
pairButton.addEventListener("click", async () => {
  const code = codeInput.value.trim().toUpperCase();
  if (!captured || !/^[0-9A-F]{10}$/.test(code)) return;
  pairButton.disabled = true;
  setStatus("Checking the session with Connecteam and securely saving it in WorkLog…");
  try {
    const response = await fetch("https://worklog-crm.vercel.app/api/connecteam/extension-pairing", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, cookie: captured.cookie, csrf: captured.csrf })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `WorkLog returned HTTP ${response.status}. Generate a new code and try again.`);
    await chrome.storage.session.remove("capturedSession");
    captured = null;
    codeInput.value = "";
    updateButton();
    setStatus("Connected. WorkLog verified and saved your Connecteam session. You can close this window.", "ready");
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Connection failed. Generate a new code and try again.", "error");
    await refresh();
  } finally {
    updateButton();
  }
});
void refresh();
