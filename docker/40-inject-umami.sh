#!/bin/sh
set -eu

json_str() {
  printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'
}

cat <<EOF > /usr/share/nginx/html/env-config.js
window.__ENV__ = {
  UMAMI_SCRIPT_URL: "$(json_str "${UMAMI_SCRIPT_URL:-}")",
  UMAMI_WEBSITE_ID: "$(json_str "${UMAMI_WEBSITE_ID:-}")",
  UMAMI_DOMAINS: "$(json_str "${UMAMI_DOMAINS:-}")",
  UMAMI_HOST_URL: "$(json_str "${UMAMI_HOST_URL:-}")",
  METING_API_URL: "$(json_str "${METING_API_URL:-}")"
};
EOF
