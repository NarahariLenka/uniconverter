#!/usr/bin/env bash
# Usage: scripts/lh.sh <url> <label>  — prints Lighthouse category scores (mobile + desktop)
CHROME=$(ls -d "$LOCALAPPDATA"/ms-playwright/chromium-*/chrome-win*/chrome.exe 2>/dev/null | head -1)
for ff in mobile desktop; do
  extra=""; [ "$ff" = desktop ] && extra="--preset=desktop"
  for try in 1 2 3; do
    CHROME_PATH="$CHROME" npx lighthouse "$1" --quiet $extra --chrome-flags="--headless=new --no-sandbox" --output=json --output-path="$TEMP/lh-$2-$ff.json" >/dev/null 2>&1 && break
  done
  python -c "
import json,sys;d=json.load(open(r'$TEMP/lh-$2-$ff.json',encoding='utf-8'));c=d['categories']
s={k:round(v['score']*100) for k,v in c.items() if k!='agentic-browsing'}
a=d['audits'];print('$2','$ff',s,'LCP',a['largest-contentful-paint']['displayValue'],'TBT',a['total-blocking-time']['displayValue'],'CLS',a['cumulative-layout-shift']['displayValue'])"
done
