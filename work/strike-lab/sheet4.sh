#!/bin/zsh
# sheet4.sh out.jpg a b c d
o=$1;shift
ffmpeg -loglevel error -y -i $1 -i $2 -i $3 -i $4 -filter_complex "[0]scale=1000:-1[a];[1]scale=1000:-1[b];[2]scale=1000:-1[c];[3]scale=1000:-1[d];[a][b]hstack[e];[c][d]hstack[f];[e][f]vstack" -frames:v 1 -q:v 3 $o
