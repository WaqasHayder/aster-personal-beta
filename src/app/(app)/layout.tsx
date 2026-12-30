"use client";

import React from "react";
import { WorkspaceProvider } from "@/components/workspace/WorkspaceProvider";
import { Sidebar } from "@/components/workspace/Sidebar";
import { TopBar } from "@/components/workspace/TopBar";
import { SearchModal } from "@/components/workspace/SearchModal";

export default function AppWorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <WorkspaceProvider>
      <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-main)] text-[var(--text-primary)]">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0 h-dvh overflow-hidden">
          <TopBar />
          <main className="flex-1 flex min-h-0 overflow-hidden relative">
            {children}
          </main>
        </div>
        <SearchModal />
      </div>
    </WorkspaceProvider>
  );
}
