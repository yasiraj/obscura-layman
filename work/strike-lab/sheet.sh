#!/bin/sh
# sheet.sh <out.jpg> <images...>: contact sheet, two across
o=$1; shift; a=""; f=""; l=""; i=0
for x in "$@"; do a="$a -i $x"; f="$f[$i:v]scale=960:540,setsar=1[v$i];"; c="$c[v$i]"; X=$((i%2*960)); Y=$((i/2*540)); l="$l|${X}_$Y"; i=$((i+1)); done
ffmpeg -loglevel error -y $a -filter_complex "$f${c}xstack=inputs=$i:fill=black:layout=${l#|}" -frames:v 1 -update 1 $o
