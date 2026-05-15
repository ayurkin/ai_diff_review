use crate::{PromptBuildOptions, ResolvedDiffSpec, Result, ReviewError};

pub const DEFAULT_MAX_PROMPT_BYTES: usize = 5 * 1024 * 1024;
pub const DEFAULT_PREVIEW_PROMPT_BYTES: usize = 100 * 1024;

pub(crate) struct PromptTemplateParts {
    pub instructions: String,
    pub comparison: String,
    pub directory_structure: String,
    pub supplementary_files: String,
    pub changed_files: String,
}

pub fn default_prompt_template() -> &'static str {
    r#"<instructions>
{{instructions}}
</instructions>

<context>
{{comparison}}
    <directory_structure>
{{directory_structure}}
    </directory_structure>
    {{supplementary_files}}
</context>

<files>
{{changed_files}}
</files>"#
}

pub(crate) fn prompt_limit(options: &PromptBuildOptions) -> usize {
    options
        .preview_limit_bytes
        .or(options.max_prompt_bytes)
        .unwrap_or(DEFAULT_MAX_PROMPT_BYTES)
        .max(1024)
}

pub(crate) fn append_limited(target: &mut String, value: &str, limit: usize, marker: &str) -> bool {
    if target.len() >= limit {
        return true;
    }
    if target.len() + value.len() <= limit {
        target.push_str(value);
        return false;
    }
    let remaining = limit.saturating_sub(target.len());
    let marker_len = marker.len().min(remaining);
    let content_limit = remaining.saturating_sub(marker_len);
    let mut fragment = value.to_string();
    truncate_with_marker(&mut fragment, content_limit + marker_len, marker);
    target.push_str(&fragment);
    true
}

pub(crate) fn truncate_with_marker(value: &mut String, limit: usize, marker: &str) {
    if value.len() <= limit {
        return;
    }
    let marker_len = marker.len().min(limit);
    let mut end = limit.saturating_sub(marker_len);
    while end > 0 && !value.is_char_boundary(end) {
        end -= 1;
    }
    value.truncate(end);
    if marker_len > 0 {
        let mut suffix = marker.to_string();
        truncate_to_boundary(&mut suffix, marker_len);
        value.push_str(&suffix);
    }
}

pub(crate) fn render_prompt_template(
    template_body: &str,
    parts: &PromptTemplateParts,
) -> Result<String> {
    if !template_body.contains("{{changed_files}}") {
        return Err(ReviewError::Template(
            "template must include {{changed_files}}".to_string(),
        ));
    }

    Ok(template_body
        .replace("{{instructions}}", &parts.instructions)
        .replace("{{comparison}}", &parts.comparison)
        .replace("{{directory_structure}}", &parts.directory_structure)
        .replace("{{supplementary_files}}", &parts.supplementary_files)
        .replace("{{changed_files}}", &parts.changed_files))
}

pub(crate) fn comparison_xml(resolved: &ResolvedDiffSpec) -> String {
    format!(
        r#"    <diff>
        <mode>{mode:?}</mode>
        <base branch="{base_branch}" rev="{base_sha}" />
        <compare branch="{compare_branch}" rev="{compare_sha}" />
        <left_rev>{left_rev}</left_rev>
        <right_rev>{right_rev}</right_rev>
    </diff>"#,
        mode = resolved.spec.mode,
        base_branch = escape_xml_attr(&resolved.spec.base.branch),
        base_sha = escape_xml_attr(&resolved.base_sha),
        compare_branch = escape_xml_attr(&resolved.spec.compare.branch),
        compare_sha = escape_xml_attr(&resolved.compare_sha),
        left_rev = escape_xml_text(&resolved.left_rev),
        right_rev = escape_xml_text(&resolved.right_rev),
    )
}

pub(crate) fn escape_xml_attr(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

pub(crate) fn escape_xml_text(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

fn truncate_to_boundary(value: &mut String, limit: usize) {
    if value.len() <= limit {
        return;
    }
    let mut end = limit;
    while end > 0 && !value.is_char_boundary(end) {
        end -= 1;
    }
    value.truncate(end);
}
