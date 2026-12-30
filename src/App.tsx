import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { AlertCircle, CheckCircle2, FileUp } from "lucide-react";
import {
  AboutDialog,
  SettingsDialog,
  TypeGeneratorDialog,
  UnsavedChangesDialog,
} from "@/components/Dialogs";
import { EditorPane } from "@/components/EditorPane";
import {
  NodeContextMenu,
  type ContextMenuTarget,
} from "@/components/NodeContextMenu";
import { Toolbar } from "@/components/Toolbar";
import { TreePane } from "@/components/TreePane";
import { Badge } from "@/components/ui/badge";
import {
  getFileBaseName,
  openFileFromBrowser,
  saveFileToBrowser,
  useDocument,
} from "@/hooks/useDocument";
import {
  INPUT_HISTORY_EVENT,
  type InputHistoryAction,
} from "@/hooks/useFieldHistory";
import { useTheme, type ThemeMode } from "@/hooks/useTheme";
import { useUpdateCheck } from "@/hooks/useUpdateCheck";
import {
  getInitialLocale,
  persistLocale,
  translations,
  type Locale,
} from "@/lib/i18n";
import {
  deleteJsonAtPath,
  encodePathId,
  formatJsonPath,
  getJsonAtPath,
  isAncestorOrSelfPath,
  ROOT_PATH,
  ROOT_PATH_ID,
  setJsonAtPath,
  type JsonPath,
} from "@/lib/json-path";
import {
  parseLosslessJson,
  stringifyLosslessJson,
  type JsonValue,
} from "@/lib/lossless-json";
import { buildTreeModel, type JsonTreeNode } from "@/lib/tree-model";
import { cn } from "@/lib/utils";

const INDENT_STORAGE_KEY = "json-handle.indent";
const SPLIT_STORAGE_KEY = "json-handle.split";

function readInitialIndent(): 2 | 4 {
  try {
    const val = window.localStorage.getItem(INDENT_STORAGE_KEY);
    if (val === "4") return 4;
  } catch {
    // ignore
  }
  return 2;
}

function readInitialSplit(): number {
  try {
    const val = Number(window.localStorage.getItem(SPLIT_STORAGE_KEY));
    if (Number.isFinite(val) && val >= 25 && val <= 75) {
      return val;
    }
  } catch {
    // ignore
  }
  return 48;
}

function isMinifiedSource(text: string): boolean {
  let start = 0;
  let end = text.length;
  while (start < end && text.charCodeAt(start) <= 32) start += 1;
  while (end > start && text.charCodeAt(end - 1) <= 32) end -= 1;
  const nl = text.indexOf("\n", start);
  return nl === -1 || nl >= end;
}

function getSecondaryEditableTarget(
  primaryEditor: HTMLTextAreaElement | null,
): HTMLElement | null {
  const active = document.activeElement;
  if (!active || active === primaryEditor) {
    return null;
  }
  if (
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement
  ) {
    return !active.readOnly && !active.disabled ? active : null;
  }
  if (active instanceof HTMLElement && active.isContentEditable) {
    return active;
  }
  return null;
}

function dispatchSecondaryInputHistory(
  target: HTMLElement,
  action: InputHistoryAction,
): void {
  const event = new CustomEvent<InputHistoryAction>(INPUT_HISTORY_EVENT, {
    detail: action,
    cancelable: true,
  });
  target.dispatchEvent(event);
  if (!event.defaultPrevented) {
    document.execCommand(action);
  }
}

export default function App() {
  const [locale, setLocaleState] = useState<Locale>(getInitialLocale);
  const t = translations[locale];

  const { theme, setTheme } = useTheme();
  const [indentSize, setIndentSizeState] = useState<2 | 4>(readInitialIndent);
  const [splitPercent, setSplitPercent] = useState<number>(readInitialSplit);

  const {
    source,
    debouncedSource,
    activeFile,
    parseState,
    isDirty,
    canUndo,
    canRedo,
    updateSourceFromTyping,
    commitTransformation,
    loadDocument,
    markSaved,
    undo,
    redo,
  } = useDocument();

  const [status, setStatus] = useState<string>("");
  const statusTimerRef = useRef<number | null>(null);

  const flashStatus = useCallback((msg: string, autoClearMs = 0) => {
    setStatus(msg);
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
      statusTimerRef.current = null;
    }
    if (autoClearMs > 0) {
      statusTimerRef.current = window.setTimeout(() => {
        setStatus("");
      }, autoClearMs);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  const { updateCheck, checkForUpdates } = useUpdateCheck(flashStatus);

  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const nodeEditorTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  const treeModel = useMemo(
    () => (parseState.valid ? buildTreeModel(parseState.value) : null),
    [parseState],
  );

  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () =>
      new Set(
        treeModel ? treeModel.defaultExpandedIds : [ROOT_PATH_ID],
      ),
  );
  const [selectedPath, setSelectedPath] = useState<JsonPath | null>(null);
  const [isNodeEditorOpen, setIsNodeEditorOpen] = useState<boolean>(true);
  const [contextMenu, setContextMenu] = useState<ContextMenuTarget | null>(
    null,
  );

  const [showGenerator, setShowGenerator] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);

  const selectedNodeId = selectedPath ? encodePathId(selectedPath) : null;

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    persistLocale(next);
  };

  const setIndentSize = (next: 2 | 4) => {
    setIndentSizeState(next);
    try {
      window.localStorage.setItem(INDENT_STORAGE_KEY, String(next));
    } catch {
      // ignore
    }
  };

  const cycleTheme = () => {
    const order: ThemeMode[] = ["system", "light", "dark"];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
  };

  const focusSearch = useCallback(() => {
    searchInputRef.current?.focus();
    searchInputRef.current?.select();
  }, []);

  const handleJumpToError = useCallback(() => {
    const el = editorRef.current;
    if (!el || parseState.valid || parseState.errorOffset === null) return;
    const offset = parseState.errorOffset;
    el.focus();
    el.setSelectionRange(offset, Math.min(source.length, offset + 1));
    if (parseState.errorLine !== null) {
      el.scrollTop = Math.max(0, (parseState.errorLine - 5) * 21);
    }
  }, [parseState, source.length]);

  const resolveCurrentParseState = useCallback(
    () =>
      source === debouncedSource ? parseState : parseLosslessJson(source),
    [debouncedSource, parseState, source],
  );

  const applyFormatOrMinify = useCallback(
    (space?: number) => {
      const result = resolveCurrentParseState();
      if (!result.valid) {
        flashStatus(`${t.statusInvalid}: ${result.error}`);
        return;
      }
      const formatted = stringifyLosslessJson(result.value, space);
      commitTransformation(formatted);
      flashStatus(
        space === undefined ? t.minifiedJson : t.formattedJson,
        2400,
      );
    },
    [commitTransformation, flashStatus, resolveCurrentParseState, t],
  );

  const openDocumentContents = useCallback(
    (contents: string, filePath: string | null) => {
      loadDocument(contents, filePath);
      const parsed = parseLosslessJson(contents);
      if (parsed.valid) {
        const nextModel = buildTreeModel(parsed.value);
        setExpandedIds(new Set(nextModel.defaultExpandedIds));
      } else {
        setExpandedIds(new Set([ROOT_PATH_ID]));
      }
      setSelectedPath(null);
      flashStatus(
        filePath
          ? `${t.openedFile} ${getFileBaseName(filePath)}`
          : t.statusReady,
        2400,
      );
    },
    [flashStatus, loadDocument, t],
  );

  const performSave = useCallback(
    async (forceSaveAs = false): Promise<boolean> => {
      const result = resolveCurrentParseState();
      if (!result.valid) {
        flashStatus(`${t.cannotSaveInvalid}: ${result.error}`);
        return false;
      }

      // Preserve user's current formatting (e.g. minified or custom whitespace) verbatim!
      const contentsToWrite = source;

      try {
        if ("__TAURI_INTERNALS__" in window) {
          const [{ save }, { writeTextFile }] = await Promise.all([
            import("@tauri-apps/plugin-dialog"),
            import("@tauri-apps/plugin-fs"),
          ]);
          const targetPath =
            !forceSaveAs && activeFile
              ? activeFile
              : await save({
                  defaultPath: activeFile ?? "data.json",
                  filters: [{ name: "JSON", extensions: ["json"] }],
                });

          if (!targetPath || Array.isArray(targetPath)) {
            return false;
          }

          await writeTextFile(targetPath, contentsToWrite);
          markSaved(contentsToWrite, targetPath);
          flashStatus(
            `${t.savedFile} ${getFileBaseName(targetPath)}`,
            2400,
          );
          return true;
        }

        const fallbackName = getFileBaseName(activeFile) ?? "data.json";
        saveFileToBrowser(contentsToWrite, fallbackName);
        markSaved(contentsToWrite, fallbackName);
        flashStatus(`${t.savedFile} ${fallbackName}`, 2400);
        return true;
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Save failed";
        flashStatus(`Save failed: ${msg}`);
        return false;
      }
    },
    [activeFile, flashStatus, markSaved, resolveCurrentParseState, source, t],
  );

  const guardUnsaved = useCallback(
    (action: () => void) => {
      if (!isDirty) {
        action();
        return;
      }
      setPendingAction(() => action);
    },
    [isDirty],
  );

  const handleNewFile = useCallback(() => {
    guardUnsaved(() => {
      openDocumentContents("{\n  \n}", null);
      window.requestAnimationFrame(() => {
        editorRef.current?.focus();
        editorRef.current?.setSelectionRange(4, 4);
      });
    });
  }, [guardUnsaved, openDocumentContents]);

  const handleOpenFile = useCallback(async () => {
    const runOpen = async () => {
      try {
        if ("__TAURI_INTERNALS__" in window) {
          const [{ open }, { readTextFile }] = await Promise.all([
            import("@tauri-apps/plugin-dialog"),
            import("@tauri-apps/plugin-fs"),
          ]);
          const selected = await open({
            multiple: false,
            directory: false,
            filters: [{ name: "JSON", extensions: ["json", "txt", "jsonl"] }],
          });
          if (!selected || Array.isArray(selected)) return;
          const text = await readTextFile(selected);
          openDocumentContents(text, selected);
          return;
        }

        const browserFile = await openFileFromBrowser();
        if (!browserFile) return;
        openDocumentContents(browserFile.text, browserFile.name);
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Open failed";
        flashStatus(`Open failed: ${msg}`);
      }
    };

    guardUnsaved(() => {
      void runOpen();
    });
  }, [flashStatus, guardUnsaved, openDocumentContents]);

  const handleUndo = useCallback(() => {
    if (undo()) {
      flashStatus(t.undo, 1600);
    }
  }, [flashStatus, t.undo, undo]);

  const handleRedo = useCallback(() => {
    if (redo()) {
      flashStatus(t.redo, 1600);
    }
  }, [flashStatus, redo, t.redo]);

  const handleMenuUndo = useCallback(() => {
    const secondary = getSecondaryEditableTarget(editorRef.current);
    if (secondary) {
      dispatchSecondaryInputHistory(secondary, "undo");
      return;
    }
    handleUndo();
  }, [handleUndo]);

  const handleMenuRedo = useCallback(() => {
    const secondary = getSecondaryEditableTarget(editorRef.current);
    if (secondary) {
      dispatchSecondaryInputHistory(secondary, "redo");
      return;
    }
    handleRedo();
  }, [handleRedo]);

  const handleExpandAll = useCallback(() => {
    if (!treeModel) return;
    setExpandedIds(new Set(treeModel.branchIds));
    flashStatus(t.expandAll, 1600);
  }, [flashStatus, t.expandAll, treeModel]);

  const handleCollapseAll = useCallback(() => {
    setExpandedIds((prev) =>
      prev.size === 1 && prev.has(ROOT_PATH_ID)
        ? new Set()
        : new Set([ROOT_PATH_ID]),
    );
    flashStatus(t.collapseAll, 1600);
  }, [flashStatus, t.collapseAll]);

  const handleToggleExpand = useCallback((nodeId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  }, []);

  const handleCopyPath = useCallback(
    async (path: JsonPath) => {
      const formatted = formatJsonPath(path);
      await navigator.clipboard.writeText(formatted);
      flashStatus(`${t.copiedPath}: ${formatted}`, 2000);
    },
    [flashStatus, t.copiedPath],
  );

  const handleCopyKey = useCallback(
    async (node: JsonTreeNode) => {
      await navigator.clipboard.writeText(node.keyText);
      flashStatus(`${t.copiedKey}: ${node.keyText}`, 2000);
    },
    [flashStatus, t.copiedKey],
  );

  const handleCopyValue = useCallback(
    async (node: JsonTreeNode) => {
      const text =
        typeof node.value === "string"
          ? node.value
          : stringifyLosslessJson(node.value, indentSize);
      await navigator.clipboard.writeText(text);
      flashStatus(`${t.copiedValue}: ${formatJsonPath(node.path)}`, 2000);
    },
    [flashStatus, indentSize, t.copiedValue],
  );

  const handleCopyCompact = useCallback(
    async (node: JsonTreeNode) => {
      const text = stringifyLosslessJson(node.value);
      await navigator.clipboard.writeText(text);
      flashStatus(`${t.copiedValue}: ${formatJsonPath(node.path)}`, 2000);
    },
    [flashStatus, t.copiedValue],
  );

  const handleApplyNodeEdit = useCallback(
    (path: JsonPath, nextValue: JsonValue) => {
      if (!parseState.valid) return;
      const result = setJsonAtPath(parseState.value, path, nextValue);
      if (!result.ok) {
        flashStatus(`Edit failed: ${result.error}`);
        return;
      }
      const nextSource = stringifyLosslessJson(
        result.value,
        isMinifiedSource(source) ? undefined : indentSize,
      );
      commitTransformation(nextSource);
      flashStatus(
        `${t.updatedNode} ${formatJsonPath(path)} ${t.undoHint}`,
        2800,
      );
    },
    [commitTransformation, flashStatus, indentSize, parseState, source, t],
  );

  const handleDeleteNode = useCallback(
    (node: JsonTreeNode) => {
      if (!parseState.valid || node.depth === 0) return;
      const result = deleteJsonAtPath(parseState.value, node.path);
      if (!result.ok) {
        flashStatus(`Delete failed: ${result.error}`);
        return;
      }
      const nextSource = stringifyLosslessJson(
        result.value,
        isMinifiedSource(source) ? undefined : indentSize,
      );
      commitTransformation(nextSource);
      if (selectedPath && isAncestorOrSelfPath(node.path, selectedPath)) {
        setSelectedPath(null);
      }
      flashStatus(
        `${t.deletedNode} ${formatJsonPath(node.path)} ${t.undoHint}`,
        3200,
      );
    },
    [
      commitTransformation,
      flashStatus,
      indentSize,
      parseState,
      selectedPath,
      source,
      t,
    ],
  );

  // Menu actions & Tauri window event bridges
  const actionsRef = useRef<Record<string, () => void>>({});
  const tauriBridgeRef = useRef<{
    isDirty: boolean;
    flashStatus: (msg: string, autoClearMs?: number) => void;
    guardUnsaved: (action: () => void) => void;
    openDocumentContents: (contents: string, filePath: string | null) => void;
  }>({
    isDirty,
    flashStatus,
    guardUnsaved,
    openDocumentContents,
  });

  useEffect(() => {
    tauriBridgeRef.current = {
      isDirty,
      flashStatus,
      guardUnsaved,
      openDocumentContents,
    };
    actionsRef.current = {
      file_new: handleNewFile,
      file_open: () => void handleOpenFile(),
      file_save: () => void performSave(false),
      file_save_as: () => void performSave(true),
      edit_undo: handleMenuUndo,
      edit_redo: handleMenuRedo,
      edit_search: focusSearch,
      edit_format: () => applyFormatOrMinify(indentSize),
      edit_minify: () => applyFormatOrMinify(),
      edit_validate: () => {
        const res = resolveCurrentParseState();
        flashStatus(
          res.valid ? t.jsonIsValid : `${t.statusInvalid}: ${res.error}`,
          2600,
        );
      },
      view_expand: handleExpandAll,
      view_collapse: handleCollapseAll,
      app_about: () => setShowAbout(true),
      app_check_updates: () => {
        setShowSettings(true);
        void checkForUpdates();
      },
      app_settings: () => setShowSettings(true),
    };
  });

  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    let cancelled = false;
    let unlistenMenu: (() => void) | null = null;
    let unlistenDrop: (() => void) | null = null;
    let unlistenClose: (() => void) | null = null;

    listen<string>("menu-action", (event) => {
      actionsRef.current[event.payload]?.();
    }).then((fn) => {
      if (cancelled) {
        fn();
      } else {
        unlistenMenu = fn;
      }
    });

    import("@tauri-apps/api/window")
      .then(async ({ getCurrentWindow }) => {
        const win = getCurrentWindow();
        const dropUnlisten = await win.onDragDropEvent(async (event) => {
          if (event.payload.type === "over" || event.payload.type === "enter") {
            setIsDraggingFile(true);
          } else if (event.payload.type === "leave") {
            setIsDraggingFile(false);
          } else if (event.payload.type === "drop") {
            setIsDraggingFile(false);
            const droppedPath = event.payload.paths[0];
            if (!droppedPath) return;
            try {
              const { readTextFile } = await import("@tauri-apps/plugin-fs");
              const text = await readTextFile(droppedPath);
              tauriBridgeRef.current.guardUnsaved(() =>
                tauriBridgeRef.current.openDocumentContents(text, droppedPath),
              );
            } catch (err) {
              const msg = err instanceof Error ? err.message : "Drop failed";
              tauriBridgeRef.current.flashStatus(`Open failed: ${msg}`);
            }
          }
        });
        if (cancelled) {
          dropUnlisten();
          return;
        }
        unlistenDrop = dropUnlisten;

        const closeUnlisten = await win.onCloseRequested((event) => {
          if (tauriBridgeRef.current.isDirty) {
            event.preventDefault();
            setPendingAction(() => () => {
              void win.destroy();
            });
          }
        });
        if (cancelled) {
          closeUnlisten();
          return;
        }
        unlistenClose = closeUnlisten;
      })
      .catch(() => {
        // ignore in browser mode
      });

    return () => {
      cancelled = true;
      unlistenMenu?.();
      unlistenDrop?.();
      unlistenClose?.();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;
      const key = event.key.toLowerCase();

      if (key === "f" && !event.shiftKey && !event.altKey) {
        // Allow native browser find if focus is inside the raw source editor
        if (document.activeElement === editorRef.current) {
          return;
        }
        event.preventDefault();
        focusSearch();
        return;
      }

      if (key === "f" && event.shiftKey) {
        event.preventDefault();
        applyFormatOrMinify(indentSize);
        return;
      }

      if (key === "m" && event.shiftKey) {
        event.preventDefault();
        applyFormatOrMinify();
        return;
      }

      if (key === "s" && !event.altKey) {
        event.preventDefault();
        void performSave(event.shiftKey);
        return;
      }

      if (key === "o" && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        void handleOpenFile();
        return;
      }

      if (key === "n" && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        handleNewFile();
        return;
      }

      if (key === "," && !event.shiftKey) {
        event.preventDefault();
        setShowSettings(true);
        return;
      }

      if (key === "z" && !event.altKey) {
        if (getSecondaryEditableTarget(editorRef.current)) {
          return;
        }
        event.preventDefault();
        if (event.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    applyFormatOrMinify,
    focusSearch,
    handleNewFile,
    handleOpenFile,
    handleRedo,
    handleUndo,
    indentSize,
    performSave,
  ]);

  // Warn before closing browser tab if dirty
  useEffect(() => {
    if ("__TAURI_INTERNALS__" in window || !isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  // Resizable split divider
  const startSplitDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const container = splitContainerRef.current;
    if (!container) return;

    const onMove = (moveEvent: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.min(75, Math.max(25, Math.round(pct * 10) / 10));
      setSplitPercent(clamped);
      try {
        window.localStorage.setItem(SPLIT_STORAGE_KEY, String(clamped));
      } catch {
        // ignore
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.cursor = "";
    };

    document.body.style.cursor = "col-resize";
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // HTML5 File Drag & Drop (Browser & WebView fallback)
  const handleBrowserDrop = async (event: React.DragEvent<HTMLElement>) => {
    event.preventDefault();
    setIsDraggingFile(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    const text = await file.text();
    guardUnsaved(() => openDocumentContents(text, file.name));
  };

  // Generator target defaults to root when no node is selected
  const generatorTarget = useMemo((): {
    path: JsonPath;
    value: JsonValue | undefined;
  } => {
    if (!parseState.valid) {
      return { path: ROOT_PATH, value: undefined };
    }
    if (selectedPath) {
      const found = getJsonAtPath(parseState.value, selectedPath);
      if (found.found) {
        return { path: selectedPath, value: found.value };
      }
    }
    return { path: ROOT_PATH, value: parseState.value };
  }, [parseState, selectedPath]);

  const canSaveUnsavedDialog = useMemo(
    () => (pendingAction !== null ? resolveCurrentParseState().valid : false),
    [pendingAction, resolveCurrentParseState],
  );

  const topLevelSummary = useMemo(() => {
    if (!parseState.valid) return "invalid";
    const val = parseState.value;
    if (Array.isArray(val)) return `array · ${val.length} items`;
    if (val === null) return "null";
    if (typeof val === "object" && !("raw" in val)) {
      return `object · ${Object.keys(val).length} keys`;
    }
    return typeof val;
  }, [parseState]);

  return (
    <main
      className="relative flex h-full flex-col bg-background text-foreground"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) {
          event.preventDefault();
          setIsDraggingFile(true);
        }
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) {
          setIsDraggingFile(false);
        }
      }}
      onDrop={(event) => void handleBrowserDrop(event)}
    >
      <Toolbar
        t={t}
        activeFile={activeFile}
        isDirty={isDirty}
        canUndo={canUndo}
        canRedo={canRedo}
        theme={theme}
        hasUpdateAvailable={updateCheck.status === "available"}
        onNew={handleNewFile}
        onOpen={() => void handleOpenFile()}
        onSave={() => void performSave(false)}
        onSaveAs={() => void performSave(true)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onFormat={() => applyFormatOrMinify(indentSize)}
        onMinify={() => applyFormatOrMinify()}
        onGenerate={() => setShowGenerator(true)}
        onCycleTheme={cycleTheme}
        onOpenSettings={() => setShowSettings(true)}
        onOpenAbout={() => setShowAbout(true)}
      />

      {/* Split Workspace */}
      <section
        ref={splitContainerRef}
        style={
          {
            "--left-pane": `${splitPercent}%`,
          } as React.CSSProperties
        }
        className="flex min-h-0 flex-1 flex-col gap-2 p-2.5 lg:flex-row lg:gap-0"
      >
        <div className="min-h-0 flex-1 lg:w-[var(--left-pane)] lg:flex-none">
          <EditorPane
            source={source}
            parseState={parseState}
            indentSize={indentSize}
            t={t}
            editorRef={editorRef}
            onChange={updateSourceFromTyping}
            onJumpToError={handleJumpToError}
          />
        </div>

        {/* Resizable handle on desktop */}
        <div
          role="separator"
          aria-orientation="vertical"
          onPointerDown={startSplitDrag}
          onDoubleClick={() => {
            setSplitPercent(48);
            try {
              window.localStorage.setItem(SPLIT_STORAGE_KEY, "48");
            } catch {
              // ignore
            }
          }}
          title="Drag to resize · Double-click to reset"
          className="group hidden w-2.5 shrink-0 cursor-col-resize items-center justify-center lg:flex"
        >
          <div className="h-10 w-1 rounded-full bg-border transition-colors group-hover:bg-primary/50" />
        </div>

        <div className="min-h-0 flex-1">
          <TreePane
            treeModel={treeModel}
            selectedNodeId={selectedNodeId}
            expandedIds={expandedIds}
            indentSize={indentSize}
            isEditorOpen={isNodeEditorOpen}
            t={t}
            searchInputRef={searchInputRef}
            nodeEditorTextareaRef={nodeEditorTextareaRef}
            onSelectNode={(node) => setSelectedPath(node.path)}
            onToggleExpand={handleToggleExpand}
            onExpandAll={handleExpandAll}
            onCollapseAll={handleCollapseAll}
            onCopyPath={(p) => void handleCopyPath(p)}
            onCopyValue={(node) => void handleCopyValue(node)}
            onOpenGenerator={() => setShowGenerator(true)}
            onContextMenu={(event, node) => {
              event.preventDefault();
              setSelectedPath(node.path);
              setContextMenu({
                x: event.clientX,
                y: event.clientY,
                node,
              });
            }}
            onToggleEditorOpen={setIsNodeEditorOpen}
            onApplyNodeEdit={handleApplyNodeEdit}
            onDeleteNode={handleDeleteNode}
          />
        </div>
      </section>

      {/* Compact Status Bar */}
      <footer className="flex h-7 shrink-0 items-center justify-between gap-3 border-t border-border bg-card px-3 text-[11px] text-muted-foreground">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {!parseState.valid ? (
            <button
              type="button"
              onClick={handleJumpToError}
              className="truncate text-left text-rose-600 hover:underline dark:text-rose-400"
            >
              {parseState.error}
            </button>
          ) : (
            <span className="truncate">{status || t.statusReady}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {selectedPath ? (
            <button
              type="button"
              onClick={() => void handleCopyPath(selectedPath)}
              title={t.copyPath}
              className="max-w-[260px] truncate font-mono text-foreground/80 hover:text-foreground hover:underline"
            >
              {formatJsonPath(selectedPath)}
            </button>
          ) : null}
          <span>{topLevelSummary}</span>
          <Badge
            className={cn(
              "gap-1 rounded-full border px-2 py-0 text-[10px]",
              parseState.valid
                ? "border-emerald-300/70 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/40 dark:text-emerald-300"
                : "border-rose-300/70 bg-rose-500/10 text-rose-700 dark:border-rose-500/40 dark:text-rose-300",
            )}
          >
            {parseState.valid ? (
              <CheckCircle2 className="h-2.5 w-2.5" />
            ) : (
              <AlertCircle className="h-2.5 w-2.5" />
            )}
            {parseState.valid ? t.statusValid : t.statusInvalid}
          </Badge>
        </div>
      </footer>

      {/* File Drop Overlay */}
      {isDraggingFile ? (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-primary bg-card px-10 py-8 shadow-lg">
            <FileUp className="h-8 w-8 text-primary" />
            <span className="text-sm font-semibold">{t.dropFileHint}</span>
          </div>
        </div>
      ) : null}

      {/* Context Menu */}
      {contextMenu ? (
        <NodeContextMenu
          key={`${contextMenu.x}:${contextMenu.y}:${contextMenu.node.id}`}
          target={contextMenu}
          t={t}
          onClose={() => setContextMenu(null)}
          onCopyPath={(node) => void handleCopyPath(node.path)}
          onCopyKey={(node) => void handleCopyKey(node)}
          onCopyValue={(node) => void handleCopyValue(node)}
          onCopyCompact={(node) => void handleCopyCompact(node)}
          onEditNode={(node) => {
            setSelectedPath(node.path);
            setIsNodeEditorOpen(true);
            window.requestAnimationFrame(() => {
              nodeEditorTextareaRef.current?.focus();
            });
          }}
          onGenerate={(node) => {
            setSelectedPath(node.path);
            setShowGenerator(true);
          }}
          onDeleteNode={handleDeleteNode}
        />
      ) : null}

      {/* Dialogs */}
      <TypeGeneratorDialog
        open={showGenerator}
        onOpenChange={setShowGenerator}
        targetValue={generatorTarget.value}
        targetPath={generatorTarget.path}
        t={t}
        onCopied={() => flashStatus(t.copiedCode, 2000)}
      />

      <SettingsDialog
        open={showSettings}
        onOpenChange={setShowSettings}
        indentSize={indentSize}
        onIndentSizeChange={setIndentSize}
        theme={theme}
        onThemeChange={setTheme}
        locale={locale}
        onLocaleChange={setLocale}
        updateCheck={updateCheck}
        onCheckForUpdates={() => void checkForUpdates()}
        t={t}
      />

      <AboutDialog
        open={showAbout}
        onOpenChange={setShowAbout}
        currentVersion={updateCheck.currentVersion}
        onOpenUpdateSettings={() => {
          setShowAbout(false);
          setShowSettings(true);
        }}
        t={t}
      />

      <UnsavedChangesDialog
        open={pendingAction !== null}
        canSave={canSaveUnsavedDialog}
        onCancel={() => setPendingAction(null)}
        onDiscard={() => {
          const act = pendingAction;
          setPendingAction(null);
          act?.();
        }}
        onSaveAndContinue={() => {
          void (async () => {
            const saved = await performSave(false);
            if (saved) {
              const act = pendingAction;
              setPendingAction(null);
              act?.();
            }
          })();
        }}
        t={t}
      />
    </main>
  );
}
