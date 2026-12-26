#!/bin/bash
# olcum.sh <config> <shard>: the same tests under each setting, on the same runner
C=$1; S=$2; mkdir -p olcum
cpu() { awk '/^cpu /{print $2+$3+$4+$7+$8, $2+$3+$4+$5+$6+$7+$8}' /proc/stat; }
kos() { # ad işçi iz
  read -r b0 t0 < <(cpu); a=$(date +%s)
  T="$3" PLAYWRIGHT_JSON_OUTPUT_NAME=olcum/$1.json yarn playwright test --config "$C" --workers="$2" --shard="$S" > olcum/$1.log 2>&1; rc=$?
  read -r b1 t1 < <(cpu)
  echo "SONUC $1 isci=$2 sure=$(( $(date +%s) - a ))s cpu=$(( 100*(b1-b0)/(t1-t0) ))% rc=$rc $(jq -c '[.stats.expected,.stats.unexpected,.stats.skipped]' olcum/$1.json)"
  jq -r '.. | objects | select(has("tests") and has("title")) | . as $s | .tests[].results[] | select(.status!="passed" and .status!="skipped") | $s.title + " :: " + (.error.message // "" | .[0:300])' olcum/$1.json 2>/dev/null | head -20
}
nproc; grep -m1 'model name' /proc/cpuinfo; free -m | sed -n 2p
R='"retain-on-failure"'; N='{"mode":"retain-on-failure","screenshots":false}'
kos isinma 4 '"off"'
kos w2-iz 2 "$R"; kos w4-iz 4 "$R"; kos w4-izsiz 4 '"off"'; kos w4-iz-ekransiz 4 "$N"; kos w2-izsiz 2 '"off"'; kos w3-iz-ekransiz 3 "$N"; kos w6-iz-ekransiz 6 "$N"; kos w2-iz-yine 2 "$R"
