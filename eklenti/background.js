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

const blobToDataUrl = async (blob) => {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  const mime = (blob.type && blob.type.startsWith("image/")) ? blob.type : "image/jpeg";
  return `data:${mime};base64,${btoa(binary)}`;
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== "FETCH_IMAGE_DATA_URL") return;
  const rawUrl = typeof msg.url === "string" ? msg.url.trim() : "";
  if (!/^https?:\/\//i.test(rawUrl)) {
    sendResponse({ ok: false, error: "Desteklenmeyen URL protokolü" });
    return;
  }

  (async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
      const resp = await fetch(rawUrl, {
        credentials: "include",
        signal: controller.signal
      });
      if (!resp.ok) {
        sendResponse({ ok: false, error: `HTTP ${resp.status}` });
        return;
      }
      const blob = await resp.blob();
      if (!blob || !blob.size) {
        sendResponse({ ok: false, error: "Boş görsel yanıtı" });
        return;
      }
      if (blob.type && !blob.type.startsWith("image/") && blob.type !== "application/octet-stream") {
        sendResponse({ ok: false, error: `Görsel olmayan yanıt: ${blob.type}` });
        return;
      }
      const dataUrl = await blobToDataUrl(blob);
      sendResponse({ ok: true, dataUrl });
    } catch (err) {
      sendResponse({ ok: false, error: String(err && err.message ? err.message : err) });
    } finally {
      clearTimeout(timeoutId);
    }
  })();

  return true;
});
