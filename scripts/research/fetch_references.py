#!/usr/bin/env python3
"""Opt-in reference checkout, OUTSIDE the product repository. No execution of upstream code."""
import argparse
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[2]

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--destination", type=Path, required=True)
    p.add_argument("--repo", action="append", help="Select repository names; omit for all")
    p.add_argument("--execute", action="store_true", help="Actually fetch; default is dry run")
    args = p.parse_args()
    dest = args.destination.resolve()
    if dest == ROOT or ROOT in dest.parents:
        p.error("Reference sources must stay outside the product repository")
    data = json.loads((ROOT / "docs/references/sources.json").read_text())
    known = {r["repo"] for r in data["repositories"]}
    if args.repo and not set(args.repo) <= known:
        p.error("Unknown reference repository")
    for r in data["repositories"]:
        repo, commit = r["repo"], r["commit"]
        if args.repo and repo not in args.repo:
            continue
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo) or not re.fullmatch(r"[a-f0-9]{40}", commit):
            raise ValueError("Invalid source manifest")
        target = dest / repo.replace("/", "__")
        print(f"{repo} @ {commit} -> {target}")
        if not args.execute:
            continue
        if target.exists():
            raise FileExistsError(f"Refusing to overwrite {target}")
        target.mkdir(parents=True)
        subprocess.run(["git", "-C", str(target), "init", "--quiet"], check=True)
        subprocess.run(["git", "-C", str(target), "fetch", "--depth=1", "--no-tags", f"https://github.com/{repo}.git", commit], check=True)
        subprocess.run(["git", "-C", str(target), "checkout", "--detach", "FETCH_HEAD"], check=True)
        actual = subprocess.check_output(["git", "-C", str(target), "rev-parse", "HEAD"], text=True).strip()
        if actual != commit:
            raise RuntimeError(f"Unexpected revision for {repo}: {actual}")
        print("Verified:", actual)

if __name__ == "__main__":
    main()
