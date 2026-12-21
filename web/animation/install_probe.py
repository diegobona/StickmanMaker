"""Install the pinned ffprobe Linux binary from a local npm pack archive, without a network request."""
import base64
import hashlib
import os
from pathlib import Path
import platform
import sys
import tarfile
import tempfile

INTEGRITY = "D3UeqTLYPNs7pBWPLUYGehPdRVqU8eACox4OZy3pZUZatxye2YKlvBwEfaLdL1v2Z4FOAlLUhms0kY8m8kqSRA=="

if __name__ == "__main__":
    if sys.platform!="linux" or platform.machine()!="x86_64":
        raise SystemExit("Expected Linux x86_64")
    target=Path.home()/".local/share/stickman-local-5194/bin/ffprobe"
    with open(sys.argv[1],"rb") as package:
        if hashlib.file_digest(package,"sha512").digest()!=base64.b64decode(INTEGRITY):
            raise SystemExit("Expected @ffprobe-installer/linux-x64@5.2.0")
        package.seek(0)
        with tarfile.open(fileobj=package,mode="r:gz") as archive:
            raw=archive.extractfile("package/ffprobe").read()
    target.parent.mkdir(exist_ok=True,parents=True)
    with tempfile.NamedTemporaryFile(dir=target.parent,delete=False) as temp:
        temp.write(raw)
        os.fchmod(temp.fileno(),0o755)
    os.replace(temp.name,target)
