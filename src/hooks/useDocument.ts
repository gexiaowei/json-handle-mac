import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  parseLosslessJson,
  type ParseResult,
} from "@/lib/lossless-json";

export const SAMPLE_JSON = `{
  "name": "JSON Handle",
  "platform": "macOS",
  "features": [
    "Lossless 64-bit & BigInt support",
    "Virtualized tree & key/value search",
    "Safe node editing with Undo/Redo",
    "TypeScript, Java & Kotlin codegen"
  ],
  "meta": {
    "author": "Tauri App",
    "version": 1,
    "active": true
  }
}`;

const MAX_HISTORY = 100;

interface DocState {
  source: string;
  savedSource: string;
  activeFile: string | null;
  past: string[];
  future: string[];
}

const INITIAL_DOC_STATE: DocState = {
  source: SAMPLE_JSON,
  savedSource: SAMPLE_JSON,
  activeFile: null,
  past: [],
  future: [],
};

export async function openFileFromBrowser(): Promise<{
  text: string;
  name: string;
} | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json,.txt,.jsonl";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      resolve({ text: await file.text(), name: file.name });
    };
    input.click();
  });
}

export function saveFileToBrowser(
  contents: string,
  fallbackName: string,
): void {
  const blob = new Blob([contents], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fallbackName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function getFileBaseName(filePath: string | null): string | null {
  if (!filePath) return null;
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || filePath;
}

export function useDocument() {
  const [doc, setDoc] = useState<DocState>(INITIAL_DOC_STATE);
  const docRef = useRef<DocState>(INITIAL_DOC_STATE);

  const [debouncedSource, setDebouncedSource] = useState(SAMPLE_JSON);
  const debounceTimerRef = useRef<number | null>(null);
  const lastTypingCheckpointRef = useRef<number>(0);

  useEffect(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      setDebouncedSource(doc.source);
    }, 160);
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, [doc.source]);

  const parseState: ParseResult = useMemo(
    () => parseLosslessJson(debouncedSource),
    [debouncedSource],
  );

  const isDirty = doc.source !== doc.savedSource;
  const canUndo = doc.past.length > 0;
  const canRedo = doc.future.length > 0;

  useEffect(() => {
    const baseName = getFileBaseName(doc.activeFile) ?? "Untitled.json";
    const prefix = isDirty ? "● " : "";
    const title = `${prefix}${baseName} — JSON Handle`;
    document.title = title;

    if ("__TAURI_INTERNALS__" in window) {
      import("@tauri-apps/api/window")
        .then(({ getCurrentWindow }) => getCurrentWindow().setTitle(title))
        .catch(() => {
          // ignore if window setTitle permission is restricted
        });
    }
  }, [doc.activeFile, isDirty]);

  const updateSourceFromTyping = useCallback((nextSource: string) => {
    const prev = docRef.current;
    if (prev.source === nextSource) return;

    const now = Date.now();
    const shouldPushSnapshot = now - lastTypingCheckpointRef.current > 700;
    lastTypingCheckpointRef.current = now;

    const nextPast = shouldPushSnapshot
      ? [...prev.past.slice(-(MAX_HISTORY - 1)), prev.source]
      : prev.past.length === 0
        ? [prev.source]
        : prev.past;

    const nextState: DocState = {
      ...prev,
      source: nextSource,
      past: nextPast,
      future: [],
    };
    docRef.current = nextState;
    setDoc(nextState);
  }, []);

  const commitTransformation = useCallback((nextSource: string) => {
    const prev = docRef.current;
    if (prev.source === nextSource) return;

    lastTypingCheckpointRef.current = 0;
    const nextState: DocState = {
      ...prev,
      source: nextSource,
      past: [...prev.past.slice(-(MAX_HISTORY - 1)), prev.source],
      future: [],
    };
    docRef.current = nextState;
    startTransition(() => {
      setDoc(nextState);
      setDebouncedSource(nextSource);
    });
  }, []);

  const loadDocument = useCallback(
    (contents: string, filePath: string | null) => {
      lastTypingCheckpointRef.current = 0;
      const nextState: DocState = {
        source: contents,
        savedSource: contents,
        activeFile: filePath,
        past: [],
        future: [],
      };
      docRef.current = nextState;
      startTransition(() => {
        setDoc(nextState);
        setDebouncedSource(contents);
      });
    },
    [],
  );

  const markSaved = useCallback(
    (savedContents: string, filePath: string | null) => {
      const prev = docRef.current;
      const nextState: DocState = {
        ...prev,
        savedSource: savedContents,
        activeFile: filePath ?? prev.activeFile,
      };
      docRef.current = nextState;
      setDoc(nextState);
    },
    [],
  );

  const undo = useCallback((): boolean => {
    const prev = docRef.current;
    if (prev.past.length === 0) return false;
    const previous = prev.past[prev.past.length - 1];
    const nextState: DocState = {
      ...prev,
      source: previous,
      past: prev.past.slice(0, -1),
      future: [prev.source, ...prev.future.slice(0, MAX_HISTORY - 1)],
    };
    docRef.current = nextState;
    lastTypingCheckpointRef.current = 0;
    setDoc(nextState);
    setDebouncedSource(previous);
    return true;
  }, []);

  const redo = useCallback((): boolean => {
    const prev = docRef.current;
    if (prev.future.length === 0) return false;
    const next = prev.future[0];
    const nextState: DocState = {
      ...prev,
      source: next,
      past: [...prev.past.slice(-(MAX_HISTORY - 1)), prev.source],
      future: prev.future.slice(1),
    };
    docRef.current = nextState;
    lastTypingCheckpointRef.current = 0;
    setDoc(nextState);
    setDebouncedSource(next);
    return true;
  }, []);

  return {
    source: doc.source,
    debouncedSource,
    activeFile: doc.activeFile,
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
  };
}
