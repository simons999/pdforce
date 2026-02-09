# ============================================
# PDForce — Multi-stage build
# Stage 1: Build frontend
# Stage 2: Run backend + serve frontend
# ============================================

# --- Stage 1: Build React frontend ---
FROM node:20-slim AS frontend-build

WORKDIR /frontend

# Install dependencies first (cached layer)
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci

# Copy frontend source and build
COPY frontend/ ./

# Set the API base URL to relative path (same origin in production)
ENV VITE_API_BASE_URL=/api/v1
ENV VITE_WS_BASE_URL=

RUN npm run build

# --- Stage 2: Python backend + frontend static files ---
FROM python:3.11-slim

WORKDIR /app

# Install system dependencies for pdfplumber, Pillow, and general PDF processing
RUN apt-get update && apt-get install -y --no-install-recommends \
    poppler-utils \
    libglib2.0-0 \
    libsm6 \
    libxext6 \
    libxrender1 \
    libfontconfig1 \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install Python dependencies (cached layer)
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy backend source
COPY backend/ .

# Copy built frontend from Stage 1
COPY --from=frontend-build /frontend/dist ./frontend_dist

# Create data directories (will be overridden by Railway volume mount)
RUN mkdir -p /data/pdfs /data/output /data/exports /data/knowledge_base

# Default environment variables
ENV HOST=0.0.0.0
ENV PORT=8000
ENV DATA_DIR=/data
ENV DATABASE_PATH=/data/pdforce.db

# Expose port (Railway overrides this with $PORT)
EXPOSE 8000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
    CMD curl -f http://localhost:${PORT}/api/v1/health || exit 1

# Start the server
# Railway injects $PORT — uvicorn reads it from the env
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
