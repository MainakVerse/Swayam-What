# Swayamkriya Bridge

Zero n8n. Pure Python + Chrome Extension.

## Architecture

```
You (type a command)
        ↓
send_command.py  ──POST──►  server.py (Flask, localhost:5000)
                                    ↓
                        Chrome Extension polls every 3s
                                    ↓
                        Executes on WhatsApp Web tab
                                    ↓
                        Reports result back to server
```

## Setup

### 1. Install Python dependencies
```bash
pip install flask requests
```

### 2. Start the server
```bash
python server.py
```

### 3. Load Chrome Extension
- Open Chrome → `chrome://extensions`
- Enable **Developer Mode** (top right)
- Click **Load unpacked**
- Select the `extension/` folder
- Pin the extension

### 4. Open WhatsApp Web
- Go to https://web.whatsapp.com
- Scan QR and stay logged in
- Tab can be in background — extension works across tabs

### 5. Send a command
```bash
python send_command.py "Send a message to Maa that I am working on Swayamkriya"
python send_command.py "Send a message to Alice saying I'll be 30 minutes late"
python send_command.py "Message Rahul that the invoice has been sent"
```

## How it works

1. `send_command.py` POSTs instruction to Flask server
2. Flask queues it in memory
3. Chrome Extension polls `/poll` every 3 seconds
4. On finding a command, extension parses the natural language
5. Opens/switches to WhatsApp Web tab
6. Searches contact → clicks chat → types message → sends
7. Reports success/failure back to `/result`

## Supported command patterns

- "Send a message to {name} saying {message}"
- "Send a message to {name} that {message}"
- "Message {name} saying {message}"

## Files

```
swayamkriya_bridge/
├── server.py           # Flask webhook server
├── send_command.py     # CLI to queue commands
├── requirements.txt
└── extension/
    ├── manifest.json   # Chrome Extension config
    ├── background.js   # Polling + execution logic
    └── popup.html      # Extension popup UI
```

## Notes

- Server stores commands in memory — restart clears queue
- For persistence, swap the list for SQLite
- WhatsApp Web UI selectors may change — update data-testid values in background.js if broken
- Works on any webpage, not just WhatsApp — extend background.js for other targets
