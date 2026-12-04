import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, Lightbulb, Menu, Settings } from "lucide-react";
import logoIcon from "@/assets/logo-icon.png.asset.json";
import logoWordmark from "@/assets/logo-wordmark.png.asset.json";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useWorkspace } from "@/components/workspace/WorkspaceProvider";
import { ShareModal } from "./ShareModal";

export function Logo({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      onClick={onClick}
      className="flex h-auto items-center gap-2.5 px-1 py-1 hover:bg-transparent"
      aria-label="AI Data Storyteller — go to dashboard"
    >
      <img
        src={logoIcon.url}
        alt=""
        aria-hidden
        className="logo-mark size-9 shrink-0 object-contain"
      />
      <img
        src={logoWordmark.url}
        alt="AI Data Storyteller"
        className="h-7 w-auto max-w-[110px] object-contain object-left"
      />
    </Button>
  );
}

export function Navbar({ onMenu, onHome }: { onMenu: () => void; onHome: () => void }) {
  const w = useWorkspace();
  const [help, setHelp] = useState(false);
  const [settings, setSettings] = useState(false);
  const [share, setShare] = useState(false);

  return (
    <header className="relative flex h-16 shrink-0 items-center justify-between gap-2 px-3 md:justify-end md:px-8">
      <div className="flex items-center gap-1 md:hidden">
        <Button variant="ghost" size="icon" onClick={onMenu} aria-label="Open chats">
          <Menu />
        </Button>
        <Logo onClick={onHome} />
      </div>
      <nav className="mr-4 hidden items-center gap-5 text-sm md:flex">
        <Button variant="link" onClick={onHome}>
          Dashboard
        </Button>
        <Link to="/files" className="text-muted-foreground hover:text-primary">
          Library
        </Link>
        <Link to="/reports" className="text-muted-foreground hover:text-primary">
          Data Stories
        </Link>
        <Button variant="ghost" onClick={() => setHelp(true)}>
          Help &amp; Support
        </Button>
        <Button variant="ghost" onClick={() => setShare(true)}>
          Share
        </Button>
      </nav>
      <div className="flex shrink-0 items-center gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              className="hidden rounded-full bg-elevated/70 md:flex"
              aria-label="Tips"
              onClick={() => setHelp(true)}
            >
              <Lightbulb />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Help &amp; Support</TooltipContent>
        </Tooltip>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="hidden rounded-full bg-elevated/70 md:flex"
              aria-label="Notifications"
            >
              <Bell />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72">
            <DropdownMenuLabel>Recent activity</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {w.data.analyses.slice(0, 5).map((a) => (
              <DropdownMenuItem key={a.id} asChild>
                <Link to="/history" className="truncate">
                  {a.title} · {a.payload.status ?? "Completed"}
                </Link>
              </DropdownMenuItem>
            ))}
            {!w.data.analyses.length && (
              <div className="p-3 text-xs text-muted-foreground">No analysis activity yet.</div>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Settings"
          className="hidden rounded-full bg-elevated/70 md:flex"
          onClick={() => setSettings(true)}
        >
          <Settings />
        </Button>
        <Button
          aria-label="Workspace profile"
          size="icon"
          onClick={() => setSettings(true)}
          className="rounded-full bg-gradient-accent text-xs font-semibold text-primary-foreground"
        >
          AI
        </Button>
      </div>
      <ShareModal open={share} onOpenChange={setShare} />
      <Dialog open={settings} onOpenChange={setSettings}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Workspace Settings</DialogTitle>
            <DialogDescription>AI Data Storyteller · Modular Analytics Workspace</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm text-muted-foreground">
            <div className="rounded-lg border border-border bg-surface p-3">
              <div className="text-xs uppercase tracking-wide text-subtle">Active Analysis Engine</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="font-medium text-foreground">{w.activeProvider.name}</span>
                <span className="rounded bg-primary/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-primary">
                  {w.activeProvider.mode === "calculated" ? "Calculated" : "AI-Assisted"}
                </span>
              </div>
              <p className="mt-1 text-xs text-subtle">
                {w.activeProvider.mode === "calculated"
                  ? "All statistics, data stories, charts, and Q&A answers are computed directly from your uploaded datasets with no external API key required."
                  : "External AI narrative explanations are active alongside server-computed statistics."}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-surface p-3">
              <div className="text-xs uppercase tracking-wide text-subtle">Workspace Summary</div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="font-display text-lg text-foreground">{w.data.files.length}</div>
                  <div className="text-xs">Files</div>
                </div>
                <div>
                  <div className="font-display text-lg text-foreground">{w.data.reports.length}</div>
                  <div className="text-xs">Stories</div>
                </div>
                <div>
                  <div className="font-display text-lg text-foreground">{w.data.chats.length}</div>
                  <div className="text-xs">Chats</div>
                </div>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Help &amp; Support</DialogTitle>
            <DialogDescription>AI Data Storyteller</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>
              Supported formats: CSV, XLSX, XLS, PDF, DOCX, and TXT up to 20 MB. Files are parsed and profiled on the server to compute exact column statistics, correlations, trends, and outliers.
            </p>
            <p>
              Upload a dataset to immediately generate an AI Data Story, ask natural-language questions backed by numerical evidence, or explore interactive charts in the Data Visualizer.
            </p>
            <p>
              Excel workbooks automatically parse the first non-empty worksheet. Scanned image-only PDFs require selectable text before analysis.
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </header>
  );
}
