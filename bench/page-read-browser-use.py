"""browser-use's own page read, bu.state(), timed as shipped. Reads one JSON job from argv, prints one JSON row per page.

state() first waits until the page has been quiet for 80 ms. That wait is timed on its own by wrapping settle(), which still
runs unchanged, so a row has the whole call and the call without its wait.
"""

import json
import statistics
import sys
import time
from importlib.metadata import version

from browser_harness import helpers
from browser_harness.admin import ensure_daemon
from browser_use.ax import AxHelpers

job = json.loads(sys.argv[1])
ensure_daemon()
helpers.new_tab()
helpers.cdp('Emulation.setDeviceMetricsOverride', width=1280, height=720, deviceScaleFactor=1, mobile=False)
bu = AxHelpers(helpers.cdp, log=lambda _: None)
waited = 0.0
settle = bu.settle


def timed_settle(*args, **kwargs):
    global waited
    start = time.perf_counter()
    result = settle(*args, **kwargs)
    waited = (time.perf_counter() - start) * 1000
    return result


bu.settle = timed_settle
for url in job['urls']:
    helpers.goto_url(url)
    helpers.wait_for_load()
    time.sleep(1.5)
    whole, read, text = [], [], ''
    for _ in range(job['repeats']):
        start = time.perf_counter()
        text = str(bu.state())
        ms = (time.perf_counter() - start) * 1000
        whole.append(ms)
        read.append(ms - waited)
    print(
        json.dumps(
            {
                'version': version('browser-use'),
                'url': url,
                'width': helpers.js('innerWidth'),
                'wholeMs': whole,
                'readMs': read,
                'chars': len(text),
                'refs': sum(line.startswith(('[', '*[')) for line in text.splitlines()),
                'sample': text[:600],
            }
        ),
        flush=True,
    )

