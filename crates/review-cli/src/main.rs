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
            let base = read_flag(&args, "--base").ok_or("diff requires --base <rev>")?;
            let compare = read_flag(&args, "--compare").ok_or("diff requires --compare <rev>")?;
            let mode = match read_flag(&args, "--mode").as_deref() {
                Some("exact") => DiffMode::Exact,
                _ => DiffMode::MergeBase,
            };
            let summary = git.diff_summary(DiffSpec {
                base: Endpoint {
                    branch: base,
                    commit: None,
                },
                compare: Endpoint {
                    branch: compare,
                    commit: None,
                },
                mode,
                rename_detection: true,
            })?;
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
  review-cli diff <repo> --base <rev> --compare <rev> [--mode merge-base|exact]
  review-cli project-files <repo>"
    );
}
