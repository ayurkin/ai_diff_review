import {
  type FileDiff,
  type FilePreview,
  loadFileDiff,
  loadFilePreview,
} from "@/api";
import type { InspectorViewMode } from "@/components/FileInspector";
import type { TreeFile } from "@/lib/fileTree";

const MAX_FILE_CACHE_BYTES = 64 * 1024 * 1024;

type CacheEntry<T> = {
  value: T;
  bytes: number;
};

export type FileContentCaches = {
  diffs: Map<string, CacheEntry<FileDiff>>;
  previews: Map<string, CacheEntry<FilePreview>>;
};

type LoadTreeFileContentOptions = {
  repoId: string;
  file: TreeFile;
  mode: InspectorViewMode;
  cacheScope: string;
  caches: FileContentCaches;
};

export function fileContentCacheKey(
  scope: string,
  path: string,
  kind: "diff" | "preview",
) {
  return `${scope}\u0000${path}\u0000${kind}`;
}

export function rememberFileContent<T>(
  caches: FileContentCaches,
  kind: "diff" | "preview",
  key: string,
  value: T,
) {
  const cache = caches[kind === "diff" ? "diffs" : "previews"] as Map<string, CacheEntry<T>>;
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, { value, bytes: estimateCacheBytes(value) });
  pruneContentCaches(caches);
}

export function readFileContent<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
): T | undefined {
  const entry = cache.get(key);
  if (!entry) {
    return undefined;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry.value;
}

export function previewFromDiff(diff: FileDiff): FilePreview | null {
  if (diff.isTooLarge || diff.file.isBinary || diff.newContent === undefined) {
    return null;
  }
  return {
    path: diff.file.path,
    content: diff.newContent,
    tokenCount: diff.file.tokenCount,
    tokenLabel: diff.file.tokenLabel,
    isTooLarge: false,
  };
}

export function cachedPreviewForDiff(
  caches: FileContentCaches,
  cacheScope: string,
  diff: FileDiff,
) {
  const previewCacheKey = fileContentCacheKey(cacheScope, diff.file.path, "preview");
  return previewFromDiff(diff) ?? readFileContent(caches.previews, previewCacheKey) ?? null;
}

export function rememberPreviewForDiff(
  caches: FileContentCaches,
  cacheScope: string,
  diff: FileDiff,
  preview: FilePreview,
) {
  rememberFileContent(
    caches,
    "preview",
    fileContentCacheKey(cacheScope, diff.file.path, "preview"),
    preview,
  );
}

export async function loadTreeFileContent({
  repoId,
  file,
  mode,
  cacheScope,
  caches,
}: LoadTreeFileContentOptions) {
  if (file.isDiffFile) {
    const diffCacheKey = fileContentCacheKey(cacheScope, file.path, "diff");
    let diff = readFileContent(caches.diffs, diffCacheKey);
    if (!diff) {
      diff = await loadFileDiff(repoId, file.id);
      rememberFileContent(caches, "diff", diffCacheKey, diff);
    }
    if (mode !== "result") {
      return { diff, preview: null };
    }
    const previewCacheKey = fileContentCacheKey(cacheScope, file.path, "preview");
    let preview = previewFromDiff(diff) ?? readFileContent(caches.previews, previewCacheKey);
    if (!preview) {
      preview = await loadFilePreview(repoId, file.id);
      rememberFileContent(caches, "preview", previewCacheKey, preview);
    }
    return { diff, preview };
  }

  const previewCacheKey = fileContentCacheKey(cacheScope, file.path, "preview");
  let preview = readFileContent(caches.previews, previewCacheKey);
  if (!preview) {
    preview = await loadFilePreview(repoId, file.id);
    rememberFileContent(caches, "preview", previewCacheKey, preview);
  }
  return { diff: null, preview };
}

function pruneContentCaches(caches: FileContentCaches) {
  while (cacheBytes(caches) > MAX_FILE_CACHE_BYTES) {
    if (!deleteOldest(caches.diffs) && !deleteOldest(caches.previews)) {
      break;
    }
  }
}

function deleteOldest<T>(cache: Map<string, CacheEntry<T>>) {
  const oldest = cache.keys().next().value;
  if (!oldest) {
    return false;
  }
  cache.delete(oldest);
  return true;
}

function cacheBytes(caches: FileContentCaches) {
  let total = 0;
  for (const entry of caches.diffs.values()) {
    total += entry.bytes;
  }
  for (const entry of caches.previews.values()) {
    total += entry.bytes;
  }
  return total;
}

function estimateCacheBytes(value: unknown): number {
  if (!value || typeof value !== "object") {
    return 0;
  }
  const record = value as Record<string, unknown>;
  return ["patch", "oldContent", "newContent", "content"].reduce((total, field) => {
    const entry = record[field];
    return total + (typeof entry === "string" ? entry.length * 2 : 0);
  }, 0);
}
