#!/usr/bin/env python3
"""Verify the live Part 21 method contract without writing any data.

Usage:
  python3 verify-method-contract.py --base-url http://127.0.0.1:3000 --audit-id AUD-026
"""

from __future__ import annotations

import argparse
import json
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


def fail(message: str) -> None:
    print(f"FAIL: {message}", file=sys.stderr)
    raise SystemExit(1)


def get_json(url: str) -> dict:
    request = Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": "Part21MethodContractVerifier/1.0",
        },
    )
    try:
        with urlopen(request, timeout=30) as response:
            if response.status != 200:
                fail(f"{url} returned HTTP {response.status}")
            return json.loads(response.read().decode("utf-8"))
    except HTTPError as error:
        fail(f"{url} returned HTTP {error.code}: {error.read().decode('utf-8', 'replace')[:400]}")
    except URLError as error:
        fail(f"{url} is unreachable: {error.reason}")
    except json.JSONDecodeError as error:
        fail(f"{url} did not return JSON: {error}")
    raise AssertionError("unreachable")


def require(condition: bool, message: str) -> None:
    if not condition:
        fail(message)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:3000")
    parser.add_argument("--audit-id", required=True)
    args = parser.parse_args()

    url = f"{args.base_url.rstrip('/')}/api/part21/method?{urlencode({'auditId': args.audit_id})}"
    data = get_json(url)

    require(data.get("configured") is True, "method is not configured")
    require(data.get("readOnly") is True, "method response is not read-only")
    require(data.get("auditId") == args.audit_id, "response auditId does not match the request")

    stages = data.get("stages") or []
    require(len(stages) == 11, f"expected 11 stages, received {len(stages)}")
    require([stage.get("stage") for stage in stages] == list(range(1, 12)), "stage numbers are not 1..11")

    governors = data.get("governors") or []
    require(len(governors) == 11, f"expected 11 governor entries, received {len(governors)}")
    configured = [item for item in governors if item.get("configured")]
    missing = [item for item in governors if not item.get("configured")]
    misaligned = [item for item in governors if item.get("configured") and not item.get("phaseAligned")]

    governance = data.get("governance") or {}
    require(governance.get("governorCount") == len(governors), "governorCount does not match governor rows")
    require(governance.get("governorConfiguredCount") == len(configured), "governorConfiguredCount does not match rows")
    require(
        governance.get("missingGovernorIds") == [item.get("skillId") for item in missing],
        "missingGovernorIds does not match the governor rows",
    )
    require(
        [item.get("stage") for item in governance.get("phaseMisalignedGovernors") or []]
        == [item.get("stage") for item in misaligned],
        "phaseMisalignedGovernors does not match the governor rows",
    )

    citations = data.get("citationResolution") or []
    resolved = [item for item in citations if item.get("resolved")]
    unresolved = [item for item in citations if not item.get("resolved")]
    require(governance.get("citationCount") == len(citations), "citationCount does not match citation rows")
    require(
        governance.get("citationResolvedCount") == len(resolved),
        "citationResolvedCount does not match citation rows",
    )
    require(
        governance.get("citationUnresolved") == [item.get("citation") for item in unresolved],
        "citationUnresolved does not match citation rows",
    )

    phase_rollup = data.get("phaseRollup") or []
    require(len(phase_rollup) == 5, f"expected 5 phases, received {len(phase_rollup)}")
    flattened = [number for phase in phase_rollup for number in phase.get("stages") or []]
    require(sorted(flattened) == list(range(1, 12)), "phase rollup does not cover stages 1..11 exactly once")

    current = data.get("currentStage")
    require(bool(current), "currentStage is missing")
    active_phases = [phase for phase in phase_rollup if phase.get("workState") != "not_started"]
    expected_phase = active_phases[-1] if active_phases else phase_rollup[0]
    require(
        current.get("stage") in (expected_phase.get("stages") or []),
        f"current stage {current.get('stage')} is not in the furthest active phase {expected_phase.get('id')}",
    )
    require(bool(current.get("humanGate")), "currentStage.humanGate is missing")
    require(current.get("humanGate") == current.get("gate"), "currentStage gate aliases disagree")

    stage_attribution = governance.get("stageAttribution")
    if stage_attribution == "not-recorded":
        require(
            all(stage.get("methodState") != "complete" for stage in stages),
            "a stage is marked complete while stage attribution is not recorded",
        )

    for stage in stages:
        governor = stage.get("governor") or {}
        if not governor.get("configured"):
            require(
                stage.get("methodState") == "governor_missing",
                f"stage {stage.get('stage')} has no governor but is not marked governor_missing",
            )
        phase_card = stage.get("phaseCard") or {}
        if phase_card.get("id"):
            require("activeSkillId" in phase_card, f"stage {stage.get('stage')} phaseCard.activeSkillId is missing")
            require("skillAligned" in phase_card, f"stage {stage.get('stage')} phaseCard.skillAligned is missing")

    graph = data.get("graph") or {}
    if graph.get("configured"):
        require(int(graph.get("nodeCount") or 0) >= 0, "graph nodeCount is invalid")
        require(int(graph.get("edgeCount") or 0) >= 0, "graph edgeCount is invalid")
        require(int(graph.get("temporalEventCount") or 0) >= 0, "graph temporalEventCount is invalid")

    clock = data.get("clock") or {}
    if clock.get("source") == "computed-on-read":
        require(clock.get("supervised") is False, "computed-on-read clock claims durable supervision")

    evidence = data.get("evidence") or {}
    if stage_attribution == "not-recorded":
        require(evidence.get("stageAttributed") is False, "evidence claims stage attribution that is not recorded")

    method = data.get("method") or {}
    print("Method contract OK")
    print(f"  audit:            {args.audit_id}")
    print(f"  method:           {method.get('configId')} {method.get('version')} ({method.get('status')})")
    print(f"  stages:           {len(stages)}")
    print(f"  governors:        {len(configured)}/{len(governors)} active")
    if missing:
        print(f"  missing:          {', '.join(item.get('skillId', '?') for item in missing)}")
    if misaligned:
        print(
            "  phase mismatch:   "
            + ", ".join(
                f"{item.get('skillId')} (stage {item.get('stage')}: {item.get('phase')} -> {item.get('expectedPhase')})"
                for item in misaligned
            )
        )
    print(f"  citations:        {len(resolved)}/{len(citations)} resolved")
    print(f"  current stage:    {current.get('stage')} - {current.get('title')} ({current.get('methodState')})")
    print(f"  phase:            {expected_phase.get('id')} ({expected_phase.get('workState')})")
    if graph.get("configured"):
        print(
            f"  graph:            {graph.get('nodeCount')} nodes, {graph.get('edgeCount')} edges, "
            f"{graph.get('temporalEventCount')} events, ontology {graph.get('ontologyVersion')}"
        )
    print(f"  clock:            {clock.get('caseCount', 0)} case(s), {clock.get('openBranchCount', 0)} open branch(es)")
    print(f"  evidence:         {evidence.get('auditWideRegistered', 0)} audit-wide, stage attribution {stage_attribution}")


if __name__ == "__main__":
    main()
