import type { JsonPath } from "@/lib/json-path";
import {
  isJsonObject,
  isRawNumber,
  type JsonObject,
  type JsonValue,
} from "@/lib/lossless-json";

export type CodegenLanguage = "ts" | "java" | "kt";

type SchemaNode =
  | { kind: "null" }
  | { kind: "boolean" }
  | { kind: "int32" }
  | { kind: "int64" }
  | { kind: "bigint" }
  | { kind: "double" }
  | { kind: "string" }
  | { kind: "any" }
  | { kind: "array"; element: SchemaNode }
  | {
      kind: "object";
      fields: Map<string, { schema: SchemaNode; optional: boolean }>;
    }
  | { kind: "union"; variants: SchemaNode[] };

const TS_IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const JAVA_IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

const JAVA_KEYWORDS = new Set([
  "abstract", "assert", "boolean", "break", "byte", "case", "catch", "char",
  "class", "const", "continue", "default", "do", "double", "else", "enum",
  "extends", "final", "finally", "float", "for", "goto", "if", "implements",
  "import", "instanceof", "int", "interface", "long", "native", "new", "null",
  "package", "private", "protected", "public", "record", "return", "short",
  "static", "strictfp", "super", "switch", "synchronized", "this", "throw",
  "throws", "transient", "true", "false", "try", "void", "volatile", "while",
]);

const KOTLIN_KEYWORDS = new Set([
  "as", "break", "class", "continue", "do", "else", "false", "for", "fun",
  "if", "in", "interface", "is", "null", "object", "package", "return",
  "super", "this", "throw", "true", "try", "typealias", "typeof", "val",
  "var", "when", "while",
]);

const INT32_MIN = -2147483648n;
const INT32_MAX = 2147483647n;
const INT64_MIN = -9223372036854775808n;
const INT64_MAX = 9223372036854775807n;

export function toPascalCase(input: string, fallback = "GeneratedType"): string {
  const words = input
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) {
    return fallback;
  }

  let joined = words
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join("");

  if (/^[0-9]/.test(joined)) {
    joined = `Type${joined}`;
  }
  return joined;
}

function toCamelCase(input: string, fallbackIndex: number): string {
  const pascal = toPascalCase(input, "");
  if (!pascal) {
    return `field${fallbackIndex}`;
  }
  const camel = pascal[0].toLowerCase() + pascal.slice(1);
  return /^[0-9]/.test(camel) ? `_${camel}` : camel;
}

export function nameFromPath(path: JsonPath): string {
  if (path.length === 0) {
    return "Root";
  }
  for (let i = path.length - 1; i >= 0; i -= 1) {
    const seg = path[i];
    if (typeof seg === "string") {
      const candidate = toPascalCase(seg, "");
      if (candidate) {
        return i === path.length - 1 ? candidate : `${candidate}Item`;
      }
    }
  }
  return "RootItem";
}

function classifyNumberToken(raw: string): SchemaNode {
  if (/^-?\d+$/.test(raw)) {
    try {
      const big = BigInt(raw);
      if (big >= INT32_MIN && big <= INT32_MAX) {
        return { kind: "int32" };
      }
      if (big >= INT64_MIN && big <= INT64_MAX) {
        return { kind: "int64" };
      }
      return { kind: "bigint" };
    } catch {
      return { kind: "double" };
    }
  }
  return { kind: "double" };
}

function inferSchema(value: JsonValue): SchemaNode {
  if (value === null) return { kind: "null" };
  if (typeof value === "boolean") return { kind: "boolean" };
  if (typeof value === "string") return { kind: "string" };
  if (isRawNumber(value)) return classifyNumberToken(value.raw);
  if (typeof value === "number") {
    if (Number.isInteger(value)) {
      return classifyNumberToken(String(value));
    }
    return { kind: "double" };
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return { kind: "array", element: { kind: "any" } };
    }
    let merged = inferSchema(value[0]);
    for (let i = 1; i < value.length; i += 1) {
      merged = mergeSchemas(merged, inferSchema(value[i]));
    }
    return { kind: "array", element: merged };
  }
  if (isJsonObject(value)) {
    return inferObjectSchema(value);
  }
  return { kind: "any" };
}

function inferObjectSchema(obj: JsonObject): SchemaNode {
  const fields = new Map<string, { schema: SchemaNode; optional: boolean }>();
  for (const key of Object.keys(obj)) {
    const childSchema = inferSchema(obj[key]);
    fields.set(key, {
      schema: childSchema,
      optional: false,
    });
  }
  return { kind: "object", fields };
}

function numericRank(kind: SchemaNode["kind"]): number {
  switch (kind) {
    case "int32":
      return 1;
    case "int64":
      return 2;
    case "bigint":
      return 3;
    case "double":
      return 4;
    default:
      return 0;
  }
}

function mergeSchemas(a: SchemaNode, b: SchemaNode): SchemaNode {
  if (a.kind === "any" || b.kind === "any") {
    return { kind: "any" };
  }
  if (a.kind === b.kind) {
    if (a.kind === "array" && b.kind === "array") {
      return { kind: "array", element: mergeSchemas(a.element, b.element) };
    }
    if (a.kind === "object" && b.kind === "object") {
      const mergedFields = new Map<
        string,
        { schema: SchemaNode; optional: boolean }
      >();
      const allKeys = new Set([...a.fields.keys(), ...b.fields.keys()]);
      for (const key of allKeys) {
        const left = a.fields.get(key);
        const right = b.fields.get(key);
        if (left && right) {
          mergedFields.set(key, {
            schema: mergeSchemas(left.schema, right.schema),
            optional: left.optional || right.optional,
          });
        } else if (left) {
          mergedFields.set(key, { schema: left.schema, optional: true });
        } else if (right) {
          mergedFields.set(key, { schema: right.schema, optional: true });
        }
      }
      return { kind: "object", fields: mergedFields };
    }
    return a;
  }

  const rankA = numericRank(a.kind);
  const rankB = numericRank(b.kind);
  if (rankA > 0 && rankB > 0) {
    const maxRank = Math.max(rankA, rankB);
    if (maxRank === 4) return { kind: "double" };
    if (maxRank === 3) return { kind: "bigint" };
    if (maxRank === 2) return { kind: "int64" };
    return { kind: "int32" };
  }

  const flattenVariants = (node: SchemaNode): SchemaNode[] =>
    node.kind === "union" ? node.variants : [node];

  const combined = [...flattenVariants(a), ...flattenVariants(b)];
  const deduped: SchemaNode[] = [];

  for (const candidate of combined) {
    const existingIdx = deduped.findIndex(
      (item) =>
        item.kind === candidate.kind ||
        (numericRank(item.kind) > 0 && numericRank(candidate.kind) > 0),
    );
    if (existingIdx === -1) {
      deduped.push(candidate);
    } else {
      deduped[existingIdx] = mergeSchemas(deduped[existingIdx], candidate);
    }
  }

  return deduped.length === 1 ? deduped[0] : { kind: "union", variants: deduped };
}

function allocateUniqueName(desired: string, used: Set<string>): string {
  let candidate = desired;
  let counter = 2;
  while (used.has(candidate)) {
    candidate = `${desired}${counter}`;
    counter += 1;
  }
  used.add(candidate);
  return candidate;
}

export function generateTypes(
  value: JsonValue,
  path: JsonPath,
  lang: CodegenLanguage,
): string {
  const rootName = nameFromPath(path);
  const schema = inferSchema(value);
  switch (lang) {
    case "ts":
      return emitTypeScript(schema, rootName);
    case "java":
      return emitJava(schema, rootName);
    case "kt":
      return emitKotlin(schema, rootName);
  }
}

function emitTypeScript(rootSchema: SchemaNode, rootName: string): string {
  const declarations: string[] = [];
  const usedNames = new Set<string>();

  const formatTsKey = (key: string): string =>
    TS_IDENTIFIER_RE.test(key) ? key : JSON.stringify(key);

  const renderType = (node: SchemaNode, suggestedName: string): string => {
    switch (node.kind) {
      case "null":
        return "null";
      case "boolean":
        return "boolean";
      case "int32":
      case "int64":
      case "double":
        return "number";
      case "bigint":
        return "number /* > Number.MAX_SAFE_INTEGER */";
      case "string":
        return "string";
      case "any":
        return "unknown";
      case "array": {
        const elem = renderType(node.element, `${suggestedName}Item`);
        return node.element.kind === "union" || elem.includes(" ")
          ? `Array<${elem}>`
          : `${elem}[]`;
      }
      case "union": {
        const parts = node.variants.map((v, idx) =>
          renderType(v, `${suggestedName}Variant${idx + 1}`),
        );
        return Array.from(new Set(parts)).join(" | ");
      }
      case "object": {
        const ifaceName = allocateUniqueName(
          toPascalCase(suggestedName, "GeneratedObject"),
          usedNames,
        );
        if (node.fields.size === 0) {
          declarations.push(`export type ${ifaceName} = Record<string, unknown>;`);
          return ifaceName;
        }
        const lines: string[] = [];
        let fieldIdx = 1;
        for (const [key, { schema, optional }] of node.fields.entries()) {
          const childName = `${ifaceName}${toPascalCase(key, `Field${fieldIdx}`)}`;
          fieldIdx += 1;
          const propType = renderType(schema, childName);
          lines.push(
            `  ${formatTsKey(key)}${optional ? "?" : ""}: ${propType};`,
          );
        }
        declarations.push(`export interface ${ifaceName} {\n${lines.join("\n")}\n}`);
        return ifaceName;
      }
    }
  };

  const rootTypeExpr = renderType(rootSchema, rootName);
  if (rootSchema.kind !== "object") {
    const aliasName = allocateUniqueName(
      toPascalCase(rootName, "Root"),
      usedNames,
    );
    declarations.push(`export type ${aliasName} = ${rootTypeExpr};`);
  }

  return declarations.reverse().join("\n\n");
}

function unwrapNullableVariant(node: SchemaNode): {
  inner: SchemaNode;
  nullable: boolean;
} {
  if (node.kind !== "union") {
    return { inner: node, nullable: node.kind === "null" };
  }
  const nonNull = node.variants.filter((v) => v.kind !== "null");
  const hasNull = nonNull.length !== node.variants.length;
  if (nonNull.length === 0) {
    return { inner: { kind: "null" }, nullable: true };
  }
  if (nonNull.length === 1) {
    return { inner: nonNull[0], nullable: hasNull };
  }
  return { inner: { kind: "any" }, nullable: true };
}

function emitJava(rootSchema: SchemaNode, rootName: string): string {
  const declarations: string[] = [];
  const usedNames = new Set<string>();
  let usesList = false;
  let usesBigInteger = false;
  let usesMap = false;

  const sanitizeJavaField = (
    key: string,
    index: number,
    usedFields: Set<string>,
  ): string => {
    let base =
      JAVA_IDENTIFIER_RE.test(key) && !JAVA_KEYWORDS.has(key)
        ? key
        : toCamelCase(key, index);
    if (JAVA_KEYWORDS.has(base)) {
      base = `${base}Value`;
    }
    return allocateUniqueName(base, usedFields);
  };

  const renderType = (node: SchemaNode, suggestedName: string): string => {
    const { inner } = unwrapNullableVariant(node);
    switch (inner.kind) {
      case "null":
      case "any":
      case "union":
        return "Object";
      case "boolean":
        return "Boolean";
      case "int32":
        return "Integer";
      case "int64":
        return "Long";
      case "bigint":
        usesBigInteger = true;
        return "BigInteger";
      case "double":
        return "Double";
      case "string":
        return "String";
      case "array": {
        usesList = true;
        const elem = renderType(inner.element, `${suggestedName}Item`);
        return `List<${elem}>`;
      }
      case "object": {
        if (inner.fields.size === 0) {
          usesMap = true;
          return "Map<String, Object>";
        }
        const recordName = allocateUniqueName(
          toPascalCase(suggestedName, "GeneratedRecord"),
          usedNames,
        );
        const usedFields = new Set<string>();
        const params: string[] = [];
        let fieldIdx = 1;
        for (const [key, { schema }] of inner.fields.entries()) {
          const childName = `${recordName}${toPascalCase(key, `Field${fieldIdx}`)}`;
          const javaType = renderType(schema, childName);
          const fieldName = sanitizeJavaField(key, fieldIdx, usedFields);
          fieldIdx += 1;
          const comment =
            fieldName !== key ? ` /* JSON: ${JSON.stringify(key)} */` : "";
          params.push(`    ${javaType} ${fieldName}${comment}`);
        }
        declarations.push(
          `public record ${recordName}(\n${params.join(",\n")}\n) {}`,
        );
        return recordName;
      }
    }
  };

  if (rootSchema.kind === "object" && rootSchema.fields.size === 0) {
    usesMap = true;
    const cls = toPascalCase(rootName, "Root");
    declarations.push(
      `public record ${cls}(Map<String, Object> value) {}`,
    );
  } else {
    const rootExpr = renderType(rootSchema, rootName);
    if (rootSchema.kind !== "object") {
      const cls = allocateUniqueName(toPascalCase(rootName, "Root"), usedNames);
      declarations.push(`public record ${cls}(${rootExpr} value) {}`);
    }
  }

  const imports: string[] = [];
  if (usesBigInteger) imports.push("import java.math.BigInteger;");
  if (usesList) imports.push("import java.util.List;");
  if (usesMap) imports.push("import java.util.Map;");

  const body = declarations.reverse().join("\n\n");
  return imports.length > 0 ? `${imports.join("\n")}\n\n${body}` : body;
}

function emitKotlin(rootSchema: SchemaNode, rootName: string): string {
  const declarations: string[] = [];
  const usedNames = new Set<string>();
  let usesBigInteger = false;

  const formatKotlinProp = (
    key: string,
    index: number,
    usedFields: Set<string>,
  ): { prop: string; comment: string } => {
    if (
      /^[A-Za-z_][A-Za-z0-9_]*$/.test(key) &&
      !KOTLIN_KEYWORDS.has(key) &&
      !usedFields.has(key)
    ) {
      usedFields.add(key);
      return { prop: key, comment: "" };
    }
    // JVM prohibits . ; [ / < > : \ in backtick identifiers
    if (
      key.length > 0 &&
      !/[.;[/<>:\\`\r\n]/.test(key) &&
      !usedFields.has(`\`${key}\``)
    ) {
      const backticked = `\`${key}\``;
      usedFields.add(backticked);
      return { prop: backticked, comment: "" };
    }
    let safe = toCamelCase(key, index);
    if (KOTLIN_KEYWORDS.has(safe)) {
      safe = `${safe}Value`;
    }
    const unique = allocateUniqueName(safe, usedFields);
    return { prop: unique, comment: ` // JSON: ${JSON.stringify(key)}` };
  };

  const renderType = (
    node: SchemaNode,
    suggestedName: string,
    forceNullable = false,
  ): string => {
    const { inner, nullable } = unwrapNullableVariant(node);
    const isNull = forceNullable || nullable;
    const suffix = isNull ? "?" : "";

    switch (inner.kind) {
      case "null":
        return "Any?";
      case "any":
      case "union":
        return `Any${isNull ? "?" : ""}`;
      case "boolean":
        return `Boolean${suffix}`;
      case "int32":
        return `Int${suffix}`;
      case "int64":
        return `Long${suffix}`;
      case "bigint":
        usesBigInteger = true;
        return `BigInteger${suffix}`;
      case "double":
        return `Double${suffix}`;
      case "string":
        return `String${suffix}`;
      case "array": {
        const elem = renderType(inner.element, `${suggestedName}Item`);
        return `List<${elem}>${suffix}`;
      }
      case "object": {
        if (inner.fields.size === 0) {
          return `Map<String, Any?>${suffix}`;
        }
        const className = allocateUniqueName(
          toPascalCase(suggestedName, "GeneratedData"),
          usedNames,
        );
        const usedFields = new Set<string>();
        const lines: string[] = [];
        const entries = Array.from(inner.fields.entries());
        for (let idx = 0; idx < entries.length; idx += 1) {
          const [key, { schema, optional }] = entries[idx];
          const childName = `${className}${toPascalCase(key, `Field${idx + 1}`)}`;
          const ktType = renderType(schema, childName, optional);
          const { prop, comment } = formatKotlinProp(key, idx + 1, usedFields);
          const defaultVal = optional ? " = null" : "";
          const comma = idx < entries.length - 1 ? "," : "";
          lines.push(`  val ${prop}: ${ktType}${defaultVal}${comma}${comment}`);
        }
        declarations.push(`data class ${className}(\n${lines.join("\n")}\n)`);
        return `${className}${suffix}`;
      }
    }
  };

  if (rootSchema.kind === "object" && rootSchema.fields.size === 0) {
    const alias = toPascalCase(rootName, "Root");
    declarations.push(`typealias ${alias} = Map<String, Any?>`);
  } else {
    const rootExpr = renderType(rootSchema, rootName);
    if (rootSchema.kind !== "object") {
      const alias = allocateUniqueName(toPascalCase(rootName, "Root"), usedNames);
      declarations.push(`typealias ${alias} = ${rootExpr}`);
    }
  }

  const body = declarations.reverse().join("\n\n");
  return usesBigInteger ? `import java.math.BigInteger\n\n${body}` : body;
}
