use std::collections::BTreeSet;

use crate::prompt::{
    append_limited, comparison_xml, escape_xml_attr, escape_xml_text, prompt_limit,
    render_prompt_template, truncate_with_marker, PromptTemplateParts,
};
use crate::{
    default_prompt_template, FileChange, FileStatus, GitClient, PromptBuildOptions,
    PromptBuildOutput, PromptChangedFilesContent, ResolvedDiffSpec, Result, MAX_DIFF_CONTENT_BYTES,
    MAX_PATCH_BYTES,
};

impl GitClient {
    pub fn build_review_prompt(
        &self,
        resolved: &ResolvedDiffSpec,
        instruction: &str,
        diff_files: &[FileChange],
        context_paths: &[String],
    ) -> Result<String> {
        self.build_review_prompt_with_template(
            resolved,
            instruction,
            default_prompt_template(),
            diff_files,
            context_paths,
        )
    }

    pub fn build_review_prompt_with_template(
        &self,
        resolved: &ResolvedDiffSpec,
        instruction: &str,
        template_body: &str,
        diff_files: &[FileChange],
        context_paths: &[String],
    ) -> Result<String> {
        Ok(self
            .build_review_prompt_with_template_and_options(
                resolved,
                instruction,
                template_body,
                diff_files,
                context_paths,
                PromptBuildOptions::default(),
            )?
            .prompt)
    }

    pub fn build_review_prompt_with_template_and_options(
        &self,
        resolved: &ResolvedDiffSpec,
        instruction: &str,
        template_body: &str,
        diff_files: &[FileChange],
        context_paths: &[String],
        options: PromptBuildOptions,
    ) -> Result<PromptBuildOutput> {
        let limit = prompt_limit(&options);
        let mut warnings = Vec::new();
        let mut files_xml = String::new();
        if !diff_files.is_empty() {
            let patch = self.files_patch(resolved, diff_files)?;
            if append_prompt_part(
                &mut files_xml,
                &format!(
                    "\n<diff_patch>\n{}\n</diff_patch>\n",
                    escape_xml_text(&patch)
                ),
                limit,
                "\n<!-- changed files truncated -->\n",
            ) {
                warnings.push(
                    "Changed files were truncated because the prompt reached its size limit."
                        .to_string(),
                );
            }
        }

        for file in diff_files {
            if reached_prompt_limit(files_xml.len(), limit) {
                warnings.push(
                    "Changed files were truncated because the prompt reached its size limit."
                        .to_string(),
                );
                break;
            }
            let include_result_content = file.status == FileStatus::Added
                || options.changed_files_content == PromptChangedFilesContent::PatchAndResult;
            if !include_result_content || file.status == FileStatus::Deleted {
                continue;
            }
            let (content, too_large) = self.show_file_limited(&resolved.right_rev, &file.path);
            if too_large {
                warnings.push(format!(
                    "{} content was omitted because it is larger than {} bytes.",
                    file.path, MAX_DIFF_CONTENT_BYTES
                ));
            }
            if append_prompt_part(
                &mut files_xml,
                &format!(
                    "\n<file path=\"{}\" status=\"{}\">\n<content_compare>\n{}\n</content_compare>\n</file>\n",
                    escape_xml_attr(&file.path),
                    escape_xml_attr(&file.status_label),
                    escape_xml_text(&content.unwrap_or_default()),
                ),
                limit,
                "\n<!-- changed file content truncated -->\n",
            ) {
                warnings.push(
                    "Changed file content was truncated because the prompt reached its size limit."
                        .to_string(),
                );
                break;
            }
        }

        let context_xml = self.context_files_xml(
            &resolved.right_rev,
            context_paths,
            limit,
            files_xml.len(),
            &mut warnings,
        );
        let directory_structure = directory_structure(diff_files, context_paths);
        let mut prompt = render_prompt_template(
            template_body,
            &PromptTemplateParts {
                instructions: instruction.to_string(),
                comparison: comparison_xml(resolved),
                directory_structure,
                supplementary_files: context_xml,
                changed_files: files_xml,
            },
        )?;
        let mut truncated = limit.is_some_and(|limit| prompt.len() > limit);
        if truncated {
            truncate_with_marker(
                &mut prompt,
                limit.expect("limit checked above"),
                "\n\n<!-- prompt truncated -->",
            );
        }
        if let Some(limit) = limit.filter(|_| truncated) {
            warnings.push(format!(
                "Prompt was truncated at {} bytes. Select fewer files or reduce context for a full prompt.",
                limit
            ));
        }
        truncated = truncated || warnings.iter().any(|warning| warning.contains("truncated"));
        Ok(PromptBuildOutput {
            bytes: prompt.len(),
            prompt,
            truncated,
            warnings,
        })
    }

    fn files_patch(&self, resolved: &ResolvedDiffSpec, files: &[FileChange]) -> Result<String> {
        if files.is_empty() {
            return Ok(String::new());
        }
        let mut paths = BTreeSet::new();
        for file in files {
            paths.insert(file.path.clone());
            if let Some(old_path) = &file.old_path {
                paths.insert(old_path.clone());
            }
        }
        let mut args = vec!["diff".to_string(), "--no-ext-diff".to_string()];
        if resolved.spec.rename_detection {
            args.push("--find-renames".to_string());
        }
        args.push(resolved.left_rev.clone());
        args.push(resolved.right_rev.clone());
        args.push("--".to_string());
        args.extend(paths);
        let output = self.run_limited(args, MAX_PATCH_BYTES)?;
        let mut patch = String::from_utf8_lossy(&output.bytes).to_string();
        if output.truncated {
            patch.push_str(&format!(
                "\n\n[ai-review: patch output truncated at {} bytes]\n",
                MAX_PATCH_BYTES
            ));
        }
        Ok(patch)
    }

    fn context_files_xml(
        &self,
        source_rev: &str,
        context_paths: &[String],
        limit: Option<usize>,
        files_xml_len: usize,
        warnings: &mut Vec<String>,
    ) -> String {
        if context_paths.is_empty() {
            return String::new();
        }

        let mut context_xml = String::from("<supplementary_files>\n");
        for path in context_paths {
            if reached_prompt_limit(files_xml_len + context_xml.len(), limit) {
                warnings.push(
                    "Supplementary files were truncated because the prompt reached its size limit."
                        .to_string(),
                );
                break;
            }
            let (content, too_large) = self.show_file_limited(source_rev, path);
            if too_large {
                warnings.push(format!(
                    "{path} content was omitted because it is larger than {MAX_DIFF_CONTENT_BYTES} bytes."
                ));
            }
            if append_prompt_part(
                &mut context_xml,
                &format!(
                    "<file path=\"{}\">\n<content>\n{}\n</content>\n</file>\n",
                    escape_xml_attr(path),
                    escape_xml_text(&content.unwrap_or_default())
                ),
                limit.map(|limit| limit.saturating_sub(files_xml_len)),
                "\n<!-- supplementary files truncated -->\n",
            ) {
                warnings.push(
                    "Supplementary files were truncated because the prompt reached its size limit."
                        .to_string(),
                );
                break;
            }
        }
        context_xml.push_str("</supplementary_files>");
        context_xml
    }
}

fn append_prompt_part(
    target: &mut String,
    value: &str,
    limit: Option<usize>,
    marker: &str,
) -> bool {
    match limit {
        Some(limit) => append_limited(target, value, limit, marker),
        None => {
            target.push_str(value);
            false
        }
    }
}

fn reached_prompt_limit(current_len: usize, limit: Option<usize>) -> bool {
    limit.is_some_and(|limit| current_len >= limit)
}

fn directory_structure(diff_files: &[FileChange], context_paths: &[String]) -> String {
    let mut all_paths: Vec<String> = diff_files
        .iter()
        .map(|file| file.path.clone())
        .chain(context_paths.iter().cloned())
        .collect();
    all_paths.sort();
    all_paths.dedup();
    all_paths
        .iter()
        .map(|path| format!("    {path}"))
        .collect::<Vec<_>>()
        .join("\n")
}
