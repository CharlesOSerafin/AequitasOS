SHELL := /bin/bash

.PHONY: backend frontend db-up db-down backup restore migrate test install-backend install-frontend phone phone-install

backend:
	cd backend && source venv/bin/activate && python -m uvicorn app.main:app --reload

frontend:
	cd frontend && npm run dev -- --port 3001

db-up:
	docker compose up -d

db-down:
	docker compose down

# Save a copy of the database to backups/.
backup:
	./scripts/backup.sh

# Put a copy back: make restore FILE=backups/<name>.dump
restore:
	./scripts/restore.sh "$(FILE)"

migrate: backup
	cd backend && source venv/bin/activate && python -m alembic upgrade head

test:
	cd backend && source venv/bin/activate && python -m pytest

install-backend:
	cd backend && source venv/bin/activate && pip install -r requirements-dev.txt

install-frontend:
	cd frontend && npm install

# Serve the app to your iPhone over home Wi-Fi. Needs `make backend` running.
phone:
	./scripts/phone.sh

# Build the iPhone app and install it on the connected iPhone.
phone-install:
	./scripts/phone-install.sh
