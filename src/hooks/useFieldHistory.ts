import { useCallback, useEffect, useRef, useState } from "react";

export const INPUT_HISTORY_EVENT = "json-handle-input-history";
export type InputHistoryAction = "undo" | "redo";

const MAX_FIELD_HISTORY = 60;

interface FieldHistoryState<T> {
  current: T;
  past: T[];
  future: T[];
}

export function useFieldHistory<T>(
  initialValue: T,
  elementRef: React.RefObject<HTMLElement | null>,
) {
  const [state, setState] = useState<FieldHistoryState<T>>({
    current: initialValue,
    past: [],
    future: [],
  });
  const stateRef = useRef<FieldHistoryState<T>>(state);
  const lastTypingAtRef = useRef<number>(0);

  const setFromTyping = useCallback((nextValue: T) => {
    const prev = stateRef.current;
    if (Object.is(prev.current, nextValue)) return;

    const now = Date.now();
    const shouldCheckpoint = now - lastTypingAtRef.current > 500;
    lastTypingAtRef.current = now;

    const nextPast = shouldCheckpoint
      ? [...prev.past.slice(-(MAX_FIELD_HISTORY - 1)), prev.current]
      : prev.past.length === 0
        ? [prev.current]
        : prev.past;

    const nextState: FieldHistoryState<T> = {
      current: nextValue,
      past: nextPast,
      future: [],
    };
    stateRef.current = nextState;
    setState(nextState);
  }, []);

  const commitDiscrete = useCallback((nextValue: T) => {
    const prev = stateRef.current;
    if (Object.is(prev.current, nextValue)) return;

    lastTypingAtRef.current = 0;
    const nextState: FieldHistoryState<T> = {
      current: nextValue,
      past: [...prev.past.slice(-(MAX_FIELD_HISTORY - 1)), prev.current],
      future: [],
    };
    stateRef.current = nextState;
    setState(nextState);
  }, []);

  const undo = useCallback((): boolean => {
    const prev = stateRef.current;
    if (prev.past.length === 0) return false;
    const previous = prev.past[prev.past.length - 1];
    const nextState: FieldHistoryState<T> = {
      current: previous,
      past: prev.past.slice(0, -1),
      future: [prev.current, ...prev.future.slice(0, MAX_FIELD_HISTORY - 1)],
    };
    stateRef.current = nextState;
    lastTypingAtRef.current = 0;
    setState(nextState);
    return true;
  }, []);

  const redo = useCallback((): boolean => {
    const prev = stateRef.current;
    if (prev.future.length === 0) return false;
    const next = prev.future[0];
    const nextState: FieldHistoryState<T> = {
      current: next,
      past: [...prev.past.slice(-(MAX_FIELD_HISTORY - 1)), prev.current],
      future: prev.future.slice(1),
    };
    stateRef.current = nextState;
    lastTypingAtRef.current = 0;
    setState(nextState);
    return true;
  }, []);

  // Listen for native menu undo/redo events dispatched onto the focused input
  useEffect(() => {
    const el = elementRef.current;
    if (!el) return;

    const handleNativeHistory = (event: Event) => {
      const custom = event as CustomEvent<InputHistoryAction>;
      event.preventDefault();
      if (custom.detail === "redo") {
        redo();
      } else {
        undo();
      }
    };

    el.addEventListener(INPUT_HISTORY_EVENT, handleNativeHistory);
    return () => {
      el.removeEventListener(INPUT_HISTORY_EVENT, handleNativeHistory);
    };
  }, [elementRef, redo, undo]);

  const handleHistoryKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLElement>): boolean => {
      const mod = event.metaKey || event.ctrlKey;
      if (!mod || event.altKey || event.key.toLowerCase() !== "z") {
        return false;
      }
      event.preventDefault();
      event.stopPropagation();
      if (event.shiftKey) {
        redo();
      } else {
        undo();
      }
      return true;
    },
    [redo, undo],
  );

  return {
    value: state.current,
    setFromTyping,
    commitDiscrete,
    undo,
    redo,
    handleHistoryKeyDown,
  };
}
