import { useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Sidebar } from "@/components/analyzer/Sidebar";
import { Navbar } from "@/components/analyzer/Navbar";
import { ShareModal } from "@/components/analyzer/ShareModal";
import { useSidebarResize } from "@/hooks/use-sidebar-resize";
import bgAsset from "@/assets/ui-background.avif.asset.json";
import { useWorkspace, action } from "./WorkspaceProvider";
import type { Chat } from "@/components/analyzer/types";

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const w = useWorkspace();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const sidebar = useSidebarResize();

  const chats: Chat[] = w.data.chats.map((c) => {
    const linkedFile = c.payload.fileId
      ? w.data.files.find((f) => f.id === c.payload.fileId)
      : undefined;
    return {
      id: c.id,
      title: c.title,
      messages: c.payload.messages ?? [],
      doc: linkedFile
        ? {
            id: linkedFile.id,
            name: linkedFile.title,
            size: linkedFile.payload.size ?? 0,
            type: linkedFile.payload.type ?? "csv",
          }
        : null,
      createdAt: c.created_at,
    };
  });

  const select = (id: string) => {
    w.setActiveChat(id);
    const chat = w.data.chats.find((c) => c.id === id);
    if (chat?.payload.fileId) {
      w.setSelectedFile(chat.payload.fileId);
    }
    setDrawer(false);
    void navigate({ to: "/", search: id ? { chat: id } : {} });
  };

  const onNew = () => {
    w.setActiveChat("");
    setDrawer(false);
    void navigate({ to: "/", search: {} });
  };

  const sidebarProps = {
    chats,
    activeId: w.activeChat,
    onSelect: select,
    onNew,
    onRename: (id: string, title: string) => {
      const chat = w.data.chats.find((c) => c.id === id);
      if (chat) void action(() => w.save("chats", title, chat.payload, id));
    },
    onDuplicate: (id: string) => {
      const chat = w.data.chats.find((c) => c.id === id);
      if (chat) void action(() => w.save("chats", `${chat.title} (copy)`, chat.payload));
    },
    onDelete: (id: string) => void action(() => w.remove("chats", id), "Chat deleted"),
    onShare: () => setShareOpen(true),
    onNavigate: () => setDrawer(false),
  };

  return (
    <TooltipProvider delayDuration={300}>
      <div className="app-bg" aria-hidden>
        <div className="app-bg-aurora" />
        <div className="app-bg-sweep" />
        <div className="app-bg-grid" style={{ backgroundImage: `url(${bgAsset.url})` }} />
        <div className="app-bg-orb o1" />
        <div className="app-bg-orb o2" />
        <div className="app-bg-orb o3" />
        <div className="app-bg-vignette" />
      </div>
      <div className="relative z-10 flex h-dvh p-2 md:p-6">
        <div className="app-frame relative flex min-h-0 flex-1 gap-4 overflow-hidden rounded-[28px] border border-border p-0 text-foreground shadow-2xl md:p-3">
          <div className="frame-glow" />
          <div className="frame-glow-2" />
          <div className="relative hidden md:flex">
            <Sidebar
              {...sidebarProps}
              collapsed={collapsed}
              onToggle={() => setCollapsed((v) => !v)}
              width={sidebar.width}
              resizing={sidebar.dragging}
              onResizeStart={sidebar.begin}
              onResizeReset={sidebar.reset}
              onResizeNudge={sidebar.nudge}
            />
          </div>
          <Sheet open={drawer} onOpenChange={setDrawer}>
            <SheetContent side="left" className="glass w-[290px] border-border bg-background p-2">
              <SheetTitle className="sr-only">Workspace</SheetTitle>
              <Sidebar {...sidebarProps} collapsed={false} />
            </SheetContent>
          </Sheet>
          <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            <Navbar onMenu={() => setDrawer(true)} onHome={onNew} />
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" data-page-scroll>
              {children}
            </div>
          </main>
        </div>
      </div>
      <ShareModal open={shareOpen} onOpenChange={setShareOpen} />
    </TooltipProvider>
  );
}
