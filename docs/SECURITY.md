# PAI - Security Architecture

## Mandatory Security Principles (from PAI Mandates)

1. **Never arbitrary shell/Python/CMD execution** - absolutely forbidden
2. **All actions have strict schemas** - no dynamic command construction
3. **Dangerous actions require explicit user confirmation**
4. **API key handling is critical** - key never leaves the device
5. **Emergency STOP is always available** and cannot be overridden
6. **Dangerous actions must never execute without confirmation**
7. **The local device remains the execution environment**

## API Key Security (Mandatory)

### Key Handling Rules

- **The user provides their own Gemini API key**
- **Key is entered in: PAI → Settings → Gemini API Key**
- **Key validation**: Application must validate the key by making a test connectivity test on startup
- **Key storage**: 
  - Store using OS secure credential storage where available (Windows DPAPI)
  - Never store in plaintext files if secure OS credential storage is available
  - If plaintext must be used temporarily, encrypt with DPAPI before writing
- **Key never displayed in full after saving** - show only masked/partial
- **Key never sent to any website or external service** - the website is for product information only
- **Key never committed to GitHub** - .gitignore must exclude credential files
- **Key never logged** - Gemini API keys must never appear in any log output
- **Key can be removed at any time** by the user in Settings
- **Key expiration handling**: Application must detect approaching June 19, 2026 deadline for standard keys and warn user

### Authentication Flow

```
User opens PAI → Goes to Settings → Enters Gemini API Key
  ↓
PAI makes test Gemini API call
  ↓
Key validated → Show "✓ Connected"
  ↓
Key invalid → Show clear error: "Invalid Gemini API key. Check your key and internet connection."
  ↓
Key approach deadline (June 19, 2026) → Show warning: "Your API key type will be rejected after June 19, 2026. Consider creating an auth key."
  ↓
User removes/changes key → Key cleared from memory/storage
```

### API Key Security Checklist

- [ ] Key never hard-coded in source
- [ ] Key never in .env files committed to GitHub
- [ ] Key never in JavaScript that runs in browser
- [ ] Key validated on startup with actual API call
- [ ] Key shown masked/partial in UI after saving
- [ ] Key removable by user at any time
- [ ] Key not sent to any external website/service
- [ ] Key not logged anywhere
- [ ] OS secure storage used where available
- [ ] Warning shown for standard keys approaching June 19, 2026 deadline

## Dangerous Action Confirmation (Mandatory)

### Actions Requiring Explicit User Confirmation

The following actions must always show a confirmation dialog before execution:

| Action Category | Specific Examples |
|---|---|
| **File operations** | Delete files, empty recycle bin, format drives, create/delete directories |
| **Communication** | Send emails, send messages, post to social media |
| **Purchasing** | Make purchases, process payments, buy subscriptions |
| **Security changes** | Change passwords, change security settings, disable security software |
| **System operations** | Shut down/restart system, log out, change administrator settings |
| **File upload** | Upload private files, send files to external services |
| **Administrator actions** | Any action requiring elevated permissions |

### Confirmation Dialog Format

```
PAI wants to:

[Action description]

[Context, e.g., "Delete: C:\Users\...\project.zip"]

[ Cancel ]    [ Allow ]
```

### Low-Risk Actions (No Constant Confirmation Needed)

Normal actions like mouse clicks, typing text, opening applications, and scrolling do **not** require constant confirmation. Confirmation is only required for truly dangerous/consequential actions.

The user should be asked to confirm dangerous actions only once per session/task, or when the action type changes to something high-risk.

### Confirmation Memory

- Confirmation is remembered per task type within a session
- If the user confirms "Allow" for a specific action type, subsequent actions of that type in the same task do not require re-confirmation
- If the user clicks "Cancel", that action is aborted and the task returns to IDLE state
- The user can always revoke confirmation via the STOP mechanism

## Emergency STOP (Mandatory)

### STOP Mechanisms (all must be functional simultaneously)

1. **Visible STOP button** in the PAI UI - always visible, always works
2. **Keyboard emergency shortcut** - Esc key must immediately stop execution
3. **Immediate task cancellation** - currently running actions stop immediately
4. **Cancellation of pending actions** - queued actions are not executed
5. **Loop termination** - the observe→understand→plan→action loop stops immediately
6. **Gemini cannot override STOP** - even if Gemini is mid-response, STOP takes precedence

### STOP Behavior

- When STOP is activated:
  - Current action is immediately terminated
  - Any pending actions are cancelled
  - System returns to IDLE state
  - UI shows "STOPPED" or similar indicator
  - Gemini response, if in progress, is discarded
  - User can restart the task or enter a new request

- STOP must work even if:
  - Gemini is still responding
  - An action is in progress
  - The observation loop is running
  - The application is in any state

### STOP Implementation Requirements

- The STOP mechanism must be **unconditional** - no exceptions
- Esc key must be handled at the OS/application level and be unresponsive to Gemini override
- The UI STOP button must be visually distinct and easily accessible
- No race conditions - STOP must take priority over any in-progress operation

## Local Data Security (Mandatory)

### What is Stored Locally

- **Encrypted Gemini API credential** (using OS DPAPI or equivalent)
- **Settings and preferences** (non-sensitive)
- **Local logs** (see logging restrictions below)
- **Optional task history** (user-configurable)
- **Settings UI state** (window position, etc.)

### What is NEVER Stored

- Gemini API key in plaintext if secure OS storage available
- Passwords
- Authentication tokens
- Private clipboard contents
- Screenshots containing private data (unless user explicitly enables)
- Permanent logs of private information

### Data Flow Restrictions

```
LOCAL ONLY (never transmitted):
  - User Gemini API key (protected by OS storage)
  - Settings and preferences
  - Local logs (anonymized, no sensitive data)
  - Screen capture (processed in-memory, discarded after loop iteration unless user enables permanent storage)
  - Audio input (processed locally, not permanently stored)

NEVER transmitted to external services:
  - Gemini API key to any website or cloud service
  - Screen data to any website or service (only to Gemini API)
  - Clipboard data to any external service
  - Logs containing private information

Website (product info only):
  - No Gemini API keys
  - No computer control
  - No screen data
  - No proxying of Gemini requests
```

### Logging Requirements (Mandatory)

**Logs MUST show:**

```
[INFO] PAI started
[INFO] Gemini connection established
[INFO] Microphone ready
[INFO] Computer control ready
[INFO] User task started: "Open Notepad and type Hello"
[INFO] Action: open_application (app: chrome)
[INFO] Action completed: open_application
[INFO] Action: type_text (text: "Hello")
[INFO] Action completed: type_text
[INFO] Task completed
[INFO] Emergency STOP triggered by user
```

**Logs MUST NEVER show:**

- [ERROR] Gemini API key (redacted/fake key in logs)
- [ERROR] Passwords or authentication tokens
- [ERROR] Private clipboard contents
- [ERROR] Screenshots containing private information
- [DEBUG] Full API responses with key material

### Logging Format

- Use structured logging (JSON preferred)
- Include timestamp, log level, component, and message
- Redact any sensitive data before writing to log
- Write logs to local application data directory only
- Do not create hidden telemetry or auto-upload logging

## Windows Permissions & Automation (MANDATORY)

### Required Permissions for Computer Control

PAI must request and the user must grant the following Windows permissions:

1. **Microphone permission** - for voice input (browser-native SpeechRecognition)
2. **Screen capture permission** - for observing the screen
3. **Accessibility/Control permission** - for mouse/keyboard automation:
   - Windows: Settings → Accessibility → "Control other apps" or "Turn on numeric keypad input"
   - Or: Settings → Privacy & security → Accessibility → Allow apps to access desktop
4. **Clipboard permission** - where clipboard operations are supported

### Supported Windows Automation Technologies (minimum reliable stack)

- **Windows UI Automation** - Primary mechanism for controlled UI interaction
- **pywinauto** - For controlled Windows application automation (if Python is used)
- **pyautogui** - For screen-coordinate-based actions (with limitations)
- **pynput** - For mouse and keyboard control (already in the stack)
- **Windows native APIs** - For specific tasks like opening applications

### What PAI Does NOT Support (mandatory disclaimer)

- **Unrestricted Windows control** - PAI only performs allowlisted actions
- **Arbitrary command execution** - No PowerShell, CMD, Python, or arbitrary terminal commands
- **Filesystem browsing** - PAI only performs specific allowlisted file operations
- **Administrative actions** without proper confirmation and elevation
- **Disabling/enabling security software** - explicitly forbidden
- **Formatting drives** - explicitly forbidden
- **Changing system security settings** - explicitly forbidden

### Action Execution Limitations (from mandates)

- **open_application**: Only launch known applications (chrome, notepad, calculator, etc.)
- **focus_window**: Only focus existing visible windows
- **move_mouse/click/drag**: Screen coordinates validated to screen bounds
- **type_text**: Text string only - no command injection
- **press_key**: Single key presses only - no key combinations that bypass security
- **scroll**: Pixel or line scrolling only
- **wait**: Fixed duration only - no open-ended waits
- **take_screenshot**: Capture local screen only - no remote screen access

## Security Summary Checklist

All of the following must be verified before marking PAI as secure:

- [ ] No arbitrary shell/Python/CMD execution possible
- [ ] All actions have strict allowlisted schemas
- [ ] Dangerous actions require explicit user confirmation
- [ ] Emergency STOP works and cannot be overridden by Gemini
- [ ] API key never sent to any external website/service
- [ ] API key stored using OS secure credential storage
- [ ] API key never displayed in full after saving
- [ ] API key never logged
- [ ] User can remove key at any time
- [ ] No unrestricted Windows control
- [ ] Only allowlisted automation actions supported
- [ ] OS permissions properly requested and handled
- [ ] Logging redacts all sensitive data
- [ ] No hidden telemetry or auto-upload
- [ ] June 19, 2026 auth key deadline handled
- [ ] Confirmation dialogs use the specified format
- [ ] STOP (Esc button) is always available
