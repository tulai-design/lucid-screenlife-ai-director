// Runtime environment config placeholder for local dev.
// In Docker (nginx:alpine), /docker-entrypoint.d/40-inject-umami.sh overwrites
// this file at container startup from UMAMI_* environment variables.
window.__ENV__ = window.__ENV__ || {};
