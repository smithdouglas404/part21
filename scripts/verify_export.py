import copy
import hashlib
import json
import sys
from pathlib import Path
from jsonschema import Draft202012Validator


def canonical_sha256(payload: dict) -> str:
    """Compute a deterministic SHA-256 hash over the payload with package_sha256 zeroed."""
    normalized = copy.deepcopy(payload)
    if isinstance(normalized.get("integrity_and_provenance"), dict):
        normalized["integrity_and_provenance"]["package_sha256"] = "0" * 64
    canonical_bytes = json.dumps(normalized, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(canonical_bytes).hexdigest()


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: python verify_export.py <schema.json> <export.json>")
        return 1

    schema_path = Path(sys.argv[1])
    export_path = Path(sys.argv[2])

    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    payload = json.loads(export_path.read_text(encoding="utf-8"))

    validator = Draft202012Validator(schema)
    errors = sorted(validator.iter_errors(payload), key=lambda e: list(e.path))

    if errors:
        print(f"Schema validation FAILED ({len(errors)} error(s)):")
        for err in errors:
            loc = " -> ".join(str(p) for p in err.path) or "<root>"
            print(f"  - [{loc}] {err.message}")
        return 2

    print("Schema validation PASSED.")

    computed_hash = canonical_sha256(payload)
    recorded_hash = payload.get("integrity_and_provenance", {}).get("package_sha256", "").lower()

    print(f"Computed SHA-256 : {computed_hash}")
    print(f"Recorded SHA-256 : {recorded_hash}")

    if computed_hash == recorded_hash:
        print("Hash match: OK")
    else:
        print("Hash mismatch: payload differs from recorded package_sha256.")

    ledger = payload.get("integrity_and_provenance", {}).get("ledger_anchor")
    if isinstance(ledger, dict) and ledger.get("anchored_hash"):
        anchored = ledger["anchored_hash"].lower()
        print(f"Ledger hash      : {anchored}")
        print(f"Ledger match     : {'OK' if anchored == computed_hash else 'MISMATCH'}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
