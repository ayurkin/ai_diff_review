import type { Dispatch, SetStateAction } from "react";
import { type FileId, type SelectionSnapshot, updateSelection } from "@/api";
import { setManySnapshot, toggleSnapshot } from "@/lib/appState";
import type { RepoWorkspaceState } from "@/lib/settings";

type PersistWorkspace = (
  patch: Partial<RepoWorkspaceState>,
  selection?: SelectionSnapshot,
) => void;

export async function toggleFileSelection({
  repoId,
  id,
  selection,
  setSelection,
  setError,
  persistWorkspace,
}: {
  repoId: string;
  id: FileId;
  selection: SelectionSnapshot;
  setSelection: Dispatch<SetStateAction<SelectionSnapshot>>;
  setError: Dispatch<SetStateAction<string>>;
  persistWorkspace: PersistWorkspace;
}) {
  const optimistic = toggleSnapshot(selection, id);
  setSelection(optimistic);
  try {
    const nextSelection = await updateSelection(repoId, { type: "toggle", fileId: id });
    setSelection(nextSelection);
    persistWorkspace({}, nextSelection);
  } catch (caught) {
    setSelection(selection);
    setError(String(caught));
  }
}

export async function setManySelection({
  repoId,
  ids,
  selected,
  selection,
  setSelection,
  setError,
  persistWorkspace,
}: {
  repoId: string;
  ids: FileId[];
  selected: boolean;
  selection: SelectionSnapshot;
  setSelection: Dispatch<SetStateAction<SelectionSnapshot>>;
  setError: Dispatch<SetStateAction<string>>;
  persistWorkspace: PersistWorkspace;
}) {
  if (ids.length === 0) {
    return;
  }
  const optimistic = setManySnapshot(selection, ids, selected);
  setSelection(optimistic);
  try {
    const nextSelection = await updateSelection(repoId, {
      type: "setMany",
      fileIds: ids,
      selected,
    });
    setSelection(nextSelection);
    persistWorkspace({}, nextSelection);
  } catch (caught) {
    setSelection(selection);
    setError(String(caught));
  }
}
