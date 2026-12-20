.PHONY: dev install backend frontend test typecheck build docker

# Start the API (http://localhost:8000) and Vite (http://localhost:5173) together.
dev:
	python scripts/dev.py

install:
	python -m pip install -r cura-backend/requirements.txt
	npm --prefix frontend install

backend:
	cd cura-backend && python -m uvicorn app.main:app --reload --port 8000

frontend:
	npm --prefix frontend run dev

test:
	cd cura-backend && python -m pytest -q

typecheck:
	npm --prefix frontend run typecheck

build:
	npm --prefix frontend run build

docker:
	docker compose up --build
