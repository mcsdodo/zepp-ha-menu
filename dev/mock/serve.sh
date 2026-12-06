#!/usr/bin/env bash
# Serve the mock page of the panel (no HA needed) on 127.0.0.1:8765, then run
# pw/mock_all.py against it. Ctrl-C or kill the server after the run.
# mock/frontend is a link to custom_components/ha_menu/frontend.
cd "$(dirname "$0")" && exec python3 -m http.server 8765 --bind 127.0.0.1
