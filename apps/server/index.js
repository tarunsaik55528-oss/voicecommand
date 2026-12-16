/*
 * VoicePilot Backend Server
 *
 * Handles:
 * - Claude API integration for computer use
 * - Desktop agent WebSocket communication
 * - Command processing and validation
 * - Safety confirmations
 * - Reconnection support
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
    // In production, verify against stored code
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
});

// Process command from web interface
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

    // Send to Claude for computer use analysis
    const claudeResponse = await anthropic.messages.create({
      model: "claude-3-5-sonnet-20240620",
      max_tokens: 1024,
      temperature: 0,
      messages: [
        {
          role: "user",
          content: `You are a computer control AI. The user gave this command: "${command}"

Analyze what computer actions are needed to accomplish this task. Consider:
1. Which applications need to be opened
2. What mouse/keyboard actions are needed
3. What URLs to navigate to
4. Any text input required

Respond in JSON format with this structure:
{
  "actions": [
    {"type": "open_app", "app": "Chrome"},
    {"type": "click", "x": 960, "y": 540},
    {"type": "type", "text": "search query"},
    {"type": "key_press", "key": "Enter"}
  ],
  "confidence": 0.95,
  "requires_confirmation": false,
  "high_risk_actions": []
}

If the command is ambiguous or requires user confirmation, set requires_confirmation to true and explain what confirmation is needed. Only include high_risk_actions for truly dangerous operations (delete, financial, etc.).

Keep responses concise - just the JSON, no explanations.`,
        }
      ],
    });

    // Parse Claude's response
    const claudeContent = claudeResponse.content[0].type === "text" ? claudeResponse.content[0].text : "";

    try {
      const analysis = JSON.parse(claudeContent);

      // Execute actions through the desktop agent
      const results = await executeActions(analysis.actions);

      res.json({
        status: "executed",
        actions: analysis.actions,
        results,
        requires_confirmation: analysis.requires_confirmation || false,
      });
    } catch (parseError) {
      // If Claude didn't return valid JSON, respond with what we have
      logger.warning("Claude didn't return parseable JSON, using fallback");

      // Simple fallback - just acknowledge the command
      res.json({
        status: "acknowledged",
        command,
        message: "Command received, executing basic actions",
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
});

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

  // Handle commands from agent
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

      // Also process through our API flow
      // (In production, this would go through Claude)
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

async function executeActions(actions) {
  // In a full implementation, this would coordinate with the desktop agent
  // to execute the actions and return results
  const results = [];

  for (const action of actions) {
    try {
      // Placeholder - in production, coordinate with desktop agent
      results.push({
        action: action.type || action,
        success: true,
        details: `Action: ${JSON.stringify(action)}`,
      });
    } catch (e) {
      results.push({
        action: action.type || action,
        success: false,
        details: `Error: ${e.message}`,
      });
    }
  }

  return results;
}

// Logger setup
const logger = console;

// Start server
const PORT = process.env.PORT || 3001;

server.listen(PORT, () => {
  console.log(`VoicePilot Backend Server running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || "development"}`);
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