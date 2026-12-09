from datetime import datetime, timedelta, timezone
from pathlib import Path
from subprocess import run
import os
import secrets
import shutil
import tempfile


def issue(directory: Path, host: str):
    openssl = shutil.which("openssl") or "/opt/homebrew/bin/openssl"

    def invoke(*args, data=None):
        return run([openssl, *map(str, args)], input=data, capture_output=True, check=True).stdout

    os.umask(0o077)
    if directory.exists():
        return
    with tempfile.TemporaryDirectory(dir=directory.parent) as scratch:
        folder = Path(scratch)
        authority = folder / "Rep Club.cer"
        root = folder / "issuer.pem"
        key = folder / "server.key"
        request = folder / "server.csr"
        extensions = folder / "extensions.ini"
        identity = secrets.token_hex(3).upper()
        issuer_key = invoke(
            "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
            "-noenc", "-keyout", "-", "-out", root, "-days", "3800", "-sha256",
            "-subj", f"/CN=Rep Club Local {identity}",
            "-addext", "basicConstraints=critical,CA:TRUE,pathlen:0",
            "-addext", "keyUsage=critical,keyCertSign,cRLSign",
            "-addext", f"nameConstraints=critical,permitted;DNS:{host}"
        )
        invoke("x509", "-in", root, "-outform", "DER", "-out", authority)
        invoke("req", "-new", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
               "-noenc", "-keyout", key, "-out", request, "-subj", f"/CN={host}")
        extensions.write_text(f"""basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature
extendedKeyUsage=serverAuth
subjectAltName=DNS:{host}
""")
        now = datetime.now(timezone.utc)
        for i in range(5):
            start = now + timedelta(days=730 * i)
            end = start + timedelta(days=795)
            cert = folder / f"leaf-{i}.pem"
            invoke("x509", "-req", "-in", request, "-CA", root, "-CAkey", "/dev/stdin",
                   "-set_serial", str(secrets.randbits(120)), "-extfile", extensions,
                   "-not_before", start.strftime("%Y%m%d%H%M%SZ"),
                   "-not_after", end.strftime("%Y%m%d%H%M%SZ"),
                   "-out", cert, "-sha256", data=issuer_key)
            invoke("verify", "-attime", str(int(start.timestamp()) + 3600),
                   "-purpose", "sslserver", "-verify_hostname", host, "-CAfile", root, cert)
        del issuer_key
        request.unlink()
        extensions.unlink()
        folder.rename(directory)
