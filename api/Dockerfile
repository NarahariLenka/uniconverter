# UniConvert processing API
# Works on Hugging Face Spaces (port 7860, uid 1000), Render, Koyeb, Fly.io or any Docker host.
FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    UNICONVERT_TMP=/tmp/uniconvert \
    HOME=/home/app \
    PORT=7860

# Headless LibreOffice (no GUI), FFmpeg, and metric-compatible fonts so
# Office documents keep their layout (Carlito=Calibri, Caladea=Cambria,
# Liberation=Arial/Times/Courier).
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      libreoffice-writer-nogui libreoffice-calc-nogui libreoffice-impress-nogui \
      ffmpeg \
      fonts-liberation2 fonts-crosextra-carlito fonts-crosextra-caladea fonts-dejavu-core fonts-noto-core \
      tini ca-certificates \
 && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --uid 1000 --shell /usr/sbin/nologin app
WORKDIR /srv

COPY requirements.txt .
# yt-dlp is upgraded to the newest release on every build so that site
# changes are picked up automatically by the scheduled rebuild (see
# .github/workflows/maintenance.yml). Everything else stays pinned.
RUN pip install pip==26.3 \
 && pip install -r requirements.txt \
 && pip install --upgrade yt-dlp

COPY --chown=app:app app ./app

USER app
EXPOSE 7860

HEALTHCHECK --interval=60s --timeout=10s --start-period=30s --retries=3 \
  CMD python -c "import urllib.request,os;urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\",\"7860\")}/api/health',timeout=5)"

ENTRYPOINT ["/usr/bin/tini", "--"]
# --no-proxy-headers: client IPs are taken from X-Forwarded-For only when TRUST_PROXY_HEADERS=true.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --no-proxy-headers --no-access-log --timeout-keep-alive 30"]
