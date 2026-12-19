# PAI - Personal AI Architecture

## Overview
PAI is a personal AI assistant that runs locally on the user's Windows device. The user provides their own Gemini API key, and all AI processing and decision-making occurs using that key. The local PAI application executes computer-control actions on the user's machine.

## Architecture Flow
```
User
  ↓
PAI UI (local desktop application)
  ↓
Voice Input (browser-native SpeechRecognition)
  ↓
Gemini API (user-supplied key)
  ↓
Structured action/tool call
  ↓
Safety validator
  ↓
Local computer controller
  ↓
Windows desktop
  ↓
Screen observation
  ↓
Gemini continues
  ↓
PAI responds to user
```

## Core Principles (from Mandates)

1. **Local execution**: The AI assistant runs locally. No cloud backend required for core functionality.
2. **User-supplied Gemini API key**: The user enters their own key; it never leaves the device.
3. **Strict security**: No arbitrary shell execution, no unrestricted command execution.
4. **Emergency STOP**: Always-available immediate cancellation.
5. **Action validation**: Every action passes through a safety validator.
6. **Observation loop**: Real observe → understand → plan → act → observe again cycle.

## Gemini API Integration (2026)

- **Primary model**: Gemini 3.5 Flash (recommended for computer use)
- **Authentication**: User-provided auth key via `GEMINI_API_KEY` environment variable or SDK config
- **Tool/function calling**: Gemini outputs JSON action calls; the application executes them
- **Computer use**: Gemini can output screen-action commands (click, type, scroll, etc.)
- **Image input**: Screenshots can be sent to Gemini as part of the observation loop

## Computer Control Action Layer (strict allowlist)

```
open_application  → { app_name: string }
focus_window      → { window_title: string | null }
move_mouse        → { x: number, y: number }
click             → { x: number, y: number, button: "left" | "right" }
double_click      → { x: number, y: number }
right_click       → { x: number, y: number }
drag              → { x1: number, y1: number, x2: number, y2: number }
type_text         → { text: string }
press_key         → { key: string }
hotkey            → { keys: string[] }
scroll            → { amount: number }
take_screenshot   → {} (captures local screen)
wait              → { ms: number }
read_clipboard    → {} (reads local clipboard)
write_clipboard   → { text: string }
stop              → {} (emergency stop)
```

## Security Model (mandatory)

- **Never arbitrary shell/Python/CMD execution**
- **All actions have strict schemas** - no dynamic command construction
- **Dangerous actions require explicit user confirmation**:
  - deleting files
  - emptying recycle bin
  - sending emails/messages
  - making purchases
  - installing software
  - changing security settings
  - changing passwords
  - formatting drives
  - shutting down/restarting
- **API key handling**:
  - User enters key in PAI → Settings
  - Key validated locally (connectivity test)
  - Key stored using OS secure credential storage where available
  - Key never sent to any website or cloud service
  - Key never committed to GitHub
- **Emergency STOP**:
  - Visible STOP button in UI
  - Keyboard shortcut (Esc)
  - Immediately cancels current task
  - Cannot be overridden by Gemini

## Technology Stack (per mandates)

- **Desktop framework**: Electron OR Tauri (choose one for reliable Windows automation)
- **Language**: TypeScript (strict typing)
- **Windows automation**: Windows UI Automation + pynput/pyautogui (minimum reliable stack)
- **Gemini SDK**: Official Google `@google/generative-ai` or `@google/ai-generativelanguage`
- **Voice**: Browser-native SpeechRecognition (no paid speech API required)
- **OS credential storage**: Windows Data Protection API (DPAPI) or equivalent

## Observation Loop (mandatory)

```
OBSERVE
  ↓
UNDERSTAND (Gemini processes current state + request)
  ↓
PLAN (Gemini outputs structured action)
  ↓
ACTION (validated → executed locally)
  ↓
OBSERVE AGAIN (capture updated screen/state)
  ↓
CONTINUE (loop until complete/interrupted)
```

## Safety Features (mandatory)

- Maximum action count per task (configurable, default 50)
- Timeout per task (configurable, default 5 minutes)
- Retry limits (default 2 retries)
- Emergency stop immediately terminates the loop
- User can interrupt at any time via UI or Esc key

## Data Flow (strictly local)

```
Local only:
  - User Gemini API key (OS secure storage)
  - Settings and preferences
  - Local logs (no sensitive data)
  - Screen capture (processed locally, not permanently stored unless user enables)
  - Audio input (processed locally)

Never stored/transmitted:
  - Gemini API key to any external service
  - Screen data to any external service (except Gemini API calls)
  - Clipboard data to any external service
  - Permanent logging of private information
```

## Notes

- The website (separate from the local app) is for product information only.
- No MCP protocol.
- No Render deployment required for core functionality.
- No Kubernetes, microservices, Redis, or unnecessary cloud infrastructure.
- The application should work offline for basic functionality; Gemini API calls require internet.
