FROM python:3.12-alpine

LABEL org.opencontainers.image.title="TinyCrafter" \
      org.opencontainers.image.description="Tiny home designer: plans, materials, power sizing, build guide and 3D walkthrough"

ENV PORT=8080 \
    DATA_DIR=/data \
    WEB_DIR=/app/web \
    PYTHONUNBUFFERED=1

WORKDIR /app
COPY server/ /app/server/
COPY web/ /app/web/

RUN addgroup -S tinycrafter && adduser -S -G tinycrafter tinycrafter \
 && mkdir -p /data/projects /data/models && chown -R tinycrafter:tinycrafter /data

USER tinycrafter
VOLUME ["/data"]
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8080/api/health', timeout=2).status==200 else 1)"

CMD ["python", "/app/server/server.py"]
