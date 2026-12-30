"use client";

import React from "react";
import { ChatView } from "@/components/workspace/ChatView";
import { CanvasPanel } from "@/components/workspace/CanvasPanel";

export default function NewChatPage() {
  return (
    <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
      <ChatView />
      <CanvasPanel />
    </div>
  );
}
