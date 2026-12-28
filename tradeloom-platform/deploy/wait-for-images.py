#!/usr/bin/env python3
"""Wait until GitHub Actions has built the images of one commit (.github/workflows/images.yml).

    deploy/wait-for-images.py <commit sha>

Exit 0 when the commit's Images run succeeded, 1 when it failed or did not finish in time.
Reads the public Actions API without a token (60 requests an hour per address: one
request every 30 seconds for up to 40 minutes stays below it).
"""
import json
import sys
import time
import urllib.error
import urllib.request

REPO = 'abbaspk70/Tradeloom'
WORKFLOW = 'images.yml'
POLL_SECONDS = 30
TIMEOUT_SECONDS = 40 * 60


def latest_run(sha):
    url = f'https://api.github.com/repos/{REPO}/actions/workflows/{WORKFLOW}/runs?head_sha={sha}&per_page=5'
    request = urllib.request.Request(url, headers={
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'tradeloom-deploy',
    })
    with urllib.request.urlopen(request, timeout=15) as response:
        runs = json.load(response)['workflow_runs']
    # A re-run (workflow_dispatch) of the same commit counts: the newest decides
    return max(runs, key=lambda run: run['created_at']) if runs else None


def main():
    if len(sys.argv) != 2 or len(sys.argv[1]) != 40:
        sys.exit('usage: wait-for-images.py <full commit sha>')
    sha = sys.argv[1]
    deadline = time.monotonic() + TIMEOUT_SECONDS
    last_state = None
    while time.monotonic() < deadline:
        try:
            run = latest_run(sha)
        except (urllib.error.URLError, TimeoutError, ValueError) as error:
            state = f'GitHub not reachable ({error}); trying again'
            run = None
        else:
            if run and run['status'] == 'completed':
                if run['conclusion'] == 'success':
                    print(f'images built: {run["html_url"]}')
                    return
                sys.exit(f'the Images run {run["conclusion"]}: {run["html_url"]}')
            state = f'Images run {run["status"]}: {run["html_url"]}' if run else 'no Images run for this commit yet'
        if state != last_state:
            print(state, flush=True)
            last_state = state
        time.sleep(POLL_SECONDS)
    sys.exit(f'the images of {sha[:7]} were not built within {TIMEOUT_SECONDS // 60} minutes')


if __name__ == '__main__':
    main()
