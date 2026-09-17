from datetime import datetime
from src.crawl import append_site_markdown, cutoff_now, format_markdown_facts, merge_site_result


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
    assert result_md.startswith("# Diego Giorgini\n\n## github\n")
    assert "## github" in result_md
    assert "- **status**: ok" in result_md
    assert "- **count**: 42" in result_md
    assert "```json" not in result_md
    assert "```" not in result_md


def test_format_markdown_facts_nested():
    data = {
        "user": "diegobit",
        "skills": ["python", "ts"],
        "experience": [
            {"company": "Google", "role": "Engineer"},
        ],
    }
    lines = format_markdown_facts(data)
    rendered = "\n".join(lines)
    assert "- **user**: diegobit" in rendered
    assert "- **skills**:" in rendered
    assert "- python" in rendered
    assert "- **experience**:" in rendered
    assert "- **company**: Google" in rendered
    assert "- **role**: Engineer" in rendered


def test_merge_site_result():
    results = {}
    payload = {"repositories_basic": []}
    merge_site_result(results, "github", payload)
    assert "github" in results
    assert results["github"] == payload
