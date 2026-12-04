# sammyyyy

A collection of projects.

## Projects in this repo

- **homegrok/** — Local AI assistant and job-application helper that runs on your machine (Python).
- **market-agent-connector/** — Python AI agent connector for Kalshi and Polymarket prediction markets and stock trading via MCP and REST.
- **job-finder/** — Scoring and resume-tailoring engine that matches public job postings to a resume.
- **chrome-extension/** — Resume Fit Assistant Chrome extension. Package it with `node scripts/build-extension.js`.
- **web/** — Job Finder multi-user web service. Run it with `node web/server.js`.

## HomeGrok

HomeGrok fully runs an AI trainer on your own GPU — you can teach it anything.

<small><em>(Uses Apple Metal or NVIDIA CUDA when available; falls back to CPU otherwise.)</em></small>

The trainer (`./hg learn`, `train`, `evolve`, and `pipeline` in `homegrok/`) uses a GPU when Apple Metal or CUDA is available, and otherwise trains on the CPU.
