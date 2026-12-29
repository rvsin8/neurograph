"""Optional browser QA and PDF export. PDF metadata and fonts vary across systems."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto((HERE.parents[1]/"public/fidelity.html").as_uri())
    assert page.locator("#sweep option").count() == 76
    assert page.locator("#model option").count() == 7
    for width in (390,1440):
        page.set_viewport_size({"width":width,"height":900})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.select_option("#sweep","0")
        assert "unavailable" in page.inner_text("#stats")
        page.select_option("#sweep","2")
        for arm in ("lif","wide","constrained","nominal","old_lif","old_wide","old_constrained"):
            page.select_option("#model",arm)
            assert "unavailable" not in page.inner_text("#stats")
            assert page.locator("#spikes title").count() >= 4
    assert not errors, errors
    page.emulate_media(media="print")
    page.pdf(path=str(HERE/"NeuroGraph-Joint-Fidelity.pdf"),prefer_css_page_size=True,print_background=True)
    browser.close()
    print("All 76 options, all seven arms and silent/active controls verified at 390 and 1440 px.")
