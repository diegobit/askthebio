from datetime import datetime
from src.crawl import append_site_markdown, cutoff_now, merge_site_result


def test_cutoff_now_returns_iso_string():
    cutoff = cutoff_now()
    assert isinstance(cutoff, str)
    assert not isinstance(cutoff, tuple)
    parsed = datetime.fromisoformat(cutoff)
    assert isinstance(parsed, datetime)


def test_append_site_markdown():
    initial_md = "# Diego Giorgini\n\n"
    payload = {"status": "ok", "count": 42}
    result_md = append_site_markdown(initial_md, "github", payload)
    assert "## github" in result_md
    assert '"status": "ok"' in result_md
    assert '"count": 42' in result_md
    assert result_md.startswith("# Diego Giorgini\n\n## github\n```json\n")


def test_merge_site_result():
    results = {}
    payload = {"repositories_basic": []}
    merge_site_result(results, "github", payload)
    assert "github" in results
    assert results["github"] == payload
