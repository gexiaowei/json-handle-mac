import { useCallback, useEffect, useState } from "react";

export interface UpdateCheckState {
  status: "idle" | "checking" | "available" | "current" | "error";
  currentVersion: string;
  latestVersion: string | null;
  releaseUrl: string;
  checkedAt: string | null;
  message: string;
}

interface GitHubRelease {
  tag_name?: string;
  html_url?: string;
  name?: string;
  published_at?: string;
}

export const LATEST_RELEASE_API_URL =
  "https://api.github.com/repos/gexiaowei/kakko/releases/latest";
export const RELEASES_URL =
  "https://github.com/gexiaowei/kakko/releases/latest";
export const PROJECT_URL = "https://github.com/gexiaowei/kakko";
export const WEBSITE_URL = "https://referenceerror.xyz/kakko/";

function normalizeVersion(version: string): string {
  return version.trim().replace(/^v/i, "").split(/[+-]/)[0];
}

function compareVersions(left: string, right: string): number {
  const leftParts = normalizeVersion(left).split(".").map(Number);
  const rightParts = normalizeVersion(right).split(".").map(Number);
  const length = Math.max(leftParts.length, rightParts.length);

  for (let i = 0; i < length; i += 1) {
    const leftPart = Number.isFinite(leftParts[i]) ? leftParts[i] : 0;
    const rightPart = Number.isFinite(rightParts[i]) ? rightParts[i] : 0;
    if (leftPart !== rightPart) {
      return leftPart > rightPart ? 1 : -1;
    }
  }
  return 0;
}

export async function getCurrentAppVersion(): Promise<string> {
  if (!("__TAURI_INTERNALS__" in window)) {
    return __APP_VERSION__;
  }
  const { getVersion } = await import("@tauri-apps/api/app");
  return getVersion();
}

export async function openExternalUrl(url: string): Promise<void> {
  if ("__TAURI_INTERNALS__" in window) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("open_external_url", { url });
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export function useUpdateCheck(onStatus?: (msg: string) => void) {
  const [updateCheck, setUpdateCheck] = useState<UpdateCheckState>({
    status: "idle",
    currentVersion: __APP_VERSION__,
    latestVersion: null,
    releaseUrl: RELEASES_URL,
    checkedAt: null,
    message: "",
  });

  useEffect(() => {
    getCurrentAppVersion()
      .then((version) => {
        setUpdateCheck((prev) => ({ ...prev, currentVersion: version }));
      })
      .catch(() => {
        setUpdateCheck((prev) => ({
          ...prev,
          currentVersion: __APP_VERSION__,
        }));
      });
  }, []);

  const checkForUpdates = useCallback(async () => {
    setUpdateCheck((prev) => ({
      ...prev,
      status: "checking",
      message: "Checking GitHub Releases...",
    }));
    onStatus?.("Checking for updates...");

    try {
      const currentVersion = await getCurrentAppVersion();
      const response = await fetch(LATEST_RELEASE_API_URL, {
        headers: { Accept: "application/vnd.github+json" },
      });

      if (!response.ok) {
        throw new Error(`GitHub returned ${response.status}`);
      }

      const release = (await response.json()) as GitHubRelease;
      const latestVersion = release.tag_name ?? release.name;
      if (!latestVersion) {
        throw new Error("Latest release did not include a version tag");
      }

      const releaseUrl = release.html_url ?? RELEASES_URL;
      const updateAvailable = compareVersions(latestVersion, currentVersion) > 0;
      const checkedAt = new Date().toLocaleString();
      const published = release.published_at
        ? ` (${new Date(release.published_at).toLocaleDateString()})`
        : "";
      const message = updateAvailable
        ? `Version ${latestVersion} is available${published}.`
        : `You are on the latest version (${currentVersion})${published}.`;

      setUpdateCheck({
        status: updateAvailable ? "available" : "current",
        currentVersion,
        latestVersion,
        releaseUrl,
        checkedAt,
        message,
      });
      onStatus?.(
        updateAvailable
          ? `Update available: ${latestVersion}`
          : "App is up to date",
      );
    } catch (error) {
      const errText =
        error instanceof Error ? error.message : "Unknown network error";
      const message = `Update check failed: ${errText}`;
      setUpdateCheck((prev) => ({
        ...prev,
        status: "error",
        checkedAt: new Date().toLocaleString(),
        message,
      }));
      onStatus?.(message);
    }
  }, [onStatus]);

  return { updateCheck, checkForUpdates };
}
