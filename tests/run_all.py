"""Runs every test: the Node unit tests, then the browser suites.

    python3 tests/run_all.py            # everything
    python3 tests/run_all.py --unit     # only the fast Node tests

Browser tests need: pip install playwright  (and either Chrome installed, CHROME_PATH set,
or `python3 -m playwright install chromium`).
"""
import subprocess, sys
from pathlib import Path

TESTS = Path(__file__).resolve().parent
ok = True

print("== Unit tests (Node)")
for f in sorted(TESTS.glob("*.test.mjs")):
    r = subprocess.run(["node", str(f)], capture_output=True, text=True)
    passed = r.stdout.count("\nok") + r.stdout.startswith("ok")
    print(f"{'PASS' if r.returncode == 0 else 'FAIL'} {f.name}: {passed} checks")
    if r.returncode:
        print(r.stdout, r.stderr)
        ok = False

if "--unit" not in sys.argv:
    print("\n== Browser tests (Playwright)")
    for f in sorted((TESTS / "e2e").glob("test_*.py")):
        r = subprocess.run([sys.executable, str(f)], cwd=TESTS / "e2e", capture_output=True, text=True)
        last = [l for l in r.stdout.splitlines() if l.startswith(("PASS", "FAIL"))]
        print(last[-1] if last else f"FAIL {f.name}: no result")
        if r.returncode:
            print("\n".join(l for l in r.stdout.splitlines() if "FAIL" in l), r.stderr[-2000:])
            ok = False

print("\nAll tests passed." if ok else "\nSome tests failed.")
sys.exit(0 if ok else 1)
