interface PaperMetadata {
  source: string;
  source_id: string;
  title: string;
  authors: string[];
  year: number;
  month?: number;
  date?: string;
  abstract?: string;
  pdf_url?: string;
  url: string;
  doi?: string;
  tags?: string[];
}

interface TabMetadata {
  tabId: number;
  metadata: PaperMetadata | null;
}

// Per-tab metadata cache
const tabMetadataMap = new Map<number, PaperMetadata>();

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type === "PAPER_DETECTED") {
    const tabId = sender.tab?.id;
    if (tabId && msg.metadata) {
      tabMetadataMap.set(tabId, msg.metadata);
      chrome.action.setBadgeText({ text: "1", tabId });
      chrome.action.setBadgeBackgroundColor({ color: "#4CAF50", tabId });
    }
  }
});

// When popup opens and requests data
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "popup") return;

  port.onMessage.addListener(async (msg) => {
    if (msg.type === "GET_PAPER_DATA") {
      const tabId = msg.tabId;
      const metadata = tabMetadataMap.get(tabId) || null;

      // If no metadata cached, try to query the content script
      if (!metadata && tabId) {
        try {
          const response = await chrome.tabs.sendMessage(tabId, { type: "GET_METADATA" });
          if (response?.metadata) {
            tabMetadataMap.set(tabId, response.metadata);
            port.postMessage({ type: "PAPER_DATA", metadata: response.metadata });
            return;
          }
        } catch {
          // Content script might not be active on this tab
        }
      }

      port.postMessage({ type: "PAPER_DATA", metadata });
    }
  });
});

// Clear metadata when tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
  tabMetadataMap.delete(tabId);
});

// Clear badge when tab changes
chrome.tabs.onActivated.addListener((activeInfo) => {
  const metadata = tabMetadataMap.get(activeInfo.tabId);
  if (!metadata) {
    chrome.action.setBadgeText({ text: "", tabId: activeInfo.tabId });
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url) {
    chrome.action.setBadgeText({ text: "", tabId });
    tabMetadataMap.delete(tabId);
  }
});
