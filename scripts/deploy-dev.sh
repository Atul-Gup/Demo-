#!/usr/bin/env bash
# Deploys the CURRENT working copy to the DEV environment only (never touches production).
# API  -> Railway environment "staging"  (https://api-staging-87b05543.up.railway.app)
# UI   -> Vercel project "demoforge-dev" (https://demoforge-dev.vercel.app and https://dev.demoripple.app)
set -e
cd "$(dirname "$0")/.."
railway up --detach -e staging -s api
D="${DEV_UI_DIR:?set DEV_UI_DIR to the folder that holds the dev config.js and index.html patch}"
cp web/app.js web/style.css web/recorder.js "$D/"
(cd "$D" && vercel deploy --prod --yes --name demoforge-dev)
