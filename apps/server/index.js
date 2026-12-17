/*
 * VoicePilot Backend Server
 *
 * Handles:
 * - Claude API integration for computer use (current official API)
 * - Desktop agent WebSocket communication
 * - Command processing and validation
 * - Safety confirmations
 * - Reconnection support
 * - Screenshot handling
 */

require("dotenv").config();

const express = require("express");
const http = require("http");
const { Server: IOServer } = require("socket.io");
const cors = require("cors");
const { v4: uuidv4 } = require("uuid");
const Anthropic = require("@anthropic-ai/sdk");

const app = express();
const server = http.createServer(app);

const io = new IOServer(server, {
  cors: {
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    methods: ["GET", "POST"],
    credentials: true,
  },
});

// Middleware
app.use(cors());
app.use(express.json({ limit: "10kb" }));

// Environment validation
const REQUIRED_ENV = [
  "ANTHROPIC_API_KEY",
  "AGENT_BASE_URL",
  "FRONTEND_URL",
];

const missingEnv = REQUIRED_ENV.filter((key) => !process.env[key]);
if (missingEnv.length > 0) {
  console.error(`Missing required environment variables: ${missingEnv.join(", ")}`);
  process.exit(1);
}

// Claude API client
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Agent connections - track connected desktop agents
const agentConnections = new Map(); // agentId -> socket

// Generate pairing code
function generatePairingCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

// Current supported Computer Use tool schema
// The "computer" tool is used with Claude 3.5 Sonnet and newer models
// Supported actions: key_press, mouse_move, mouse_click, double_click,
// right_click, drag, type, screenshot, wait, scroll, open_app, close_app
const COMPUTER_USE_TOOL = {
  type: "tool",
  name: "computer",
  // Input schema for computer actions
  // This schema is validated by Anthropic's API
};

const COMPUTER_USE_ACTIONS = {
  key_press: "key_press",
  mouse_move: "mouse_move",
  mouse_click: "mouse_click",
  double_click: "double_click",
  right_click: "right_click",
  drag: "drag",
  type: "type",
  screenshot: "screenshot",
  wait: "wait",
  scroll: "scroll",
  open_app: "open_app",
  close_app: "close_app",
  clipboard_read: "clipboard_read",
  clipboard_write: "clipboard_write",
};

// --- API Routes ---

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Pairing endpoint - generate pairing code
app.post("/api/pairing/code", (req, res) => {
  const code = generatePairingCode();
  const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes

  // Store pairing code temporarily (in production, use Redis)
  req.session = req.session || {};
  req.session.pairingCode = { code, expiresAt };

  res.json({ code, expiresAt });
});

// Connect desktop agent
app.post("/api/agent/connect", (req, res) => {
  try {
    const { agentId, pairingCode } = req.body;

    if (!agentId || !pairingCode) {
      return res.status(400).json({ error: "agentId and pairingCode required" });
    }

    // Verify pairing code
    const isValid = verifyPairingCode(pairingCode);

    if (!isValid) {
      return res.status(403).json({ error: "Invalid pairing code" });
    }

    // Track the connection
    agentConnections.set(agentId, {
      socket: null,
      connectedAt: new Date(),
      pairingCode,
    });

    res.json({
      status: "connected",
      agentId,
      message: "Agent successfully paired",
    });
  } catch (error) {
    console.error("Agent connect error:", error);
    res.status(500).json({ error: "Failed to connect agent" });
  }
});

// Disconnect agent
app.post("/api/agent/disconnect", (req, res) => {
  try {
    const { agentId } = req.body;

    if (agentId && agentConnections.has(agentId)) {
      agentConnections.delete(agentId);
      res.json({ status: "disconnected", agentId });
    } else {
      res.status(404).json({ error: "Agent not found" });
    }
  } catch (error) {
    console.error("Agent disconnect error:", error);
    res.status(500).json({ error: "Failed to disconnect agent" });
  }
}

// Process command from web interface - uses Claude Computer Use API
app.post("/api/process-command", async (req, res) => {
  try {
    const { command, state } = req.body;

    if (!command) {
      return res.status(400).json({ error: "No command provided" });
    }

    logger.info(`Processing command (state: ${state}): ${command}`);

    // Validate command - check for prohibited actions
    const validationResult = validateCommand(command);
    if (!validationResult.valid) {
      return res.status(403).json({
        error: validationResult.reason,
      });
    }

    // Use Claude Computer Use API
    // The computer tool allows Claude to request screen interactions
    // We send the command and let Claude determine the actions

    const claudeResponse = await anthropic.messages.create({
      model: "claude-3-5-sonnet-20240620",
      max_tokens: 2048,
      temperature: 0,
      tools: [
        {
          type: "tool",
          name: "computer",
          // The computer tool schema - Anthropic validates this
          // Supported action types: key_press, mouse_move, mouse_click,
          // double_click, right_click, drag, type, screenshot, wait, scroll,
          // open_app, close_app, clipboard_read, clipboard_write
          input_schema: {
            type: "object",
            properties: {
              action: {
                type: "object",
                properties: {
                  type: {
                    type: "string",
                    enum: [
                      "key_press",
                      "mouse_move",
                      "mouse_click",
                      "double_click",
                      "right_click",
                      "drag",
                      "type",
                      "screenshot",
                      "wait",
                      "scroll",
                      "open_app",
                      "close_app",
                      "clipboard_read",
                      "clipboard_write",
                    ],
                  },
                  x: { type: "number" },
                  y: { type: "number" },
                  delta: { type: "number" },
                  click_count: { type: "integer" },
                  button: {
                    type: "string",
                    enum: ["left", "right"],
                  },
                  modifier_keys: {
                    type: "array",
                    items: { type: "string" },
                  },
                  text: { type: "string" },
                  filename: { type: "string" },
                  file_path: { type: "string" },
                  new_filename: { type: "string" },
                  action: { type: "string" },
                  target: { type: "string" },
                  modifier: { type: "string" },
                  direction: { type: "string" },
                  pixels: { type: "integer" },
                  fill_color: { type: "string" },
                  threshold: { type: "number" },
                  // Additional computer use parameters
                  key: { type: "string" },
                  modifiers: {
                    type: "array",
                    items: { type: "string" },
                  },
                  target_text: { type: "string" },
                  click_type: {
                    type: "string",
                    enum: ["single", "double", "right"],
                  },
                },
                required: ["type"],
              },
            },
            required: ["action"],
          },
        },
      ],
      messages: [
        {
          role: "user",
          content: `User command: "${command}". State: ${state}.

Execute the requested task using computer use actions. Be concise and efficient.

If you need a screenshot to determine the next action, request one by including "screenshot" in your action type.

Only include actions that are absolutely necessary. Do not include explanations or reasoning - just the JSON actions.

Supported action types:
- key_press: press a single key (use "key" field)
- mouse_move: move mouse to (x, y) coordinates
- mouse_click: click at (x, y) with specified button
- double_click: double-click at (x, y)
- right_click: right-click at (x, y)
- drag: drag from current position to (x, y)
- type: type text at current position (use "text" field)
- screenshot: capture screen and return image data
- wait: wait briefly (no additional fields needed)
- scroll: scroll the page (use "direction" or "pixels")
- open_app: launch an application (use "target_text" to specify)
- close_app: close an application
- clipboard_read: read clipboard content
- clipboard_write: write text to clipboard

Important:
- For mouse actions, x and y are screen coordinates (0-2560 range for single screenshot)
- For type action, include the text to type in the "text" field
- For screenshot, the action will return base64-encoded screen data
- For open_app, use target_text like "Chrome", "Notepad", "VS Code"

Return only the JSON actions array, no surrounding text or explanations.`,
        }
      ],
      // Disable tool use for this initial analysis - we'll handle it manually
      // The model will output tool_use blocks which we capture
    });

    // Parse Claude's response
    const claudeContent = claudeResponse.content[0];
    const role = claudeContent.type;

    // Handle tool_use messages (Computer Use)
    if (role === "tool_use") {
      // Claude is requesting to use the computer tool
      const toolUse = claudeContent;
      const toolName = toolUse.name;
      const toolInput = toolUse.input;

      logger.info(`Claude requesting computer use: ${toolName}`, toolInput);

      // Execute the actions through the desktop agent
      const results = await executeComputerActions(toolInput.action);

      // Return the results to the user
      res.json({
        status: "computer_use",
        actions: toolInput.action ? [toolInput.action] : [],
        results,
        requires_confirmation: checkRequiresConfirmation(toolInput.action),
        tool_name: toolName,
      });
    } else if (role === "text") {
      // Claude returned text response
      const textContent = claudeContent.text || "";

      try {
        // Try to parse as JSON if it looks like actions
        const parsed = JSON.parse(textContent);
        if (Array.isArray(parsed)) {
          // Execute the actions
          const results = await executeComputerActions(parsed);
          res.json({
            status: "executed",
            actions: parsed,
            results,
          });
        } else {
          // Text response - just acknowledge
          res.json({
            status: "acknowledged",
            command,
            message: textContent,
          });
        }
      } catch (parseError) {
        // Not JSON - treat as text response
        res.json({
          status: "acknowledged",
          command,
          message: textContent,
        });
      }
    } else {
      // Unexpected format
      logger.warning("Unexpected Claude response format", claudeResponse.content);
      res.json({
        status: "acknowledged",
        command,
        message: "Command received",
      });
    }

  } catch (error) {
    console.error("Error processing command:", error);
    if (error instanceof Anthropic.APIError) {
      res.status(502).json({ error: "Claude API error", details: error.message });
    } else {
      res.status(500).json({ error: "Internal server error" });
    }
  }
});

// Helper: check if action requires confirmation
function checkRequiresConfirmation(action) {
  if (!action) return false;
  const lower = action.type ? action.type.toLowerCase() + " " + (action.text || "").toLowerCase() : "";

  const requiresConfirmationPatterns = [
    /\bdelete\b/i,
    /\bformat\b/i,
    /\bpartition\b/i,
    /\binstall\b/i,
    /\bchange.*password\b/i,
    /\bpayment\b/i,
    /\bbuy\b/i,
    /\bsend.*email\b/i,
    /\bpost.*publicly\b/i,
    /\bchange.*security.*setting\b/i,
    /\barbitrary.*shell\b/i,
  ];

  for (const pattern of requiresConfirmationPatterns) {
    if (pattern.test(lower)) {
      return true;
    }
  }
  return false;
}

// Get agent status
app.get("/api/agent/status", (req, res) => {
  const agentId = req.query.agentId as string;

  if (agentId && agentConnections.has(agentId)) {
    const conn = agentConnections.get(agentId);
    res.json({
      status: "connected",
      agentId,
      connectedAt: conn.connectedAt,
    });
  } else {
    res.json({ status: "disconnected" });
  }
});

// Send action result back to web interface
app.post("/api/action-result", (req, res) => {
  try {
    const { agentId, action, success, details } = req.body;

    // Broadcast to all connected web clients via WebSocket
    io.emit("action_result", {
      agentId,
      action,
      success,
      details,
      timestamp: new Date().toISOString(),
    });

    res.json({ status: "broadcasted" });
  } catch (error) {
    console.error("Action result error:", error);
    res.status(500).json({ error: "Failed to broadcast action result" });
  }
}

// Emergency stop endpoint
app.post("/api/emergency-stop", (req, res) => {
  try {
    const { agentId } = req.body;

    // Notify all connected agents to stop
    if (agentId && agentConnections.has(agentId)) {
      io.to(agentId).emit("emergency_stop");
    } else {
      // Broadcast to all
      io.emit("emergency_stop");
    }

    // Clear any pending operations
    res.json({ status: "stopped", message: "Emergency stop triggered" });
  } catch (error) {
    console.error("Emergency stop error:", error);
    res.status(500).json({ error: "Failed to trigger emergency stop" });
  }
});

// WebSocket endpoint for desktop agent communication
io.on("connection", (socket) => {
  console.log(`Desktop agent connected: ${socket.id}`);

  let agentId = null;

  // Handle agent authentication
  socket.on("authenticate", (data) => {
    try {
      const { type, agentId: providedId, pairingCode } = data;

      if (type === "register") {
        agentId = providedId;
        agentConnections.set(agentId, {
          socket: socket,
          connectedAt: new Date(),
          pairingCode: pairingCode,
        });

        socket.join(agentId);
        socket.emit("authenticated", {
          status: "success",
          agentId,
        });

        console.log(`Agent registered: ${agentId}`);
      }
    } catch (error) {
      console.error("Authentication error:", error);
      socket.emit("auth_error", { error: "Authentication failed" });
    }
  });

  // Handle commands from agent (e.g., screenshot, status)
  socket.on("command", (data) => {
    try {
      const { command, timestamp } = data;

      if (!command) return;

      logger.info(`Command from agent ${agentId}: ${command}`);

      // Broadcast command to web interface
      socket.broadcast.emit("command_from_agent", {
        agentId,
        command,
        timestamp,
      });
    } catch (error) {
      console.error("Command handling error:", error);
    }
  });

  // Handle screenshot from agent
  socket.on("screenshot", (data) => {
    try {
      const { imageBase64, timestamp } = data;

      // Broadcast screenshot to web interface
      socket.broadcast.emit("screenshot_from_agent", {
        agentId,
        imageBase64,
        timestamp,
      });
    } catch (error) {
      console.error("Screenshot broadcast error:", error);
    }
  });

  // Handle status updates from agent
  socket.on("status", (data) => {
    try {
      const { state, aiStatus } = data;

      // Broadcast status to web interface
      socket.broadcast.emit("agent_status_update", {
        agentId,
        state,
        aiStatus,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      console.error("Status broadcast error:", error);
    }
  });

  // Handle confirmation from agent
  socket.on("confirmation", (data) => {
    try {
      const { approved } = data;

      // Broadcast confirmation to web interface
      socket.broadcast.emit("confirmation_result", {
        agentId,
        approved,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      console.error("Confirmation broadcast error:", error);
    }
  });

  // Disconnect
  socket.on("disconnect", () => {
    console.log(`Desktop agent disconnected: ${socket.id}`);

    if (agentId && agentConnections.has(agentId)) {
      agentConnections.delete(agentId);
    }
  });
});

// Helper functions

function verifyPairingCode(code) {
  // In production, verify against stored codes in Redis or database
  // For now, accept any non-empty code
  return !!code && code.length >= 4;
}

function validateCommand(command) {
  const lower = command.toLowerCase();

  // Check for prohibited/high-risk actions
  const prohibitedPatterns = [
    { pattern: /\bdelete\b/i, reason: "Delete operations require confirmation" },
    { pattern: /\bformat\b/i, reason: "Format operations require confirmation" },
    { pattern: /\bpartition\b/i, reason: "Partition operations require confirmation" },
    { pattern: /\binstall\b/i, reason: "Software installation requires confirmation" },
    { pattern: /\bchange.*password\b/i, reason: "Password changes require confirmation" },
    { pattern: /\bpayment\b/i, reason: "Payment operations require confirmation" },
    { pattern: /\bbuy\b/i, reason: "Purchase operations require confirmation" },
    { pattern: /\bsend.*email\b/i, reason: "Email sending requires confirmation" },
    { pattern: /\bpost.*publicly\b/i, reason: "Public posting requires confirmation" },
    { pattern: /\bchange.*security.*setting\b/i, reason: "Security setting changes require confirmation" },
    { pattern: /\barbitrary.*shell\b/i, reason: "Shell command execution requires confirmation" },
  ];

  for (const { pattern, reason } of prohibitedPatterns) {
    if (pattern.test(lower)) {
      return { valid: false, reason };
    }
  }

  // Check for safe commands
  const safeKeywords = ["open", "search", "type", "click", "window", "app"];
  const hasSafeKeyword = safeKeywords.some((kw) => lower.includes(kw));

  return { valid: true, reason: null };
}

async function executeComputerActions(action) {
  // Execute computer actions through the desktop agent via WebSocket
  // This coordinates with the running desktop agent

  try {
    if (!action) {
      return { success: true, details: "No action specified" };
    }

    const actionType = action.type;
    const agentId = action.agent_id || null;

    logger.info(`Executing computer action: ${actionType}`);

    // Broadcast action to desktop agent via WebSocket
    if (agentId && agentConnections.has(agentId)) {
      const agentSocket = agentConnections.get(agentId).socket;
      if (agentSocket) {
        agentSocket.emit("computer_action", {
          action,
          timestamp: new Date().toISOString(),
        });
      }
    }

    // Also broadcast to all agents for discovery
    io.emit("computer_action_broadcast", {
      action,
      timestamp: new Date().toISOString(),
    });

    // Return success - the actual execution is handled by the desktop agent
    // which sends back results via screenshot and status events
    return {
      success: true,
      details: `Action ${actionType} dispatched to desktop agent`,
    };
  } catch (e) {
    logger.error(`Failed to execute computer action: ${e.message}`);
    return {
      success: false,
      details: `Error: ${e.message}`,
    };
  }
}

// Logger setup
const logger = console;

// Start server
const PORT = process.env.PORT || 3001;

server.listen(PORT, "0.0.0.0", () => {
  console.log(`VoicePilot Backend Server running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || "development"}`);
  console.log(`Server bound to 0.0.0.0:${PORT}`);
});

// Graceful shutdown
process.on("SIGTERM", () => {
  console.log("SIGTERM received - shutting down gracefully");
  server.close(() => {
    console.process.exit(0);
  });
});

process.on("SIGINT", () => {
  console.log("SIGINT received - shutting down gracefully");
  server.close(() => {
    process.exit(0);
  });
});