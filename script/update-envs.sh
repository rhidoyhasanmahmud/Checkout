#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 - <<'PY'
from pathlib import Path
import re
addresses = dict(line.split("=",1) for line in Path("addresses.txt").read_text().splitlines() if line)
keys = {"REGISTRY":"NEXT_PUBLIC_REGISTRY_ADDRESS", "DELEGATION":"NEXT_PUBLIC_DELEGATION_ADDRESS",
        "EMAIL_DOMAIN_VERIFIER":"NEXT_PUBLIC_EMAIL_VERIFIER_ADDRESS", "MOCK_USDC":"NEXT_PUBLIC_PAYMENT_TOKEN_ADDRESS"}
dest = Path("frontend/.env.local")
lines = dest.read_text().splitlines() if dest.exists() else []
for name,key in keys.items():
    value = addresses[name]
    if not re.fullmatch(r"0x[0-9a-fA-F]{40}", value) or int(value,16)==0:
        raise SystemExit("Invalid address for " + name)
    lines = [line for line in lines if not line.startswith(key + "=")]
    lines.append(key + "=" + value)
dest.write_text("\n".join(lines)+"\n")
PY
