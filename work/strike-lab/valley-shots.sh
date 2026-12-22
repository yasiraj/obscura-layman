#!/bin/sh
# valley-shots.sh <out dir> <sheet.jpg> <mode...>: photograph the valley and lay out a contact sheet. Waits its turn for the GPU.
o=$1; s=$2; shift 2; f=""
for m in "$@"; do rm -f "$o/valley-$m.jpg"; done
rm -f "$o/$s"
for try in 1 2 3 4 5 6; do
  node work/strike-lab/shoot.mjs valley $o "$@" > $o/log.txt 2>&1
  grep -q "GPU queue is busy" $o/log.txt || break
done
cut -c1-420 $o/log.txt
for m in "$@"; do [ -f "$o/valley-$m.jpg" ] && f="$f $o/valley-$m.jpg"; done
sh work/strike-lab/sheet.sh $o/$s $f
