"use client";

import React, { use } from "react";
import { ChatView } from "@/components/workspace/ChatView";
import { CanvasPanel } from "@/components/workspace/CanvasPanel";

export default function ConversationChatPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  return (
    <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
      <ChatView conversationId={id} />
      <CanvasPanel />
    </div>
  );
}
