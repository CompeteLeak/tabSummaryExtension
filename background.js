// background.js — service worker
// Handles first-run onboarding and the right-click "Summarize this page" entry point.

const API_URL = "https://tabsummaryapi-production.up.railway.app/api/summarize";

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") });
  }
  chrome.contextMenus.create({
    id: "summarize-page",
    title: "Summarize this page",
    contexts: ["page"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== "summarize-page" || !tab?.id) return;
  summarizeTab(tab);
});

async function summarizeTab(tab) {
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: renderOverlay, args: ["loading"] });

    let content;
    try {
      const response = await chrome.tabs.sendMessage(tab.id, { type: "GET_PAGE_CONTENT" });
      content = response?.content;
    } catch {
      // content.js not yet injected (e.g. page loaded before install, or chrome:// pages)
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
      const response = await chrome.tabs.sendMessage(tab.id, { type: "GET_PAGE_CONTENT" });
      content = response?.content;
    }

    if (!content?.trim()) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id }, func: renderOverlay,
        args: ["error", "No readable content found on this page."]
      });
      return;
    }

    const { apiKey } = await chrome.storage.sync.get("apiKey");
    const headers = { "Content-Type": "application/json" };
    if (apiKey) headers["X-Api-Key"] = apiKey;

    const res = await fetch(API_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ url: tab.url, content })
    });

    if (res.status === 429) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id }, func: renderOverlay,
        args: ["error", "Free tier limit reached — click the toolbar icon to add a Pro key."]
      });
      return;
    }
    if (res.status === 401) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id }, func: renderOverlay,
        args: ["error", "Invalid API key. Check your key in the toolbar popup settings."]
      });
      return;
    }
    if (!res.ok) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id }, func: renderOverlay,
        args: ["error", `API error (${res.status}). Please try again.`]
      });
      return;
    }

    const data = await res.json();
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: renderOverlay, args: ["result", null, data] });

  } catch (err) {
    console.error("Summarizer (context menu) error:", err);
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id }, func: renderOverlay,
        args: ["error", "Something went wrong. Check your connection and try again."]
      });
    } catch {
      // tab may have closed/navigated away — nothing left to show the result in
    }
  }
}

// Injected directly into the page. Runs in page context with no access to the
// extension's scope, so it must be fully self-contained.
function renderOverlay(state, message, data) {
  const ID = "__tab-summarizer-overlay__";
  document.getElementById(ID)?.remove();

  const card = document.createElement("div");
  card.id = ID;
  Object.assign(card.style, {
    position: "fixed", top: "20px", right: "20px", zIndex: 2147483647,
    width: "320px", maxHeight: "70vh", overflowY: "auto",
    background: "#0f0f11", color: "#e8e8f0",
    border: "1px solid #2a2a3a", borderRadius: "12px",
    padding: "16px", boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    fontSize: "13px", lineHeight: "1.5"
  });

  const closeBtn = document.createElement("button");
  closeBtn.textContent = "✕";
  Object.assign(closeBtn.style, {
    position: "absolute", top: "10px", right: "10px",
    background: "none", border: "none", color: "#6b6b80",
    cursor: "pointer", fontSize: "14px"
  });
  closeBtn.onclick = () => card.remove();
  card.appendChild(closeBtn);

  if (state === "loading") {
    const p = document.createElement("div");
    p.textContent = "✦ Summarizing…";
    Object.assign(p.style, { color: "#c084fc", fontWeight: "600" });
    card.appendChild(p);
  } else if (state === "error") {
    const p = document.createElement("div");
    p.textContent = message;
    p.style.color = "#f87171";
    p.style.paddingRight = "20px";
    card.appendChild(p);
  } else if (state === "result" && data) {
    const title = document.createElement("div");
    title.textContent = data.title || "Summary";
    Object.assign(title.style, { color: "#c084fc", fontWeight: "700", marginBottom: "8px", paddingRight: "20px" });
    card.appendChild(title);

    const summary = document.createElement("div");
    summary.textContent = data.summary || "";
    summary.style.color = "#b8b8cc";
    summary.style.marginBottom = "10px";
    card.appendChild(summary);

    if (Array.isArray(data.keyPoints) && data.keyPoints.length) {
      const label = document.createElement("div");
      label.textContent = "KEY POINTS";
      Object.assign(label.style, { color: "#6b6b80", fontSize: "11px", fontWeight: "600", marginBottom: "6px", letterSpacing: "0.5px" });
      card.appendChild(label);

      const ul = document.createElement("ul");
      ul.style.listStyle = "none";
      ul.style.padding = "0";
      data.keyPoints.forEach(point => {
        const li = document.createElement("li");
        li.textContent = "▸ " + point;
        li.style.color = "#b8b8cc";
        li.style.marginBottom = "5px";
        ul.appendChild(li);
      });
      card.appendChild(ul);
    }
  }

  document.body.appendChild(card);
}
