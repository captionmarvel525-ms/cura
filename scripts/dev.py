"""Run the Cura API and Vite dev server together. Cross-platform (`make dev`).

Loads an optional .env from the repo root or cura-backend/ before starting.
Fails fast with an actionable message when a required port is already taken,
because a stale dev server is the most common reason `/health` looks unreachable.
"""
from __future__ import annotations

import os
import shutil
import socket
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "cura-backend"
FRONTEND = ROOT / "frontend"

API_PORT = int(os.getenv("CURA_API_PORT", "8000"))
WEB_PORT = int(os.getenv("CURA_WEB_PORT", "5173"))


def load_env() -> None:
    for candidate in (ROOT / ".env", BACKEND / ".env"):
        if not candidate.is_file():
            continue
        for raw in candidate.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip("'\"")
            os.environ.setdefault(key, value)


def port_is_free(port: int) -> bool:
    """True when nothing is listening on the port for IPv4."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        try:
            sock.bind(("0.0.0.0", port))
        except OSError:
            return False
    return True


def lan_address() -> str | None:
    """Best-effort local network address so a phone can open the dev site."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("8.8.8.8", 80))
        return sock.getsockname()[0]
    except OSError:
        return None
    finally:
        sock.close()


def preflight_ports() -> None:
    busy = [(port, label) for port, label in ((API_PORT, "API"), (WEB_PORT, "web app")) if not port_is_free(port)]
    if not busy:
        return
    lines = ["", "Cura cannot start because a required port is already in use.", ""]
    for port, label in busy:
        lines.append(f"  Port {port} ({label}) is busy.")
    lines += [
        "",
        "This stale process is the usual reason the browser shows",
        '"Cannot reach the Cura API". Find and stop it in PowerShell:',
        "",
    ]
    for port, _label in busy:
        lines += [
            f"  Get-NetTCPConnection -LocalPort {port} -State Listen | Select-Object LocalAddress,LocalPort,OwningProcess",
            "  Stop-Process -Id <PID from the OwningProcess column> -Force",
        ]
    lines += [
        "",
        "Alternatively start on other ports:",
        f'  $env:CURA_API_PORT="{API_PORT + 1}"; $env:CURA_WEB_PORT="{WEB_PORT + 1}"; python scripts/dev.py',
        f'  $env:VITE_API_URL="http://localhost:{API_PORT + 1}"',
        "",
    ]
    print("\n".join(lines))
    raise SystemExit(1)


def ensure_dependencies() -> None:
    try:
        import fastapi  # noqa: F401
        import uvicorn  # noqa: F401
    except ImportError:
        print("Backend dependencies are missing. Run: python -m pip install -r cura-backend/requirements.txt")
        raise SystemExit(1)
    if not (FRONTEND / "node_modules").is_dir():
        print("Installing frontend dependencies (first run)...")
        subprocess.run([shutil.which("npm") or "npm", "install"], cwd=FRONTEND, check=True)


def stop(process: subprocess.Popen) -> None:
    if process.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"], capture_output=True)
    else:
        process.terminate()
    try:
        process.wait(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()


def main() -> int:
    load_env()
    ensure_dependencies()
    preflight_ports()

    env = os.environ.copy()
    env.setdefault("PYTHONUNBUFFERED", "1")
    npm = shutil.which("npm") or "npm"
    lan = lan_address()

    print(f"Starting Cura API on http://localhost:{API_PORT} (bound to 0.0.0.0) ...")
    backend = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--reload", "--host", "0.0.0.0", "--port", str(API_PORT)],
        cwd=BACKEND,
        env=env,
    )
    print(f"Starting Cura web app on http://localhost:{WEB_PORT} ...")
    if lan:
        print(f"LAN addresses: web http://{lan}:{WEB_PORT}  API http://{lan}:{API_PORT}")
    frontend = subprocess.Popen(f'"{npm}" run dev -- --host 0.0.0.0 --port {WEB_PORT}', cwd=FRONTEND, env=env, shell=True)

    children = [backend, frontend]
    try:
        while True:
            for process in children:
                code = process.poll()
                if code is not None:
                    print(f"A Cura process exited with code {code}; stopping the other one.")
                    return code
            for process in children:
                try:
                    process.wait(timeout=0.5)
                except subprocess.TimeoutExpired:
                    pass
    except KeyboardInterrupt:
        print("\nStopping Cura...")
        return 0
    finally:
        for process in children:
            stop(process)


if __name__ == "__main__":
    raise SystemExit(main())
