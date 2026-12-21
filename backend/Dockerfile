FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 AROVATE_DB_PATH=/data/arovate.sqlite3
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --create-home --uid 10001 arovate \
    && install -d -o arovate -g arovate -m 0700 /data
COPY server.py backup_db.py arrival_alerts.py account_recovery.py private_records.py retention.py public_pages.py ./
COPY content/ ./content/
USER arovate
EXPOSE 8001
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s CMD ["python", "-c", "from urllib.request import urlopen; urlopen('http://127.0.0.1:8001/api/health', timeout=3).close()"]
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8001"]
