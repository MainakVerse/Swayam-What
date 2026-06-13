"""
Swayamkriya Bridge — WebSocket Server
Run: python server.py
"""

import asyncio
import json
import uuid
from datetime import datetime
import aiohttp
from aiohttp import web

command_history = []
connected_extension = None

async def ws_handler(request):
    global connected_extension

    # Explicitly prepare WebSocket
    ws = web.WebSocketResponse()
    await ws.prepare(request)
    connected_extension = ws
    print("[+] Extension connected via WebSocket")

    async for msg in ws:
        if msg.type == aiohttp.WSMsgType.TEXT:
            try:
                data = json.loads(msg.data)
                if data.get("type") == "result":
                    entry = {
                        "command_id": data.get("command_id"),
                        "status": data.get("status"),
                        "result": data.get("result"),
                        "completed_at": datetime.now().isoformat()
                    }
                    command_history.append(entry)
                    print(f"[✓] {data.get('status')}: {data.get('result')}")
            except json.JSONDecodeError:
                pass
        elif msg.type == aiohttp.WSMsgType.ERROR:
            print(f"[!] Error: {ws.exception()}")
        elif msg.type == aiohttp.WSMsgType.CLOSE:
            break

    connected_extension = None
    print("[-] Extension disconnected")
    return ws

async def send_command(request):
    global connected_extension
    try:
        data = await request.json()
    except:
        return web.json_response({"error": "Invalid JSON"}, status=400)

    if not data or "instruction" not in data:
        return web.json_response({"error": "Missing instruction"}, status=400)

    if connected_extension is None or connected_extension.closed:
        return web.json_response({"error": "Extension not connected — is the browser open?"}, status=503)

    cmd = {
        "type": "command",
        "id": str(uuid.uuid4()),
        "instruction": data["instruction"],
        "target": data.get("target", "whatsapp"),
        "created_at": datetime.now().isoformat()
    }

    await connected_extension.send_str(json.dumps(cmd))
    print(f"[→] Pushed: {cmd['instruction']}")
    return web.json_response({"queued": True, "command_id": cmd["id"]})

async def get_history(request):
    return web.json_response(command_history)

async def healthcheck(request):
    return web.json_response({
        "status": "ok",
        "extension_connected": connected_extension is not None and not connected_extension.closed
    })

def create_app():
    app = web.Application()
    app.router.add_get("/ws", ws_handler)
    app.router.add_post("/command", send_command)
    app.router.add_get("/history", get_history)
    app.router.add_get("/health", healthcheck)
    return app

if __name__ == "__main__":
    print("Swayamkriya Bridge running on http://localhost:5000")
    print("WebSocket endpoint: ws://localhost:5000/ws")
    web.run_app(create_app(), host="localhost", port=5000)