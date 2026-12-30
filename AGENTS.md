# ReliefGrid — Agent Rules

## Project Overview
- **ReliefGrid** is a hackathon flood SOS prototype.
- **Stack:** React, Vite, Tailwind CSS, FastAPI, SQLModel, SQLite.

## Workflow & Code Style
- The user is a beginner: write simple, readable code and always provide exact commands to run or verify changes.
- Always show a short plan first, then do **only** the current step.

## Product & Safety Rules
- **Human-in-the-loop dispatch:** A dispatcher must approve every assignment (never auto-assign without dispatcher approval).
- **Secrets:** Never hardcode or print API keys (use environment variables / `.env` files excluded from version control).
- **Sample data:** Clearly label all sample or seed data as `DEMO`.
- **Disclaimer:** Always display `"Prototype only. In an emergency call 112."` in the UI.
