const POPUP_STATES = [
  "loading",
  "detected",
  "no-paper",
  "saved",
  "existing",
  "connection-error",
  "server-error",
] as const;

type PopupState = (typeof POPUP_STATES)[number];

let currentState: PopupState = "loading";
let currentMetadata: any = null;
let connector: any = null;

document.addEventListener("DOMContentLoaded", async () => {
  await initPopup();
});

async function initPopup(): Promise<void> {
  showState("loading");

  // Load settings
  const { port = 58730 } = await chrome.storage.local.get("port");
  const { ObsidianConnector } = await import("../connector.js");
  connector = new ObsidianConnector(port);

  // Get current tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    showState("no-paper");
    return;
  }

  // Connect to background to get metadata
  const bgPort = chrome.runtime.connect({ name: "popup" });
  bgPort.postMessage({ type: "GET_PAPER_DATA", tabId: tab.id });

  bgPort.onMessage.addListener(async (msg) => {
    if (msg.type === "PAPER_DATA") {
      currentMetadata = msg.metadata;

      if (!currentMetadata || !currentMetadata.title) {
        showState("no-paper");
        return;
      }

      // Show metadata preview
      displayMetadata(currentMetadata);

      // Check connection to Obsidian
      const connected = await connector.checkHealth();
      if (!connected) {
        showState("connection-error");
      } else {
        showState("detected");
      }
    }
  });

}

function showState(state: PopupState): void {
  currentState = state;
  const container = document.getElementById("popup-container");
  if (!container) return;

  POPUP_STATES.forEach((s) => container.classList.remove(`state-${s}`));
  container.classList.add(`state-${state}`);
}

function displayMetadata(meta: any): void {
  const titleEl = document.getElementById("paper-title");
  const authorEl = document.getElementById("paper-authors");
  const sourceEl = document.getElementById("paper-source");
  const abstractEl = document.getElementById("paper-abstract");

  if (titleEl) titleEl.textContent = meta.title || "Unknown Title";
  if (authorEl) authorEl.textContent = (meta.authors || []).slice(0, 3).join(", ") + (meta.authors?.length > 3 ? " et al." : "");
  if (sourceEl) sourceEl.textContent = `${meta.source} · ${meta.year || "?"}`;
  if (abstractEl) abstractEl.textContent = (meta.abstract || "No abstract available").substring(0, 300) + (meta.abstract?.length > 300 ? "..." : "");
}

// ---- Event handlers ----

const saveBtn = document.getElementById("save-btn");
saveBtn?.addEventListener("click", async () => {
  if (!currentMetadata || !connector) return;

  showState("loading");
  const saveSpinner = document.getElementById("save-spinner");
  const saveText = document.getElementById("save-text");
  if (saveSpinner) saveSpinner.style.display = "inline";
  if (saveText) saveText.textContent = "Saving...";

  try {
    const result = await connector.savePaper(currentMetadata);
    if (result.existing) {
      showState("existing");
      const vaultPath = document.getElementById("vault-path-ex");
      if (vaultPath) vaultPath.textContent = result.path;
    } else {
      showState("saved");
      const vaultPath = document.getElementById("vault-path");
      if (vaultPath) vaultPath.textContent = result.path;
      if (result.pdf_path) {
        const pdfLink = document.getElementById("pdf-link");
        if (pdfLink) pdfLink.style.display = "block";
      }
    }
  } catch (err: any) {
    showState("server-error");
    const errorMsg = document.getElementById("error-message");
    if (errorMsg) errorMsg.textContent = err.message || "Unknown error";
  }
});

const retryBtn = document.getElementById("retry-btn");
retryBtn?.addEventListener("click", () => {
  initPopup();
});

const settingsBtn = document.getElementById("settings-btn");
settingsBtn?.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

const doneBtn = document.getElementById("done-btn");
doneBtn?.addEventListener("click", () => window.close());

const doneBtnEx = document.getElementById("done-btn-ex");
doneBtnEx?.addEventListener("click", () => window.close());

const retryBtnErr = document.getElementById("retry-btn-err");
retryBtnErr?.addEventListener("click", () => {
  initPopup();
});
