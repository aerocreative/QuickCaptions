#!/bin/sh
# Stands in for Resolve's fuscript in the window test. Jobs come as Lua with every byte as a number: 114 is r, 103 is g.
[ "$1 $2 $3" = "-q -l lua" ] && [ -f "$4" ] || exit 1
job=$(cat)
case $job in
    *'"\110\097\109\101"]="\114'*) echo 'QC {"id":"t","name":"Stand-in","rate":24,"width":1080,"height":1920,"templates":[],"tracks":[{"name":"Subtitle 1","on":true,"subtitles":[{"text":"So I tried it","from":0,"to":40}]}]}' ;;
    *'"\110\097\109\101"]="\103'*) echo 'QC {"progress":1}'; echo 'QC {"made":1}' ;;
esac
