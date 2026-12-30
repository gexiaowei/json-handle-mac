import { useMemo, useState } from "react";
import { Check, Copy, ExternalLink, RefreshCw } from "lucide-react";
import Prism from "prismjs";
import "prismjs/components/prism-typescript";
import "prismjs/components/prism-java";
import "prismjs/components/prism-kotlin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ThemeMode } from "@/hooks/useTheme";
import {
  openExternalUrl,
  PROJECT_URL,
  RELEASES_URL,
  WEBSITE_URL,
  type UpdateCheckState,
} from "@/hooks/useUpdateCheck";
import { generateTypes, type CodegenLanguage } from "@/lib/codegen";
import type { Locale, TranslationDict } from "@/lib/i18n";
import { formatJsonPath, type JsonPath } from "@/lib/json-path";
import type { JsonValue } from "@/lib/lossless-json";
import { cn } from "@/lib/utils";

interface TypeGeneratorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetValue: JsonValue | undefined;
  targetPath: JsonPath;
  t: TranslationDict;
  onCopied: () => void;
}

export function TypeGeneratorDialog({
  open,
  onOpenChange,
  targetValue,
  targetPath,
  t,
  onCopied,
}: TypeGeneratorDialogProps) {
  const [lang, setLang] = useState<CodegenLanguage>("ts");
  const [copied, setCopied] = useState(false);

  const generated = useMemo(() => {
    if (!open || targetValue === undefined) {
      return "";
    }
    return generateTypes(targetValue, targetPath, lang);
  }, [open, targetValue, targetPath, lang]);

  const highlighted = useMemo(() => {
    if (!generated) return "";
    const prismLang =
      lang === "ts" ? "typescript" : lang === "java" ? "java" : "kotlin";
    return Prism.highlight(generated, Prism.languages[prismLang], prismLang);
  }, [generated, lang]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(generated);
    setCopied(true);
    onCopied();
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t.typeGeneratorTitle}</DialogTitle>
          <DialogDescription className="flex items-center gap-2 text-xs">
            <span>{t.typeGeneratorDesc}</span>
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
              {formatJsonPath(targetPath)}
            </code>
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={lang}
          onValueChange={(val) => setLang(val as CodegenLanguage)}
        >
          <div className="flex items-center justify-between gap-2">
            <TabsList>
              <TabsTrigger value="ts">TypeScript</TabsTrigger>
              <TabsTrigger value="java">Java</TabsTrigger>
              <TabsTrigger value="kt">Kotlin</TabsTrigger>
            </TabsList>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleCopy()}
              disabled={!generated}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? t.copied : t.copy}
            </Button>
          </div>
          <TabsContent value={lang}>
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <pre className="prism-output max-h-[52vh] overflow-auto text-xs">
                <code
                  className={`language-${lang}`}
                  dangerouslySetInnerHTML={{
                    __html: highlighted,
                  }}
                />
              </pre>
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>{t.close}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  indentSize: 2 | 4;
  onIndentSizeChange: (size: 2 | 4) => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  updateCheck: UpdateCheckState;
  onCheckForUpdates: () => void;
  t: TranslationDict;
}

export function SettingsDialog({
  open,
  onOpenChange,
  indentSize,
  onIndentSizeChange,
  theme,
  onThemeChange,
  locale,
  onLocaleChange,
  updateCheck,
  onCheckForUpdates,
  t,
}: SettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t.settingsTitle}</DialogTitle>
          <DialogDescription className="sr-only">
            {t.settingsTitle}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {/* Appearance */}
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/30 p-3">
            <div>
              <div className="text-sm font-medium">{t.themeLabel}</div>
              <div className="text-xs text-muted-foreground">{t.themeDesc}</div>
            </div>
            <div className="flex shrink-0 gap-1.5">
              {(["system", "light", "dark"] as const).map((m) => {
                const label =
                  m === "system"
                    ? t.themeSystem
                    : m === "light"
                      ? t.themeLight
                      : t.themeDark;
                return (
                  <Button
                    key={m}
                    size="sm"
                    variant={theme === m ? "default" : "outline"}
                    className="h-7 px-2.5 text-xs"
                    onClick={() => onThemeChange(m)}
                  >
                    {label}
                  </Button>
                );
              })}
            </div>
          </div>

          {/* Language */}
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/30 p-3">
            <div>
              <div className="text-sm font-medium">{t.languageLabel}</div>
              <div className="text-xs text-muted-foreground">
                {t.languageDesc}
              </div>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <Button
                size="sm"
                variant={locale === "zh" ? "default" : "outline"}
                className="h-7 px-2.5 text-xs"
                onClick={() => onLocaleChange("zh")}
              >
                中文
              </Button>
              <Button
                size="sm"
                variant={locale === "en" ? "default" : "outline"}
                className="h-7 px-2.5 text-xs"
                onClick={() => onLocaleChange("en")}
              >
                English
              </Button>
            </div>
          </div>

          {/* Indent size */}
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/30 p-3">
            <div>
              <div className="text-sm font-medium">{t.indentSize}</div>
              <div className="text-xs text-muted-foreground">{t.indentDesc}</div>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <Button
                size="sm"
                variant={indentSize === 2 ? "default" : "outline"}
                className="h-7 px-2.5 text-xs"
                onClick={() => onIndentSizeChange(2)}
              >
                {t.spaces2}
              </Button>
              <Button
                size="sm"
                variant={indentSize === 4 ? "default" : "outline"}
                className="h-7 px-2.5 text-xs"
                onClick={() => onIndentSizeChange(4)}
              >
                {t.spaces4}
              </Button>
            </div>
          </div>

          {/* Updates */}
          <div className="rounded-md border border-border bg-muted/30 p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium">{t.versionUpdates}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {t.currentVersion} {updateCheck.currentVersion}
                  {updateCheck.latestVersion
                    ? ` · ${t.latestVersion} ${updateCheck.latestVersion}`
                    : ""}
                </div>
              </div>
              <Badge
                className={cn(
                  "shrink-0 rounded-full border px-2.5 py-0.5 text-[11px]",
                  updateCheck.status === "available" &&
                    "border-blue-300 bg-blue-500/15 text-blue-700 dark:border-blue-500/40 dark:text-blue-300",
                  updateCheck.status === "current" &&
                    "border-emerald-300 bg-emerald-500/15 text-emerald-700 dark:border-emerald-500/40 dark:text-emerald-300",
                  updateCheck.status === "error" &&
                    "border-rose-300 bg-rose-500/15 text-rose-700 dark:border-rose-500/40 dark:text-rose-300",
                  (updateCheck.status === "idle" ||
                    updateCheck.status === "checking") &&
                    "border-border bg-muted text-muted-foreground",
                )}
              >
                {updateCheck.status === "checking"
                  ? t.checking
                  : updateCheck.status === "available"
                    ? t.updateAvailable
                    : updateCheck.status === "current"
                      ? t.upToDate
                      : updateCheck.status === "error"
                        ? t.checkFailed
                        : t.notChecked}
              </Badge>
            </div>
            <div className="mt-2 text-xs text-muted-foreground">
              {updateCheck.message || t.updateDefaultMsg}
            </div>
            {updateCheck.checkedAt ? (
              <div className="mt-1 text-[11px] text-muted-foreground">
                {t.checkedAt} {updateCheck.checkedAt}
              </div>
            ) : null}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                className="h-7 text-xs"
                onClick={onCheckForUpdates}
                disabled={updateCheck.status === "checking"}
              >
                <RefreshCw
                  className={cn(
                    "h-3.5 w-3.5",
                    updateCheck.status === "checking" && "animate-spin",
                  )}
                />
                {t.checkForUpdates}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => void openExternalUrl(updateCheck.releaseUrl)}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {t.openDownloadPage}
              </Button>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>{t.close}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface AboutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentVersion: string;
  onOpenUpdateSettings: () => void;
  t: TranslationDict;
}

export function AboutDialog({
  open,
  onOpenChange,
  currentVersion,
  onOpenUpdateSettings,
  t,
}: AboutDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Kakko</DialogTitle>
          <DialogDescription className="sr-only">
            {t.about} Kakko
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex items-center gap-3 rounded-md border border-border bg-muted/30 p-3">
            <img
              src="/app-icon.png"
              alt=""
              className="h-12 w-12 rounded-lg"
              draggable={false}
            />
            <div className="min-w-0">
              <div className="text-sm font-semibold">Kakko</div>
              <div className="text-xs text-muted-foreground">
                Version {currentVersion}
              </div>
              <div className="text-xs text-muted-foreground">
                Copyright © {new Date().getFullYear()} chaibai.com.cn
              </div>
            </div>
          </div>

          <div className="rounded-md border border-border bg-muted/30 p-3 text-xs leading-5 text-muted-foreground">
            {t.aboutDesc}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void openExternalUrl(WEBSITE_URL)}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t.website}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void openExternalUrl(PROJECT_URL)}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t.projectPage}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void openExternalUrl(RELEASES_URL)}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t.releases}
            </Button>
            <Button size="sm" onClick={onOpenUpdateSettings}>
              {t.checkForUpdates}
            </Button>
          </div>
        </div>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>{t.close}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface UnsavedChangesDialogProps {
  open: boolean;
  onCancel: () => void;
  onDiscard: () => void;
  onSaveAndContinue: () => void;
  canSave: boolean;
  t: TranslationDict;
}

export function UnsavedChangesDialog({
  open,
  onCancel,
  onDiscard,
  onSaveAndContinue,
  canSave,
  t,
}: UnsavedChangesDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t.unsavedTitle}</DialogTitle>
          <DialogDescription>{t.unsavedDesc}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="destructive" size="sm" onClick={onDiscard}>
            {t.discardChanges}
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onCancel}>
              {t.cancel}
            </Button>
            <Button size="sm" onClick={onSaveAndContinue} disabled={!canSave}>
              {t.saveAndContinue}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
