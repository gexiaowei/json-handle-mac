import { createElement, type ReactNode } from "react";

export type SearchScope = "all" | "keys" | "values";

export interface SearchOptions {
  caseSensitive: boolean;
  regex: boolean;
  scope: SearchScope;
}

export type SearchMatcher =
  | {
      active: false;
      error: null;
      scope: SearchScope;
      matches: (text: string) => false;
      ranges: (text: string) => [];
    }
  | {
      active: true;
      error: string | null;
      scope: SearchScope;
      matches: (text: string) => boolean;
      ranges: (text: string) => Array<[number, number]>;
    };

export function createSearchMatcher(
  query: string,
  options: SearchOptions,
): SearchMatcher {
  const pattern = query.trim();
  if (!pattern) {
    return {
      active: false,
      error: null,
      scope: options.scope,
      matches: () => false,
      ranges: () => [],
    };
  }

  if (options.regex) {
    let expression: RegExp;
    try {
      expression = new RegExp(pattern, options.caseSensitive ? "g" : "gi");
    } catch (error) {
      return {
        active: true,
        error: error instanceof Error ? error.message : "Invalid pattern",
        scope: options.scope,
        matches: () => false,
        ranges: () => [],
      };
    }

    return {
      active: true,
      error: null,
      scope: options.scope,
      matches: (text) => {
        expression.lastIndex = 0;
        return expression.test(text);
      },
      ranges: (text) => {
        const ranges: Array<[number, number]> = [];
        expression.lastIndex = 0;
        for (
          let match = expression.exec(text);
          match !== null;
          match = expression.exec(text)
        ) {
          const start = match.index;
          const end = start + match[0].length;
          if (end === start) {
            expression.lastIndex += 1;
            if (expression.lastIndex > text.length) break;
            continue;
          }
          ranges.push([start, end]);
        }
        return ranges;
      },
    };
  }

  const needle = options.caseSensitive ? pattern : pattern.toLowerCase();

  return {
    active: true,
    error: null,
    scope: options.scope,
    matches: (text) => {
      const haystack = options.caseSensitive ? text : text.toLowerCase();
      return haystack.includes(needle);
    },
    ranges: (text) => {
      const haystack = options.caseSensitive ? text : text.toLowerCase();
      const ranges: Array<[number, number]> = [];
      let cursor = 0;
      let index = haystack.indexOf(needle, cursor);
      while (index !== -1) {
        const end = index + needle.length;
        ranges.push([index, end]);
        cursor = end;
        index = haystack.indexOf(needle, cursor);
      }
      return ranges;
    },
  };
}

export function highlightMatches(
  text: string,
  matcher: SearchMatcher,
  isCurrentMatch = false,
): ReactNode {
  if (!matcher.active || matcher.error) {
    return text;
  }
  const ranges = matcher.ranges(text);
  if (ranges.length === 0) {
    return text;
  }

  const parts: ReactNode[] = [];
  let cursor = 0;
  const markClass = isCurrentMatch
    ? "rounded-sm bg-amber-400 px-0.5 text-amber-950 dark:bg-amber-400 dark:text-slate-950 font-semibold"
    : "rounded-sm bg-amber-200/90 px-0.5 text-amber-950 dark:bg-amber-500/35 dark:text-amber-100";

  for (let i = 0; i < ranges.length; i += 1) {
    const [start, end] = ranges[i];
    if (start > cursor) {
      parts.push(text.slice(cursor, start));
    }
    parts.push(
      createElement(
        "mark",
        { key: `m-${i}`, className: markClass },
        text.slice(start, end),
      ),
    );
    cursor = end;
  }

  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }

  return parts;
}
