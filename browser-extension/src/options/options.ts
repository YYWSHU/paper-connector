document.addEventListener("DOMContentLoaded", async () => {
  const portInput = document.getElementById("port") as HTMLInputElement;
  const statusEl = document.getElementById("connection-status");
  const testBtn = document.getElementById("test-btn");
  const saveBtn = document.getElementById("save-btn");

  // Load saved port
  const { port = 58730 } = await chrome.storage.local.get("port");
  if (portInput) portInput.value = String(port);

  // Test connection
  testBtn?.addEventListener("click", async () => {
    const port = parseInt(portInput?.value || "58730", 10);
    if (!statusEl) return;

    statusEl.textContent = "Testing...";
    statusEl.className = "status testing";

    try {
      const resp = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (resp.ok) {
        statusEl.textContent = "Connected to Obsidian plugin";
        statusEl.className = "status connected";
      } else {
        statusEl.textContent = "Server responded with error";
        statusEl.className = "status error";
      }
    } catch {
      statusEl.textContent = "Cannot connect. Is Obsidian running with Paper Connector enabled?";
      statusEl.className = "status error";
    }
  });

  // Save settings
  saveBtn?.addEventListener("click", async () => {
    const port = parseInt(portInput?.value || "58730", 10);
    if (isNaN(port) || port < 1024 || port > 65535) {
      alert("Port must be between 1024 and 65535");
      return;
    }
    await chrome.storage.local.set({ port });
    if (statusEl) {
      statusEl.textContent = "Settings saved.";
      statusEl.className = "status testing";
    }
  });
});
