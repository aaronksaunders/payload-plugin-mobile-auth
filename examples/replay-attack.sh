#!/usr/bin/env bash
# Replay a copied refresh token against the dev/ backend (the "stolen token" walkthrough in the example READMEs).
# Usage: examples/replay-attack.sh [refresh-token] [countdown-seconds]
#   token   defaults to the macOS clipboard (pbpaste)
#   seconds defaults to 31 (the grace window is 30 s); 0 skips the wait
#   API     env var, default http://localhost:3000
# The token is never printed; only its first 6 characters are shown.
set -u

API="${API:-http://localhost:3000}"
TOKEN="${1:-}"
WAIT="${2:-31}"
[ -z "$TOKEN" ] && command -v pbpaste >/dev/null 2>&1 && TOKEN="$(pbpaste)"
TOKEN="$(printf '%s' "$TOKEN" | tr -d '[:space:]')"
case "$WAIT" in ''|*[!0-9]*) echo "countdown must be whole seconds" >&2; exit 2;; esac
if [ -z "$TOKEN" ]; then
  echo "No refresh token. Copy one from the Debug tab, or pass it as the first argument." >&2
  exit 2
fi

if [ -t 1 ]; then A=$'\033[38;5;178m'; G=$'\033[32m'; R=$'\033[31m'; D=$'\033[2m'; Z=$'\033[0m'; else A=; G=; R=; D=; Z=; fi
rule() { printf '%s%s%s\n' "$D" "------------------------------------------------------------" "$Z"; }

rule
printf '%sREPLAY ATTACK%s  stolen refresh token\n' "$A" "$Z"
rule
printf '%-10s %s\n' "TARGET" "$API/api/users/mobile/refresh"
printf '%-10s %s...  (%s chars, not shown)\n' "TOKEN" "${TOKEN:0:6}" "${#TOKEN}"
printf '%-10s %ss\n' "WAIT" "$WAIT"
printf '%s\n' "Tap Force refresh in the app now so the copied token is one step behind."

i="$WAIT"
while [ "$i" -gt 0 ]; do
  if [ -t 1 ]; then printf '\r%sCOUNTDOWN%s  %3ss ' "$A" "$Z" "$i"; fi
  sleep 1; i=$((i - 1))
done
[ -t 1 ] && printf '\r%-30s\r' ""

BODY="$(mktemp)"; trap 'rm -f "$BODY"' EXIT
CODE="$(curl -s -o "$BODY" -w '%{http_code}' -X POST "$API/api/users/mobile/refresh" \
  -H 'content-type: application/json' --data "$(printf '{"refreshToken":"%s"}' "$TOKEN")")"
CODE="${CODE:-000}"

# Redact anything token-shaped in the response before printing.
SAFE="$(sed -E 's/("(refreshedToken|refreshToken|token|accessToken)"[[:space:]]*:[[:space:]]*")([^"]{1,6})[^"]*"/\1\3…"/g; s/(v[0-9]\.[A-Za-z0-9_.-]{3}|eyJ[A-Za-z0-9_.-]{3})[A-Za-z0-9_.-]+/\1…/g' "$BODY" | head -c 600)"

rule
if [ "$CODE" = "401" ]; then C="$R"; V="REJECTED  generic 401. If this was an old token, the session is revoked (reuse) and the phone shows: Your session ended"
elif [ "$CODE" = "200" ]; then C="$G"; V="ACCEPTED  inside the grace window (or token not yet rotated); wait longer and retry"
elif [ "$CODE" = "000" ]; then C="$R"; V="NO RESPONSE  is the backend running at $API ?"
else C="$A"; V="UNEXPECTED"; fi
printf '%-10s %s%s%s\n' "STATUS" "$C" "$CODE" "$Z"
printf '%-10s %s\n' "BODY" "${SAFE:-<empty>}"
printf '%-10s %s%s%s\n' "VERDICT" "$C" "$V" "$Z"
rule
