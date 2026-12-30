import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Code2,
  Copy,
  Edit3,
  Link2,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useFieldHistory } from "@/hooks/useFieldHistory";
import type { TranslationDict } from "@/lib/i18n";
import { formatJsonPath, type JsonPath } from "@/lib/json-path";
import {
  getJsonValueType,
  isRawNumber,
  isUnsafeNumberToken,
  parseLosslessJson,
  stringifyLosslessJson,
  type JsonValue,
} from "@/lib/lossless-json";
import {
  createSearchMatcher,
  highlightMatches,
  type SearchScope,
} from "@/lib/search";
import {
  flattenVisibleNodes,
  searchTreeModel,
  type JsonTreeModel,
  type JsonTreeNode,
} from "@/lib/tree-model";
import { cn } from "@/lib/utils";

const ROW_HEIGHT = 28;
const OVERSCAN = 10;

interface TreePaneProps {
  treeModel: JsonTreeModel | null;
  selectedNodeId: string | null;
  expandedIds: ReadonlySet<string>;
  indentSize: 2 | 4;
  isEditorOpen: boolean;
  t: TranslationDict;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  nodeEditorTextareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onSelectNode: (node: JsonTreeNode) => void;
  onToggleExpand: (nodeId: string) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  onCopyPath: (path: JsonPath) => void;
  onCopyValue: (node: JsonTreeNode) => void;
  onOpenGenerator: () => void;
  onContextMenu: (
    event: React.MouseEvent<HTMLDivElement>,
    node: JsonTreeNode,
  ) => void;
  onToggleEditorOpen: (open: boolean) => void;
  onApplyNodeEdit: (path: JsonPath, nextValue: JsonValue) => void;
  onDeleteNode: (node: JsonTreeNode) => void;
}

export function TreePane({
  treeModel,
  selectedNodeId,
  expandedIds,
  indentSize,
  isEditorOpen,
  t,
  searchInputRef,
  nodeEditorTextareaRef,
  onSelectNode,
  onToggleExpand,
  onExpandAll,
  onCollapseAll,
  onCopyPath,
  onCopyValue,
  onOpenGenerator,
  onContextMenu,
  onToggleEditorOpen,
  onApplyNodeEdit,
  onDeleteNode,
}: TreePaneProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(520);

  const {
    value: searchQuery,
    setFromTyping: setSearchQueryFromTyping,
    commitDiscrete: commitSearchQuery,
    handleHistoryKeyDown: handleSearchHistoryKeyDown,
  } = useFieldHistory("", searchInputRef);
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [searchScope, setSearchScope] = useState<SearchScope>("all");
  const [searchRegex, setSearchRegex] = useState(false);
  const [searchCaseSensitive, setSearchCaseSensitive] = useState(false);
  const [matchCursor, setMatchCursor] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const height = entries[0]?.contentRect.height;
      if (height && height > 0) {
        setViewportHeight(height);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const matcher = useMemo(
    () =>
      createSearchMatcher(debouncedQuery, {
        caseSensitive: searchCaseSensitive,
        regex: searchRegex,
        scope: searchScope,
      }),
    [debouncedQuery, searchCaseSensitive, searchRegex, searchScope],
  );

  const searchResult = useMemo(
    () => searchTreeModel(treeModel, matcher),
    [treeModel, matcher],
  );

  const visibleRows = useMemo(
    () =>
      flattenVisibleNodes(
        treeModel,
        expandedIds,
        matcher.active ? searchResult.autoExpandedIds : undefined,
      ),
    [treeModel, expandedIds, matcher.active, searchResult.autoExpandedIds],
  );

  const rowIndexById = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < visibleRows.length; i += 1) {
      map.set(visibleRows[i].id, i);
    }
    return map;
  }, [visibleRows]);

  const matchCount = searchResult.orderedMatchIds.length;
  const activeMatchIndex =
    matchCount > 0 ? ((matchCursor % matchCount) + matchCount) % matchCount : 0;
  const activeMatchId =
    matchCount > 0 ? searchResult.orderedMatchIds[activeMatchIndex] : null;

  const scrollRowIntoView = useCallback(
    (rowIndex: number) => {
      const el = viewportRef.current;
      if (!el || rowIndex < 0) return;
      const rowTop = rowIndex * ROW_HEIGHT;
      const rowBottom = rowTop + ROW_HEIGHT;
      const viewTop = el.scrollTop;
      const viewBottom = viewTop + el.clientHeight;
      if (rowTop < viewTop) {
        el.scrollTop = Math.max(0, rowTop - ROW_HEIGHT);
      } else if (rowBottom > viewBottom) {
        el.scrollTop = rowBottom - el.clientHeight + ROW_HEIGHT;
      }
    },
    [],
  );

  useEffect(() => {
    if (!activeMatchId) return;
    const idx = rowIndexById.get(activeMatchId);
    if (idx !== undefined) {
      scrollRowIntoView(idx);
    }
  }, [activeMatchId, rowIndexById, scrollRowIntoView]);

  const navigateMatch = (delta: number) => {
    if (matchCount === 0 || !treeModel) return;
    const nextIdx =
      (((activeMatchIndex + delta) % matchCount) + matchCount) % matchCount;
    setMatchCursor(nextIdx);
    const targetId = searchResult.orderedMatchIds[nextIdx];
    const targetNode = treeModel.nodesById.get(targetId);
    if (targetNode) {
      onSelectNode(targetNode);
    }
    const rowIdx = rowIndexById.get(targetId);
    if (rowIdx !== undefined) {
      scrollRowIntoView(rowIdx);
    }
  };

  const selectedNode = useMemo(() => {
    if (!treeModel || !selectedNodeId) return null;
    return treeModel.nodesById.get(selectedNodeId) ?? null;
  }, [treeModel, selectedNodeId]);

  const totalHeight = visibleRows.length * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const endIndex = Math.min(
    visibleRows.length,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN,
  );
  const slice = visibleRows.slice(startIndex, endIndex);

  const isNodeExpanded = (nodeId: string) =>
    expandedIds.has(nodeId) ||
    (matcher.active && searchResult.autoExpandedIds.has(nodeId));

  const handleTreeKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!treeModel || visibleRows.length === 0) return;

    const currentIdx = selectedNodeId
      ? (rowIndexById.get(selectedNodeId) ?? 0)
      : 0;
    const currentNode = visibleRows[currentIdx];
    if (!currentNode) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const nextIdx = Math.min(visibleRows.length - 1, currentIdx + 1);
      onSelectNode(visibleRows[nextIdx]);
      scrollRowIntoView(nextIdx);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      const prevIdx = Math.max(0, currentIdx - 1);
      onSelectNode(visibleRows[prevIdx]);
      scrollRowIntoView(prevIdx);
      return;
    }

    if (event.key === "ArrowRight") {
      event.preventDefault();
      if (currentNode.childIds.length > 0) {
        if (!isNodeExpanded(currentNode.id)) {
          onToggleExpand(currentNode.id);
        } else {
          const firstChild = treeModel.nodesById.get(currentNode.childIds[0]);
          if (firstChild) {
            onSelectNode(firstChild);
            const idx = rowIndexById.get(firstChild.id);
            if (idx !== undefined) scrollRowIntoView(idx);
          }
        }
      }
      return;
    }

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (currentNode.childIds.length > 0 && isNodeExpanded(currentNode.id)) {
        onToggleExpand(currentNode.id);
      } else if (currentNode.parentId) {
        const parent = treeModel.nodesById.get(currentNode.parentId);
        if (parent) {
          onSelectNode(parent);
          const idx = rowIndexById.get(parent.id);
          if (idx !== undefined) scrollRowIntoView(idx);
        }
      }
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      if (currentNode.childIds.length > 0) {
        onToggleExpand(currentNode.id);
      } else {
        onToggleEditorOpen(true);
        window.requestAnimationFrame(() => {
          nodeEditorTextareaRef.current?.focus();
        });
      }
      return;
    }

    if (
      (event.key === "Backspace" || event.key === "Delete") &&
      (event.metaKey || event.ctrlKey)
    ) {
      event.preventDefault();
      if (currentNode.depth > 0) {
        onDeleteNode(currentNode);
      }
      return;
    }

    if (
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === "c" &&
      !window.getSelection()?.toString()
    ) {
      event.preventDefault();
      if (event.shiftKey) {
        onCopyPath(currentNode.path);
      } else {
        onCopyValue(currentNode);
      }
    }
  };

  const getValueColorClass = (type: JsonTreeNode["valueType"]): string => {
    switch (type) {
      case "string":
        return "text-amber-700 dark:text-amber-300";
      case "number":
        return "text-emerald-700 dark:text-emerald-400";
      case "boolean":
        return "text-purple-700 dark:text-purple-400 font-medium";
      case "null":
        return "text-slate-400 dark:text-slate-500 italic";
      case "array":
      case "object":
        return "text-sky-700 dark:text-sky-400";
    }
  };

  const selectedSerialized = useMemo(
    () =>
      selectedNode
        ? stringifyLosslessJson(selectedNode.value, indentSize)
        : "",
    [selectedNode, indentSize],
  );

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm">
      {/* Header */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-xs font-semibold tracking-tight text-foreground">
            {t.treeTitle}
          </h2>
          {treeModel ? (
            <span className="whitespace-nowrap text-[11px] text-muted-foreground">
              {treeModel.allNodes.length} {t.nodes}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[11px]"
            onClick={onExpandAll}
            disabled={!treeModel}
            title={`${t.expandAll} (⇧⌘])`}
          >
            <ChevronsUpDown className="h-3 w-3" />
            <span className="hidden xl:inline">{t.expandAll}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[11px]"
            onClick={onCollapseAll}
            disabled={!treeModel}
            title={`${t.collapseAll} (⇧⌘[)`}
          >
            <ChevronsDownUp className="h-3 w-3" />
            <span className="hidden xl:inline">{t.collapseAll}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[11px]"
            onClick={() => onCopyPath(selectedNode?.path ?? [])}
            disabled={!treeModel}
            title={t.copyPath}
          >
            <Link2 className="h-3 w-3" />
            <span className="hidden sm:inline">{t.copyPath}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[11px]"
            onClick={onOpenGenerator}
            disabled={!treeModel}
            title={t.generate}
          >
            <Code2 className="h-3 w-3" />
          </Button>
        </div>
      </div>

      {/* Search bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border/70 bg-muted/25 px-2.5 py-1.5">
        <div className="relative min-w-[140px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchInputRef}
            value={searchQuery}
            onChange={(event) => {
              setSearchQueryFromTyping(event.currentTarget.value);
              setMatchCursor(0);
            }}
            onKeyDown={(event) => {
              if (handleSearchHistoryKeyDown(event)) {
                setMatchCursor(0);
                return;
              }
              if (event.key === "Enter") {
                event.preventDefault();
                navigateMatch(event.shiftKey ? -1 : 1);
              } else if (event.key === "Escape") {
                if (searchQuery) {
                  commitSearchQuery("");
                } else {
                  event.currentTarget.blur();
                }
              }
            }}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            className="h-7 pl-8 pr-7 font-mono text-xs"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => commitSearchQuery("")}
              aria-label={t.clearSearch}
              title={t.clearSearch}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </div>

        <div
          className="inline-flex h-7 items-center rounded-md border border-input bg-background p-0.5 text-[11px]"
          role="group"
        >
          {(["all", "keys", "values"] as const).map((sc) => {
            const label =
              sc === "all"
                ? t.searchScopeAll
                : sc === "keys"
                  ? t.searchScopeKeys
                  : t.searchScopeValues;
            return (
              <button
                key={sc}
                type="button"
                onClick={() => {
                  setSearchScope(sc);
                  setMatchCursor(0);
                }}
                className={cn(
                  "rounded px-1.5 py-0.5 transition-colors",
                  searchScope === sc
                    ? "bg-primary text-primary-foreground font-medium"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>

        <Button
          type="button"
          variant={searchRegex ? "default" : "outline"}
          size="sm"
          className="h-7 w-7 px-0 font-mono text-[11px]"
          onClick={() => {
            setSearchRegex((prev) => !prev);
            setMatchCursor(0);
          }}
          aria-pressed={searchRegex}
          title={t.useRegex}
        >
          .*
        </Button>
        <Button
          type="button"
          variant={searchCaseSensitive ? "default" : "outline"}
          size="sm"
          className="h-7 w-7 px-0 font-mono text-[11px]"
          onClick={() => {
            setSearchCaseSensitive((prev) => !prev);
            setMatchCursor(0);
          }}
          aria-pressed={searchCaseSensitive}
          title={t.matchCase}
        >
          Aa
        </Button>

        {matcher.active ? (
          <div className="flex items-center gap-1 pl-0.5">
            <span
              className={cn(
                "whitespace-nowrap font-mono text-[11px]",
                matcher.error
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-muted-foreground",
              )}
            >
              {matcher.error
                ? t.invalidRegex
                : matchCount === 0
                  ? t.noMatches
                  : `${activeMatchIndex + 1}/${matchCount}`}
            </span>
            {!matcher.error && matchCount > 0 ? (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  onClick={() => navigateMatch(-1)}
                  title={t.prevMatch}
                  aria-label={t.prevMatch}
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  onClick={() => navigateMatch(1)}
                  title={t.nextMatch}
                  aria-label={t.nextMatch}
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </Button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Virtualized Tree Body */}
      <div
        ref={viewportRef}
        role="tree"
        tabIndex={0}
        aria-label={t.treeTitle}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        onKeyDown={handleTreeKeyDown}
        className="relative min-h-0 flex-1 overflow-auto bg-background font-mono text-[12px] outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring/40"
      >
        {treeModel ? (
          <div
            style={{ height: totalHeight }}
            className="relative w-full min-w-full"
          >
            {slice.map((node, idx) => {
              const rowIndex = startIndex + idx;
              const isSelected = selectedNodeId === node.id;
              const hasChildren = node.childIds.length > 0;
              const expanded = hasChildren && isNodeExpanded(node.id);
              const isMatched = searchResult.matchedIds.has(node.id);
              const isCurrentMatch = activeMatchId === node.id;
              const keyMatched = searchResult.keyMatchedIds.has(node.id);
              const valueMatched = searchResult.valueMatchedIds.has(node.id);
              const isUnsafeBigInt =
                isRawNumber(node.value) && isUnsafeNumberToken(node.value.raw);

              return (
                <div
                  key={node.id}
                  role="treeitem"
                  aria-level={node.depth + 1}
                  aria-expanded={hasChildren ? expanded : undefined}
                  aria-selected={isSelected}
                  style={{
                    top: rowIndex * ROW_HEIGHT,
                    height: ROW_HEIGHT,
                    paddingLeft: node.depth * 16 + 8,
                  }}
                  title={`${formatJsonPath(node.path)} = ${node.displayValue}`}
                  onClick={() => onSelectNode(node)}
                  onDoubleClick={() => {
                    if (hasChildren) {
                      onToggleExpand(node.id);
                    } else {
                      onSelectNode(node);
                      onToggleEditorOpen(true);
                      window.requestAnimationFrame(() => {
                        nodeEditorTextareaRef.current?.focus();
                      });
                    }
                  }}
                  onContextMenu={(event) => onContextMenu(event, node)}
                  className={cn(
                    "group absolute inset-x-0 flex cursor-pointer select-none items-center gap-1 pr-2 transition-colors",
                    isSelected
                      ? "bg-primary/10 text-foreground ring-1 ring-inset ring-primary/25 dark:bg-primary/20"
                      : isCurrentMatch
                        ? "bg-amber-200/60 ring-1 ring-inset ring-amber-400 dark:bg-amber-500/25"
                        : isMatched
                          ? "bg-amber-100/50 dark:bg-amber-500/10"
                          : "hover:bg-accent/60",
                  )}
                >
                  {hasChildren ? (
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label={expanded ? "Collapse" : "Expand"}
                      onClick={(event) => {
                        event.stopPropagation();
                        onToggleExpand(node.id);
                      }}
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <ChevronRight
                        className={cn(
                          "h-3.5 w-3.5 transition-transform duration-150",
                          expanded && "rotate-90",
                        )}
                      />
                    </button>
                  ) : (
                    <span className="h-5 w-5 shrink-0" />
                  )}

                  <span
                    className={cn(
                      "shrink-0 font-semibold",
                      node.isArrayItem
                        ? "text-indigo-600 dark:text-indigo-400"
                        : node.depth === 0
                          ? "text-muted-foreground"
                          : "text-slate-800 dark:text-slate-200",
                    )}
                  >
                    {keyMatched
                      ? highlightMatches(node.keyLabel, matcher, isCurrentMatch)
                      : node.keyLabel}
                  </span>

                  <span className="shrink-0 text-muted-foreground">:</span>

                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate",
                      getValueColorClass(node.valueType),
                    )}
                  >
                    {node.valueType === "string" ? (
                      <>
                        &quot;
                        {valueMatched
                          ? highlightMatches(
                              node.displayValue,
                              matcher,
                              isCurrentMatch,
                            )
                          : node.displayValue}
                        &quot;
                      </>
                    ) : valueMatched ? (
                      highlightMatches(
                        node.displayValue,
                        matcher,
                        isCurrentMatch,
                      )
                    ) : (
                      node.displayValue
                    )}
                  </span>

                  {isUnsafeBigInt ? (
                    <span className="shrink-0 rounded bg-amber-500/15 px-1 py-0 text-[10px] text-amber-700 dark:text-amber-300">
                      64b+
                    </span>
                  ) : null}

                  <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
                    <button
                      type="button"
                      tabIndex={-1}
                      title={t.copyPath}
                      onClick={(event) => {
                        event.stopPropagation();
                        onCopyPath(node.path);
                      }}
                      className="rounded p-1 text-muted-foreground hover:bg-background hover:text-foreground"
                    >
                      <Link2 className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      tabIndex={-1}
                      title={t.copyValue}
                      onClick={(event) => {
                        event.stopPropagation();
                        onCopyValue(node);
                      }}
                      className="rounded p-1 text-muted-foreground hover:bg-background hover:text-foreground"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex h-full items-center justify-center px-6 text-center font-sans text-xs text-muted-foreground">
            {t.invalidJsonTreeHint}
          </div>
        )}
      </div>

      {/* Collapsible Node Editor */}
      {selectedNode && treeModel ? (
        <div className="shrink-0 border-t border-border bg-muted/30">
          <div className="flex h-8 items-center justify-between gap-2 px-3">
            <button
              type="button"
              onClick={() => onToggleEditorOpen(!isEditorOpen)}
              className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-medium text-foreground"
            >
              <Edit3 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="shrink-0">{t.editNode}</span>
              <code className="truncate rounded bg-background/80 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                {formatJsonPath(selectedNode.path)}
              </code>
              <Badge
                variant="outline"
                className="shrink-0 px-1.5 py-0 font-mono text-[10px]"
              >
                {selectedNode.valueType}
              </Badge>
            </button>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={() => onToggleEditorOpen(!isEditorOpen)}
              aria-label="Toggle node editor"
            >
              {isEditorOpen ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>

          {isEditorOpen ? (
            <NodeEditorForm
              key={`${selectedNode.id}:${indentSize}:${selectedSerialized}`}
              node={selectedNode}
              initialJson={selectedSerialized}
              t={t}
              textareaRef={nodeEditorTextareaRef}
              onApply={(nextVal) => onApplyNodeEdit(selectedNode.path, nextVal)}
            />
          ) : null}
        </div>
      ) : (
        <div className="flex h-8 shrink-0 items-center gap-2 border-t border-border bg-muted/20 px-3 text-[11px] text-muted-foreground">
          <Edit3 className="h-3 w-3 shrink-0" />
          <span className="truncate">{t.selectNodeHint}</span>
        </div>
      )}
    </div>
  );
}

interface NodeEditorFormProps {
  node: JsonTreeNode;
  initialJson: string;
  t: TranslationDict;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onApply: (nextValue: JsonValue) => void;
}

function NodeEditorForm({
  node,
  initialJson,
  t,
  textareaRef,
  onApply,
}: NodeEditorFormProps) {
  const {
    value: editorState,
    setFromTyping: setEditorFromTyping,
    commitDiscrete: commitEditorDiscrete,
    handleHistoryKeyDown: handleNodeHistoryKeyDown,
  } = useFieldHistory<{ mode: "json" | "text"; draft: string }>(
    { mode: "json", draft: initialJson },
    textareaRef,
  );
  const { mode, draft } = editorState;

  const switchMode = (nextMode: "json" | "text") => {
    if (nextMode === mode) return;
    if (nextMode === "text") {
      const parsed = parseLosslessJson(draft);
      let nextDraft = draft;
      if (parsed.valid && typeof parsed.value === "string") {
        nextDraft = parsed.value;
      } else if (typeof node.value === "string" && draft === initialJson) {
        nextDraft = node.value;
      }
      commitEditorDiscrete({ mode: "text", draft: nextDraft });
    } else {
      commitEditorDiscrete({ mode: "json", draft: JSON.stringify(draft) });
    }
  };

  const jsonValidation = useMemo(() => {
    if (mode !== "json") {
      return {
        valid: true as const,
        value: draft as JsonValue,
        previewType: "string" as const,
        error: null,
      };
    }
    const parsed = parseLosslessJson(draft);
    if (!parsed.valid) {
      return {
        valid: false as const,
        value: null,
        previewType: null,
        error: parsed.error,
      };
    }
    return {
      valid: true as const,
      value: parsed.value,
      previewType: getJsonValueType(parsed.value),
      error: null,
    };
  }, [draft, mode]);

  const initialForCurrentMode =
    mode === "json"
      ? initialJson
      : typeof node.value === "string"
        ? node.value
        : initialJson;
  const hasChanges =
    draft !== initialForCurrentMode ||
    (mode === "text" && typeof node.value !== "string");

  const handleSubmit = () => {
    if (mode === "text") {
      onApply(draft);
      return;
    }
    if (jsonValidation.valid) {
      onApply(jsonValidation.value);
    }
  };

  return (
    <div className="flex flex-col gap-2 px-3 pb-2.5 pt-1">
      <div className="flex items-center justify-between gap-2">
        <div
          className="inline-flex h-6 items-center rounded-md border border-input bg-background p-0.5 text-[11px]"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "json"}
            onClick={() => switchMode("json")}
            className={cn(
              "rounded px-2 py-0.5 transition-colors",
              mode === "json"
                ? "bg-primary text-primary-foreground font-medium"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.editModeJson}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "text"}
            onClick={() => switchMode("text")}
            className={cn(
              "rounded px-2 py-0.5 transition-colors",
              mode === "text"
                ? "bg-primary text-primary-foreground font-medium"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.editModeText}
          </button>
        </div>

        {jsonValidation.valid && jsonValidation.previewType ? (
          <span className="font-mono text-[11px] text-muted-foreground">
            → {jsonValidation.previewType}
          </span>
        ) : (
          <span className="truncate font-mono text-[11px] text-rose-600 dark:text-rose-400">
            {t.invalidNodeJson}
          </span>
        )}
      </div>

      <textarea
        ref={textareaRef}
        value={draft}
        onChange={(event) =>
          setEditorFromTyping({ mode, draft: event.currentTarget.value })
        }
        onKeyDown={(event) => {
          if (handleNodeHistoryKeyDown(event)) {
            return;
          }
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            handleSubmit();
          }
        }}
        spellCheck={false}
        rows={4}
        className={cn(
          "max-h-36 min-h-[76px] w-full resize-y rounded-md border bg-background px-2.5 py-1.5 font-mono text-xs leading-5 outline-none focus-visible:ring-2 focus-visible:ring-ring",
          !jsonValidation.valid
            ? "border-rose-400 dark:border-rose-500/70"
            : "border-input",
        )}
      />

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            className="h-7 px-3 text-xs"
            disabled={!jsonValidation.valid || !hasChanges}
            onClick={handleSubmit}
          >
            {t.applyChange}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            disabled={!hasChanges}
            onClick={() => {
              commitEditorDiscrete({ mode: "json", draft: initialJson });
            }}
          >
            <RotateCcw className="h-3 w-3" />
            {t.resetEdit}
          </Button>
        </div>
      </div>
    </div>
  );
}
