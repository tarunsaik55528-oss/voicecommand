/* Socket.io client for real-time communication with desktop agent */
import { useEffect, useState } from "react";
import { io, Socket } from "socket.io-client";

type SocketEvent =
  | "connect"
  | "disconnect"
  | "connect_error"
  | "status"
  | "transcript"
  | "task_step"
  | "error"
  | "completed";

interface SocketMessage {
  type: string;
  state?: string;
  aiStatus?: string;
  currentAction?: string;
  text?: string;
  step?: string;
  completed?: boolean;
  error?: string;
}

interface SocketOptions {
  agentUrl?: string;
  reconnectAttempts?: number;
  reconnectDelay?: number;
}

export const useSocket = (): Socket | null => {
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    // Read env var at runtime - NEXT_PUBLIC_* are available in the browser
    // but we need to handle the case where process.env may not be fully initialized
    const agentUrl =
      typeof process !== "undefined" && process.env
        ? process.env.NEXT_PUBLIC_AGENT_URL || "http://localhost:3001"
        : "http://localhost:3001";

    const newSocket = io(agentUrl, {
      reconnectionAttempts: 5,
      reconnectionDelay: 2000,
      timeout: 10000,
      transports: ["websocket", "polling"],
    });

    setSocket(newSocket);

    // Connection events
    newSocket.on("connect", () => {
      console.log("Connected to desktop agent");
    });

    newSocket.on("disconnect", () => {
      console.log("Disconnected from desktop agent");
    });

    newSocket.on("connect_error", (error) => {
      console.error("Connection error:", error);
    });

    // Custom events
    newSocket.on("status", (data: { state: string; aiStatus: string }) => {
      // Status update from agent
    });

    newSocket.on("transcript", (data: { text: string }) => {
      // Transcript update
    });

    newSocket.on("task_step", (data: { step: string; completed: boolean }) => {
      // Task step progress
    });

    newSocket.on("error", (data: { message: string }) => {
      console.error("Agent error:", data.message);
    });

    newSocket.on("completed", (data: { task: string }) => {
      console.log("Task completed:", data.task);
    });

    // Return cleanup
    return () => {
      newSocket.disconnect();
      newSocket.close();
    };
  }, []);

  return socket;
};