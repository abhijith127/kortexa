#!/bin/sh
set -eu

EDGE_API_DIR="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
WRANGLER="$EDGE_API_DIR/scripts/wrangler.sh"

columns() {
  "$WRANGLER" d1 execute kortexa-db --local --command="PRAGMA table_info($1)" --json |
    node -e 'console.log(JSON.parse(require("node:fs").readFileSync(0, "utf8")).flatMap(row => row.results ?? []).map(column => column.name).join(" "))'
}

quota=$(columns daily_quotas)
case " $quota " in
  "  " | *" rollover_tokens "*) ;;
  *) "$WRANGLER" d1 execute kortexa-db --local --file=migrations/0004_kortexa_forge.sql --yes >/dev/null ;;
esac
vault=$(columns forge_component_vault)
case " $vault " in
  "  " | *" code_json "*) ;;
  *) "$WRANGLER" d1 execute kortexa-db --local --file=migrations/0005_forge_catalog.sql --yes >/dev/null ;;
esac
"$WRANGLER" d1 execute kortexa-db --local --file=../db/schema.sql --yes >/dev/null
"$WRANGLER" d1 execute kortexa-db --local --file=migrations/0006_engineering_loop.sql --yes >/dev/null
"$WRANGLER" d1 execute kortexa-db --local --file=migrations/0007_agent_platform.sql --yes >/dev/null
users=$(columns users)
case " $users " in
  "  " | *" plan "*) ;;
  *) "$WRANGLER" d1 execute kortexa-db --local --file=migrations/0008_billing_plans.sql --yes >/dev/null ;;
esac
"$WRANGLER" d1 execute kortexa-db --local --file=migrations/0009_account_sync.sql --yes >/dev/null
printf '%s\n' "Local D1 schema is ready."
