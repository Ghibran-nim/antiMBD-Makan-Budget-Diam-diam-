FROM node:22-slim AS antarmuka
WORKDIR /a
COPY frontend/package*.json ./
RUN npm ci
COPY frontend .
RUN npm run build

FROM python:3.12-slim
WORKDIR /srv
COPY backend/requirements.txt backend/
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend backend
COPY data data
COPY docs docs
COPY --from=antarmuka /a/dist frontend/dist
RUN useradd -m app && chown -R app /srv
USER app
# Menolak mulai bila SECRET_KEY atau DATABASE_URL belum diisi, dan menutup halaman /docs.
ENV PRODUKSI=1 PYTHONUNBUFFERED=1
EXPOSE 8000
# Satu worker: kunci rantai audit dan antrean pemeriksaan berada di memori proses.
CMD ["sh", "-c", "uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port ${PORT:-8000} --workers 1 --proxy-headers --forwarded-allow-ips='*'"]
