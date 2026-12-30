const RAW_NUMBER_BRAND = Symbol.for("json-handle.raw-number");

export interface RawNumber {
  readonly [RAW_NUMBER_BRAND]: true;
  readonly raw: string;
}

export type JsonPrimitive = string | number | boolean | null | RawNumber;
export type JsonArray = JsonValue[];
export type JsonObject = { [key: string]: JsonValue };
export type JsonValue = JsonPrimitive | JsonArray | JsonObject;

export type ParseResult =
  | {
      valid: true;
      value: JsonValue;
      hasUnsafeNumbers: boolean;
      error: null;
      errorOffset: null;
      errorLine: null;
      errorColumn: null;
    }
  | {
      valid: false;
      value: null;
      hasUnsafeNumbers: false;
      error: string;
      errorOffset: number | null;
      errorLine: number | null;
      errorColumn: number | null;
    };

const MAX_NESTING_DEPTH = 512;
const INTEGER_TOKEN_RE = /^-?\d+$/;

export function createRawNumber(raw: string): RawNumber {
  return {
    [RAW_NUMBER_BRAND]: true,
    raw,
  };
}

export function isRawNumber(value: unknown): value is RawNumber {
  return (
    typeof value === "object" &&
    value !== null &&
    RAW_NUMBER_BRAND in value &&
    (value as RawNumber)[RAW_NUMBER_BRAND] === true
  );
}

export function isJsonObject(value: JsonValue): value is JsonObject {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !isRawNumber(value)
  );
}

export function isUnsafeNumberToken(raw: string): boolean {
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return true;
  }
  if (INTEGER_TOKEN_RE.test(raw)) {
    return !Number.isSafeInteger(num);
  }
  // Check if significant precision was lost (ignoring formatting like 1.50 or 1e5)
  try {
    const normalizedInput = normalizeDecimalString(raw);
    const normalizedParsed = normalizeDecimalString(String(num));
    return normalizedInput !== normalizedParsed;
  } catch {
    return false;
  }
}

function normalizeDecimalString(token: string): string {
  const lower = token.toLowerCase();
  const negative = lower.startsWith("-");
  const unsigned = negative ? lower.slice(1) : lower.startsWith("+") ? lower.slice(1) : lower;
  const [mantissa, expPart] = unsigned.split("e");
  const exp = expPart ? parseInt(expPart, 10) : 0;
  const [intPart, fracPart = ""] = mantissa.split(".");
  const digits = (intPart + fracPart).replace(/^0+/, "");
  if (!digits) {
    return "0";
  }
  const adjustedExp = exp + intPart.replace(/^0+/, "").length - (intPart.replace(/^0+/, "").length === 0 ? fracPart.length - fracPart.replace(/^0+/, "").length : 0);
  const trimmedDigits = digits.replace(/0+$/, "");
  return `${negative ? "-" : ""}${trimmedDigits}e${adjustedExp}`;
}

export function setSafeProperty(
  target: JsonObject,
  key: string,
  value: JsonValue,
): void {
  if (key === "__proto__") {
    Object.defineProperty(target, key, {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  } else {
    target[key] = value;
  }
}

function computeLineAndColumn(
  source: string,
  offset: number,
): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(offset, source.length));
  let line = 1;
  let lastLineStart = 0;
  for (let i = 0; i < clamped; i += 1) {
    const code = source.charCodeAt(i);
    if (code === 10) {
      line += 1;
      lastLineStart = i + 1;
    } else if (code === 13) {
      if (i + 1 < clamped && source.charCodeAt(i + 1) === 10) {
        continue;
      }
      line += 1;
      lastLineStart = i + 1;
    }
  }
  return { line, column: clamped - lastLineStart + 1 };
}

class JsonSyntaxError extends Error {
  readonly offset: number;

  constructor(message: string, offset: number) {
    super(message);
    this.offset = offset;
  }
}

export function parseLosslessJson(source: string): ParseResult {
  let pos = 0;
  const len = source.length;
  let hasUnsafeNumbers = false;

  const skipWhitespace = () => {
    while (pos < len) {
      const ch = source.charCodeAt(pos);
      if (ch === 32 || ch === 9 || ch === 10 || ch === 13) {
        pos += 1;
      } else {
        break;
      }
    }
  };

  skipWhitespace();
  if (pos >= len) {
    return {
      valid: false,
      value: null,
      hasUnsafeNumbers: false,
      error: "Empty input — paste or open a JSON document to begin.",
      errorOffset: null,
      errorLine: null,
      errorColumn: null,
    };
  }

  const fail = (message: string, at = pos): never => {
    throw new JsonSyntaxError(message, at);
  };

  const parseString = (): string => {
    if (source.charCodeAt(pos) !== 34) {
      fail("Expected double-quoted string");
    }
    pos += 1;
    let chunkStart = pos;
    let result = "";

    while (pos < len) {
      const ch = source.charCodeAt(pos);
      if (ch === 34) {
        const out = chunkStart === pos ? result : result + source.slice(chunkStart, pos);
        pos += 1;
        return out;
      }
      if (ch < 32) {
        fail("Unescaped control character in string");
      }
      if (ch === 92) {
        if (pos > chunkStart) {
          result += source.slice(chunkStart, pos);
        }
        pos += 1;
        if (pos >= len) {
          fail("Unterminated escape sequence in string");
        }
        const esc = source.charCodeAt(pos);
        pos += 1;
        switch (esc) {
          case 34:
            result += '"';
            break;
          case 92:
            result += "\\";
            break;
          case 47:
            result += "/";
            break;
          case 98:
            result += "\b";
            break;
          case 102:
            result += "\f";
            break;
          case 110:
            result += "\n";
            break;
          case 114:
            result += "\r";
            break;
          case 116:
            result += "\t";
            break;
          case 117: {
            if (pos + 4 > len) {
              fail("Incomplete Unicode escape sequence", pos - 2);
            }
            const hex = source.slice(pos, pos + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
              fail(`Invalid Unicode escape \\u${hex}`, pos - 2);
            }
            result += String.fromCharCode(parseInt(hex, 16));
            pos += 4;
            break;
          }
          default:
            fail(`Invalid escape character \\${String.fromCharCode(esc)}`, pos - 2);
        }
        chunkStart = pos;
        continue;
      }
      pos += 1;
    }

    return fail("Unterminated string literal");
  };

  const isDigit = (code: number) => code >= 48 && code <= 57;

  const parseNumber = (): number | RawNumber => {
    const start = pos;
    if (source.charCodeAt(pos) === 45) {
      pos += 1;
      if (pos >= len) {
        fail("Unexpected end of number after '-'");
      }
    }

    const firstDigit = source.charCodeAt(pos);
    if (firstDigit === 48) {
      pos += 1;
      if (pos < len && isDigit(source.charCodeAt(pos))) {
        fail("Leading zeros are not allowed in JSON numbers");
      }
    } else if (firstDigit >= 49 && firstDigit <= 57) {
      pos += 1;
      while (pos < len && isDigit(source.charCodeAt(pos))) {
        pos += 1;
      }
    } else {
      fail("Invalid number literal");
    }

    let isInteger = true;

    if (pos < len && source.charCodeAt(pos) === 46) {
      isInteger = false;
      pos += 1;
      if (pos >= len || !isDigit(source.charCodeAt(pos))) {
        fail("Expected digit after decimal point");
      }
      while (pos < len && isDigit(source.charCodeAt(pos))) {
        pos += 1;
      }
    }

    if (pos < len) {
      const expChar = source.charCodeAt(pos);
      if (expChar === 101 || expChar === 69) {
        isInteger = false;
        pos += 1;
        if (pos < len) {
          const sign = source.charCodeAt(pos);
          if (sign === 43 || sign === 45) {
            pos += 1;
          }
        }
        if (pos >= len || !isDigit(source.charCodeAt(pos))) {
          fail("Expected digit in number exponent");
        }
        while (pos < len && isDigit(source.charCodeAt(pos))) {
          pos += 1;
        }
      }
    }

    const raw = source.slice(start, pos);
    const num = Number(raw);

    if (isUnsafeNumberToken(raw)) {
      hasUnsafeNumbers = true;
    }

    if (
      Number.isFinite(num) &&
      !Object.is(num, -0) &&
      String(num) === raw &&
      (!isInteger || Number.isSafeInteger(num))
    ) {
      return num;
    }

    return createRawNumber(raw);
  };

  const parseArray = (depth: number): JsonArray => {
    if (depth > MAX_NESTING_DEPTH) {
      fail(`Maximum nesting depth (${MAX_NESTING_DEPTH}) exceeded`);
    }
    pos += 1; // skip '['
    skipWhitespace();
    const items: JsonArray = [];
    if (pos < len && source.charCodeAt(pos) === 93) {
      pos += 1;
      return items;
    }

    while (pos < len) {
      items.push(parseValue(depth + 1));
      skipWhitespace();
      if (pos >= len) {
        fail("Unterminated array — expected ',' or ']'");
      }
      const ch = source.charCodeAt(pos);
      if (ch === 93) {
        pos += 1;
        return items;
      }
      if (ch === 44) {
        const commaPos = pos;
        pos += 1;
        skipWhitespace();
        if (pos < len && source.charCodeAt(pos) === 93) {
          fail("Trailing comma in array is not valid JSON", commaPos);
        }
        continue;
      }
      fail("Expected ',' or ']' in array");
    }

    return fail("Unterminated array");
  };

  const parseObject = (depth: number): JsonObject => {
    if (depth > MAX_NESTING_DEPTH) {
      fail(`Maximum nesting depth (${MAX_NESTING_DEPTH}) exceeded`);
    }
    pos += 1; // skip '{'
    skipWhitespace();
    const obj: JsonObject = {};
    if (pos < len && source.charCodeAt(pos) === 125) {
      pos += 1;
      return obj;
    }

    while (pos < len) {
      if (source.charCodeAt(pos) !== 34) {
        fail("Expected double-quoted property name in object");
      }
      const key = parseString();
      skipWhitespace();
      if (pos >= len || source.charCodeAt(pos) !== 58) {
        fail("Expected ':' after property name in object");
      }
      pos += 1;
      skipWhitespace();
      const val = parseValue(depth + 1);
      setSafeProperty(obj, key, val);
      skipWhitespace();
      if (pos >= len) {
        fail("Unterminated object — expected ',' or '}'");
      }
      const ch = source.charCodeAt(pos);
      if (ch === 125) {
        pos += 1;
        return obj;
      }
      if (ch === 44) {
        const commaPos = pos;
        pos += 1;
        skipWhitespace();
        if (pos < len && source.charCodeAt(pos) === 125) {
          fail("Trailing comma in object is not valid JSON", commaPos);
        }
        continue;
      }
      fail("Expected ',' or '}' in object");
    }

    return fail("Unterminated object");
  };

  const parseValue = (depth: number): JsonValue => {
    skipWhitespace();
    if (pos >= len) {
      fail("Unexpected end of JSON input");
    }
    const ch = source.charCodeAt(pos);
    switch (ch) {
      case 123: // '{'
        return parseObject(depth);
      case 91: // '['
        return parseArray(depth);
      case 34: // '"'
        return parseString();
      case 116: // 'true'
        if (source.startsWith("true", pos)) {
          pos += 4;
          return true;
        }
        return fail("Unexpected token — did you mean 'true'?");
      case 102: // 'false'
        if (source.startsWith("false", pos)) {
          pos += 5;
          return false;
        }
        return fail("Unexpected token — did you mean 'false'?");
      case 110: // 'null'
        if (source.startsWith("null", pos)) {
          pos += 4;
          return null;
        }
        return fail("Unexpected token — did you mean 'null'?");
      default:
        if (ch === 45 || (ch >= 48 && ch <= 57)) {
          return parseNumber();
        }
        return fail(`Unexpected character '${source[pos]}'`);
    }
  };

  try {
    const value = parseValue(0);
    skipWhitespace();
    if (pos < len) {
      fail(`Unexpected trailing token '${source[pos]}' after root JSON value`);
    }
    return {
      valid: true,
      value,
      hasUnsafeNumbers,
      error: null,
      errorOffset: null,
      errorLine: null,
      errorColumn: null,
    };
  } catch (err) {
    if (err instanceof JsonSyntaxError) {
      const { line, column } = computeLineAndColumn(source, err.offset);
      return {
        valid: false,
        value: null,
        hasUnsafeNumbers: false,
        error: `${err.message} (line ${line}, col ${column})`,
        errorOffset: err.offset,
        errorLine: line,
        errorColumn: column,
      };
    }
    const message = err instanceof Error ? err.message : "Unknown parsing error";
    return {
      valid: false,
      value: null,
      hasUnsafeNumbers: false,
      error: message,
      errorOffset: null,
      errorLine: null,
      errorColumn: null,
    };
  }
}

export function stringifyLosslessJson(
  value: JsonValue,
  space?: number,
): string {
  const indentUnit =
    typeof space === "number" && space > 0 ? " ".repeat(space) : "";

  const serialize = (val: JsonValue, depth: number): string => {
    if (val === null) {
      return "null";
    }
    if (isRawNumber(val)) {
      return val.raw;
    }
    switch (typeof val) {
      case "boolean":
        return val ? "true" : "false";
      case "number":
        return Number.isFinite(val) ? String(val) : "null";
      case "string":
        return JSON.stringify(val);
      default:
        break;
    }

    if (Array.isArray(val)) {
      if (val.length === 0) {
        return "[]";
      }
      if (!indentUnit) {
        return `[${val.map((item) => serialize(item, depth + 1)).join(",")}]`;
      }
      const childIndent = indentUnit.repeat(depth + 1);
      const closeIndent = indentUnit.repeat(depth);
      const items = val
        .map((item) => `${childIndent}${serialize(item, depth + 1)}`)
        .join(",\n");
      return `[\n${items}\n${closeIndent}]`;
    }

    const keys = Object.keys(val);
    if (keys.length === 0) {
      return "{}";
    }
    if (!indentUnit) {
      const pairs = keys.map(
        (k) => `${JSON.stringify(k)}:${serialize(val[k], depth + 1)}`,
      );
      return `{${pairs.join(",")}}`;
    }
    const childIndent = indentUnit.repeat(depth + 1);
    const closeIndent = indentUnit.repeat(depth);
    const pairs = keys
      .map(
        (k) =>
          `${childIndent}${JSON.stringify(k)}: ${serialize(val[k], depth + 1)}`,
      )
      .join(",\n");
    return `{\n${pairs}\n${closeIndent}}`;
  };

  return serialize(value, 0);
}

export function getJsonValueType(
  value: JsonValue,
): "null" | "boolean" | "number" | "string" | "array" | "object" {
  if (value === null) return "null";
  if (isRawNumber(value) || typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "string") return "string";
  if (Array.isArray(value)) return "array";
  return "object";
}

export function summarizeJsonValue(value: JsonValue): string {
  if (value === null) return "null";
  if (isRawNumber(value)) return valOrRaw(value);
  if (Array.isArray(value)) return `Array(${value.length})`;
  if (typeof value === "object") return `Object(${Object.keys(value).length})`;
  return JSON.stringify(value);
}

function valOrRaw(value: RawNumber): string {
  return value.raw;
}
