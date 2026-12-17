#!/usr/bin/env python3
"""RTM traceability checker (#302): req -> SCR(area) -> RPC -> test evidence.

Fails (exit 1) on any broken link: unknown requirement id, unknown area id
(not in src/lib/bmk/areas.ts), RPC name absent from src/lib/bmk/contract.ts,
or referenced test/doc path missing from the repo. A passing check proves
links resolve only -- never acceptance. RTM accepted stays as recorded in
docs/rtm/requirements.json (0/106); no percentage is inferred from CI/merge.
Standard library only. Usage: python3 scripts/ci/check_rtm_traceability.py [--root DIR]
"""
import argparse, json, pathlib, re, sys

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--root", type=pathlib.Path, default=pathlib.Path(__file__).resolve().parents[2])
    args = ap.parse_args(); root = args.root
    errors = []
    try:
        reqs = {r["id"]: r for r in json.loads((root/"docs/rtm/requirements.json").read_text(encoding="utf-8"))["requirements"]}
        trace = json.loads((root/"docs/rtm/traceability.json").read_text(encoding="utf-8"))
        areas = set(re.findall(r'id:\s*"([a-z0-9-]+)"', (root/"src/lib/bmk/areas.ts").read_text(encoding="utf-8")))
        contract = (root/"src/lib/bmk/contract.ts").read_text(encoding="utf-8")
    except (OSError, ValueError, KeyError) as exc:
        print(f"traceability error: {exc}", file=sys.stderr); return 1
    seen = set()
    for link in trace.get("links", []):
        req = link.get("req")
        if req not in reqs: errors.append(f"{req}: unknown requirement id"); continue
        if req in seen: errors.append(f"{req}: duplicate trace link")
        seen.add(req)
        scr = link.get("scr")
        if scr is not None and scr not in areas: errors.append(f"{req}: SCR '{scr}' not an area id in areas.ts")
        for rpc in link.get("rpc", []):
            if rpc not in contract: errors.append(f"{req}: RPC '{rpc}' absent from contract.ts")
        if not link.get("rpc"): errors.append(f"{req}: no RPC/contract link")
        for path in link.get("tests", []):
            if not (root/path).exists(): errors.append(f"{req}: evidence path missing: {path}")
        if not link.get("tests"): errors.append(f"{req}: no test/evidence link")
        if link.get("acceptance") not in ("not_accepted", "accepted"):
            errors.append(f"{req}: invalid acceptance state")
        if link.get("acceptance") == "accepted" and not reqs[req].get("accepted"):
            errors.append(f"{req}: trace claims accepted but requirements.json does not")
    accepted = sum(1 for r in reqs.values() if r.get("accepted"))
    print(f"RTM traceability: {len(seen)} linked requirements, {len(reqs)} total, accepted {accepted}/{len(reqs)} (links are not acceptance)")
    if errors:
        print("\n".join(errors), file=sys.stderr); return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
