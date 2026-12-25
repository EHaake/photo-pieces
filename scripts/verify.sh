#!/bin/sh
# Every check, with a short summary instead of the raw logs. Green means
# every EXIT line is 0. The full logs stay in $LOGDIR.
#
#   sh scripts/verify.sh            # everything
#   sh scripts/verify.sh tests      # the tests only
set -u
TMP=${TMPDIR:-/tmp}
LOGDIR=${VERIFY_LOGDIR:-${TMP%/}/photo-pieces-verify}
mkdir -p "$LOGDIR"
failed=0

run() {
  name=$1
  keep=$2
  shift 2
  "$@" > "$LOGDIR/$name.log" 2>&1
  code=$?
  echo "## $name (full log: $LOGDIR/$name.log)"
  grep -E "$keep" "$LOGDIR/$name.log"
  echo "$name EXIT $code"
  if [ "$code" -ne 0 ]; then
    failed=1
    echo "--- last 40 lines"
    tail -n 40 "$LOGDIR/$name.log"
  fi
}

if [ "${1:-all}" != tests ]; then
  # Always the test content here, whatever this computer is set up to use.
  PP_CONTENT=tests/content
  export PP_CONTENT
  run format 'All matched|warn' npm run format:check
  run build 'page\(s\) built|\[hidden\]|\[location\]|ERROR|WARN' npm run build
  run types '^- [0-9]+' npm run check
fi
run tests 'Test Files|Tests  |FAIL' npm test
exit $failed
