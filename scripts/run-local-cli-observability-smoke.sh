#!/bin/bash
set -u

# Local CLI observability smoke runner.
#
# This script checks the local Claude Code and Hermes command surfaces
# and writes a markdown report. Doris verification is read-only and uses the
# local .env connection details for the current task, per explicit user request.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TASK_DIR="${ROOT_DIR}/.trellis/tasks/06-27-local-cli-complete-trace-observability"
URL="${LITEFUSE_BASE_URL:-http://127.0.0.1:3000}"
REPORT="${TASK_DIR}/validation.md"
RUN_ID="$(date -u +"%Y%m%dT%H%M%SZ")"
RUN_SMOKE=1
RUN_PREFLIGHT=1
RUN_DORIS=1
DORIS_SINCE_MINUTES=120
SCENARIO="all"
TOOLS="claude-code,hermes"
CLAUDE_MAX_BUDGET_USD="${CLAUDE_MAX_BUDGET_USD:-1.00}"

usage() {
  cat <<EOF
Usage: $0 [options]

Options:
  --url URL             Litefuse base URL. Default: ${URL}
  --report FILE         Markdown report path. Default: ${REPORT}
  --run-id ID           Stable run id. Default: UTC timestamp
  --scenario NAME       ordinary, tool, error, or all. Default: ${SCENARIO}
  --tools LIST          Comma-separated tools. Default: ${TOOLS}
  --claude-max-budget-usd N
                        Claude Code budget for non-interactive tests. Default: ${CLAUDE_MAX_BUDGET_USD}
  --skip-smoke          Only run environment preflight
  --skip-preflight      Only run CLI smoke commands
  --skip-doris          Do not query Doris events_full after CLI smoke
  --doris-since-minutes N
                        Doris lookback window. Default: ${DORIS_SINCE_MINUTES}
  -h, --help            Show this help
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --url)
      URL="$2"
      shift 2
      ;;
    --report)
      REPORT="$2"
      shift 2
      ;;
    --run-id)
      RUN_ID="$2"
      shift 2
      ;;
    --scenario)
      SCENARIO="$2"
      shift 2
      ;;
    --tools)
      TOOLS="$2"
      shift 2
      ;;
    --claude-max-budget-usd)
      CLAUDE_MAX_BUDGET_USD="$2"
      shift 2
      ;;
    --skip-smoke)
      RUN_SMOKE=0
      shift
      ;;
    --skip-preflight)
      RUN_PREFLIGHT=0
      shift
      ;;
    --skip-doris)
      RUN_DORIS=0
      shift
      ;;
    --doris-since-minutes)
      DORIS_SINCE_MINUTES="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

TMP_DIR="$(mktemp -d)"
DETAILS_FILE="${TMP_DIR}/details.md"
PREFLIGHT_FILE="${TMP_DIR}/preflight.md"
SMOKE_FILE="${TMP_DIR}/smoke.md"
DORIS_FILE="${TMP_DIR}/doris.md"
TEST_IDS_FILE="${TMP_DIR}/test-ids.tsv"

cleanup() {
  rm -rf "${TMP_DIR}"
}
trap cleanup EXIT

mkdir -p "$(dirname "${REPORT}")"

sanitize_stream() {
  sed -E \
    -e 's/(Authorization[[:space:]]*=[[:space:]]*"Basic )[A-Za-z0-9+\/=]+/\1<redacted>/Ig' \
    -e 's/(Authorization:[[:space:]]*Basic )[A-Za-z0-9+\/=]+/\1<redacted>/Ig' \
    -e 's/(sk-[A-Za-z0-9_-]{8,})/<redacted-secret>/g' \
    -e 's/(pk-lf-[A-Za-z0-9_-]{8,})/<redacted-public-key>/g' \
    -e 's/([A-Z0-9_]*(SECRET|TOKEN|PASSWORD|AUTH|API_KEY|KEY)[A-Z0-9_]*=).*/\1<redacted>/Ig'
}

escape_table_cell() {
  tr '\n' ' ' | sed -E 's/[[:space:]]+/ /g; s/\|/\\|/g' | cut -c 1-220
}

command_display() {
  local rendered=""
  local arg
  for arg in "$@"; do
    rendered="${rendered} $(printf "%q" "${arg}")"
  done
  printf "%s" "${rendered# }" | sanitize_stream
}

short_file_output() {
  if [ ! -f "$1" ]; then
    printf "missing output file"
    return
  fi
  tail -c 6000 "$1" | sanitize_stream | escape_table_cell
}

run_step() {
  local label="$1"
  shift
  local safe_label
  safe_label="$(printf "%s" "${label}" | tr ' /:' '___' | tr -cd 'A-Za-z0-9_.-')"
  local output_file="${TMP_DIR}/${safe_label}.out"
  local command_text
  command_text="$(command_display "$@")"

  "$@" >"${output_file}" 2>&1
  local status=$?

  {
    printf "### %s\n\n" "${label}"
    printf "Command: \`%s\`\n\n" "${command_text}"
    printf "Exit code: \`%s\`\n\n" "${status}"
    printf "\`\`\`text\n"
    tail -c 6000 "${output_file}" | sanitize_stream
    printf "\n\`\`\`\n\n"
  } >>"${DETAILS_FILE}"

  printf "%s\t%s\t%s\n" "${status}" "${output_file}" "${command_text}"
}

record_preflight() {
  local item="$1"
  local result="$2"
  local evidence="$3"
  printf "| %s | %s | %s |\n" "${item}" "${result}" "${evidence}" >>"${PREFLIGHT_FILE}"
}

record_smoke() {
  local tool="$1"
  local scenario="$2"
  local test_id="$3"
  local status="$4"
  local expected="$5"
  local actual="$6"
  local contains_test_id="$7"
  local conclusion="$8"
  printf "| %s | %s | \`%s\` | \`%s\` | \`%s\` | %s | %s | see Doris evidence | see Doris evidence | see Doris evidence | see Doris evidence | %s |\n" \
    "${tool}" "${scenario}" "${test_id}" "${status}" "${expected}" "${actual}" "${contains_test_id}" "${conclusion}" >>"${SMOKE_FILE}"
}

probe_url() {
  local target="$1"
  local code
  if ! command -v curl >/dev/null 2>&1; then
    printf "curl-missing"
    return
  fi
  code="$(curl -sS -o /dev/null -w "%{http_code}" --max-time 5 "${target}" 2>/dev/null)"
  if [ $? -ne 0 ]; then
    printf "000"
  else
    printf "%s" "${code}"
  fi
}

config_presence() {
  local file="$1"
  local pattern="$2"
  if [ ! -f "${file}" ]; then
    printf "missing"
    return
  fi
  if grep -Eq "${pattern}" "${file}"; then
    printf "present"
  else
    printf "missing"
  fi
}

env_key_presence() {
  local file="$1"
  local key="$2"
  if [ ! -f "${file}" ]; then
    printf "missing-file"
    return
  fi
  if grep -Eq "^${key}=.+" "${file}"; then
    printf "present"
  else
    printf "missing"
  fi
}

append_preflight_command() {
  local label="$1"
  shift
  local result
  result="$(run_step "${label}" "$@")"
  local status output_file
  status="$(printf "%s" "${result}" | cut -f1)"
  output_file="$(printf "%s" "${result}" | cut -f2)"
  record_preflight "${label}" "exit ${status}" "$(short_file_output "${output_file}")"
}

scenario_enabled() {
  local scenario="$1"
  [ "${SCENARIO}" = "all" ] || [ "${SCENARIO}" = "${scenario}" ]
}

build_prompt() {
  local tool="$1"
  local scenario="$2"
  local test_id="$3"
  local expected="$4"

  case "${scenario}" in
    ordinary)
      printf "Return exactly this minified JSON object and no markdown: %s" "${expected}"
      ;;
    tool)
      case "${tool}" in
        claude-code)
          printf "Use Bash to run exactly: printf 'claude_tool_probe_%s'. Then return exactly this minified JSON object and no markdown: %s" "${test_id}" "${expected}"
          ;;
        hermes)
          printf "If you can execute a local shell/tool, run exactly: printf 'hermes_tool_probe_%s'. Then return exactly this minified JSON object and no markdown: %s" "${test_id}" "${expected}"
          ;;
      esac
      ;;
    error)
      case "${tool}" in
        claude-code)
          printf "Use Bash to run exactly: cat /tmp/nonexistent_%s. Then return exactly this minified JSON object and no markdown: %s" "${test_id}" "${expected}"
          ;;
        hermes)
          printf "If you can execute a local shell/tool, run exactly: cat /tmp/nonexistent_%s. Then return exactly this minified JSON object and no markdown: %s" "${test_id}" "${expected}"
          ;;
      esac
      ;;
    *)
      return 1
      ;;
  esac
}

run_cli_smoke() {
  local tool="$1"
  local scenario="$2"
  local answer="pong"
  if [ "${scenario}" = "error" ]; then
    answer="handled_error"
  fi
  local test_id="lf-cli-obs-${tool}-${scenario}-${RUN_ID}"
  local expected="{\"ok\":true,\"tool\":\"${tool}\",\"scenario\":\"${scenario}\",\"test_id\":\"${test_id}\",\"answer\":\"${answer}\"}"
  local prompt
  prompt="$(build_prompt "${tool}" "${scenario}" "${test_id}" "${expected}")"
  local result status output_file actual contains conclusion

  printf "%s\t%s\t%s\n" "${tool}" "${scenario}" "${test_id}" >>"${TEST_IDS_FILE}"

  case "${tool}" in
    claude-code)
      if ! command -v claude >/dev/null 2>&1; then
        record_smoke "${tool}" "${scenario}" "${test_id}" "missing" "${expected}" "claude not found" "no" "not run"
        return
      fi
      result="$(run_step "smoke ${scenario} ${tool}" claude -p --permission-mode bypassPermissions --no-session-persistence --output-format json --max-budget-usd "${CLAUDE_MAX_BUDGET_USD}" "${prompt}")"
      ;;
    hermes)
      if ! command -v hermes >/dev/null 2>&1; then
        record_smoke "${tool}" "${scenario}" "${test_id}" "missing" "${expected}" "hermes not found" "no" "not run"
        return
      fi
      result="$(run_step "smoke ${scenario} ${tool}" hermes -z "${prompt}")"
      ;;
    *)
      record_smoke "${tool}" "${scenario}" "${test_id}" "internal-error" "${expected}" "unknown tool" "no" "unknown tool"
      return
      ;;
  esac

  status="$(printf "%s" "${result}" | cut -f1)"
  output_file="$(printf "%s" "${result}" | cut -f2)"
  actual="$(short_file_output "${output_file}")"
  if grep -Fq "${test_id}" "${output_file}"; then
    contains="yes"
  else
    contains="no"
  fi
  if [ "${status}" = "0" ] && [ "${contains}" = "yes" ]; then
    conclusion="CLI ${scenario} smoke passed; Litefuse evidence pending"
  elif [ "${status}" = "0" ]; then
    conclusion="CLI returned successfully but expected test_id was not found"
  else
    conclusion="CLI command failed before Litefuse verification"
  fi
  record_smoke "${tool}" "${scenario}" "${test_id}" "${status}" "${expected}" "${actual}" "${contains}" "${conclusion}"
}

query_doris_evidence() {
  if [ "${RUN_DORIS}" != "1" ]; then
    printf "%s\n" "- Skipped by --skip-doris." >"${DORIS_FILE}"
    return
  fi
  if [ ! -s "${TEST_IDS_FILE}" ]; then
    printf "%s\n" "- No test ids were generated; Doris query skipped." >"${DORIS_FILE}"
    return
  fi
  if [ ! -f "${ROOT_DIR}/scripts/query-local-cli-observability-doris.mjs" ]; then
    printf "%s\n" "- Missing scripts/query-local-cli-observability-doris.mjs; Doris query skipped." >"${DORIS_FILE}"
    return
  fi

  local ids=()
  while IFS=$'\t' read -r _tool _scenario test_id; do
    ids+=("${test_id}")
  done <"${TEST_IDS_FILE}"

  local output_file="${TMP_DIR}/doris-query.out"
  local command_text
  command_text="$(command_display node "${ROOT_DIR}/scripts/query-local-cli-observability-doris.mjs" --since-minutes "${DORIS_SINCE_MINUTES}" "${ids[@]}")"

  node "${ROOT_DIR}/scripts/query-local-cli-observability-doris.mjs" --since-minutes "${DORIS_SINCE_MINUTES}" "${ids[@]}" >"${output_file}" 2>&1
  local status=$?

  {
    printf "### Doris events_full query\n\n"
    printf "Command: \`%s\`\n\n" "${command_text}"
    printf "Exit code: \`%s\`\n\n" "${status}"
    printf "\`\`\`text\n"
    cat "${output_file}" | sanitize_stream
    printf "\n\`\`\`\n\n"
  } >>"${DETAILS_FILE}"

  if [ "${status}" = "0" ]; then
    cat "${output_file}" | sanitize_stream >"${DORIS_FILE}"
  else
    {
      printf "%s\n" "- Doris query failed."
      printf "%s\n" "- Exit code: \`${status}\`."
      printf "%s\n" "- Evidence: $(short_file_output "${output_file}")"
    } >"${DORIS_FILE}"
  fi
}

cd "${ROOT_DIR}" || exit 1

printf "| Item | Result | Evidence |\n| --- | --- | --- |\n" >"${PREFLIGHT_FILE}"
printf "| Tool | Scenario | test_id | command exit | expected output | actual output | output has test_id | Litefuse/Doris evidence | input non-empty | output non-empty | prompt non-empty | conclusion |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n" >"${SMOKE_FILE}"

if [ "${RUN_PREFLIGHT}" = "1" ]; then
  append_preflight_command "claude version" claude --version
  append_preflight_command "hermes version" hermes --version
  append_preflight_command "hermes config check" hermes config check
  append_preflight_command "hermes doctor" hermes doctor
  append_preflight_command "hermes config show" hermes config show

  record_preflight "Litefuse base URL" "http $(probe_url "${URL}")" "\`${URL}\`"
  record_preflight "OTEL logs endpoint" "http $(probe_url "${URL}/api/public/otel/v1/logs")" "\`${URL}/api/public/otel/v1/logs\`"
  record_preflight "OTEL traces endpoint" "http $(probe_url "${URL}/api/public/otel/v1/traces")" "\`${URL}/api/public/otel/v1/traces\`"

  record_preflight "Hermes Langfuse public key" "$(env_key_presence "${HOME}/.hermes/.env" 'HERMES_LANGFUSE_PUBLIC_KEY')" "\`${HOME}/.hermes/.env\`"
  record_preflight "Hermes Langfuse secret key" "$(env_key_presence "${HOME}/.hermes/.env" 'HERMES_LANGFUSE_SECRET_KEY')" "\`${HOME}/.hermes/.env\`"
  record_preflight "Hermes Langfuse base URL" "$(env_key_presence "${HOME}/.hermes/.env" 'HERMES_LANGFUSE_BASE_URL')" "\`${HOME}/.hermes/.env\`"

  {
    printf "### proxy environment\n\n"
    printf "\`\`\`text\n"
    env | grep -Ei '^(HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY|http_proxy|https_proxy|all_proxy|no_proxy)=' | sanitize_stream || true
    printf "\n\`\`\`\n\n"
  } >>"${DETAILS_FILE}"
fi

if [ "${RUN_SMOKE}" = "1" ]; then
  IFS=',' read -r -a selected_tools <<<"${TOOLS}"
  for selected_tool in "${selected_tools[@]}"; do
    for selected_scenario in ordinary tool error; do
      if scenario_enabled "${selected_scenario}"; then
        run_cli_smoke "${selected_tool}" "${selected_scenario}"
      fi
    done
  done
fi

query_doris_evidence

if [ ! -f "${REPORT}" ]; then
  printf "# Validation\n\n" >"${REPORT}"
fi

{
  printf "## %s - local CLI observability baseline\n\n" "$(date +"%Y-%m-%d %H:%M:%S %Z")"
  printf "%s\n" "- Run id: \`${RUN_ID}\`"
  printf "%s\n" "- Litefuse URL: \`${URL}\`"
  printf "%s\n" "- Scenarios: \`${SCENARIO}\`; tools: \`${TOOLS}\`."
  printf "%s\n" "- Change scope: repeatable CLI observability smoke; no simulated Litefuse data."
  printf "%s\n" "- Database rule for this run: automated Doris verification uses the current app target from \`.env\`; TablePro connection status must be recorded separately when MCP tools are available."
  printf "%s\n\n" "- UI rule: backend/Doris evidence is not sufficient; use \`scripts/verify-local-cli-observability-ui.mjs\` or a browser session to verify generated traces in Litefuse UI."
  printf "### Environment Checks\n\n"
  cat "${PREFLIGHT_FILE}"
  printf "\n### CLI Smoke Matrix\n\n"
  cat "${SMOKE_FILE}"
  printf "\n### Doris Evidence\n\n"
  cat "${DORIS_FILE}"
  printf "\n### UI Evidence\n\n"
  printf "%s\n\n" "- Pending in this script: run \`scripts/verify-local-cli-observability-ui.mjs --test-id <id> --node-name <node> --expect <text>\` or open Litefuse in a browser and verify the generated rows."
  printf "### Raw Command Evidence\n\n"
  cat "${DETAILS_FILE}"
  printf "### Next Step\n\n"
  printf "%s\n" "- Use UI verification for at least one generated trace per tool/scenario class before claiming acceptance."
} >>"${REPORT}"

echo "Report written to ${REPORT}"
