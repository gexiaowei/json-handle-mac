import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Braces,
  Code2,
  Copy,
  Edit3,
  KeyRound,
  Link2,
  Trash2,
} from "lucide-react";
import type { TranslationDict } from "@/lib/i18n";
import { formatJsonPath } from "@/lib/json-path";
import type { JsonTreeNode } from "@/lib/tree-model";
import { cn } from "@/lib/utils";

export interface ContextMenuTarget {
  x: number;
  y: number;
  node: JsonTreeNode;
}

interface NodeContextMenuProps {
  target: ContextMenuTarget;
  t: TranslationDict;
  onClose: () => void;
  onCopyPath: (node: JsonTreeNode) => void;
  onCopyKey: (node: JsonTreeNode) => void;
  onCopyValue: (node: JsonTreeNode) => void;
  onCopyCompact: (node: JsonTreeNode) => void;
  onEditNode: (node: JsonTreeNode) => void;
  onGenerate: (node: JsonTreeNode) => void;
  onDeleteNode: (node: JsonTreeNode) => void;
}

export function NodeContextMenu({
  target,
  t,
  onClose,
  onCopyPath,
  onCopyKey,
  onCopyValue,
  onCopyCompact,
  onEditNode,
  onGenerate,
  onDeleteNode,
}: NodeContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(0);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const padding = 8;
    const maxLeft = Math.max(padding, window.innerWidth - rect.width - padding);
    const maxTop = Math.max(padding, window.innerHeight - rect.height - padding);
    el.style.left = `${Math.max(padding, Math.min(target.x, maxLeft))}px`;
    el.style.top = `${Math.max(padding, Math.min(target.y, maxTop))}px`;
    el.focus();
  }, [target]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (
        menuRef.current &&
        event.target instanceof Node &&
        menuRef.current.contains(event.target)
      ) {
        return;
      }
      onClose();
    };

    const handleDismiss = () => onClose();

    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("resize", handleDismiss);
    window.addEventListener("blur", handleDismiss);
    window.addEventListener("scroll", handleDismiss, true);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("resize", handleDismiss);
      window.removeEventListener("blur", handleDismiss);
      window.removeEventListener("scroll", handleDismiss, true);
    };
  }, [onClose]);

  const { node } = target;
  const isRoot = node.depth === 0;
  const hasNamedKey = node.depth > 0 && !node.isArrayItem;

  const items: Array<{
    id: string;
    label: string;
    icon: typeof Copy;
    destructive?: boolean;
    disabled?: boolean;
    separatorBefore?: boolean;
    action: () => void;
  }> = [
    {
      id: "copy-path",
      label: t.copyPath,
      icon: Link2,
      action: () => onCopyPath(node),
    },
    ...(hasNamedKey
      ? [
          {
            id: "copy-key",
            label: t.copyKey,
            icon: KeyRound,
            action: () => onCopyKey(node),
          },
        ]
      : []),
    {
      id: "copy-value",
      label: t.copyValue,
      icon: Copy,
      action: () => onCopyValue(node),
    },
    ...(node.valueType === "object" || node.valueType === "array"
      ? [
          {
            id: "copy-compact",
            label: t.copyCompact,
            icon: Braces,
            action: () => onCopyCompact(node),
          },
        ]
      : []),
    {
      id: "edit-node",
      label: t.editNode,
      icon: Edit3,
      separatorBefore: true,
      action: () => onEditNode(node),
    },
    {
      id: "generate",
      label: t.generate,
      icon: Code2,
      action: () => onGenerate(node),
    },
    {
      id: "delete",
      label: t.deleteNode,
      icon: Trash2,
      destructive: true,
      disabled: isRoot,
      separatorBefore: true,
      action: () => onDeleteNode(node),
    },
  ];

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % items.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const item = items[activeIndex];
      if (item && !item.disabled) {
        item.action();
        onClose();
      }
    }
  };

  return (
    <div
      ref={menuRef}
      tabIndex={-1}
      role="menu"
      aria-label={formatJsonPath(node.path)}
      onKeyDown={handleKeyDown}
      onContextMenu={(event) => event.preventDefault()}
      style={{ left: target.x, top: target.y }}
      className="fixed z-50 min-w-[196px] rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-xl outline-none"
    >
      <div className="truncate border-b border-border/70 px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
        {formatJsonPath(node.path)}
      </div>
      <div className="mt-1 flex flex-col gap-0.5">
        {items.map((item, idx) => {
          const Icon = item.icon;
          return (
            <div key={item.id}>
              {item.separatorBefore ? (
                <div className="my-1 h-[1px] bg-border/70" />
              ) : null}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  if (item.disabled) return;
                  item.action();
                  onClose();
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors",
                  idx === activeIndex &&
                    !item.disabled &&
                    (item.destructive
                      ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                      : "bg-accent text-accent-foreground"),
                  item.destructive &&
                    idx !== activeIndex &&
                    "text-rose-600 dark:text-rose-400",
                  item.disabled && "cursor-not-allowed opacity-40",
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
