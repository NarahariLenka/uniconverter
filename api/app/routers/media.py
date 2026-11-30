"""Permitted media download endpoints."""
from __future__ import annotations

import asyncio
import re
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from starlette.background import BackgroundTask

from ..config import settings
from ..security.ratelimit import client_ip, limit
from ..services import media
from ..services.policy import match_platform

router = APIRouter(prefix="/api/media", tags=["media"])
JOB_ID = re.compile(r"^[0-9a-f]{32}$")


class InspectBody(BaseModel):
    url: str = Field(min_length=4, max_length=2048)


class JobBody(BaseModel):
    url: str = Field(min_length=4, max_length=2048)
    kind: Literal["video", "audio"] = "video"
    height: int | None = Field(default=None, ge=144, le=4320)
    attest: bool = False


def _job_or_404(job_id: str, request: Request) -> media.Job:
    if not JOB_ID.match(job_id):
        raise HTTPException(404, "Download not found.")
    job = media.jobs.get(job_id)
    # Jobs are only visible to the IP that created them (IDs are also unguessable).
    if not job or job.owner != client_ip(request):
        raise HTTPException(404, "Download not found or expired.")
    return job


@router.post("/inspect", dependencies=[Depends(limit("media", settings.rate_media_per_min))])
async def inspect(body: InspectBody):
    try:
        return await asyncio.wait_for(asyncio.to_thread(media.inspect, body.url), timeout=60)
    except asyncio.TimeoutError as exc:
        raise HTTPException(504, "The site took too long to respond.") from exc
    except media.MediaError as exc:
        raise HTTPException(exc.status, str(exc)) from exc


@router.post("/jobs", dependencies=[Depends(limit("media", settings.rate_media_per_min))])
async def create_job(body: JobBody, request: Request):
    # The policy is re-evaluated on the server; the client's view is never trusted.
    try:
        info = await asyncio.wait_for(asyncio.to_thread(media.inspect, body.url), timeout=60)
    except asyncio.TimeoutError as exc:
        raise HTTPException(504, "The site took too long to respond.") from exc
    except media.MediaError as exc:
        raise HTTPException(exc.status, str(exc)) from exc
    policy = info["policy"]["status"]
    if policy == "blocked":
        raise HTTPException(403, info["policy"]["reason"])
    if policy == "attestation" and not body.attest:
        raise HTTPException(403, "Please confirm that you own this content or have permission to download it.")
    if info["info"]["is_live"]:
        raise HTTPException(422, "Live streams cannot be downloaded.")
    if body.kind == "audio" and match_platform(info["info"]["webpage_url"]) is None:
        raise HTTPException(422, "Audio extraction is only available for supported sites. For direct links, download the file and use the Extract Audio tool.")
    try:
        job = media.jobs.create(client_ip(request), info["info"]["webpage_url"], body.kind, body.height)
    except media.MediaError as exc:
        raise HTTPException(exc.status, str(exc)) from exc
    return {"id": job.id}


@router.get("/jobs/{job_id}", dependencies=[Depends(limit("poll", settings.rate_poll_per_min))])
async def job_status(job_id: str, request: Request):
    return _job_or_404(job_id, request).public()


@router.get("/jobs/{job_id}/file")
async def job_file(job_id: str, request: Request):
    job = _job_or_404(job_id, request)
    if job.status != "ready" or not job.path or not job.path.exists():
        raise HTTPException(409, "This download is not ready.")
    if job.delivered:
        raise HTTPException(410, "This file was already delivered and has been deleted.")
    job.delivered = True
    name = job.filename or job.path.name
    ascii_name = name.encode("ascii", "ignore").decode().replace('"', "") or "download"
    return FileResponse(
        job.path,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(name)}",
            "Cache-Control": "no-store",
        },
        background=BackgroundTask(media.jobs.remove, job.id),
    )


@router.delete("/jobs/{job_id}")
async def cancel_job(job_id: str, request: Request):
    _job_or_404(job_id, request)
    media.jobs.cancel(job_id)
    return {"ok": True}
