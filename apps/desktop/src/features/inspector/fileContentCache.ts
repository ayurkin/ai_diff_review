import {
  type FileDiff,
  type FilePreview,
  loadFileDiff,
  loadFilePreview,
} from "@/api";
import type { InspectorViewMode } from "@/components/FileInspector";
import type { TreeFile } from "@/lib/fileTree";

const MAX_FILE_CACHE_ENTRIES = 80;

export type FileContentCaches = {
  diffs: Map<string, FileDiff>;
  previews: Map<string, FilePreview>;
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

export function rememberFileContent<T>(cache: Map<string, T>, key: string, value: T) {
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, value);
  while (cache.size > MAX_FILE_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (!oldest) {
      break;
    }
    cache.delete(oldest);
  }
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
  return previewFromDiff(diff) ?? caches.previews.get(previewCacheKey) ?? null;
}

export function rememberPreviewForDiff(
  caches: FileContentCaches,
  cacheScope: string,
  diff: FileDiff,
  preview: FilePreview,
) {
  rememberFileContent(
    caches.previews,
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
    let diff = caches.diffs.get(diffCacheKey);
    if (!diff) {
      diff = await loadFileDiff(repoId, file.id);
      rememberFileContent(caches.diffs, diffCacheKey, diff);
    }
    if (mode !== "result") {
      return { diff, preview: null };
    }
    const previewCacheKey = fileContentCacheKey(cacheScope, file.path, "preview");
    let preview = previewFromDiff(diff) ?? caches.previews.get(previewCacheKey);
    if (!preview) {
      preview = await loadFilePreview(repoId, file.id);
      rememberFileContent(caches.previews, previewCacheKey, preview);
    }
    return { diff, preview };
  }

  const previewCacheKey = fileContentCacheKey(cacheScope, file.path, "preview");
  let preview = caches.previews.get(previewCacheKey);
  if (!preview) {
    preview = await loadFilePreview(repoId, file.id);
    rememberFileContent(caches.previews, previewCacheKey, preview);
  }
  return { diff: null, preview };
}
