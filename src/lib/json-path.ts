import {
  isJsonObject,
  setSafeProperty,
  type JsonObject,
  type JsonValue,
} from "@/lib/lossless-json";

export type PathSegment = string | number;
export type JsonPath = readonly PathSegment[];

export const ROOT_PATH: JsonPath = [];
export const ROOT_PATH_ID = "[]";

const IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function encodePathId(path: JsonPath): string {
  return JSON.stringify(path);
}

export function decodePathId(pathId: string): JsonPath {
  try {
    const parsed = JSON.parse(pathId) as unknown;
    if (
      Array.isArray(parsed) &&
      parsed.every(
        (seg) => typeof seg === "string" || typeof seg === "number",
      )
    ) {
      return parsed;
    }
  } catch {
    // ignore malformed IDs
  }
  return ROOT_PATH;
}

export function formatJsonPath(path: JsonPath): string {
  if (path.length === 0) {
    return "$";
  }
  let out = "$";
  for (const seg of path) {
    if (typeof seg === "number") {
      out += `[${seg}]`;
    } else if (IDENTIFIER_RE.test(seg)) {
      out += `.${seg}`;
    } else {
      out += `[${JSON.stringify(seg)}]`;
    }
  }
  return out;
}

export function pathsEqual(a: JsonPath, b: JsonPath): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function isAncestorOrSelfPath(
  ancestor: JsonPath,
  candidate: JsonPath,
): boolean {
  if (ancestor.length > candidate.length) {
    return false;
  }
  for (let i = 0; i < ancestor.length; i += 1) {
    if (ancestor[i] !== candidate[i]) {
      return false;
    }
  }
  return true;
}

export function getAncestorPathIds(path: JsonPath): string[] {
  const ids: string[] = [ROOT_PATH_ID];
  for (let i = 1; i < path.length; i += 1) {
    ids.push(encodePathId(path.slice(0, i)));
  }
  return ids;
}

export function getJsonAtPath(
  root: JsonValue,
  path: JsonPath,
): { found: true; value: JsonValue } | { found: false; value: undefined } {
  let cursor: JsonValue = root;
  for (const seg of path) {
    if (typeof seg === "number") {
      if (!Array.isArray(cursor) || seg < 0 || seg >= cursor.length) {
        return { found: false, value: undefined };
      }
      cursor = cursor[seg];
    } else {
      if (!isJsonObject(cursor) || !Object.prototype.hasOwnProperty.call(cursor, seg)) {
        return { found: false, value: undefined };
      }
      cursor = cursor[seg];
    }
  }
  return { found: true, value: cursor };
}

function cloneObjectWithEntry(
  source: JsonObject,
  targetKey: string,
  nextChild: JsonValue,
): JsonObject {
  const clone: JsonObject = {};
  for (const key of Object.keys(source)) {
    setSafeProperty(clone, key, key === targetKey ? nextChild : source[key]);
  }
  if (!Object.prototype.hasOwnProperty.call(source, targetKey)) {
    setSafeProperty(clone, targetKey, nextChild);
  }
  return clone;
}

function cloneObjectWithoutKey(
  source: JsonObject,
  removedKey: string,
): JsonObject {
  const clone: JsonObject = {};
  for (const key of Object.keys(source)) {
    if (key !== removedKey) {
      setSafeProperty(clone, key, source[key]);
    }
  }
  return clone;
}

export function setJsonAtPath(
  root: JsonValue,
  path: JsonPath,
  nextValue: JsonValue,
): { ok: true; value: JsonValue } | { ok: false; error: string } {
  if (path.length === 0) {
    return { ok: true, value: nextValue };
  }

  const updateRec = (
    current: JsonValue,
    depth: number,
  ): { ok: true; value: JsonValue } | { ok: false; error: string } => {
    const seg = path[depth];
    const isLast = depth === path.length - 1;

    if (typeof seg === "number") {
      if (!Array.isArray(current)) {
        return {
          ok: false,
          error: `Expected array at ${formatJsonPath(path.slice(0, depth))}`,
        };
      }
      if (seg < 0 || seg >= current.length) {
        return {
          ok: false,
          error: `Array index [${seg}] out of bounds`,
        };
      }
      const nextArr = current.slice();
      if (isLast) {
        nextArr[seg] = nextValue;
        return { ok: true, value: nextArr };
      }
      const childResult = updateRec(current[seg], depth + 1);
      if (!childResult.ok) return childResult;
      nextArr[seg] = childResult.value;
      return { ok: true, value: nextArr };
    }

    if (!isJsonObject(current)) {
      return {
        ok: false,
        error: `Expected object at ${formatJsonPath(path.slice(0, depth))}`,
      };
    }
    if (!isLast && !Object.prototype.hasOwnProperty.call(current, seg)) {
      return {
        ok: false,
        error: `Missing property ${JSON.stringify(seg)}`,
      };
    }

    if (isLast) {
      return {
        ok: true,
        value: cloneObjectWithEntry(current, seg, nextValue),
      };
    }

    const childResult = updateRec(current[seg], depth + 1);
    if (!childResult.ok) return childResult;
    return {
      ok: true,
      value: cloneObjectWithEntry(current, seg, childResult.value),
    };
  };

  return updateRec(root, 0);
}

export function deleteJsonAtPath(
  root: JsonValue,
  path: JsonPath,
): { ok: true; value: JsonValue } | { ok: false; error: string } {
  if (path.length === 0) {
    return { ok: false, error: "Root node cannot be deleted" };
  }

  const deleteRec = (
    current: JsonValue,
    depth: number,
  ): { ok: true; value: JsonValue } | { ok: false; error: string } => {
    const seg = path[depth];
    const isLast = depth === path.length - 1;

    if (typeof seg === "number") {
      if (!Array.isArray(current) || seg < 0 || seg >= current.length) {
        return {
          ok: false,
          error: `Array index [${seg}] out of bounds`,
        };
      }
      const nextArr = current.slice();
      if (isLast) {
        nextArr.splice(seg, 1);
        return { ok: true, value: nextArr };
      }
      const childResult = deleteRec(current[seg], depth + 1);
      if (!childResult.ok) return childResult;
      nextArr[seg] = childResult.value;
      return { ok: true, value: nextArr };
    }

    if (
      !isJsonObject(current) ||
      !Object.prototype.hasOwnProperty.call(current, seg)
    ) {
      return {
        ok: false,
        error: `Property ${JSON.stringify(seg)} not found`,
      };
    }
    if (isLast) {
      return {
        ok: true,
        value: cloneObjectWithoutKey(current, seg),
      };
    }
    const childResult = deleteRec(current[seg], depth + 1);
    if (!childResult.ok) return childResult;
    return {
      ok: true,
      value: cloneObjectWithEntry(current, seg, childResult.value),
    };
  };

  return deleteRec(root, 0);
}
