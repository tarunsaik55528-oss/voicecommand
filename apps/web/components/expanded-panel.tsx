/* Expanded VoicePilot Panel */
import { useState, useEffect, useRef, useCallback } from "react";
import { useSocket } from "./socket";

interface ExpandedPanelProps {
  onCollapse: () => void;
  connectionStatus: string;
}

export const ExpandedPanel: React.FC<ExpandedPanelProps> = ({
  onCollapse,
  connectionStatus,
}) => {
  const [state, setState] = useState<"IDLE" | "LISTENING" | "THINKING" | "EXECUTING" | "WAITING_FOR_CONFIRMATION" | "COMPLETED" | "ERROR">("IDLE");
  const [transcript, setTranscript] = useState("");
  const [aiStatus, setAiStatus] = useState("AI Connected");
  const [currentAction, setCurrentAction] = useState("");
  const [taskTimeline, setTaskTimeline] = useState<
    Array<{ step: string; completed: boolean }>
  >([]);
  const socket = useSocket();

  useEffect(() => {
    // Listen for status updates from backend via Socket.IO
    if (!socket) return;

    const handleStatus = (data: { state: string; aiStatus: string; currentAction?: string; taskTimeline?: Array<{ step: string; completed: boolean }> }) => {
      setState(data.state as any || "IDLE");
      setAiStatus(data.aiStatus || "AI Connected");
      setCurrentAction(data.currentAction || "");
      setTaskTimeline(data.taskTimeline || []);
    };
    const handleTranscript = (data: { text: string }) => {
      setTranscript(data.text || "");
    };
    const handleTaskStep = (data: { step: string; completed: boolean }) => {
      setTaskTimeline((prev) => {
        const updated = [...prev, { step: data.step, completed: data.completed }];
        // Keep only last 10 steps
        return updated.slice(-10);
      });
    };
    const handleError = (data: { message: string }) => {
      setState("ERROR");
      setAiStatus(data.message || "Error occurred");
      setCurrentAction("");
    };
    const handleCompleted = (data: { task: string }) => {
      setState("COMPLETED");
      setAiStatus("Task completed");
      setCurrentAction("");
      setTaskTimeline([]);
    };

    socket.on("status", handleStatus);
    socket.on("transcript", handleTranscript);
    socket.on("task_step", handleTaskStep);
    socket.on("error", handleError);
    socket.on("completed", handleCompleted);

    return () => {
      socket.off("status", handleStatus);
      socket.off("transcript", handleTranscript);
      socket.off("task_step", handleTaskStep);
      socket.off("error", handleError);
      socket.off("completed", handleCompleted);
    };
  }, [socket]);

  // Process command
  const processCommand = useCallback(async (text: string) => {
    if (!text.trim()) return;

    setState("EXECUTING");
    setCurrentAction(`Processing: ${text}`);

    try {
      const response = await fetch("/api/process-command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: text, state }),
      });

      const data = await response.json();

      if (data.error) {
        setState("ERROR");
        setAiStatus(data.error);
        setCurrentAction("");
        return;
      }

      // Update UI incrementally
      if (data.status && data.status !== "executing") {
        const timelineEntries = [];

        if (data.status === "opening_app") {
          setState("EXECUTING");
          setCurrentAction(data.currentAction || "Opening application...");
          timelineEntries.push({ step: "Opening application...", completed: false });
        } else if (data.status === "app_opened") {
          setState("EXECUTING");
          setCurrentAction(data.currentAction || "Application opened");
          timelineEntries.push({ step: "Application opened", completed: true });
        } else if (data.status === "searching") {
          setState("EXECUTING");
          setCurrentAction(data.currentAction || "Searching...");
          timelineEntries.push({ step: "Searching...", completed: false });
        } else if (data.status === "search_results") {
          setState("EXECUTING");
          setCurrentAction(data.currentAction || "Reading search results");
          timelineEntries.push({ step: "Search results loaded", completed: false });
        } else if (data.status === "clicking") {
          setState("EXECUTING");
          setCurrentAction(data.currentAction || "Clicking element");
          timelineEntries.push({ step: "Clicking...", completed: false });
        } else if (data.status === "completed") {
          setState("COMPLETED");
          setAiStatus("Task completed");
          setCurrentAction("");
          setTaskTimeline([]);
          return;
        } else if (data.status === "confirmation_required") {
          setState("WAITING_FOR_CONFIRMATION");
          setCurrentAction(data.currentAction || "Confirmation required");
          setAiStatus("Confirmation required");
        }
      }

      // Add timeline entries
      if (taskTimeline.length > 0 && data.status) {
        const lastCompleted = taskTimeline[taskTimeline.length - 1]?.completed ?? false;
        setTaskTimeline((prev) => {
          const updated = [...prev, { step: currentAction || "Processing", completed: lastCompleted }];
          return updated.slice(-10);
        });
      }
    } catch (error) {
      console.error("Command processing error:", error);
      setState("ERROR");
      setAiStatus("Failed to process command");
      setCurrentAction("");
    }
  }, [state, taskTimeline, socket]);

  // Handle stop
  const handleStop = useCallback(() => {
    setState("IDLE");
    setAiStatus("AI Connected");
    setCurrentAction("");
    setTaskTimeline([]);
  }, []);

  return (
    <div className="expanded-panel">
      <div className="p-4 border-b flex items-center justify-between">
        <h2 className="text-xl font-bold text-foreground">VoicePilot</h2>
        <button
          onClick={onCollapse}
          className="p-1 rounded-md hover:bg-gray-700 transition-colors text-muted-foreground"
          aria-label="Collapse panel"
        >
          ✕
        </button>
      </div>

      <div className="p-4 flex flex-col space-y-4">

        {/* Connection status */}
        <div className="flex items-center space-x-2">
          <div
            className={`w-3 h-3 rounded-full ${
              connectionStatus === "connected"
                ? "bg-green-500"
                : connectionStatus === "disconnected"
                  ? "bg-red-500"
                  : "bg-yellow-500"
            }`}
          />
          <span className="text-sm text-muted-foreground">
            {connectionStatus}
          </span>
        </div>

        {/* Microphone status */}
        <div>
          <div className="flex items-center space-x-2 mb-3">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 2v4l10 8 10-4-10-4L12 2z" />
              <circle cx="11" cy="11" r="8" />
            </svg>
            <span className="text-sm text-muted-foreground">
              {state === "LISTENING" ? "Listening..." : "Microphone idle"}
            </span>
          </div>

          {/* Transcript */}
          {transcript && (
            <div className="p-3 rounded-md bg-card text-sm mb-3">
              <div>{transcript}</div>
            </div>
          )}

          {/* AI Status */}
          <div className="text-sm text-muted-foreground mb-3">
            {aiStatus}
          </div>

          {/* Current action */}
          {currentAction && (
            <div className="p-3 rounded-md bg-card/50 text-sm mb-4">
              {currentAction}
            </div>
          )}

          {/* Task timeline */}
          {taskTimeline.length > 0 && (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">
                Task progress:
              </p>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {taskTimeline.map((item, index) => (
                  <div
                    key={index}
                    className={`flex items-center space-x-2 px-2 py-1 rounded-md ${
                      item.completed ? "bg-green-500/20" : "bg-gray-700/20"
                    }`}
                  >
                    <div
                      className={`w-2 h-2 rounded-full ${
                        item.completed ? "bg-green-500" : "bg-gray-400"
                      }`}
                    />
                    <span className="text-xs text-muted-foreground">
                      {item.step}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Stop button */}
          {state === "EXECUTING" || state === "WAITING_FOR_CONFIRMATION" ? (
            <button
              className="w-full py-2 rounded-md bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition-colors"
              onClick={handleStop}
              aria-label="Stop current action"
            >
              STOP
            </button>
          ) : null}

          {/* Confirmation dialog */}
          {state === "WAITING_FOR_CONFIRMATION" ? (
            <div className="p-4 rounded-md bg-card/80">
              <p className="text-sm text-foreground mb-4">
                {currentAction || "Are you sure you want to proceed?"}
              </p>
              <div className="flex space-x-2">
                <button
                  className="flex-1 py-2 rounded-md bg-gray-200 text-gray-700 text-sm font-medium hover:bg-gray-300 transition-colors"
                  onClick={() => processConfirmation(false)}
                  aria-label="Cancel action"
                >
                  Cancel
                </button>
                <button
                  className="flex-1 py-2 rounded-md bg-green-600 text-white text-sm font-medium hover:bg-green-700 transition-colors"
                  onClick={() => processConfirmation(true)}
                  aria-label="Approve action"
                >
                  Approve
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  function processConfirmation(approved: boolean) {
    // This would send confirmation to backend
  }
};