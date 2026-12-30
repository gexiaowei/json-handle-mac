import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Check, Copy, LocateFixed, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { TranslationDict } from "@/lib/i18n";
import type { ParseResult } from "@/lib/lossless-json";
import { cn } from "@/lib/utils";

const LINE_HEIGHT = 21;
const EDITOR_PADDING_Y = 10;

interface EditorPaneProps {
  source: string;
  parseState: ParseResult;
  indentSize: 2 | 4;
  t: TranslationDict;
  editorRef: React.RefObject<HTMLTextAreaElement | null>;
  onChange: (nextSource: string) => void;
  onJumpToError: () => void;
}

export function EditorPane({
  source,
  parseState,
  indentSize,
  t,
  editorRef,
  onChange,
  onJumpToError,
}: EditorPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(640);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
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

  const lineCount = useMemo(() => {
    let count = 1;
    for (let i = 0; i < source.length; i += 1) {
      if (source.charCodeAt(i) === 10) {
        count += 1;
      }
    }
    return count;
  }, [source]);

  const startLine = Math.max(
    1,
    Math.floor((scrollTop - EDITOR_PADDING_Y) / LINE_HEIGHT),
  );
  const visibleCount = Math.ceil(viewportHeight / LINE_HEIGHT) + 8;
  const endLine = Math.min(lineCount, startLine + visibleCount);

  const visibleLines: number[] = [];
  for (let ln = startLine; ln <= endLine; ln += 1) {
    visibleLines.push(ln);
  }

  const gutterWidthCh = Math.max(3, String(lineCount).length + 1);
  const errorLine = !parseState.valid ? parseState.errorLine : null;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Tab" && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      const el = event.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const spaces = " ".repeat(indentSize);
      const next = `${source.slice(0, start)}${spaces}${source.slice(end)}`;
      onChange(next);
      window.requestAnimationFrame(() => {
        el.selectionStart = start + spaces.length;
        el.selectionEnd = start + spaces.length;
      });
    }
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(source);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm">
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-xs font-semibold tracking-tight text-foreground">
            {t.sourceTitle}
          </h2>
          <span className="whitespace-nowrap text-[11px] text-muted-foreground">
            {lineCount} {t.lines} · {source.length} {t.chars}
          </span>
          {parseState.valid && parseState.hasUnsafeNumbers ? (
            <Badge
              variant="outline"
              className="gap-1 border-amber-300/70 bg-amber-500/10 px-1.5 py-0 text-[10px] text-amber-700 dark:border-amber-500/40 dark:text-amber-300"
            >
              <ShieldCheck className="h-3 w-3" />
              {t.statusBigInt}
            </Badge>
          ) : null}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground"
          onClick={() => void handleCopy()}
        >
          {copied ? (
            <Check className="h-3 w-3 text-emerald-500" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
          {copied ? t.copied : t.copy}
        </Button>
      </div>

      <div
        ref={containerRef}
        className="relative flex min-h-0 flex-1 overflow-hidden bg-background"
      >
        <div
          aria-hidden="true"
          style={{ width: `${gutterWidthCh + 1.5}ch` }}
          className="relative shrink-0 select-none overflow-hidden border-r border-border/70 bg-muted/35 font-mono text-[12px] text-muted-foreground"
        >
          {visibleLines.map((ln) => {
            const top = EDITOR_PADDING_Y + (ln - 1) * LINE_HEIGHT - scrollTop;
            const isError = errorLine === ln;
            return (
              <div
                key={ln}
                style={{ top, height: LINE_HEIGHT, lineHeight: `${LINE_HEIGHT}px` }}
                className={cn(
                  "absolute inset-x-0 pr-2 text-right",
                  isError &&
                    "bg-rose-500/15 font-bold text-rose-600 dark:bg-rose-500/25 dark:text-rose-400",
                )}
              >
                {ln}
              </div>
            );
          })}
        </div>

        <textarea
          ref={editorRef}
          value={source}
          onChange={(event) => onChange(event.currentTarget.value)}
          onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
          onKeyDown={handleKeyDown}
          wrap="off"
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          data-gramm="false"
          data-gramm_editor="false"
          aria-label="JSON source"
          style={{
            lineHeight: `${LINE_HEIGHT}px`,
            paddingTop: EDITOR_PADDING_Y,
            paddingBottom: EDITOR_PADDING_Y,
          }}
          className="min-h-0 flex-1 resize-none overflow-auto whitespace-pre bg-transparent px-3 font-mono text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
        />
      </div>

      {!parseState.valid && source.trim().length > 0 ? (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-700 dark:text-rose-300">
          <div className="flex min-w-0 items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate font-mono text-[11px]">
              {parseState.error}
            </span>
          </div>
          {parseState.errorOffset !== null ? (
            <Button
              variant="outline"
              size="sm"
              onClick={onJumpToError}
              className="h-6 shrink-0 border-rose-400/50 bg-background/80 px-2 text-[11px] text-rose-700 hover:bg-rose-500/15 dark:text-rose-300"
            >
              <LocateFixed className="h-3 w-3" />
              {t.jumpToError}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
