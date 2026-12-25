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
rm -f "$LOGDIR"/*.log "$LOGDIR"/*.exit
failed=0

run() {
  name=$1
  shift
  "$@" > "$LOGDIR/$name.log" 2>&1
  echo $? > "$LOGDIR/$name.exit"
}
report() {
  name=$1
  code=$(cat "$LOGDIR/$name.exit" 2> /dev/null || echo 'none, it never finished')
  echo "## $name (full log: $LOGDIR/$name.log)"
  grep -E "$2" "$LOGDIR/$name.log"
  echo "$name EXIT $code"
  if [ "$code" != 0 ]; then
    failed=1
    echo "--- last 40 lines"
    tail -n 40 "$LOGDIR/$name.log"
  fi
}

# Side by side, except that the type check needs what the build leaves.
run tests npm test &
if [ "${1:-all}" != tests ]; then
  # Always the test content here, whatever this computer is set up to use.
  PP_CONTENT=tests/content
  export PP_CONTENT
  run format npm run format:check
  run build npm run build
  run types npm run check
fi
wait

if [ "${1:-all}" != tests ]; then
  report format 'All matched|warn'
  report build 'page\(s\) built|\[hidden\]|\[location\]|ERROR|WARN'
  report types '^- [0-9]+'
fi
report tests 'Test Files|Tests  |FAIL'
exit $failed
