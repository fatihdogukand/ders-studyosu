const ALLOWED_HOSTS = new Set([
  "gemini.google.com",
  "notebook.google.com",
  "notebooklm.google.com",
  "chatgpt.com",
  "www.chatgpt.com",
  "chat.openai.com",
  "claude.ai"
]);

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab?.id || !tab.url) return;
  let hostname = "";
  try {
    hostname = new URL(tab.url).hostname;
  } catch (e) {
    return;
  }

  if (!ALLOWED_HOSTS.has(hostname)) {
    chrome.action.setBadgeText({ tabId: tab.id, text: "!" });
    chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: "#b45309" });
    setTimeout(() => chrome.action.setBadgeText({ tabId: tab.id, text: "" }).catch(() => {}), 2200);
    return;
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["export.js"]
    });
  } catch (err) {
    console.warn("Sohbet Okulu eklenti enjeksiyon hatası:", err);
  }
});
