"""WebSocket connection manager for real-time pipeline events."""

import logging

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class WebSocketManager:
    """Manages WebSocket connections and broadcasts pipeline events."""

    def __init__(self):
        self.active_connections: set[WebSocket] = set()

    async def connect(self, websocket: WebSocket):
        """Accept a new WebSocket connection."""
        await websocket.accept()
        self.active_connections.add(websocket)
        logger.info("WebSocket connected (%d total)", len(self.active_connections))

    async def disconnect(self, websocket: WebSocket):
        """Remove a disconnected WebSocket."""
        self.active_connections.discard(websocket)
        logger.info("WebSocket disconnected (%d remaining)", len(self.active_connections))

    async def broadcast(self, event: dict):
        """Send an event to all connected clients, removing dead connections."""
        if not self.active_connections:
            return
        dead: set[WebSocket] = set()
        for ws in self.active_connections:
            try:
                await ws.send_json(event)
            except Exception:
                dead.add(ws)
        if dead:
            self.active_connections -= dead
            logger.debug("Removed %d dead WebSocket connections", len(dead))

    async def send_personal(self, websocket: WebSocket, event: dict):
        """Send an event to a specific client."""
        try:
            await websocket.send_json(event)
        except Exception:
            self.active_connections.discard(websocket)


# Shared singleton
ws_manager = WebSocketManager()
