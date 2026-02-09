# PDForce

Extract financial data from Swedish annual reports and link it to funding rounds for survival analysis.

## Structure

```
backend/   — Python/FastAPI API + PDF extraction pipeline
frontend/  — React/TypeScript UI (Vite + shadcn/ui)
```

## Quick Start

### Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

Swagger UI: http://localhost:8000/docs

### Frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

App: http://localhost:5173

## Environment Variables

See `backend/.env.example` and `frontend/.env.example` for all options.

## Deployment (Railway)

Single-service mode: build the frontend, then the backend serves both API and static files.

```bash
cd frontend && npm run build   # creates frontend/dist/
cd ../backend && uvicorn app.main:app --host 0.0.0.0 --port $PORT
```

See `railway.toml` for the Railway configuration.
