#!/bin/bash
# olcum.sh <config> <shard>: the same tests under each setting, on the same runner
C=$1; S=$2; mkdir -p olcum
cpu() { awk '/^cpu /{print $2+$3+$4+$7+$8, $2+$3+$4+$5+$6+$7+$8}' /proc/stat; }
kos() { # ad işçi iz
  read -r b0 t0 < <(cpu); a=$(date +%s)
  mkfifo olcum/f; python3 olcum-surec.py < olcum/f > olcum/$1.cpu & exec 9> olcum/f; rm olcum/f
  T="$3" PLAYWRIGHT_JSON_OUTPUT_NAME=olcum/$1.json yarn playwright test --config "$C" --workers="$2" --shard="$S" > olcum/$1.log 2>&1; rc=$?
  read -r b1 t1 < <(cpu)
  echo "SONUC $1 isci=$2 sure=$(( $(date +%s) - a ))s cpu=$(( 100*(b1-b0)/(t1-t0) ))% rc=$rc $(jq -c '[.stats.expected,.stats.unexpected,.stats.skipped]' olcum/$1.json)"
  exec 9>&-; wait $!; cat olcum/$1.cpu
  jq -r '.. | objects | select(has("tests") and has("title")) | . as $s | .tests[].results[] | select(.status!="passed" and .status!="skipped") | $s.title + " :: " + (.error.message // "" | .[0:300])' olcum/$1.json 2>/dev/null | head -20
}
nproc; grep -m1 'model name' /proc/cpuinfo; free -m | sed -n 2p
O='"off"'
kos isinma 4 "$O"; kos yalin 4 "$O"
DUZ=1 kos sikistirmasiz 4 "$O"
ARGS='["--disable-gpu","--disable-software-rasterizer"]' kos gpusuz 4 "$O"
ARGS='["--js-flags=--no-opt --no-maglev"]' kos jit-az 4 "$O"
ARGS='["--in-process-gpu"]' kos gpu-icerde 4 "$O"
ARGS='["--disable-features=site-per-process,IsolateOrigins","--disable-site-isolation-trials"]' kos yalitimsiz 4 "$O"
kos yalin-yine 4 "$O"
kos iz 4 '"retain-on-failure"'
