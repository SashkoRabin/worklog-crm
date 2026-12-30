const status = document.getElementById("status");
const pairButton = document.getElementById("pair");
const codeInput = document.getElementById("code");
let captured = null;

async function refresh() {
  const result = await chrome.storage.session.get("capturedSession");
  captured = result.capturedSession || null;
  pairButton.disabled = !captured || !codeInput.value.trim();
  status.textContent = captured
    ? "Session captured from Connecteam. Ready to pair."
    : "No session captured yet. Open Connecteam, sign in if needed, then reload the page and wait for it to finish loading.";
}
document.getElementById("open").addEventListener("click", async () => {
  await chrome.tabs.create({ url: "https://app.connecteam.com/" });
  status.textContent = "Connecteam opened. After it loads, return here.";
});
codeInput.addEventListener("input", () => { pairButton.disabled = !captured || !codeInput.value.trim(); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && changes.capturedSession) void refresh();
});
pairButton.addEventListener("click", async () => {
  if (!captured || !codeInput.value.trim()) return;
  pairButton.disabled = true;
  status.textContent = "Verifying and securely saving the session…";
  try {
    const response = await fetch("https://worklog-crm.vercel.app/api/connecteam/extension-pairing", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: codeInput.value.trim(), cookie: captured.cookie, csrf: captured.csrf })
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Pairing failed.");
    await chrome.storage.session.remove("capturedSession");
    captured = null;
    codeInput.value = "";
    status.textContent = "Connected. WorkLog verified and saved your Connecteam session.";
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "Pairing failed.";
    await refresh();
  } finally {
    pairButton.disabled = !captured || !codeInput.value.trim();
  }
});
void refresh();
