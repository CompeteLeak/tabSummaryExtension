// popup.js — controls the extension popup UI

const API_URL = "https://tabsummaryapi-production.up.railway.app/api/summarize";

const summarizeBtn   = document.getElementById("summarize-btn");
const statusEl       = document.getElementById("status");
const resultEl       = document.getElementById("result");
const resultTitle    = document.getElementById("result-title");
const resultSummary  = document.getElementById("result-summary");
const keyPointsList  = document.getElementById("key-points");
const settingsBtn    = document.getElementById("settings-btn");
const settingsPanel  = document.getElementById("settings-panel");
const apiKeyInput    = document.getElementById("api-key-input");
const saveKeyBtn     = document.getElementById("save-key-btn");

// ── Settings panel toggle ─────────────────────────────────────────────────────

settingsBtn.addEventListener("click", () => {
  const open = settingsPanel.style.display === "block";
  settingsPanel.style.display = open ? "none" : "block";
  if (!open) {
    chrome.storage.sync.get("apiKey", ({ apiKey }) => {
      if (apiKey) apiKeyInput.value = apiKey;
    });
  }
});

saveKeyBtn.addEventListener("click", () => {
  const key = apiKeyInput.value.trim();
  chrome.storage.sync.set({ apiKey: key }, () => {
    saveKeyBtn.textContent = "Saved ✓";
    setTimeout(() => {
      saveKeyBtn.textContent = "Save Key";
      settingsPanel.style.display = "none";
    }, 1200);
  });
});

// ── Summarize ─────────────────────────────────────────────────────────────────

summarizeBtn.addEventListener("click", async () => {
  setLoading(true);
  clearResult();

  try {
    // 1. Get the active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab?.id) {
      showError("Could not access the current tab.");
      return;
    }

    // 2. Ask content.js for the page text
    let content;
    try {
      const response = await chrome.tabs.sendMessage(tab.id, { type: "GET_PAGE_CONTENT" });
      content = response?.content;
    } catch {
      // content.js not yet injected (e.g. chrome:// pages) — try scripting API
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content.js"]
      });
      if (!results) {
        showError("Cannot summarize this page (restricted URL).");
        return;
      }
      const response = await chrome.tabs.sendMessage(tab.id, { type: "GET_PAGE_CONTENT" });
      content = response?.content;
    }

    if (!content?.trim()) {
      showError("No readable content found on this page.");
      return;
    }

    // 3. Load optional API key
    const { apiKey } = await chrome.storage.sync.get("apiKey");

    // 4. Call the summarize API
    setStatus("Summarizing…");
    const headers = { "Content-Type": "application/json" };
    if (apiKey) headers["X-Api-Key"] = apiKey;

    const res = await fetch(API_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ url: tab.url, content })
    });

    if (res.status === 429) {
      showError("Free tier limit reached. Add your API key in ⚙ settings for unlimited use.");
      return;
    }
    if (res.status === 401) {
      showError("Invalid API key. Check your key in ⚙ settings.");
      return;
    }
    if (!res.ok) {
      showError(`API error (${res.status}). Please try again.`);
      return;
    }

    const data = await res.json();
    showResult(data);

  } catch (err) {
    showError("Something went wrong. Check your connection and try again.");
    console.error("Summarizer error:", err);
  } finally {
    setLoading(false);
  }
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function setLoading(loading) {
  summarizeBtn.disabled = loading;
  summarizeBtn.textContent = loading ? "Summarizing…" : "Summarize This Page";
  if (!loading) setStatus("");
}

function setStatus(msg) {
  statusEl.textContent = msg;
  statusEl.className = "";
}

function showError(msg) {
  statusEl.textContent = msg;
  statusEl.className = "error";
  setLoading(false);
}

function clearResult() {
  resultEl.style.display = "none";
  resultTitle.textContent = "";
  resultSummary.textContent = "";
  keyPointsList.innerHTML = "";
}

function showResult({ title, summary, keyPoints }) {
  setStatus("");
  resultTitle.textContent = title || "Summary";
  resultSummary.textContent = summary || "";

  keyPointsList.innerHTML = "";
  (keyPoints || []).forEach(point => {
    const li = document.createElement("li");
    li.textContent = point;
    keyPointsList.appendChild(li);
  });

  resultEl.style.display = "block";
}
