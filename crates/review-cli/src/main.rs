use review_core::{DiffMode, DiffSpec, Endpoint, GitClient};
use std::env;
use std::process;

fn main() {
    if let Err(error) = run() {
        eprintln!("{error}");
        process::exit(1);
    }
}

fn run() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = env::args().collect();
    if args.len() < 3 {
        print_usage();
        return Ok(());
    }

    let command = args[1].as_str();
    let repo = &args[2];
    let (git, snapshot) = GitClient::open(repo)?;

    match command {
        "open" => {
            println!("{}", serde_json::to_string_pretty(&snapshot)?);
        }
        "refs" => {
            println!("{}", serde_json::to_string_pretty(&git.list_refs()?)?);
        }
        "commits" => {
            let rev = args.get(3).ok_or("commits requires <rev>")?;
            println!(
                "{}",
                serde_json::to_string_pretty(&git.list_commits(rev, 0, 200)?)?
            );
        }
        "diff" => {
            let summary = git.diff_summary(diff_spec_from_args(&args)?)?;
            println!("{}", serde_json::to_string_pretty(&summary)?);
        }
        "project-files" => {
            println!(
                "{}",
                serde_json::to_string_pretty(&git.project_files(&Default::default())?)?
            );
        }
        _ => print_usage(),
    }

    Ok(())
}

fn diff_spec_from_args(args: &[String]) -> Result<DiffSpec, Box<dyn std::error::Error>> {
    let left = read_flag(args, "--left");
    let right = read_flag(args, "--right");
    if left.is_some() || right.is_some() {
        if read_flag(args, "--base").is_some()
            || read_flag(args, "--compare").is_some()
            || read_flag(args, "--head").is_some()
            || read_flag(args, "--base-commit").is_some()
            || read_flag(args, "--compare-commit").is_some()
        {
            return Err(
                "diff --left/--right cannot be mixed with --base/--compare endpoints".into(),
            );
        }
        match read_flag(args, "--mode").as_deref() {
            Some("exact") | None => {}
            Some("merge-base") => return Err("diff --left/--right always uses exact mode".into()),
            Some(value) => return Err(format!("unsupported --mode: {value}").into()),
        }
        return Ok(DiffSpec {
            base: Endpoint {
                branch: left.ok_or("diff requires --left <sha>")?,
                commit: None,
            },
            compare: Endpoint {
                branch: right.ok_or("diff requires --right <sha>")?,
                commit: None,
            },
            mode: DiffMode::Exact,
            rename_detection: true,
        });
    }

    if read_flag(args, "--compare").is_some() && read_flag(args, "--head").is_some() {
        return Err("diff accepts either --compare or --head, not both".into());
    }
    let base = read_flag(args, "--base").ok_or("diff requires --base <rev>")?;
    let compare = read_flag(args, "--compare")
        .or_else(|| read_flag(args, "--head"))
        .ok_or("diff requires --compare <rev> or --head <rev>")?;
    let mode = match read_flag(args, "--mode").as_deref() {
        Some("exact") => DiffMode::Exact,
        Some("merge-base") | None => DiffMode::MergeBase,
        Some(value) => return Err(format!("unsupported --mode: {value}").into()),
    };
    Ok(DiffSpec {
        base: Endpoint {
            branch: base,
            commit: read_flag(args, "--base-commit").and_then(non_latest_commit),
        },
        compare: Endpoint {
            branch: compare,
            commit: read_flag(args, "--compare-commit").and_then(non_latest_commit),
        },
        mode,
        rename_detection: true,
    })
}

fn non_latest_commit(value: String) -> Option<String> {
    (!matches!(value.to_ascii_lowercase().as_str(), "latest" | "tip")).then_some(value)
}

fn read_flag(args: &[String], flag: &str) -> Option<String> {
    args.windows(2)
        .find(|pair| pair[0] == flag)
        .map(|pair| pair[1].clone())
}

fn print_usage() {
    eprintln!(
        "usage:
  review-cli open <repo>
  review-cli refs <repo>
  review-cli commits <repo> <rev>
  review-cli diff <repo> --base <rev> --compare <rev> [--base-commit <sha>] [--compare-commit <sha>] [--mode merge-base|exact]
  review-cli diff <repo> --base <rev> --head <rev> [--mode merge-base|exact]
  review-cli diff <repo> --left <sha> --right <sha>
  review-cli project-files <repo>"
    );
}
