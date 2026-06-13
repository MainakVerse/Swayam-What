const SERVER_WS  = "ws://localhost:5000/ws";
const SERVER_HTTP = "http://localhost:5000";

let socket = null;
let isExecuting = false;
let reconnectDelay = 2000;

// ── KEEPALIVE — prevent MV3 service worker from terminating ──────────────────
chrome.alarms.create("keepalive", { periodInMinutes: 0.4 }); // every ~24s

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "keepalive") {
    // Touch runtime to reset idle timer, then reconnect if needed
    chrome.runtime.getPlatformInfo(() => {
      if (!socket || socket.readyState === WebSocket.CLOSED) connect();
    });
  }
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("keepalive", { periodInMinutes: 0.4 });
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create("keepalive", { periodInMinutes: 0.4 });
  connect();
});

// ── WEBSOCKET CONNECTION ──────────────────────────────────────────────────────
function connect() {
  if (socket && socket.readyState !== WebSocket.CLOSED) return;
  console.log("[Swayamkriya] Connecting to server...");
  socket = new WebSocket(SERVER_WS);

  socket.onopen = () => {
    console.log("[Swayamkriya] ✅ Connected to server");
    reconnectDelay = 2000; // reset backoff
  };

  socket.onmessage = async (event) => {
    const data = JSON.parse(event.data);
    if (data.type === "command") {
      console.log("[Swayamkriya] Command received:", data.instruction);
      await executeCommand(data);
    }
  };

  socket.onclose = () => {
    console.log(`[Swayamkriya] Disconnected — reconnecting in ${reconnectDelay}ms`);
    socket = null;
    setTimeout(connect, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, 30000); // exponential backoff, max 30s
  };

  socket.onerror = (err) => {
    console.error("[Swayamkriya] WebSocket error:", err);
    socket?.close();
  };
}

// Start connection immediately
connect();

// ── PARSE INSTRUCTION ─────────────────────────────────────────────────────────
function parseInstruction(instruction) {
  // Match contact = everything before keyword, message = everything after (strip leading "says ")
  const keywordMatch = instruction.match(
    /(?:send\s+(?:a\s+)?message\s+to\s+(?:group\s+|contact\s+)?|message\s+|tell\s+)(.+?)\s+(?:saying|that|:)\s+(?:says\s+)?(.+)/i
  );
  if (keywordMatch) {
    return { action: "send_whatsapp", contact: keywordMatch[1].trim(), message: keywordMatch[2].trim() };
  }

  // Colon separator: "send message to <name>: <msg>"
  const colonMatch = instruction.match(/send\s+(?:a\s+)?message\s+to\s+([^:]+?):\s*(.+)/i);
  if (colonMatch) {
    return { action: "send_whatsapp", contact: colonMatch[1].trim(), message: colonMatch[2].trim() };
  }

  // Dash separator: "send message to <name> - <msg>"
  const dashMatch = instruction.match(/send\s+(?:a\s+)?message\s+to\s+(.+?)\s+[-–]\s+(.+)/i);
  if (dashMatch) {
    return { action: "send_whatsapp", contact: dashMatch[1].trim(), message: dashMatch[2].trim() };
  }

  return { action: "unknown", raw: instruction };
}

// ── HELPERS ───────────────────────────────────────────────────────────────────
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function inject(tabId, func, args) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func,
      args: args || []
    });
    return results[0]?.result;
  } catch (e) {
    console.error("[Swayamkriya] inject failed:", e.message);
    return null;
  }
}

function sendResult(commandId, status, result) {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: "result", command_id: commandId, status, result }));
  }
}

// ── TAB GUARDIAN ──────────────────────────────────────────────────────────────
async function ensureWhatsAppTab() {
  const tabs = await chrome.tabs.query({ url: "https://web.whatsapp.com/*" });

  if (tabs.length === 0) {
    console.log("[Swayamkriya] WhatsApp tab missing — reopening");
    const newTab = await chrome.tabs.create({ url: "https://web.whatsapp.com" });
    await sleep(6000);
    return newTab;
  }

  const tab = tabs[0];
  await chrome.tabs.update(tab.id, { active: true });

  const status = await inject(tab.id, () => {
    const qr = document.querySelector('canvas[aria-label="Scan me!"]')
             || document.querySelector('[data-testid="qrcode"]')
             || document.querySelector('div[data-ref]');
    const loggedIn = document.querySelector('input[type="text"]')
                  || document.querySelector('#pane-side');
    if (qr && !loggedIn) return "logged_out";
    if (loggedIn) return "logged_in";
    return "loading";
  });

  if (status === "logged_out") {
    chrome.notifications.create("wa_logout", {
      type: "basic",
      iconUrl: "icon.png",
      title: "Swayamkriya — Action Required",
      message: "WhatsApp Web is logged out. Please scan the QR code."
    });
    return null;
  }

  if (status === "loading") {
    await sleep(3000);
    return ensureWhatsAppTab();
  }

  return tab;
}

// ── SEND WHATSAPP MESSAGE ─────────────────────────────────────────────────────
async function sendWhatsAppMessage(contact, message) {
  const tab = await ensureWhatsAppTab();
  if (!tab) return { success: false, reason: "WhatsApp not available" };

  const tabId = tab.id;
  await sleep(1000);

  // STEP 1: Search
  const searchResult = await inject(tabId, (contactName) => {
    const searchBox = document.querySelector('input[type="text"]');
    if (!searchBox) return { ok: false, reason: "Search box not found" };
    searchBox.click();
    searchBox.focus();
    searchBox.value = "";
    searchBox.dispatchEvent(new Event("input", { bubbles: true }));
    for (const char of contactName) {
      searchBox.value += char;
      searchBox.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return { ok: true };
  }, [contact]);

  if (!searchResult?.ok) return { success: false, reason: searchResult?.reason };
  await sleep(2500);

  // STEP 2: Click result
  const clicked = await inject(tabId, () => {
    const result = document.querySelector('[data-testid="cell-frame-container"]');
    if (!result) return false;
    result.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    result.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    result.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return true;
  });

  if (!clicked) return { success: false, reason: `"${contact}" not found` };

  // STEP 3: Wait for chat to open
  let chatOpen = false;
  for (let i = 0; i < 20; i++) {
    await sleep(300);
    const found = await inject(tabId, () =>
      !!document.querySelector('[data-testid="conversation-compose-box-input"]')
    );
    if (found) { chatOpen = true; break; }
  }
  if (!chatOpen) return { success: false, reason: "Chat did not open" };
  await sleep(300);

  // STEP 4: Type via DataTransfer paste
  await inject(tabId, (msg) => {
    const msgBox = document.querySelector('[data-testid="conversation-compose-box-input"]');
    if (!msgBox) return;
    msgBox.click();
    msgBox.focus();
    const dt = new DataTransfer();
    dt.setData("text/plain", msg);
    msgBox.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true }));
  }, [message]);

  await sleep(500);

  // STEP 5: Send
  const sent = await inject(tabId, () => {
    const sendBtn = document.querySelector('button[aria-label="Send"][data-tab="11"]')
                 || document.querySelector('button[aria-label="Send"]')
                 || document.querySelector('span[data-icon="wds-ic-send-filled"]');
    if (!sendBtn) return false;
    sendBtn.click();
    return true;
  });

  if (!sent) return { success: false, reason: "Send button not found" };
  await sleep(500);
  return { success: true, reason: `Message sent to ${contact}` };
}

// ── EXECUTE COMMAND ───────────────────────────────────────────────────────────
async function executeCommand(cmd) {
  if (isExecuting) {
    sendResult(cmd.id, "failed", "Another command is executing — try again");
    return;
  }
  isExecuting = true;

  const parsed = parseInstruction(cmd.instruction);
  let result;

  if (parsed.action === "send_whatsapp") {
    result = await sendWhatsAppMessage(parsed.contact, parsed.message);
  } else {
    result = { success: false, reason: `Could not parse: ${cmd.instruction}` };
  }

  console.log("[Swayamkriya] Result:", result);
  sendResult(cmd.id, result.success ? "done" : "failed", result.reason);
  isExecuting = false;
}
