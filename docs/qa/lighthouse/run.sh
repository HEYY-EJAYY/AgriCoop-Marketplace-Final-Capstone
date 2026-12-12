#!/usr/bin/env bash
# Lighthouse (mobile + desktop) for home, marketplace and one product page. Usage: bash docs/qa/lighthouse/run.sh <label> [baseUrl] [productId]
set -u
LABEL=${1:-run}; BASE=${2:-https://agricoop-marketplace-final-capstone.vercel.app}; PID=${3:-65}
OUT="$(dirname "$0")/$LABEL"; mkdir -p "$OUT"
for page in "home:/" "marketplace:/marketplace" "product:/products/$PID"; do
  name=${page%%:*}; path=${page#*:}
  for form in mobile desktop; do
    extra=""; [ "$form" = desktop ] && extra="--preset=desktop"
    lighthouse "$BASE$path" $extra --only-categories=performance,accessibility,best-practices,seo \
      --chrome-flags="--headless=new" --output=json --output-path="$OUT/$name-$form.json" --quiet >/dev/null 2>&1
    node -e 'const r=require(process.argv[1]);const a=r.audits;console.log(process.argv[2].padEnd(22),"perf",Math.round(r.categories.performance.score*100),"a11y",Math.round(r.categories.accessibility.score*100),"bp",Math.round(r.categories["best-practices"].score*100),"seo",Math.round(r.categories.seo.score*100),"LCP",(a["largest-contentful-paint"].numericValue/1000).toFixed(2)+"s","CLS",a["cumulative-layout-shift"].numericValue.toFixed(3),"TBT",Math.round(a["total-blocking-time"].numericValue)+"ms")' "$(cd "$OUT" && pwd -W)/$name-$form.json" "$name-$form"
  done
done | tee "$OUT/summary.txt"
