#!/bin/sh
# Copies the templates into the npm package. Run it before you publish that.
cd "$(dirname "$0")"
rm -rf npm/template npm/blank npm/parts npm/safe
cp -R template npm/template
cp -R blank npm/blank
cp -R parts npm/parts
cp -R safe npm/safe
