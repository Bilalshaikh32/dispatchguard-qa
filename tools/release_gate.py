"""Run type checks + the full QA suite, then make an auditable go/no-go summary."""

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "test-results" / "results.json"
OUTPUT = ROOT / "release-evidence"
REQUIRED = {
    "api-db": {f"DG-{i:02d}" for i in range(1, 7)},
    "desktop-chromium": {f"DG-{i:02d}" for i in range(7, 11)},
    "mobile-viewport": {f"DG-{i:02d}" for i in range(7, 11)},
}


def run(command, name):
    with (OUTPUT / name).open("w", encoding="utf-8") as log:
        try:
            with subprocess.Popen(
                command, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                text=True, encoding="utf-8", errors="replace",
            ) as process:
                for line in process.stdout:
                    print(line, end="", flush=True)
                    log.write(line)
                return process.wait()
        except FileNotFoundError as error:
            log.write(str(error) + "\n")
            print(error, file=sys.stderr)
            return 127


def collect(suites):
    for suite in suites:
        for spec in suite.get("specs", []):
            risk = re.match(r"DG-[0-9]{2}", spec["title"])
            if not risk:
                continue
            for test in spec["tests"]:
                results = test.get("results", [])
                status = results[-1].get("status", "missing") if results else "missing"
                yield test["projectName"], risk.group(), status, spec["title"]
        yield from collect(suite.get("suites", []))


def summarize(report, type_status, test_status):
    evidence = list(collect(report.get("suites", [])))
    passes = {project: set() for project in REQUIRED}
    failures = []
    for project, risk, status, name in evidence:
        if status == "passed" and project in passes:
            passes[project].add(risk)
        elif status != "passed":
            failures.append(f"{project}: {status}: {name}")
    missing = {project: sorted(required - passes[project]) for project, required in REQUIRED.items()}
    missing = {project: risks for project, risks in missing.items() if risks}
    stats = report.get("stats", {})
    blocked = bool(
        type_status or test_status or failures or missing or report.get("errors")
        or any(stats.get(key) for key in ("unexpected", "flaky", "skipped"))
    )
    return {"decision": "NO-GO" if blocked else "GO (local synthetic scope only)",
            "typecheck_exit": type_status, "test_exit": test_status, "stats": stats,
            "risks_passed": {name: sorted(risks) for name, risks in passes.items()},
            "required_risks_missing": missing, "nonpassing_executions": failures}, blocked


def main():
    OUTPUT.mkdir(exist_ok=True)
    RESULTS.unlink(missing_ok=True)
    type_status = run(["node", "node_modules/typescript/bin/tsc", "--noEmit"], "typecheck.log")
    test_status = run(["node", "node_modules/@playwright/test/cli.js", "test"], "playwright.log")
    try:
        report = json.loads(RESULTS.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        report = {}
    summary, blocked = summarize(report, type_status, test_status)
    (OUTPUT / "decision.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    lines = [
        "# DispatchGuard release decision", "", f"**{summary['decision']}**", "",
        f"- TypeScript check exit: `{type_status}`", f"- Playwright exit: `{test_status}`",
        f"- Executions: {summary['stats'].get('expected', 0)} expected, "
        f"{summary['stats'].get('unexpected', 0)} unexpected, "
        f"{summary['stats'].get('flaky', 0)} flaky, {summary['stats'].get('skipped', 0)} skipped.",
        "", "## Passed risks by project", "",
        *[f"- **{project}**: {', '.join(risks) or 'none'}" for project, risks in summary["risks_passed"].items()],
        "", "## Exceptions", "",
        *([f"- Missing: {summary['required_risks_missing']}"] if summary["required_risks_missing"] else []),
        *([f"- {case}" for case in summary["nonpassing_executions"]] or ["- No non-passing risk executions reported."]),
        "", "See the HTML report for server logs, SQL observations and failure traces. "
        "This gate covers a synthetic local workflow only; it is not a production readiness or security assessment.",
    ]
    rendered = "\n".join(lines) + "\n"
    (OUTPUT / "decision.md").write_text(rendered, encoding="utf-8")
    print(rendered)
    return int(blocked)


if __name__ == "__main__":
    sys.exit(main())
