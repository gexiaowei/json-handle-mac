import {
  encodePathId,
  ROOT_PATH,
  ROOT_PATH_ID,
  type JsonPath,
} from "@/lib/json-path";
import {
  getJsonValueType,
  isJsonObject,
  isRawNumber,
  type JsonValue,
} from "@/lib/lossless-json";
import type { SearchMatcher } from "@/lib/search";

export interface JsonTreeNode {
  id: string;
  parentId: string | null;
  path: JsonPath;
  keyText: string;
  keyLabel: string;
  isArrayItem: boolean;
  value: JsonValue;
  valueType: "null" | "boolean" | "number" | "string" | "array" | "object";
  displayValue: string;
  searchableValue: string;
  childIds: string[];
  depth: number;
}

export interface JsonTreeModel {
  rootId: string;
  nodesById: Map<string, JsonTreeNode>;
  allNodes: JsonTreeNode[];
  branchIds: string[];
  defaultExpandedIds: string[];
}

export interface TreeSearchResult {
  matchedIds: Set<string>;
  keyMatchedIds: Set<string>;
  valueMatchedIds: Set<string>;
  orderedMatchIds: string[];
  autoExpandedIds: Set<string>;
}

function formatDisplayAndSearchValue(
  value: JsonValue,
  valueType: JsonTreeNode["valueType"],
): { displayValue: string; searchableValue: string } {
  switch (valueType) {
    case "null":
      return { displayValue: "null", searchableValue: "null" };
    case "boolean": {
      const text = value ? "true" : "false";
      return { displayValue: text, searchableValue: text };
    }
    case "number": {
      const text = isRawNumber(value) ? value.raw : String(value);
      return { displayValue: text, searchableValue: text };
    }
    case "string": {
      const raw = value as string;
      const singleLine = raw
        .replace(/\r/g, "\\r")
        .replace(/\n/g, "\\n")
        .replace(/\t/g, "\\t");
      return { displayValue: singleLine, searchableValue: raw };
    }
    case "array": {
      const len = (value as JsonValue[]).length;
      return {
        displayValue: `[ ${len} ${len === 1 ? "item" : "items"} ]`,
        searchableValue: "",
      };
    }
    case "object": {
      const len = Object.keys(value as Record<string, JsonValue>).length;
      return {
        displayValue: `{ ${len} ${len === 1 ? "key" : "keys"} }`,
        searchableValue: "",
      };
    }
  }
}

export function buildTreeModel(rootValue: JsonValue): JsonTreeModel {
  const nodesById = new Map<string, JsonTreeNode>();
  const allNodes: JsonTreeNode[] = [];
  const branchIds: string[] = [];

  type StackEntry = {
    value: JsonValue;
    path: JsonPath;
    parentId: string | null;
    keyText: string;
    keyLabel: string;
    isArrayItem: boolean;
    depth: number;
  };

  const stack: StackEntry[] = [
    {
      value: rootValue,
      path: ROOT_PATH,
      parentId: null,
      keyText: "",
      keyLabel: "root",
      isArrayItem: false,
      depth: 0,
    },
  ];

  while (stack.length > 0) {
    const entry = stack.pop()!;
    const id = entry.depth === 0 ? ROOT_PATH_ID : encodePathId(entry.path);
    const valueType = getJsonValueType(entry.value);
    const { displayValue, searchableValue } = formatDisplayAndSearchValue(
      entry.value,
      valueType,
    );
    const childIds: string[] = [];

    const node: JsonTreeNode = {
      id,
      parentId: entry.parentId,
      path: entry.path,
      keyText: entry.keyText,
      keyLabel: entry.keyLabel,
      isArrayItem: entry.isArrayItem,
      value: entry.value,
      valueType,
      displayValue,
      searchableValue,
      childIds,
      depth: entry.depth,
    };

    nodesById.set(id, node);
    allNodes.push(node);

    if (Array.isArray(entry.value)) {
      const len = entry.value.length;
      if (len > 0) {
        branchIds.push(id);
      }
      const nextEntries: StackEntry[] = new Array(len);
      for (let i = 0; i < len; i += 1) {
        const childPath: JsonPath = [...entry.path, i];
        const childId = encodePathId(childPath);
        childIds.push(childId);
        nextEntries[i] = {
          value: entry.value[i],
          path: childPath,
          parentId: id,
          keyText: String(i),
          keyLabel: `[${i}]`,
          isArrayItem: true,
          depth: entry.depth + 1,
        };
      }
      for (let i = len - 1; i >= 0; i -= 1) {
        stack.push(nextEntries[i]);
      }
    } else if (isJsonObject(entry.value)) {
      const keys = Object.keys(entry.value);
      const len = keys.length;
      if (len > 0) {
        branchIds.push(id);
      }
      const nextEntries: StackEntry[] = new Array(len);
      for (let i = 0; i < len; i += 1) {
        const k = keys[i];
        const childPath: JsonPath = [...entry.path, k];
        const childId = encodePathId(childPath);
        childIds.push(childId);
        nextEntries[i] = {
          value: entry.value[k],
          path: childPath,
          parentId: id,
          keyText: k,
          keyLabel: k.length === 0 ? '""' : k,
          isArrayItem: false,
          depth: entry.depth + 1,
        };
      }
      for (let i = len - 1; i >= 0; i -= 1) {
        stack.push(nextEntries[i]);
      }
    }
  }

  const defaultExpandedIds: string[] = [ROOT_PATH_ID];
  if (allNodes.length <= 120) {
    for (const node of allNodes) {
      if (node.depth === 1 && node.childIds.length > 0 && node.childIds.length <= 25) {
        defaultExpandedIds.push(node.id);
      }
    }
  }

  return {
    rootId: ROOT_PATH_ID,
    nodesById,
    allNodes,
    branchIds,
    defaultExpandedIds,
  };
}

export function searchTreeModel(
  model: JsonTreeModel | null,
  matcher: SearchMatcher,
): TreeSearchResult {
  const matchedIds = new Set<string>();
  const keyMatchedIds = new Set<string>();
  const valueMatchedIds = new Set<string>();
  const orderedMatchIds: string[] = [];
  const autoExpandedIds = new Set<string>();

  if (!model || !matcher.active || matcher.error) {
    return {
      matchedIds,
      keyMatchedIds,
      valueMatchedIds,
      orderedMatchIds,
      autoExpandedIds,
    };
  }

  const checkKeys = matcher.scope === "all" || matcher.scope === "keys";
  const checkValues = matcher.scope === "all" || matcher.scope === "values";

  for (const node of model.allNodes) {
    let hit = false;
    if (checkKeys && node.depth > 0 && !node.isArrayItem) {
      if (matcher.matches(node.keyText)) {
        keyMatchedIds.add(node.id);
        hit = true;
      }
    }
    if (
      checkValues &&
      node.valueType !== "object" &&
      node.valueType !== "array"
    ) {
      if (matcher.matches(node.searchableValue)) {
        valueMatchedIds.add(node.id);
        hit = true;
      }
    }

    if (hit) {
      matchedIds.add(node.id);
      orderedMatchIds.push(node.id);

      let cursorParent = node.parentId;
      while (cursorParent !== null && !autoExpandedIds.has(cursorParent)) {
        autoExpandedIds.add(cursorParent);
        cursorParent = model.nodesById.get(cursorParent)?.parentId ?? null;
      }
    }
  }

  return {
    matchedIds,
    keyMatchedIds,
    valueMatchedIds,
    orderedMatchIds,
    autoExpandedIds,
  };
}

export function flattenVisibleNodes(
  model: JsonTreeModel | null,
  expandedIds: ReadonlySet<string>,
  extraExpandedIds?: ReadonlySet<string>,
): JsonTreeNode[] {
  if (!model) {
    return [];
  }
  const root = model.nodesById.get(model.rootId);
  if (!root) {
    return [];
  }

  const rows: JsonTreeNode[] = [];
  const stack: JsonTreeNode[] = [root];

  while (stack.length > 0) {
    const node = stack.pop()!;
    rows.push(node);

    if (
      node.childIds.length > 0 &&
      (expandedIds.has(node.id) || (extraExpandedIds?.has(node.id) ?? false))
    ) {
      for (let i = node.childIds.length - 1; i >= 0; i -= 1) {
        const child = model.nodesById.get(node.childIds[i]);
        if (child) {
          stack.push(child);
        }
      }
    }
  }

  return rows;
}
