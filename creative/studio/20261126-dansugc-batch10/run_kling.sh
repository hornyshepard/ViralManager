#!/bin/zsh
# Kling one clip at a time (Replicate allows 1 request at a time under 5 USD credit)
S=/Users/dumitrubabara/Downloads/ViralManager/.agents/skills/character-swap/scripts/new_person.py
cd /Users/dumitrubabara/Downloads/ViralManager/creative/studio/20261126-dansugc-batch10
for j in "$@"; do
  echo "=== $j $(date +%H:%M:%S)"
  python3 $S go $j --yes video --accept-frame 2>&1 | grep -E "^prediction|^result|^numbers|^flags|^spent|FAIL|429|HDR"
done
echo "=== done $(date +%H:%M:%S)"
