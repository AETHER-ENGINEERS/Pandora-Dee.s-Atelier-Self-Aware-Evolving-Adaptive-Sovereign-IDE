#!/bin/bash
# Tells PDA SEASIDE which models Draw Things has on this Mac: only the file names and Draw Things' own list of
# friendly names are sent. Run it again after adding a model. If you keep models in another folder, say so once
# (it's remembered on this Mac):
#   curl -sL <desktop>/mac/dt-models | DT_MODELS="/path/to/your/models" bash
APP="$HOME/Library/Containers/com.liuliu.draw-things/Data/Documents/Models"
KEPT="$HOME/.seaside-draw-things-folder"
D="${DT_MODELS:-}"
[ -z "$D" ] && [ -f "$KEPT" ] && D="$(cat "$KEPT")"
[ -z "$D" ] && D="$APP"
if [ ! -d "$D" ]; then
  echo "No model folder at: $D"
  echo 'Give yours:  curl -sL __DESKTOP__/mac/dt-models | DT_MODELS="/path/to/your/models" bash'
  exit 1
fi
if ! ls "$D" 2>/dev/null | grep -qE '\.(ckpt|safetensors)$'; then
  echo "No model files in: $D"
  exit 1
fi
[ -n "${DT_MODELS:-}" ] && printf '%s' "$D" > "$KEPT"
# Draw Things' friendly names are beside the models, or still in the app's own folder
NAMES="$D/custom.json"
[ -f "$NAMES" ] || NAMES="$APP/custom.json"
{
  echo "FILES"
  ls "$D" | grep -E '\.(ckpt|safetensors)$'
  echo "CUSTOM"
  cat "$NAMES" 2>/dev/null || echo "[]"
} | curl -s -X POST -H "Content-Type: text/plain" --data-binary @- "__DESKTOP__/mac/dt-models"
