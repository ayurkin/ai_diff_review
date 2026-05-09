pub fn estimate_tokens(text: &str) -> u32 {
    if text.is_empty() {
        0
    } else {
        let tokens = text.len().div_ceil(4);
        u32::try_from(tokens).unwrap_or(u32::MAX).max(1)
    }
}

pub fn estimate_tokens_by_bytes(bytes: u64) -> u32 {
    if bytes == 0 {
        0
    } else {
        let tokens = bytes.div_ceil(4);
        u32::try_from(tokens).unwrap_or(u32::MAX).max(1)
    }
}

pub fn format_tokens(count: u32) -> String {
    if count >= 1_000 {
        let shortened = (count as f64) / 1_000.0;
        let rounded = (shortened * 10.0).round() / 10.0;
        if (rounded.fract()).abs() < f64::EPSILON {
            format!("{rounded:.0}K")
        } else {
            format!("{rounded:.1}K")
        }
    } else {
        count.to_string()
    }
}
