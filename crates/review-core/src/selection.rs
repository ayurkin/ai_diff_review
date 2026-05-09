use crate::FileId;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SelectionSnapshot {
    pub selected: Vec<FileId>,
    pub stale_selected: Vec<FileId>,
    pub revision: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum SelectionOp {
    Toggle {
        #[serde(alias = "fileId")]
        file_id: FileId,
    },
    Set {
        #[serde(alias = "fileId")]
        file_id: FileId,
        selected: bool,
    },
    SetMany {
        #[serde(alias = "fileIds")]
        file_ids: Vec<FileId>,
        selected: bool,
    },
    Clear,
}

#[derive(Clone, Debug, Default)]
pub struct SelectionState {
    selected: BTreeSet<FileId>,
    stale_selected: BTreeSet<FileId>,
    revision: u64,
}

impl SelectionState {
    pub fn apply(&mut self, op: SelectionOp) -> SelectionSnapshot {
        match op {
            SelectionOp::Toggle { file_id } => {
                if !self.selected.remove(&file_id) {
                    self.selected.insert(file_id);
                }
            }
            SelectionOp::Set { file_id, selected } => {
                if selected {
                    self.selected.insert(file_id);
                } else {
                    self.selected.remove(&file_id);
                    self.stale_selected.remove(&file_id);
                }
            }
            SelectionOp::SetMany { file_ids, selected } => {
                for file_id in file_ids {
                    if selected {
                        self.selected.insert(file_id);
                    } else {
                        self.selected.remove(&file_id);
                        self.stale_selected.remove(&file_id);
                    }
                }
            }
            SelectionOp::Clear => {
                self.selected.clear();
                self.stale_selected.clear();
            }
        }
        self.revision += 1;
        self.snapshot()
    }

    pub fn reconcile<I>(&mut self, visible_files: I) -> SelectionSnapshot
    where
        I: IntoIterator<Item = FileId>,
    {
        let visible: BTreeSet<FileId> = visible_files.into_iter().collect();
        let mut stale = BTreeSet::new();
        for file_id in &self.selected {
            if !visible.contains(file_id) {
                stale.insert(file_id.clone());
            }
        }
        self.stale_selected = stale;
        self.revision += 1;
        self.snapshot()
    }

    pub fn replace_selected<I>(&mut self, file_ids: I) -> SelectionSnapshot
    where
        I: IntoIterator<Item = FileId>,
    {
        self.selected = file_ids.into_iter().collect();
        self.stale_selected.clear();
        self.revision += 1;
        self.snapshot()
    }

    pub fn selected_paths(&self) -> Vec<String> {
        self.selected.iter().map(|id| id.path.clone()).collect()
    }

    pub fn snapshot(&self) -> SelectionSnapshot {
        SelectionSnapshot {
            selected: self.selected.iter().cloned().collect(),
            stale_selected: self.stale_selected.iter().cloned().collect(),
            revision: self.revision,
        }
    }
}
