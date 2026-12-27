FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 AROVATE_DB_PATH=/data/arovate.sqlite3 PORT=8001
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && pip check \
    && useradd --create-home --uid 10001 arovate \
    && install -d -o arovate -g arovate -m 0700 /data
COPY *.py ./
COPY content/ ./content/
USER arovate
EXPOSE 8001
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD ["python", "-c", "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ['PORT'] + '/api/ready', timeout=3).close()"]
CMD ["sh", "-ec", "umask 077; exec uvicorn server:app --host 0.0.0.0 --port \"$PORT\" --workers 1 --no-access-log --no-proxy-headers --limit-concurrency 64 --timeout-keep-alive 5 --timeout-graceful-shutdown 30"]
