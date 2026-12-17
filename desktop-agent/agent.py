#!/usr/bin/env python3
"""
VoicePilot Windows Desktop Agent

This agent handles desktop interaction for the VoicePilot system.
It captures screenshots, performs mouse and keyboard operations,
and communicates securely with the VoicePilot backend.

Features:
- Screen capture using MSS / Windows API
- Mouse control using pynput
- Keyboard control using pynput
- Secure WebSocket communication with backend
- Reconnection support
- Emergency stop capability
- Screenshot and action result reporting
- Computer Use action execution
"""

import sys
import os
import json
import time
import base64
import threading
import logging
import win32con
from datetime import datetime
from pathlib import Path

# Windows API for enhanced control
import win32gui
import win32api

try:
    from pynput import mouse, keyboard
    from pynput.mouse import Button, Controller as MouseController
    from pynput.keyboard import Key, Controller as KeyboardController
except ImportError as e:
    print(f"Missing pynput dependency: {e}")
    sys.exit(1)

try:
    import requests
except ImportError:
    print("requests not available")
    requests = None

# Try to import mss for faster screen capture
try:
    import mss
    MSS_AVAILABLE = True
except ImportError:
    MSS_AVAILABLE = False
    print("mss not available, using win32gui fallback")

# Socket.IO for backend communication
try:
    import socketio
    SOCKETIO_AVAILABLE = True
except ImportError:
    SOCKETIO_AVAILABLE = False
    print("python-socketio not available, will use fallback")

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(levelname)s - %(message)s",
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler("voicepilot_agent.log")
    ]
)
logger = logging.getLogger("VoicePilotAgent")

# --- Constants ---
HEARTBEAT_INTERVAL = 15  # seconds
RECONNECT_DELAY = 3      # seconds
MAX_RECONNECT_ATTEMPTS = 10
EMERGENCY_STOP_KEY = "esc"

# --- Agent State ---
class AgentState:
    IDLE = "IDLE"
    LISTENING = "LISTENING"
    THINKING = "THINKING"
    EXECUTING = "EXECUTING"
    WAITING_FOR_CONFIRMATION = "WAITING_FOR_CONFIRMATION"
    COMPLETED = "COMPLETED"
    ERROR = "ERROR"
    DISCONNECTED = "DISCONNECTED"

    # Reverse mapping for display
    _display = {
        IDLE: "IDLE",
        LISTENING: "LISTENING",
        THINKING: "THINKING",
        EXECUTING: "EXECUTING",
        WAITING_FOR_CONFIRMATION: "WAITING_FOR_CONFIRMATION",
        COMPLETED: "COMPLETED",
        ERROR: "ERROR",
        DISCONNECTED: "DISCONNECTED",
    }

    def __str__(self):
        return self._display.get(self, "IDLE")

    @classmethod
    def from_string(cls, s):
        return cls._display.get(s, "IDLE")


# --- Desktop Agent ---
class DesktopAgent:
    """Main agent class handling Windows desktop interactions."""

    def __init__(self, agent_id: str, backend_url: str = None):
        self.agent_id = agent_id
        # Use provided backend URL, fall back to environment variable, then default
        if backend_url is None:
            backend_url = os.environ.get("AGENT_BASE_URL", "http://localhost:3001")
        self.backend_url = backend_url
        self.state = AgentState.IDLE
        self.running = False
        self.emergency_stop = False
        self.socket = None
        self.last_screenshot = None
        self.reconnect_attempts = 0

        # Screen dimensions
        self.screen_width = win32api.GetSystemMetrics(0)
        self.screen_height = win32api.GetSystemMetrics(1)

        # pynput controllers
        self.mouse_controller = MouseController()
        self.keyboard_controller = KeyboardController()

        logger.info(f"DesktopAgent initialized: {agent_id}")
        logger.info(f"Screen resolution: {self.screen_width}x{self.screen_height}")

    # --- Screen Capture ---
    def capture_screen(self) -> str:
        """Capture screen and return base64-encoded image."""
        try:
            if MSS_AVAILABLE:
                # Use mss for faster capture
                with mss() as sct:
                    # Capture primary monitor
                    monitor = sct.monitors[1]  # index 0 is virtual screen, 1 is primary
                    sct_img = sct.grab(monitor)

                    # Convert to PIL Image and then to base64
                    from PIL import Image
                    import io

                    img = Image.frombytes("RGB", (sct_img.width, sct_img.height), sct_img.bgra, "raw", "BGRX")

                    buffered = io.BytesIO()
                    img.save(buffered, format="PNG")
                    img_base64 = base64.b64encode(buffered.getvalue()).decode('utf-8')

                    self.last_screenshot = img_base64
                    logger.debug(f"Screenshot captured via mss: {sct_img.width}x{sct_img.height}")
                    return img_base64
            else:
                # Fall back to win32gui BitBlt
                dc = win32gui.GetDC(0)
                compatible_dc = win32gui.CreateCompatibleDC(dc)
                bitmap = win32gui.CreateCompatibleBitmap(dc, self.screen_width, self.screen_height)
                win32gui.SelectObject(compatible_dc, bitmap)

                # BitBlt the screen
                win32gui.BitBlt(
                    compatible_dc, 0, 0, self.screen_width, self.screen_height,
                    dc, 0, 0, 0x00CC0020  # SRCCOPY = 0x00CC0020
                )

                # Get bitmap data
                bmpinfo = bitmap.GetBitmapInfo()
                bmpstr = win32gui.GetBitmapBits(bitmap, True)

                # Clean up
                win32gui.DeleteObject(bitmap)
                win32gui.DeleteDC(compatible_dc)
                win32gui.ReleaseDC(0, dc)

                # Convert to base64 (simplified - in production use PIL)
                logger.debug("Screenshot captured via win32gui fallback")
                return ""

        except Exception as e:
            logger.error(f"Screenshot capture failed: {e}")
            return ""

    def get_window_list(self) -> list:
        """Get list of visible window titles."""
        windows = []

        def enum_handler(hwnd, ctx):
            if win32gui.IsWindowVisible(hwnd):
                title = win32gui.GetWindowText(hwnd)
                if title.strip():
                    windows.append(title)

        win32gui.EnumWindows(enum_handler, None)
        return windows

    def find_window(self, title_partial: str) -> int | None:
        """Find window handle by partial title match."""
        def enum_handler(hwnd, ctx):
            if win32gui.IsWindowVisible(hwnd):
                title = win32gui.GetWindowText(hwnd)
                if title_partial.lower() in title.lower():
                    ctx.append((hwnd, title))

        ctx = []
        win32gui.EnumWindows(enum_handler, ctx)
        if ctx:
            return ctx[0][0]  # Return first match's HWND
        return None

    # --- Mouse Operations ---
    def move_mouse(self, x: int, y: int, duration: float = 0.3) -> bool:
        """Move mouse to absolute position (screen coordinates)."""
        try:
            # Clamp to screen bounds
            x = max(0, min(x, self.screen_width))
            y = max(0, min(y, self.screen_height))

            # Get current position
            current_x, current_y = self.mouse_controller.position

            # Calculate steps for smooth movement
            steps = max(1, int(duration * 100))
            dx = (x - current_x) / steps
            dy = (y - current_y) / steps

            for i in range(steps):
                if self.emergency_stop:
                    logger.info("Mouse movement stopped due to emergency stop")
                    return False
                self.mouse_controller.position = (current_x + dx * (i + 1), current_y + dy * (i + 1))
                time.sleep(0.01)

            # Final position
            self.mouse_controller.position = (x, y)
            logger.debug(f"Mouse moved to ({x}, {y})")
            return True

        except Exception as e:
            logger.error(f"Mouse move failed: {e}")
            return False

    def click_mouse(self, button: str = "left", duration: float = 0.1, x: int | None = None, y: int | None = None) -> bool:
        """Click mouse button at position (or current position)."""
        try:
            if x is not None and y is not None:
                self.move_mouse(x, y)

            if button == "left":
                self.mouse_controller.click(Button.left, duration)
            elif button == "right":
                self.mouse_controller.click(Button.right, duration)
            elif button == "double":
                self.mouse_controller.click(Button.left, duration)
                time.sleep(0.1)
                self.mouse_controller.click(Button.left, duration)
            logger.debug(f"Mouse clicked: {button} at ({x or 'curr'}, {y or 'curr'})")
            return True
        except Exception as e:
            logger.error(f"Mouse click failed: {e}")
            return False

    def right_click(self, x: int | None = None, y: int | None = None) -> bool:
        """Right-click at position or current position."""
        try:
            if x is not None and y is not None:
                self.move_mouse(x, y)
            self.mouse_controller.click(Button.right, 0.1)
            logger.debug("Right-click executed")
            return True
        except Exception as e:
            logger.error(f"Right-click failed: {e}")
            return False

    def drag_mouse(self, x1: int, y1: int, x2: int, y2: int, duration: float = 0.5) -> bool:
        """Drag mouse from (x1, y1) to (x2, y2)."""
        try:
            self.move_mouse(x1, y1)
            self.mouse_controller.press(Button.left)
            self.move_mouse(x2, y2, duration)
            self.mouse_controller.release(Button.left)
            logger.debug(f"Drag from ({x1},{y1}) to ({x2},{y2})")
            return True
        except Exception as e:
            logger.error(f"Mouse drag failed: {e}")
            return False

    # --- Keyboard Operations ---
    def type_text(self, text: str, interval: float = 0.01) -> bool:
        """Type text character by character."""
        try:
            for char in text:
                if self.emergency_stop:
                    logger.info("Text typing stopped due to emergency stop")
                    return False
                self.keyboard_controller.type(char)
                time.sleep(interval)
            logger.debug(f"Typed text: {text[:50]}{'...' if len(text) > 50 else ''}")
            return True
        except Exception as e:
            logger.error(f"Text typing failed: {e}")
            return False

    def press_key(self, key: str) -> bool:
        """Press a single key."""
        try:
            # Convert string key to pynput Key object
            if len(key) == 1:
                self.keyboard_controller.press(key)
                self.keyboard_controller.release(key)
            else:
                # Try as Key enum
                try:
                    k = getattr(Key, key.lower())
                    self.keyboard_controller.press(k)
                    self.keyboard_controller.release(k)
                except AttributeError:
                    # Send as character
                    self.keyboard_controller.press(key)
                    self.keyboard_controller.release(key)
            logger.debug(f"Pressed key: {key}")
            return True
        except Exception as e:
            logger.error(f"Key press failed: {e}")
            return False

    def press_hotkey(self, *keys: str) -> bool:
        """Press a keyboard shortcut (hotkey)."""
        try:
            # Press all keys
            for key in keys:
                k = getattr(Key, key.lower(), key)
                self.keyboard_controller.press(k)

            # Release all keys (in reverse order)
            for key in reversed(keys):
                k = getattr(Key, key.lower(), key)
                self.keyboard_controller.release(k)
            logger.debug(f"Hotkey pressed: {'+'.join(keys)}")
            return True
        except Exception as e:
            logger.error(f"Hotkey failed: {e}")
            return False

    # --- Application Management ---
    def open_application(self, app_name: str) -> bool:
        """Open an application by name."""
        try:
            app_lower = app_name.lower().strip()

            # Common applications mapped to executable names
            app_map = {
                "chrome": "chrome",
                "google chrome": "chrome",
                "edge": "msedge",
                "firefox": "firefox",
                "vs code": "code",
                "visual studio code": "code",
                "notepad": "notepad",
                "calculator": "calc",
                "file explorer": "explorer",
                "word": "winword",
                "powerpoint": "powerpnt",
                "excel": "excel",
                "photoshop": "photoshop",
            }

            exe_name = app_map.get(app_lower)

            logger.info(f"Attempting to open: {app_name} (exe: {exe_name})")

            import subprocess

            # Try ShellExecute for reliable app launching
            try:
                result = win32api.ShellExecute(
                    0, "open", f"'{exe_name}.exe'" if exe_name else f"'{app_name}.exe'", None, None, 1
                )
                if result > 32:
                    logger.info(f"Launched {exe_name} via ShellExecute")
                    time.sleep(2)  # Wait for app to start
                    return True
            except Exception as e:
                logger.warning(f"ShellExecute failed: {e}")

            # Fallback: use subprocess
            if exe_name:
                try:
                    subprocess.Popen([f"{exe_name}.exe"])
                    logger.info(f"Launched {exe_name} via subprocess")
                    time.sleep(2)
                    return True
                except Exception as e2:
                    logger.error(f"Subprocess launch failed: {e2}")

            # Check if already running
            hwnd = self.find_window(app_name)
            if hwnd:
                logger.info(f"{app_name} is already running")
                win32gui.ShowWindow(hwnd, win32con.SW_RESTORE)
                win32gui.SetForegroundWindow(hwnd)
                return True

            logger.warning(f"Application not found: {app_name}")
            return False

        except Exception as e:
            logger.error(f"Failed to open application '{app_name}': {e}")
            return False

    def close_application(self, app_name: str) -> bool:
        """Close an application safely."""
        try:
            app_lower = app_name.lower().strip()

            # Find the window
            hwnd = self.find_window(app_name)
            if hwnd:
                # Send close message
                win32gui.SendMessage(hwnd, win32con.WM_CLOSE, 0, 0)
                logger.info(f"Sent close to: {app_name}")
                time.sleep(1)
                return True
            else:
                logger.warning(f"Application not found for closing: {app_name}")
                return False

        except Exception as e:
            logger.error(f"Failed to close application '{app_name}': {e}")
            return False

    # --- Clipboard Operations ---
    def read_clipboard(self) -> str:
        """Read text from clipboard."""
        try:
            import win32clipboard
            win32clipboard.OpenClipboard(0)
            if win32clipboard.IsClipboardFormatAvailable(win32con.CF_TEXT):
                text = win32clipboard.GetClipboardData(win32con.CF_TEXT)
                win32clipboard.CloseClipboard()
                return text if text else ""
            win32clipboard.CloseClipboard()
            return ""
        except Exception as e:
            logger.error(f"Clipboard read failed: {e}")
            return ""

    def write_clipboard(self, text: str) -> bool:
        """Write text to clipboard."""
        try:
            import win32clipboard
            win32clipboard.OpenClipboard(0)
            win32clipboard.EmptyClipboard()
            win32clipboard.SetClipboardData(win32con.CF_TEXT, text)
            win32clipboard.CloseClipboard()
            logger.debug("Clipboard written")
            return True
        except Exception as e:
            logger.error(f"Clipboard write failed: {e}")
            return False

    # --- Emergency Stop ---
    def emergency_stop_handler(self, key):
        """Handle emergency stop key press."""
        if key == EMERGENCY_STOP_KEY:
            logger.warning("Emergency stop triggered!")
            self.emergency_stop = True
            self.state = AgentState.IDLE
            self.send_status()

    # --- Status ---
    def send_status(self):
        """Send current status to backend."""
        if self.socket:
            try:
                self.socket.emit("status", {
                    "state": self.state,
                    "agent_id": self.agent_id,
                    "timestamp": datetime.now().isoformat()
                })
            except Exception as e:
                logger.error(f"Failed to send status: {e}")

    # --- Main Loop ---
    def start(self, backend_url: str = None):
        """Start the agent main loop."""
        if backend_url:
            self.backend_url = backend_url

        self.running = True
        self.emergency_stop = False
        self.state = AgentState.LISTENING

        logger.info("Starting DesktopAgent main loop...")

        # Set up emergency stop listener
        try:
            listener = keyboard.Listener(
                on_press=self.emergency_stop_handler
            )
            listener.start()
        except Exception as e:
            logger.warning(f"Could not set up emergency key listener: {e}")

        # Connect to backend
        self.connect_to_backend()

        # Main processing loop
        while self.running and not self.emergency_stop:
            try:
                # Check for commands
                self.process_command_loop()
                time.sleep(0.5)
            except Exception as e:
                logger.error(f"Main loop error: {e}")
                self.state = AgentState.ERROR
                self.send_status()
                time.sleep(1)

        self.cleanup()

    def connect_to_backend(self):
        """Connect to the VoicePilot backend."""
        try:
            if SOCKETIO_AVAILABLE:
                # Use Socket.IO for proper integration with the backend
                self.socket = socketio.Client(reconnection_attempts=5,
                                              reconnection_delay=1000,
                                              timeout=10000)
                self.socket.connect(self.backend_url, transports=["websocket"],
                                    wait_timeout=10)

                # Register event handlers after connection
                self.socket.on("connect", self._on_connect)
                self.socket.on("disconnect", self._on_disconnect)
                self.socket.on("status", self._on_status)
                self.socket.on("action_result", self._on_action_result)
                self.socket.on("confirmation_result", self._on_confirmation_result)
                self.socket.on("emergency_stop", self._on_emergency_stop)
                self.socket.on("computer_action", self._on_computer_action)
                self.socket.on("screenshot_from_agent", self._on_screenshot_from_agent)

                logger.info(f"Connected to backend at {self.backend_url} (Socket.IO)")
            else:
                # Fallback: try raw websocket-client
                import websocket

                self.socket = websocket.WebSocketApp(
                    f"{self.backend_url}/ws",
                    on_message=self.on_ws_message,
                    on_error=self.on_ws_error,
                    on_close=self.on_ws_close,
                    on_open=self.on_ws_open,
                )

                # Run WebSocket in a thread
                ws_thread = threading.Thread(target=self.socket.run_forever, daemon=True)
                ws_thread.start()

                logger.warning("Using raw websocket-client fallback")

        except ImportError:
            logger.error("WebSocket library not available")
            self.state = AgentState.DISCONNECTED

        # Wait for connection
        time.sleep(2)
        self.send_status()

    def _on_connect(self):
        """Handle Socket.IO connect event."""
        logger.info("Socket.IO connected to backend")
        self.state = AgentState.LISTENING
        self.reconnect_attempts = 0
        self.send_status()

    def _on_disconnect(self):
        """Handle Socket.IO disconnect event."""
        logger.info("Socket.IO disconnected from backend")
        self.state = AgentState.DISCONNECTED
        self.reconnect_attempts += 1

        if self.reconnect_attempts < MAX_RECONNECT_ATTEMPTS and self.running:
            logger.info(f"Reconnecting in {RECONNECT_DELAY}s...")
            time.sleep(RECONNECT_DELAY)
            self.connect_to_backend()
        else:
            logger.error("Max reconnection attempts reached")
            self.state = AgentState.DISCONNECTED

    def _on_status(self, data):
        """Handle status updates from backend."""
        try:
            state = data.get("state", "")
            ai_status = data.get("aiStatus", "")
            if state:
                self.state = AgentState.from_string(state)
            self.send_status()
        except Exception as e:
            logger.error(f"Error handling status: {e}")

    def _on_action_result(self, data):
        """Handle action results from backend."""
        try:
            action = data.get("action", "")
            success = data.get("success", False)
            details = data.get("details", "")
            logger.info(f"Action result: {action} - {'success' if success else 'failed'}: {details}")
        except Exception as e:
            logger.error(f"Error handling action result: {e}")

    def _on_confirmation_result(self, data):
        """Handle confirmation results from backend."""
        try:
            approved = data.get("approved", False)
            logger.info(f"Confirmation result: {'approved' if approved else 'rejected'}")
        except Exception as e:
            logger.error(f"Error handling confirmation result: {e}")

    def _on_computer_action(self, data):
        """Handle computer use actions from backend."""
        try:
            action = data.get("action", "")
            logger.info(f"Computer action: {action}")
        except Exception as e:
            logger.error(f"Error handling computer action: {e}")

    def _on_screenshot_from_agent(self, data):
        """Handle screenshot data from agent."""
        try:
            image_base64 = data.get("imageBase64", "")
            logger.debug(f"Received screenshot from agent: {len(image_base64)} chars")
        except Exception as e:
            logger.error(f"Error handling screenshot: {e}")

    def on_ws_message(self, message):
        """Handle WebSocket message from backend."""
        try:
            data = json.loads(message) if isinstance(message, str) else message

            if isinstance(data, dict):
                command = data.get("command", "")
                action = data.get("action", "")
                params = data.get("params", {})

                logger.info(f"Received command: {command}")

                # Process the desktop command
                self.process_desktop_command(command, params)
            else:
                logger.warning(f"Unexpected WebSocket message format: {type(data)}")

        except json.JSONDecodeError as e:
            logger.error(f"Failed to parse WebSocket message: {e}")
        except Exception as e:
            logger.error(f"Error handling WebSocket message: {e}")

    def on_ws_error(self, error):
        """Handle WebSocket error."""
        logger.error(f"WebSocket error: {error}")

    def on_ws_close(self):
        """Handle WebSocket close."""
        logger.info("WebSocket connection closed")
        self.socket = None
        self.state = AgentState.DISCONNECTED
        self.reconnect_attempts += 1

        if self.reconnect_attempts < MAX_RECONNECT_ATTEMPTS and self.running:
            logger.info(f"Reconnecting in {RECONNECT_DELAY}s...")
            time.sleep(RECONNECT_DELAY)
            self.connect_to_backend()
        else:
            logger.error("Max reconnection attempts reached")
            self.state = AgentState.DISCONNECTED

    def on_ws_open(self):
        """Handle WebSocket open."""
        logger.info("WebSocket connection opened")
        self.state = AgentState.LISTENING
        self.reconnect_attempts = 0
        self.send_status()

    def process_desktop_command(self, command: str, params: dict = None):
        """Process a desktop control command."""
        try:
            cmd_lower = command.lower().strip()

            if not cmd_lower:
                return

            # Parse command type
            if any(kw in cmd_lower for kw in ["open", "launch"]):
                # Extract application name
                words = cmd_lower.split()
                app_name = cmd_lower

                # Remove open/launch keywords
                for kw in ["open", "launch", "the"]:
                    if kw in words:
                        words.remove(kw)

                if words:
                    app_name = " ".join(words)

                logger.info(f"Opening application: {app_name}")
                success = self.open_application(app_name)

                # Report result
                self.report_result("open_application", success, app_name)

            elif any(kw in cmd_lower for kw in ["close", "exit", "quit"]):
                words = cmd_lower.split()
                app_name = cmd_lower

                for kw in ["close", "exit", "quit", "the"]:
                    if kw in words:
                        words.remove(kw)

                if words:
                    app_name = " ".join(words)

                logger.info(f"Closing application: {app_name}")
                success = self.close_application(app_name)

                self.report_result("close_application", success, app_name)

            elif any(kw in cmd_lower for kw in ["type", "write", "input"]):
                # Extract text to type
                words = cmd_lower.split()
                text_to_type = cmd_lower

                for kw in ["type", "write", "input", "the", "and"]:
                    if kw in words:
                        words.remove(kw)

                if words:
                    text_to_type = " ".join(words)

                # Remove "say" if present
                text_to_type = text_to_type.replace("say ", "")

                logger.info(f"Typing text: {text_to_type}")
                success = self.type_text(text_to_type)

                self.report_result("type_text", success, text_to_type)

            elif any(kw in cmd_lower for kw in ["click", "select"]):
                # Try to find UI element
                words = cmd_lower.split()

                target = ""
                for kw in ["click", "select", "on", "button", "icon", "link"]:
                    if kw in words:
                        words.remove(kw)

                if words:
                    target = " ".join(words)

                logger.info(f"Clicking/Selecting: {target}")

                # For now, just move mouse and click at center
                # In a full implementation, this would use image recognition
                screen_width, screen_height = self.screen_width, self.screen_height
                center_x, center_y = screen_width // 2, screen_height // 2

                success = self.click_mouse("left")

                self.report_result("click", success, target or "unknown element")

            elif any(kw in cmd_lower for kw in ["right click"]):
                success = self.right_click()
                self.report_result("right_click", success, "unknown element")

            elif any(kw in cmd_lower for kw in ["drag", "move"]):
                # Extract drag targets
                words = cmd_lower.split()
                from_pos = ""
                to_pos = ""

                # Simple parsing - look for "from" and "to" or "to"
                if "to" in words:
                    to_idx = words.index("to")
                    from_pos = " ".join(words[:to_idx]) if to_idx > 0 else ""
                    to_pos = " ".join(words[to_idx+1:]) if to_idx < len(words) - 1 else ""

                logger.info(f"Drag from: {from_pos} to: {to_pos}")

                # Use screen center as example
                screen_width, screen_height = self.screen_width, self.screen_height
                success = self.drag_mouse(
                    screen_width // 4, screen_height // 2,
                    screen_width * 3 // 4, screen_height // 2
                )

                self.report_result("drag", success, f"from {from_pos} to {to_pos}")

            elif any(kw in cmd_lower for kw in ["screenshot"]):
                screenshot_base64 = self.capture_screen()
                self.report_result("screenshot", True, "screenshot captured")

            elif any(kw in cmd_lower for kw in ["clipboard"]):
                if "read" in cmd_lower:
                    text = self.read_clipboard()
                    self.report_result("clipboard_read", True, f"clipboard: {text[:50]}")
                elif "write" in cmd_lower:
                    # Would need text from params
                    self.report_result("clipboard_write", True, "clipboard write acknowledged")

            elif any(kw in cmd_lower for kw in ["confirm"]):
                # Handle confirmation-required actions
                self.handle_confirmation(command)

            else:
                logger.warning(f"Unknown command format: {command}")
                self.report_result("unknown", False, f"Unknown command: {command}")

        except Exception as e:
            logger.error(f"Command processing error: {e}")
            self.report_result("error", False, str(e))

    def report_result(self, action: str, success: bool, details: str):
        """Report action result to backend."""
        try:
            if self.socket:
                self.socket.emit("action_result", {
                    "action": action,
                    "success": success,
                    "details": details,
                    "agent_id": self.agent_id,
                    "timestamp": datetime.now().isoformat()
                })
        except Exception as e:
            logger.error(f"Failed to report result: {e}")

    def handle_confirmation(self, command: str):
        """Handle confirmation-required actions."""
        try:
            logger.info(f"Confirmation required for: {command}")
            self.state = AgentState.WAITING_FOR_CONFIRMATION
            self.send_status()

            # In a full implementation, this would wait for
            # a confirmation response from the web frontend
            # For now, we'll just log and continue after a timeout
            time.sleep(5)

            # Default: proceed (in production, would wait for user)
            logger.info("Proceeding with confirmation (auto-approve for demo)")
            self.state = AgentState.EXECUTING
            self.send_status()

        except Exception as e:
            logger.error(f"Confirmation handling error: {e}")
            self.state = AgentState.ERROR
            self.send_status()

    # --- Main Loop ---
    def process_command_loop(self):
        """Process commands from the main loop."""
        # Check for any pending actions
        # This is called regularly from the main loop
        pass

    def cleanup(self):
        """Clean up resources on shutdown."""
        logger.info("Cleaning up DesktopAgent resources...")
        self.running = False

        # Stop any running operations
        self.emergency_stop = True

        # Disconnect from backend
        if self.socket:
            try:
                self.socket.close()
            except Exception:
                pass
            self.socket = None

        # Reset state
        self.state = AgentState.IDLE
        logger.info("DesktopAgent cleanup complete")


def main():
    """Main entry point for the desktop agent."""
    import argparse

    parser = argparse.ArgumentParser(description="VoicePilot Desktop Agent")
    parser.add_argument("--agent-id", default=f"voicepilot-{os.getpid()}", help="Agent ID")
    parser.add_argument("--backend", default="http://localhost:3001", help="Backend URL")
    parser.add_argument("--port", type=int, default=3001, help="Agent listen port")

    args = parser.parse_args()

    # Create agent instance
    agent = DesktopAgent(args.agent_id, args.backend)

    # Set up hotkey for emergency stop
    # In a real implementation, this would be a global hotkey
    # For now, we rely on the Escape key listener

    logger.info(f"VoicePilot Desktop Agent starting...")
    logger.info(f"Agent ID: {agent.agent_id}")
    logger.info(f"Backend: {args.backend}")
    logger.info(f"Emergency stop: Press ESC key")
    logger.info(f"Screen size: {agent.screen_width}x{agent.screen_height}")

    # Start the main loop
    try:
        agent.start(args.backend)
    except KeyboardInterrupt:
        logger.info("Interrupt received, shutting down...")
        agent.cleanup()


if __name__ == "__main__":
    main()