import {
  Code2,
  FileDown,
  FilePlus2,
  FolderOpen,
  Info,
  Minimize2,
  Monitor,
  Moon,
  Redo2,
  Save,
  Settings,
  Sparkles,
  Sun,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { getFileBaseName } from "@/hooks/useDocument";
import type { ThemeMode } from "@/hooks/useTheme";
import type { TranslationDict } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface ToolbarProps {
  t: TranslationDict;
  activeFile: string | null;
  isDirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  theme: ThemeMode;
  hasUpdateAvailable: boolean;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onFormat: () => void;
  onMinify: () => void;
  onGenerate: () => void;
  onCycleTheme: () => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
}

export function Toolbar({
  t,
  activeFile,
  isDirty,
  canUndo,
  canRedo,
  theme,
  hasUpdateAvailable,
  onNew,
  onOpen,
  onSave,
  onSaveAs,
  onUndo,
  onRedo,
  onFormat,
  onMinify,
  onGenerate,
  onCycleTheme,
  onOpenSettings,
  onOpenAbout,
}: ToolbarProps) {
  const fileName = getFileBaseName(activeFile) ?? t.statusUnsaved;

  const ThemeIcon =
    theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  const themeTitle =
    theme === "dark"
      ? `${t.themeLabel}: ${t.themeDark}`
      : theme === "light"
        ? `${t.themeLabel}: ${t.themeLight}`
        : `${t.themeLabel}: ${t.themeSystem}`;

  return (
    <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3">
      <div className="flex min-w-0 items-center gap-1.5">
        <div
          className="mr-1.5 flex min-w-0 max-w-[220px] items-center gap-2 rounded-md bg-muted/60 px-2.5 py-1 text-xs font-medium"
          title={activeFile ?? t.statusUnsaved}
        >
          <img
            src="/app-icon.png"
            alt=""
            className="h-4 w-4 shrink-0 rounded-sm"
            draggable={false}
          />
          <span className="truncate">{fileName}</span>
          {isDirty ? (
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-amber-500"
              title={t.statusModified}
              aria-label={t.statusModified}
            />
          ) : null}
        </div>

        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={onNew}
          title={`${t.newFile} (⌘N)`}
        >
          <FilePlus2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t.newFile}</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={onOpen}
          title={`${t.open} (⌘O)`}
        >
          <FolderOpen className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t.open}</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={onSave}
          title={`${t.save} (⌘S)`}
        >
          <Save className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t.save}</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={onSaveAs}
          title={`${t.saveAs} (⇧⌘S)`}
        >
          <FileDown className="h-3.5 w-3.5" />
          <span className="hidden md:inline">{t.saveAs}</span>
        </Button>

        <div className="mx-1 h-4 w-[1px] bg-border" />

        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={onUndo}
          disabled={!canUndo}
          title={`${t.undo} (⌘Z)`}
          aria-label={t.undo}
        >
          <Undo2 className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={onRedo}
          disabled={!canRedo}
          title={`${t.redo} (⇧⌘Z)`}
          aria-label={t.redo}
        >
          <Redo2 className="h-3.5 w-3.5" />
        </Button>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          className="h-7 px-2.5 text-xs"
          onClick={onFormat}
          title={`${t.format} (⇧⌘F)`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {t.format}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-7 px-2.5 text-xs"
          onClick={onMinify}
          title={`${t.minify} (⇧⌘M)`}
        >
          <Minimize2 className="h-3.5 w-3.5" />
          {t.minify}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-7 px-2.5 text-xs"
          onClick={onGenerate}
        >
          <Code2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t.generate}</span>
        </Button>

        <div className="mx-1 h-4 w-[1px] bg-border" />

        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={onCycleTheme}
          title={themeTitle}
          aria-label={themeTitle}
        >
          <ThemeIcon className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-7 w-7"
          onClick={onOpenSettings}
          title={`${t.settings} (⌘,)`}
          aria-label={t.settings}
        >
          <Settings className="h-3.5 w-3.5" />
          {hasUpdateAvailable ? (
            <span
              className={cn(
                "absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-blue-500",
              )}
            />
          ) : null}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={onOpenAbout}
          title={t.about}
          aria-label={t.about}
        >
          <Info className="h-3.5 w-3.5" />
        </Button>
      </div>
    </header>
  );
}
