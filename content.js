// content.js — injected into every page
// Listens for a request from popup.js and returns the visible page text

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "GET_PAGE_CONTENT") {
    sendResponse({ content: extractVisibleText() });
  }
  return true; // keep the message channel open for async response
});

/**
 * Extracts visible text from the page, skipping scripts, styles,
 * and hidden elements. Trims whitespace and collapses blank lines.
 */
function extractVisibleText() {
  const SKIP_TAGS = new Set([
    "SCRIPT", "STYLE", "NOSCRIPT", "IFRAME", "OBJECT",
    "EMBED", "SVG", "CANVAS", "AUDIO", "VIDEO"
  ]);

  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;

        const style = window.getComputedStyle(parent);
        if (style.display === "none" || style.visibility === "hidden") {
          return NodeFilter.FILTER_REJECT;
        }

        return node.textContent.trim()
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_REJECT;
      }
    }
  );

  const parts = [];
  let node;
  while ((node = walker.nextNode())) {
    parts.push(node.textContent.trim());
  }

  return parts
    .join(" ")
    .replace(/\s{3,}/g, "  ") // collapse excessive whitespace
    .substring(0, 8000);       // cap before sending to API
}
