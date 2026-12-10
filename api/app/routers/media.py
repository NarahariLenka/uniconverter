"""Permitted media download endpoints."""
from __future__ import annotations

import asyncio
import re
from threading import BoundedSemaphore
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

from ..config import settings
from ..security.ratelimit import client_ip, limit
from ..services import media

router = APIRouter(prefix="/api/media", tags=["media"])
JOB_ID = re.compile(r"^[0-9a-f]{32}$")
INSPECTION_TIMEOUT = 60
inspection_slots = BoundedSemaphore(settings.max_concurrent_inspections)


class InspectBody(BaseModel):
    url: str = Field(min_length=4, max_length=2048)


class JobBody(BaseModel):
    url: str = Field(min_length=4, max_length=2048)
    kind: Literal["video", "audio"] = "video"
    height: int | None = Field(default=None, ge=144, le=4320)
    audio_bitrate: Literal[128, 192, 256] = 192
    attest: bool = False
    max_bytes: int | None = Field(default=None, gt=0)


def _job_or_404(job_id: str) -> media.Job:
    """The 128-bit random job ID is a capability: knowing it grants access.
    (Not bound to the client IP — that breaks behind proxies and on mobile
    networks whose IP changes mid-download.)"""
    if not JOB_ID.match(job_id):
        raise HTTPException(404, "Download not found.")
    job = media.jobs.get(job_id)
    if not job:
        raise HTTPException(404, "Download not found or expired.")
    return job


def _inspect_in_slot(url: str) -> dict:
    try:
        return media.inspect(url)
    finally:
        inspection_slots.release()


async def _inspect(url: str) -> dict:
    if not inspection_slots.acquire(blocking=False):
        raise media.MediaError("The media server is busy. Please try again shortly.", 503)
    try:
        future = asyncio.get_running_loop().run_in_executor(None, _inspect_in_slot, url)
    except RuntimeError:
        inspection_slots.release()
        raise

    # Retrieve worker exceptions even when their request has already ended.
    future.add_done_callback(_consume_inspection_result)
    # A client timeout cannot stop the worker thread. Keep its slot until it exits.
    try:
        return await asyncio.wait_for(asyncio.shield(future), timeout=INSPECTION_TIMEOUT)
    except asyncio.TimeoutError as exc:
        raise media.MediaError("The media inspection timed out. Try again.", 504) from exc


def _consume_inspection_result(future: asyncio.Future) -> None:
    if not future.cancelled():
        future.exception()


def _error_response(exc: media.MediaError) -> JSONResponse:
    return JSONResponse(exc.public(), status_code=exc.status)


@router.post("/inspect", dependencies=[Depends(limit("media", settings.rate_media_per_min))])
async def inspect(body: InspectBody):
    try:
        return await _inspect(body.url)
    except media.MediaError as exc:
        return _error_response(exc)


@router.post("/jobs", dependencies=[Depends(limit("media", settings.rate_media_per_min))])
async def create_job(body: JobBody, request: Request):
    # The policy is re-evaluated on the server; the client's view is never trusted.
    try:
        info = await _inspect(body.url)
    except media.MediaError as exc:
        return _error_response(exc)
    policy = info["policy"]["status"]
    if policy == "blocked":
        return _error_response(media.MediaError(info["policy"]["reason"], 403, info["policy"].get("code")))
    if policy == "attestation" and not body.attest:
        return _error_response(media.MediaError("Please confirm that you own this content or have permission to download it.", 403))
    if info["info"]["is_live"]:
        return _error_response(media.MediaError("Live streams cannot be downloaded."))
    direct = info["formats"]["direct"]
    if body.max_bytes and direct and direct["size"] and direct["size"] > body.max_bytes:
        return _error_response(media.MediaError("This file exceeds the requested import size limit.", 413))
    try:
        job = media.jobs.create(
            client_ip(request), body.url, body.kind, body.height, body.attest, body.max_bytes,
            audio_bitrate=body.audio_bitrate,
        )
    except media.MediaError as exc:
        return _error_response(exc)
    return {"id": job.id}


@router.get("/jobs/{job_id}", dependencies=[Depends(limit("poll", settings.rate_poll_per_min))])
async def job_status(job_id: str):
    return _job_or_404(job_id).public()


@router.get("/jobs/{job_id}/file", dependencies=[Depends(limit("poll", settings.rate_poll_per_min))])
async def job_file(job_id: str, request: Request):
    job = _job_or_404(job_id)
    byte_range = request.headers.get("range")
    if byte_range and not re.fullmatch(r"bytes=(?:[0-9]+-[0-9]*|-[0-9]+)", byte_range):
        raise HTTPException(416, "Request a single byte range.")
    if job.status != "ready" or not job.path or not job.path.exists():
        raise HTTPException(409, "This download is not ready.")
    name = job.filename or job.path.name
    ascii_name = name.encode("ascii", "ignore").decode().replace('"', "") or "download"
    return FileResponse(
        job.path,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(name)}",
            "Cache-Control": "no-store, no-transform",
        },
    )


@router.delete("/jobs/{job_id}")
async def cancel_job(job_id: str):
    _job_or_404(job_id)
    media.jobs.cancel(job_id)
    return {"ok": True}
