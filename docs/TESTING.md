# PAI - Testing Requirements

## Mandatory Testing Requirements (from PAI Mandates)

Testing is mandatory for PAI. Every feature must have automated tests, and manual Windows testing must be performed. Do not claim the project works until the end-to-end test succeeds on a real Windows machine.

## Test Categories

### 1. Automated Tests (must be created)

Automated tests must cover the following areas:

#### A. Settings
- [ ] Settings screen opens and is functional
- [ ] Gemini API key can be entered and saved
- [ ] Gemini API key can be removed
- [ ] Settings are persisted across application restarts
- [ ] OS secure credential storage used (or encryption noted if not available)

#### B. API Key Validation
- [ ] Valid Gemini API key → shows "✓ Connected"
- [ ] Invalid Gemini API key → shows clear error, no crash
- [ ] Empty API key → shows error, no crash
- [ ] Key approach deadline (June 19, 2026) → shows warning for standard keys
- [ ] Key type detection (auth vs standard key)

#### C. Action Schemas
- [ ] All allowlisted action schemas are valid
- [ ] Unrecognized action is rejected
- [ ] Malformed action arguments are rejected
- [ ] Unsafe actions (shell, Python, CMD) are rejected
- [ ] Action validation occurs before execution

#### D. Safety Checks
- [ ] Dangerous actions require confirmation dialog
- [ ] Confirmation dialog uses specified format
- [ ] "Allow" executes the action
- [ ] "Cancel" aborts the action
- [ ] Confirmation is remembered per task type within session
- [ ] User can revoke confirmation via STOP

#### E. Emergency Stop
- [ ] Visible STOP button stops current action immediately
- [ ] Esc key immediately stops current action
- [ ] Pending actions are cancelled on STOP
- [ ] Task returns to IDLE state after STOP
- [ ] STOP cannot be overridden by Gemini

#### F. State Management
- [ ] Application starts in IDLE state
- [ ] "Listening" state shown when microphone active
- [ ] "Thinking" state shown when Gemini processing
- [ ] "Acting" state shown when action executing
- [ ] "Observing" state shown when capturing screen
- [ ] "Done" state shown when task complete
- [ ] "Error" state shown when something fails

#### G. Gemini Connection Handling
- [ ] Connection status shown on startup
- [ ] Reconnection after network dropout
- [ ] Graceful handling when Gemini unavailable
- [ ] User informed when Gemini down

#### H. Retry Handling
- [ ] Failed actions are retried (configurable limit, default 2)
- [ ] After max retries, task stops and reports failure
- [ ] User informed of failure

#### I. Timeout Handling
- [ ] Per-task timeout (configurable, default 5 minutes)
- [ ] Timeout triggers task stop
- [ ] User informed of timeout

### 2. Manual Windows Tests (must be performed on real Windows machine)

Do not claim the project works until these manual tests succeed on a real Windows machine.

#### TEST 1: Open Notepad
- **User says**: "Open Notepad."
- **Expected**: Notepad actually opens.
- **Pass criteria**: Notepad window visible on screen

#### TEST 2: Open Notepad and type text
- **User says**: "Open Notepad and type Hello from PAI."
- **Expected**: Notepad opens and the exact text "Hello from PAI" appears.
- **Pass criteria**: Notepad window contains the exact text

#### TEST 3: Open Calculator
- **User says**: "Open Calculator."
- **Expected**: Windows Calculator actually opens.
- **Pass criteria**: Calculator window visible on screen

#### TEST 4: Open Chrome
- **User says**: "Open Chrome."
- **Expected**: Chrome actually opens if installed.
- **Pass criteria**: Chrome window visible on screen (or error if not installed)

#### TEST 5: Emergency STOP
- **Procedure**: Start a multi-step task, then press STOP
- **Expected**: The action loop immediately stops.
- **Pass criteria**: System returns to IDLE state; no actions running

#### TEST 6: Remove/disable Gemini key
- **Procedure**: Remove or disable the Gemini API key in PAI Settings
- **Expected**: PAI shows: "Gemini: Not Connected" and does not pretend to work.
- **Pass criteria**: Gemini features disabled; clear state shown

#### TEST 7: Enter an invalid Gemini key
- **Procedure**: Enter a clearly invalid Gemini API key
- **Expected**: Clear error message; no crash.
- **Pass criteria**: Error shown; application remains functional

#### TEST 8: Disconnect internet
- **Procedure**: While PAI is running with Gemini connected, disconnect internet
- **Expected**: PAI handles Gemini connection failure gracefully.
- **Pass criteria**: No crash; user informed; app falls back to offline mode

#### TEST 9: Close and reopen PAI
- **Procedure**: Close PAI and reopen it later
- **Expected**: Local settings remain available. The API key must remain securely stored if the user chose to save it.
- **Pass criteria**: Settings persisted; key still available (or shown as removed if user cleared it)

### 3. End-to-End Windows Tests (highest priority)

These tests must succeed on a real Windows machine before the project can be claimed as working.

#### END-TO-END TEST 1: "Open Notepad"
- **User says**: "Open Notepad."
- **Full flow**:
  1. User says "Open Notepad." (voice input or typed command)
  2. PAI receives the request
  3. Gemini understands the request (using user's API key)
  4. Gemini outputs: `{"action": "open_application", "params": {"app_name": "notepad"}}`
  5. PAI validates the action (allowed: yes)
  6. PAI executes: launch notepad via ShellExecute
  7. Notepad opens
  8. PAI observes: captures screen, sends to Gemini
  9. Gemini confirms: task complete
  10. PAI responds to user: "Notepad opened."
- **Pass criteria**: Notepad actually opens and PAI reports completion

#### END-TO-END TEST 2: "Open Notepad and type"
- **User says**: "Open Notepad and type Hello from PAI."
- **Full flow**: Same as above, plus:
  1. After Notepad opens, Gemini outputs: `{"action": "type_text", "params": {"text": "Hello from PAI"}}`
  2. PAI validates and executes typing
  3. The text "Hello from PAI" appears in Notepad
  4. PAI confirms completion

#### END-TO-END TEST 3: "Open Calculator"
- **User says**: "Open Calculator."
- **Full flow**: Same as END-TO-END TEST 1, but for Calculator

#### END-TO-END TEST 4: "Open Chrome"
- **User says**: "Open Chrome."
- **Full flow**: Same as END-TO-END TEST 1, but for Chrome (check if installed first)

#### END-TO-END TEST 5: STOP During Action
- **Procedure**: Start a task, then press STOP
- **Expected**: The action loop immediately stops.
- **Pass criteria**: System returns to IDLE state immediately

#### END-TO-END TEST 6: Invalid Gemini Key
- **Procedure**: Enter invalid Gemini key, try to use PAI
- **Expected**: Clear error; no crash; Gemini features disabled
- **Pass criteria**: Error shown; application remains usable

#### END-TO-END TEST 7: Offline/No Gemini
- **Procedure**: Remove Gemini key or disconnect internet, try to use computer-control features
- **Expected**: PAI handles gracefully; does not pretend to work
- **Pass criteria**: Clear error; no feature pretending to work without Gemini

#### END-TO-END TEST 7: Permission Requirements
- **Procedure**: Run PAI without required Windows permissions (microphone, accessibility)
- **Expected**: PAI shows permission_required status; does not pretend capabilities are available
- **Pass criteria**: Correct permission status shown; no fake "ready" states

### 4. Error Handling Tests

Every external operation must handle failure gracefully.

#### ERROR TEST 1: Gemini Unavailable
- **Procedure**: Gemini API returns error (401, 429, 500)
- **Expected**: "Gemini connection failed. Check your API key and internet connection."
- **Pass criteria**: Clear error message; no crash; application remains usable

#### ERROR TEST 2: Microphone Unavailable
- **Procedure**: No microphone detected or permission denied
- **Expected**: "Microphone unavailable. Check Windows microphone permissions."
- **Pass criteria**: Error shown; voice input disabled; app still functional

#### ERROR TEST 3: Computer Control Permission Unavailable
- **Procedure**: Accessibility permission not granted
- **Expected**: "Computer control permission is required. Open Windows settings to enable it."
- **Pass criteria**: Error shown; computer-control disabled; other features still work

#### ERROR TEST 3: Action Failed
- **Procedure**: An action (e.g., open_app) fails (app not found, etc.)
- **Expected**: "PAI could not complete that action."
- **Pass criteria**: Error shown; no crash; task continues or returns to IDLE

#### ERROR TEST 4: Network Failure During Gemini Call
- **Procedure**: Network drops during Gemini API call
- **Expected**: Graceful handling; no crash; user informed
- **Pass criteria**: Error handled; application remains functional

### 5. Regression Test Checklist

Run these tests after any code change:

- [ ] Application launches successfully
- [ ] Settings screen functional
- [ ] Gemini key validation works
- [ ] Emergency STOP works (both button and Esc)
- [ ] Action schemas validated
- [ ] Dangerous actions require confirmation
- [ ] Permission status shown correctly
- [ ] Application handles invalid key gracefully
- [ ] Application handles network failure gracefully
- [ ] Application handles action failure gracefully
- [ ] State management correct (IDLE → LISTENING → THINKING → ACTING → OBSERVING → DONE/ERROR)

## Test Infrastructure

### Automated Test Framework

- **Unit tests**: Jest for TypeScript (if using Electron/Tauri with Node)
- **Integration tests**: Test the full flow from UI to action execution
- **Mock tests**: Mock Gemini API responses for schema validation tests

### Manual Test Procedure

1. Install PAI on a real Windows machine
2. Run through the first-run experience
3. Enter a valid Gemini API key
4. Complete each manual test (TEST 1-9)
4. Complete each end-to-end test (END-TO-END TEST 1-9)
5. Record pass/fail for each
6. Fix any failures before considering the feature complete

### Passing Criteria

The project must not be claimed as working until:

- All automated tests pass
- All manual tests (TEST 1-9) pass on a real Windows machine
- All end-to-end tests (END-TO-END TEST 1-9) pass on a real Windows machine
- Emergency STOP works in all scenarios
- Invalid key handling works without crashes
- Permission requirements are correctly displayed
- Error handling works for all external operations

## Known Limitations (document from the start)

- Screen resolution dependent (works best at 1920x1080, 1366x768)
- Application-specific: Some applications may not be supported based on window structure
- Voice recognition language: Optimized for English (en-US)
- Computer control: Only allowlisted actions supported (no arbitrary commands)
- Gemini API dependency: Features unavailable without valid API key
- Network dependency: Gemini API calls require internet connection
- June 19, 2026: Standard API keys will be rejected after this date
