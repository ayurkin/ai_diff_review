import type { FileId } from "@/api";
import type { FolderRow, TreeFile } from "@/lib/fileTree";

export type TreeContextMenuState =
  | {
      kind: "files";
      x: number;
      y: number;
      files: TreeFile[];
    }
  | {
      kind: "folder";
      x: number;
      y: number;
      folder: FolderRow;
    };

type TreeContextMenuProps = {
  menu: TreeContextMenuState;
  onSetFiles: (ids: FileId[], selected: boolean) => void;
  onCopyPaths: (paths: string[], absolute: boolean) => void;
  onClose: () => void;
};

export function TreeContextMenu({
  menu,
  onSetFiles,
  onCopyPaths,
  onClose,
}: TreeContextMenuProps) {
  const paths = menu.kind === "files" ? menu.files.map((file) => file.path) : [menu.folder.path];
  const ids = menu.kind === "files" ? menu.files.map((file) => file.id) : menu.folder.fileIds;
  const isMultiFile = menu.kind === "files" && menu.files.length > 1;

  return (
    <div
      className="tree-context-menu"
      style={{ left: menu.x, top: menu.y }}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <button
        type="button"
        onClick={() => {
          onSetFiles(ids, true);
          onClose();
        }}
      >
        {menu.kind === "folder"
          ? "Select all in folder"
          : isMultiFile
            ? "Select highlighted files"
            : "Select"}
      </button>
      <button
        type="button"
        onClick={() => {
          onSetFiles(ids, false);
          onClose();
        }}
      >
        {menu.kind === "folder"
          ? "Deselect all in folder"
          : isMultiFile
            ? "Deselect highlighted files"
            : "Deselect"}
      </button>
      <hr />
      <button
        type="button"
        onClick={() => {
          onCopyPaths(paths, false);
          onClose();
        }}
      >
        {isMultiFile ? "Copy highlighted relative paths" : "Copy relative path"}
      </button>
      <button
        type="button"
        onClick={() => {
          onCopyPaths(paths, true);
          onClose();
        }}
      >
        {isMultiFile ? "Copy highlighted full paths" : "Copy full path"}
      </button>
    </div>
  );
}
