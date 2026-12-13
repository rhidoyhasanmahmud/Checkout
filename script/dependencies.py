"""Fetch only checksum-pinned Soldeer archives already listed in this repo."""
import hashlib
import io
from pathlib import Path
import subprocess
import tempfile
import tomllib
import zipfile

root = Path(__file__).resolve().parents[1] / "email_recovery"
deps = root / "dependencies"
deps.mkdir(exist_ok=True)
for dep in tomllib.loads((root / "soldeer.lock").read_text())["dependencies"]:
    target = deps / (dep["name"] + "-" + dep["version"])
    if target.exists():
        continue
    raw = subprocess.check_output(["curl", "--proto", "=https", "--proto-redir", "=https",
                                  "-fsSL", "--retry", "3", "--max-time", "120", dep["url"]])
    if hashlib.sha256(raw).hexdigest() != dep["checksum"]:
        raise ValueError("Checksum mismatch for " + dep["name"])
    with tempfile.TemporaryDirectory(dir=deps) as tmp, zipfile.ZipFile(io.BytesIO(raw)) as archive:
        archive.extractall(Path(tmp) / "dep")
        (Path(tmp) / "dep").rename(target)
