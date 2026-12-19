# PAI - Google Gemini API Documentation

## Current Gemini API (2026)

This document records the exact current Google Gemini API configuration selected for PAI, based on official Google AI for Developers documentation.

### API Selection Rationale

- **Primary model**: `gemini-1.5-flash` (also referred to as `gemini-1.5-flash-8b` or `gemini-1.5-flash`)
- **Selection reason**: Recommended by Google for computer-use tasks; supports tool/function calling; lowest latency for interactive agent loops
- **Computer use capability**: Gemini 3.5 Flash can output structured action JSON based on screen screenshots
- **Live API**: Gemini Live supports real-time audio interaction (assessed for voice integration)

### Authentication

- **User-supplied API key**: The user provides their own Gemini API key
- **Key type**: As of June 2026, all new keys are **authorization (auth) keys**
- **Environment variable**: `GEMINI_API_KEY`
- **Validation**: Application must test key connectivity on startup; show actual connection status
- **Key storage**: Never sent to website, never committed to GitHub, stored using OS secure credential storage where available
- **Deadline**: Standard API keys will be rejected after June 19, 2026; all new keys must be auth keys

### SDK and Package

- **Official SDK**: `@google/generative-ai` (Node.js) or `google-generativeai` (Python)
- **Installation**: `npm install @google/generative-ai` or `pip install google-generativeai`
- **Model identifier**: `gemini-1.5-flash` (or `models/gemini-1.5-flash` in SDK calls)
- **Why this SDK**: Official Google-supported SDK; stable; well-documented; supports tool calling and computer use

### Supported Features for PAI

| Feature | Status | Notes |
|---|---|---|
| Text generation | ✅ Supported | Standard Gemini generation |
| Tool/function calling | ✅ Supported | Gemini outputs JSON; app executes |
| Computer use | ✅ Supported | Screen-action commands (click, type, scroll) |
| Image input (screenshots) | ✅ Supported | Send base64-encoded screenshot to Gemini |
| Gemini Live (real-time audio) | ✅ Supported (assessed) | For future voice integration |
| Streaming | ✅ Supported | For real-time interaction |
| System instructions | ✅ Supported | Configure model behavior |

### Tool/Function Calling Pattern

Gemini outputs a JSON object representing the action to execute. The PAI application must:

1. Send the user's request + current screenshot to Gemini
2. Receive a JSON action from Gemini
3. **Validate** the action against the strict allowlist
4. **Execute** the action locally via the Windows controller
5. **Capture** the updated screen state
6. **Continue** the loop

**Example Gemini output (computer use):**

```json
{
  "action": "click",
  "params": { "x": 620, "y": 410, "button": "left" }
}
```

```json
{
  "action": "type_text",
  "params": { "text": "Hello World" }
}
```

```json
{
  "action": "open_application",
  "params": { "app_name": "chrome" }
}
```

**PAI must validate every action** before execution. Unsupported or unsafe actions are rejected.

### Screenshot/Observation Pipeline

1. PAI captures a local screen screenshot (using `mss` or Windows API)
2. Screenshot is converted to base64 JPEG/PNG
3. Screenshot is sent to Gemini as part of the content: `["user", { "mimeType": "image/jpeg", "data": "<base64>" }, "User request: ..."]`
4. Gemini responds with a tool call/action
5. PAI executes the action and observes the result

**No screenshot is permanently stored** unless the user explicitly enables it. Screenshots are processed in-memory and discarded after the observation loop iteration.

### API Key Setup Flow (per mandates)

```
Step 1: User opens PAI
Step 2: User enters Gemini API key in Settings
Step 3: PAI validates the key by making a test call
Step 4: Connection status shown:
  - ✓ Connected if test call succeeded
  - ✗ Not Connected if test call failed
Step 5: User can remove or change the key at any time
Step 6: Key is never displayed in full after saving
Step 7: Key is not sent to any website or external service
Step 8: Key is stored using OS secure storage (Windows DPAPI) where available
```

### Authentication Transition (June 2026 Deadline)

- **Before June 19, 2026**: Both standard API keys and auth keys work
- **After June 19, 2026**: Standard API keys will be rejected for unbound projects
- **PAI requirement**: Use auth keys (created via AI Studio or Cloud Console)
- **Validation**: Application must detect key type and show appropriate warning if using a standard key approaching the deadline

### Model Capabilities & Limitations

- **Strengths**: Fast response time; good at understanding visual context; supports tool calling; handles multi-turn conversations
- **Computer use limitations**: 
  - May hallucinate coordinates or action parameters
  - Requires valid screenshot for effective computer-use reasoning
  - Action parameters must be validated by the application (never trust Gemini output unvalidated)
  - Not a replacement for dedicated automation; serves as the "brain" that decides actions
- **Token limits**: Context window applies; screenshot images count toward tokens
- **Streaming**: Supported for both text and tool call streaming

### Error Handling

- **Invalid API key**: Show clear error; do not pretend connection is active
- **Rate limiting**: Handle 429 errors with exponential backoff
- **Quota exceeded**: Show user-friendly message; suggest waiting or checking Google AI Studio
- **Unavailable vision**: If screenshot cannot be captured, inform user and disable computer-use features gracefully
- **Network failure**: Handle offline mode; inform user that Gemini is unavailable

### Official Documentation References

- Google AI for Developers: https://ai.google.dev/gemini-api/docs
- Gemini Computer Use: https://ai.google.dev/gemini-api/docs/computer-use
- Gemini Tools: https://ai.google.dev/gemini-api/docs/tools
- Gemini API Key setup: https://ai.google.dev/gemini-api/docs/api-key
- Gemini Live: https://ai.google.dev/gemini-api/docs/live
- Model garden/model identifiers: https://ai.google.dev/models
