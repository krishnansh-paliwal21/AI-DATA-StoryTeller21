import { useState } from "react";
import { Search, Sparkles, SquarePen, Copy, MessageSquare, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Pencil, Plus, Share2, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { SIDEBAR_MAX, SIDEBAR_MIN } from "@/hooks/use-sidebar-resize";
import type { Chat } from "./types";
import { Logo } from "./Navbar";
import { WorkspaceNav } from "@/components/workspace/WorkspaceNav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Props = {
  chats: Chat[];
  activeId: string;
  collapsed: boolean;
  onToggle?: () => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, title: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onShare: () => void;
  onNavigate?: () => void;
  width?: number;
  resizing?: boolean;
  onResizeStart?: (clientX: number) => void;
  onResizeReset?: () => void;
  onResizeNudge?: (delta: number) => void;
};

export function Sidebar({ chats, activeId, collapsed, onToggle, onSelect, onNew, onRename, onDuplicate, onDelete, onShare, width, resizing, onResizeStart, onResizeReset, onResizeNudge, onNavigate }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);

  if (collapsed) {
    return (
      <aside className="flex w-14 shrink-0 flex-col items-center gap-2 glass rounded-3xl border border-border bg-sidebar py-3">
        <Tooltip><TooltipTrigger asChild>
          <Button variant="ghost" onClick={onToggle} aria-label="Expand sidebar" className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-hover hover:text-foreground"><PanelLeftOpen className="size-4" /></Button>
        </TooltipTrigger><TooltipContent side="right">Expand</TooltipContent></Tooltip>
        <Tooltip><TooltipTrigger asChild>
          <Button variant="ghost" onClick={onNew} aria-label="New chat" className="grid size-9 place-items-center rounded-lg bg-primary/15 text-primary hover:bg-primary/25"><Plus className="size-4" /></Button>
        </TooltipTrigger><TooltipContent side="right">New Chat</TooltipContent></Tooltip>
        <div className="flex-1 overflow-y-auto"><WorkspaceNav collapsed onSelect={onNavigate}/></div>
      </aside>
    );
  }

  return (
    <aside
      style={{ width: width ?? "100%" }}
      className={cn(
        "relative flex h-full shrink-0 flex-col overflow-hidden rounded-3xl glass border border-border bg-sidebar",
        !resizing && "transition-[width] duration-200 ease-out",
      )}
    >
      {onResizeStart && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          aria-valuenow={width ?? 0}
          aria-valuemin={SIDEBAR_MIN}
          aria-valuemax={SIDEBAR_MAX}
          tabIndex={0}
          onPointerDown={(e) => { e.preventDefault(); onResizeStart(e.clientX); }}
          onDoubleClick={() => onResizeReset?.()}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") { e.preventDefault(); onResizeNudge?.(-16); }
            else if (e.key === "ArrowRight") { e.preventDefault(); onResizeNudge?.(16); }
            else if (e.key === "Home") { e.preventDefault(); onResizeReset?.(); }
          }}
          className="group absolute inset-y-0 right-0 z-20 w-3 cursor-col-resize outline-none"
        >
          <span className={cn("absolute right-0 top-1/2 h-12 w-[3px] -translate-y-1/2 rounded-full transition-colors", resizing ? "bg-primary/80" : "bg-transparent group-hover:bg-primary/45 group-focus-visible:bg-primary/70")} />
        </div>
      )}
      <div className="flex items-center justify-between px-4 pt-4 pb-5">
        <Logo onClick={() => onSelect(chats[0]?.id ?? "")} />
        <div className="flex items-center gap-0.5">
        <Button variant="ghost" onClick={() => setSearching(v=>!v)} aria-label="Search chats" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground"><Search className="size-4" /></Button>
        {onToggle && (
          <Tooltip><TooltipTrigger asChild>
            <Button variant="ghost" onClick={onToggle} aria-label="Collapse sidebar" className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground"><PanelLeftClose className="size-4" /></Button>
          </TooltipTrigger><TooltipContent side="right">Collapse</TooltipContent></Tooltip>
        )}
        </div>
      </div>
      <div className="px-3">
        <Button variant="ghost" onClick={onNew} className="relative flex w-full items-center gap-2.5 overflow-hidden rounded-xl border border-border bg-gradient-to-r from-elevated to-transparent px-4 py-3 text-sm font-medium text-primary transition hover:from-hover after:absolute after:inset-x-6 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:via-primary after:to-transparent">
          <SquarePen className="size-4" /> New Chat
        </Button>
      </div>
      <nav className="mt-5 flex-1 overflow-y-auto px-2 pb-4">
        <WorkspaceNav onSelect={onNavigate}/>
        <div className="mt-5 px-2 pb-2 text-[10px] tracking-wide text-subtle">RECENT CONVERSATIONS</div>
        {searching && <Input autoFocus aria-label="Search chats" placeholder="Search chats…" value={search} onChange={e=>setSearch(e.target.value)} className="mb-2"/>}
        {chats.filter(c=>c.title.toLowerCase().includes(search.toLowerCase())).slice(0,12).map((c) => (
          <div
            key={c.id}
            className={cn(
              "group flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors",
              c.id === activeId ? "bg-elevated text-foreground" : "text-muted-foreground hover:bg-hover hover:text-foreground",
            )}
          >
            <MessageSquare className={cn("size-4 shrink-0", c.id === activeId && "text-primary")} />
            {editing === c.id ? (
              <input
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => { if (draft.trim()) onRename(c.id, draft.trim()); setEditing(null); }}
                onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setEditing(null); }}
                className="min-w-0 flex-1 rounded bg-elevated px-1 text-sm text-foreground outline-none ring-1 ring-primary"
              />
            ) : (
              <Button variant="ghost" onClick={() => onSelect(c.id)} className="min-w-0 flex-1 truncate text-left">{c.title}</Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" aria-label="Chat options" className="grid size-6 place-items-center rounded opacity-0 transition hover:bg-elevated group-hover:opacity-100 data-[state=open]:opacity-100">
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-40">
                <DropdownMenuItem onClick={() => { setDraft(c.title); setEditing(c.id); }}><Pencil /> Rename</DropdownMenuItem>
                <DropdownMenuItem onClick={() => onDuplicate(c.id)}><Copy /> Duplicate</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => onDelete(c.id)}><Trash2 /> Delete</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ))}
      </nav>
    </aside>
  );
}
