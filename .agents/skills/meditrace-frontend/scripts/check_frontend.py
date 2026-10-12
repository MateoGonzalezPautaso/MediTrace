#!/usr/bin/env python3
"""Run existing frontend checks without installing dependencies or editing backend."""

import argparse
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, help="Repository root; defaults to this skill's repo")
    parser.add_argument("--timeout", type=int, default=600, help="Seconds per check")
    parser.add_argument("--report", type=Path, help="Optional JSON summary (no command output)")
    args = parser.parse_args()
    if args.timeout <= 0:
        parser.error("--timeout must be positive")
    repo = (args.repo or Path(__file__).resolve().parents[4]).resolve()
    frontend = repo / "frontend"
    package_path = frontend / "package.json"
    if not package_path.is_file():
        print(f"No frontend/package.json in {repo}", file=sys.stderr)
        return 2
    npm = shutil.which("npm")
    if npm is None:
        print("npm is unavailable; prepare the Node environment first.", file=sys.stderr)
        return 2
    if not (frontend / "node_modules").is_dir():
        print("Dependencies missing; run npm ci from frontend first.", file=sys.stderr)
        return 2
    try:
        package = json.loads(package_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        print(f"Cannot read package.json: {error}", file=sys.stderr)
        return 2
    scripts = package.get("scripts", {})
    results = []
    for name in ("typecheck", "lint", "test", "build"):
        if name not in scripts:
            print(f"Missing npm script: {name}", flush=True)
            results.append({"check": name, "status": "missing", "exit_code": None})
            continue
        command = [npm, "run", name]
        print(f"Running npm run {name}", flush=True)
        started = time.monotonic()
        try:
            # Output streams directly to the caller; never store potentially sensitive logs.
            completed = subprocess.run(command, cwd=frontend, timeout=args.timeout, check=False)
            code = completed.returncode
            status = "passed" if code == 0 else "failed"
        except subprocess.TimeoutExpired:
            code, status = None, "timed_out"
        except OSError as error:
            print(f"Could not start {name}: {error}", file=sys.stderr)
            code, status = None, "blocked"
        results.append({
            "check": name,
            "status": status,
            "exit_code": code,
            "seconds": round(time.monotonic() - started, 2),
        })
    summary = {"checks": results, "visual_qa": "not_run_by_this_script"}
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)
    if args.report:
        report = args.report.resolve()
        if report == repo or report.is_relative_to(repo / "backend"):
            print("Report must not write into backend.", file=sys.stderr)
            return 2
        if report.exists():
            print("Report already exists; choose a new path.", file=sys.stderr)
            return 2
        report.parent.mkdir(parents=True, exist_ok=True)
        with report.open("x", encoding="utf-8") as stream:
            stream.write(json.dumps(summary, ensure_ascii=False, indent=2) + "\n")
    return 0 if all(item["status"] == "passed" for item in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
