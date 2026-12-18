/* Floating VoicePilot Widget */
import { useState, useEffect, useRef, useCallback } from "react";
import { useSocket } from "./socket";
import type { ReactNode } from "react";

type WidgetState = "IDLE" | "LISTENING" | "THINKING" | "EXECUTING" | "WAITING_FOR_CONFIRMATION" | "COMPLETED" | "ERROR" | "DISCONNECTED";

interface FloatingWidgetProps {
  isExpanded: boolean;
  onToggle: (expanded: boolean) => void;
  connectionStatus: string;
}

export const FloatingWidget: React.FC<FloatingWidgetProps> = ({
  isExpanded,
  onToggle,
  connectionStatus,
}) => {
  const [state, setState] = useState<WidgetState>("IDLE");
  const [transcript, setTranscript] = useState("");
  const [voiceText, setVoiceText] = useState("");
  const [aiStatus, setAiStatus] = useState("AI Connected");
  const [currentAction, setCurrentAction] = useState("");
  const [listening, setListening] = useState(false);
  const [waveformProgress, setWaveformProgress] = useState(0);
  const micRef = useRef<HTMLButtonElement>(null);
  const socket = useSocket();

  // Initialize Speech Recognition
  useEffect(() => {
    const initSpeechRecognition = () => {
      // Use type assertion for browser SpeechRecognition since it may not exist
      // @ts-expect-error - SpeechRecognition is non-standard but available in Chrome/Edge
      const SpeechRecognition = window.SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SpeechRecognition) {
        setState("ERROR");
        setAiStatus("Unsupported browser");
        return;
      }

      const recognition = new SpeechRecognition({
        continuous: false,
        interimResults: true,
        lang: "en-US",
      });

      recognition.onstart = () => {
        setListening(true);
        setState("LISTENING");
        setWaveformProgress(0);
      };

      recognition.onresult = (event: any) => {
        const last = event.results.length - 1;
        const transcript = event.results[last][0].transcript;
        setVoiceText(transcript);
        setTranscript(transcript);
        setState("THINKING");
        // Send to backend for processing
        processCommand(transcript);
      };

      recognition.onerror = (event: any) => {
        const errorType = event.error;
        if (errorType === "no-speech") {
          setState("ERROR");
          setAiStatus("No speech detected - try again");
        } else if (errorType === "aborted") {
          setState("IDLE");
          setListening(false);
        } else {
          setState("ERROR");
          setAiStatus(`Recognition error: ${errorType}`);
        }
      };

      recognition.onend = () => {
        if (listening) {
          setListening(false);
          setState("IDLE");
        }
      };

      // Start listening
      recognition.start();
    };

    initSpeechRecognition();

    // Cleanup
    return () => {
      // Recognition is handled by the browser
    };
  }, [socket, listening]);

  // Process command through backend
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

      // Update UI based on response
      if (data.status === "completed") {
        setState("COMPLETED");
        setAiStatus("Task completed");
        setTranscript("");
        setCurrentAction("");
        setListening(false);
      } else if (data.status === "confirmation_required") {
        setState("WAITING_FOR_CONFIRMATION");
        setCurrentAction(data.action ?? "Confirmation required");
        setAiStatus("Confirmation required");
      } else if (data.status === "executing") {
        setCurrentAction(data.currentAction ?? "Executing...");
        // Continue processing
        if (data.continue) {
          processCommand(data.nextCommand || "");
        }
      } else {
        setCurrentAction(data.currentAction || "Processing...");
      }
    } catch (error) {
      console.error("Command processing error:", error);
      setState("ERROR");
      setAiStatus("Failed to process command");
      setCurrentAction("");
    }
  }, [state]);

  // Waveform animation
  useEffect(() => {
    if (state === "LISTENING") {
      const interval = setInterval(() => {
        setWaveformProgress((prev) => (prev >= 1 ? 0 : prev + 0.2));
      }, 300);
      return () => clearInterval(interval);
    }
  }, [state]);

  // Handle stop button
  const handleStop = useCallback(() => {
    setState("IDLE");
    setListening(false);
    setTranscript("");
    setCurrentAction("");
    setAiStatus("AI Connected");
  }, []);

  // Handle confirmation
  const handleConfirm = useCallback(async (approved: boolean) => {
    setState("EXECUTING");
    if (approved) {
      // Send confirmation to backend
      try {
        await fetch("/api/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ approved }),
        });
      } catch (error) {
        console.error("Confirmation send error:", error);
      }
    } else {
      setState("IDLE");
      setCurrentAction("");
      setAiStatus("Cancelled");
    }
  }, []);

  // Handle expand/collapse
  const handleExpand = useCallback(() => {
    onToggle(!isExpanded);
  }, [isExpanded, onToggle]);

  return (
    <div className="floating-widget">
      <button
        className={`mic-button ${state === "LISTENING" ? "recording" : ""}`}
        onClick={() => {
          if (state === "IDLE" || state === "COMPLETED" || state === "ERROR") {
            setListening(true);
            setState("LISTENING");
          } else if (state === "LISTENING") {
            // Stop recognition - will be handled by onend
          }
        }}
        aria-label={listening ? "Stop listening" : "Start voice command"}
      >
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="white"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {listening
            ? (
              <circle cx="11" cy="11" r="8" />
            )
            : (
              <path
                d="M12 2v4l10 8 10-4-10-4L12 2z"
              />
            )}
        </svg>
      </button>

      {/* Expanded panel when open */}
      {isExpanded && (
        <div className="expanded-panel">
          <div className="p-4 border-b">
            <h2 className="text-xl font-bold text-foreground">
              VoicePilot
            </h2>
          </div>

          <div className="p-4 flex flex-col space-y-2">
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
            <div className="flex items-center space-x-2">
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
                {listening ? "Listening..." : "Microphone idle"}
              </span>
            </div>

            {/* Transcript */}
            {transcript && (
              <div className="p-3 rounded-md bg-card text-sm text-foreground mb-2">
                <div>{transcript}</div>
              </div>
            )}

            {/* AI Status */}
            <div className="text-xs text-muted-foreground mb-3">
              {aiStatus}
            </div>

            {/* Current action */}
            {currentAction && (
              <div className="p-3 rounded-md bg-card/50 text-sm text-foreground mb-3">
                {currentAction}
              </div>
            )}

            {/* Waveform when listening */}
            {listening && (
              <div className="flex items-center justify-center h-6 space-x-1">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className={`h-3 w-1 rounded-md bg-${i === 1 ? "primary" : "muted-foreground"} transition-transform duration-500 ease-in-out ${
                      i === 0 ? "scale-80" : i === 1 ? "scale-100" : "scale-120"
                    }`}
                    style={{ transitionDelay: `${i * 100}ms` }}
                  />
                ))}
              </div>
            )}

            {/* Stop button when executing */}
            {state === "EXECUTING" || state === "WAITING_FOR_CONFIRMATION" ? (
              <button
                className="mt-2 w-full py-2 rounded-md bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition-colors"
                onClick={handleStop}
                aria-label="Stop current action"
              >
                STOP
              </button>
            ) : null}

            {/* Confirmation dialog */}
            {state === "WAITING_FOR_CONFIRMATION" ? (
              <div className="p-4 rounded-md bg-card/80 mb-3">
                <p className="text-sm text-foreground mb-3">
                  {currentAction || "Are you sure you want to proceed?"}
                </p>
                <div className="flex space-x-2">
                  <button
                    className="flex-1 py-2 rounded-md bg-gray-200 text-gray-700 text-sm font-medium hover:bg-gray-300 transition-colors"
                    onClick={() => handleConfirm(false)}
                    aria-label="Cancel action"
                  >
                    Cancel
                  </button>
                  <button
                    className="flex-1 py-2 rounded-md bg-green-600 text-white text-sm font-medium hover:bg-green-700 transition-colors"
                    onClick={() => handleConfirm(true)}
                    aria-label="Approve action"
                  >
                    Approve
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Mini mode - always visible */}
      {!isExpanded && (
        <div className="p-3 rounded-md bg-card text-sm text-foreground flex items-center justify-between">
          <span>
            {state === "LISTENING" ? "Listening..." : "VoicePilot"}
          </span>
          <span className="text-xs text-muted-foreground">
            {connectionStatus}
          </span>
        </div>
      )}
    </div>
  );
};