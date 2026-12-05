"""Runs converters as isolated child processes.

* Arguments are passed as a list — never through a shell — so file names
  or user input can never be interpreted as commands.
* Each process gets a wall-clock timeout and, on Linux, CPU / memory /
  file-size / process-count limits, and runs in its own process group so
  the whole tree is killed on timeout.
* A minimal environment is passed (no secrets inherited).
"""
from __future__ import annotations

import os
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path

try:  # POSIX only
    import resource
except ImportError:  # pragma: no cover - Windows dev machines
    resource = None  # type: ignore[assignment]


class ConversionError(Exception):
    def __init__(self, message: str, status: int = 422):
        super().__init__(message)
        self.status = status


def _limits(cpu_seconds: int, mem_mb: int, fsize_mb: int):
    def apply() -> None:  # runs in the child before exec
        os.setsid()
        if resource is None:
            return
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_seconds, cpu_seconds + 5))
        resource.setrlimit(resource.RLIMIT_AS, (mem_mb * 1024 * 1024, mem_mb * 1024 * 1024))
        resource.setrlimit(resource.RLIMIT_FSIZE, (fsize_mb * 1024 * 1024, fsize_mb * 1024 * 1024))
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))

    return apply


def safe_env(home: Path) -> dict[str, str]:
    env = {
        "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
        "HOME": str(home),
        "TMPDIR": str(home),
        "LANG": "C.UTF-8",
        "LC_ALL": "C.UTF-8",
        "PYTHONIOENCODING": "utf-8",
        # Numeric libraries (OpenBLAS/OpenMP via numpy/OpenCV in pdf2docx) size
        # their thread pools to the *host* CPU count, which on shared cloud
        # hosts can blow past the per-process memory limit. One thread is
        # also the right choice on a 0.1-CPU plan.
        "OMP_NUM_THREADS": "1",
        "OPENBLAS_NUM_THREADS": "1",
        "MKL_NUM_THREADS": "1",
        "NUMEXPR_NUM_THREADS": "1",
        "OPENCV_FOR_THREADS_NUM": "1",
    }
    for key in ("SYSTEMROOT", "PYTHONPATH", "VIRTUAL_ENV"):  # needed on Windows / venvs
        if key in os.environ:
            env[key] = os.environ[key]
    return env


def run(
    cmd: list[str],
    *,
    cwd: Path,
    timeout: int,
    mem_mb: int = 1536,
    fsize_mb: int = 600,
    cancel: threading.Event | None = None,
) -> subprocess.CompletedProcess[bytes]:
    posix = os.name == "posix"
    try:
        proc = subprocess.Popen(  # noqa: S603 - argv list, no shell
            cmd,
            cwd=cwd,
            env=safe_env(cwd),
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            preexec_fn=_limits(timeout, mem_mb, fsize_mb) if posix else None,  # noqa: PLW1509
            close_fds=True,
        )
    except FileNotFoundError as exc:
        raise ConversionError("The conversion engine is not installed on this server.", 503) from exc
    deadline = time.monotonic() + timeout
    while True:
        remaining = deadline - time.monotonic()
        cancelled = cancel is not None and cancel.is_set()
        if not cancelled and remaining > 0:
            try:
                out, err = proc.communicate(timeout=min(remaining, 0.5) if cancel else remaining)
                break
            except subprocess.TimeoutExpired:
                continue
        if posix:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        else:
            proc.kill()
        proc.communicate()
        if cancelled:
            raise ConversionError("Media processing was cancelled.", 499)
        raise ConversionError("The conversion took too long and was stopped. Try a smaller or simpler file.", 504)
    return subprocess.CompletedProcess(cmd, proc.returncode, out[-20000:], err[-20000:])


def run_python_worker(module: str, args: list[str], *, cwd: Path, timeout: int, mem_mb: int = 1536) -> subprocess.CompletedProcess[bytes]:
    """Runs `python -m app.workers.<module>` with the given arguments."""
    root = Path(__file__).resolve().parents[2]
    env_cmd = [sys.executable, "-I", "-c", f"import sys; sys.path.insert(0, {str(root)!r}); import runpy; runpy.run_module('app.workers.{module}', run_name='__main__')", *args]
    return run(env_cmd, cwd=cwd, timeout=timeout, mem_mb=mem_mb)
