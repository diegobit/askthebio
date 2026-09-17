import json
from unittest.mock import AsyncMock, MagicMock, patch
import pytest
from src.crawl import crawl_user
from src.customizations.code_repo import CodeRepoResult
from src.models import Link, UserInput


@pytest.mark.anyio
async def test_crawl_user_with_mocked_agent_structured_output(tmp_path):
    user = UserInput(
        name="Diego Test",
        texts=[],
        docs=[],
        links=[Link(url="https://github.com/diegobit")],
    )

    mock_history = MagicMock()
    mock_history.structured_output = CodeRepoResult(
        username="diegobit",
        company="Google",
        location="Zurich",
        personal_bio="Engineer",
        email="test@example.com",
        socials="",
        achievements="",
        contributions_last_year=10,
        repositories_detailed=[],
        repositories_basic=[],
        other_people_starred_repos=[],
        sponsoring_projects_or_users=[],
        profile_summary="Summary",
    )
    mock_history.save_to_file = MagicMock()

    mock_agent_instance = MagicMock()
    mock_agent_instance.run = AsyncMock(return_value=mock_history)

    mock_browser = AsyncMock()
    mock_browser.start = AsyncMock()
    mock_browser.kill = AsyncMock()

    out_dir = str(tmp_path / "out")
    with patch("src.crawl.shutil.copytree"), \
         patch("src.crawl.os.path.exists", return_value=True), \
         patch("src.crawl.Browser", return_value=mock_browser) as mock_browser_cls, \
         patch("src.crawl.Agent", return_value=mock_agent_instance), \
         patch.dict("os.environ", {"MODEL": "test-model"}):
        await crawl_user(user, out_path=out_dir, concurrency=1, verbose=True)

    json_file = tmp_path / "out" / "diego-test.json"
    md_file = tmp_path / "out" / "diego-test.md"
    root_json_file = tmp_path / "out" / "extraction.json"
    root_md_file = tmp_path / "out" / "extraction.md"

    assert json_file.exists()
    assert md_file.exists()
    assert root_json_file.exists()
    assert root_md_file.exists()

    with open(json_file) as f:
        data = json.load(f)
    assert "github" in data
    assert data["github"]["username"] == "diegobit"
    assert "knowledge_cutoff_date" in data["github"]
    assert isinstance(data["github"]["knowledge_cutoff_date"], str)

    with open(root_json_file) as f:
        root_data = json.load(f)
    assert root_data == data

    md_content = md_file.read_text()
    assert "# Diego Test" in md_content
    assert "## github" in md_content
    assert "```json" not in md_content
    assert root_md_file.read_text() == md_content

    mock_browser.start.assert_awaited_once()
    mock_browser.kill.assert_awaited_once()
    mock_history.save_to_file.assert_called_once()
    assert mock_browser_cls.call_args.kwargs.get("allowed_domains") == [
        "*.github.com",
        "*.uithub.com",
        "*.gitlab.com",
        "*.bitbucket.com",
    ]


@pytest.mark.anyio
async def test_crawl_user_fallback_final_result_json(tmp_path):
    user = UserInput(
        name="Fallback User",
        texts=[],
        docs=[],
        links=[Link(url="https://github.com/diegobit")],
    )

    mock_history = MagicMock()
    mock_history.structured_output = None
    mock_history.final_result = MagicMock(return_value=json.dumps({
        "username": "fallback_dev",
        "company": "",
        "location": "",
        "personal_bio": "",
        "email": "",
        "socials": "",
        "achievements": "",
        "contributions_last_year": 0,
        "repositories_detailed": [],
        "repositories_basic": [],
        "other_people_starred_repos": [],
        "sponsoring_projects_or_users": [],
        "profile_summary": "Fallback summary",
    }))
    mock_history.save_to_file = MagicMock()

    mock_agent_instance = MagicMock()
    mock_agent_instance.run = AsyncMock(return_value=mock_history)

    mock_browser = AsyncMock()
    mock_browser.start = AsyncMock()
    mock_browser.kill = AsyncMock()

    out_dir = str(tmp_path / "out")
    with patch("src.crawl.shutil.copytree"), \
         patch("src.crawl.os.path.exists", return_value=True), \
         patch("src.crawl.Browser", return_value=mock_browser), \
         patch("src.crawl.Agent", return_value=mock_agent_instance), \
         patch.dict("os.environ", {"MODEL": "test-model"}):
        await crawl_user(user, out_path=out_dir, concurrency=1, verbose=False)

    json_file = tmp_path / "out" / "fallback-user.json"
    root_json_file = tmp_path / "out" / "extraction.json"
    assert json_file.exists()
    assert root_json_file.exists()
    with open(json_file) as f:
        data = json.load(f)
    assert data["github"]["username"] == "fallback_dev"


@pytest.mark.anyio
async def test_crawl_user_no_result_writes_error(tmp_path):
    user = UserInput(
        name="Failed User",
        texts=[],
        docs=[],
        links=[Link(url="https://github.com/diegobit")],
    )

    mock_history = MagicMock()
    mock_history.structured_output = None
    mock_history.final_result = MagicMock(return_value="")

    mock_agent_instance = MagicMock()
    mock_agent_instance.run = AsyncMock(return_value=mock_history)

    mock_browser = AsyncMock()
    mock_browser.start = AsyncMock()
    mock_browser.kill = AsyncMock()

    out_dir = str(tmp_path / "out")
    with patch("src.crawl.shutil.copytree"), \
         patch("src.crawl.os.path.exists", return_value=True), \
         patch("src.crawl.Browser", return_value=mock_browser), \
         patch("src.crawl.Agent", return_value=mock_agent_instance), \
         patch.dict("os.environ", {"MODEL": "test-model"}):
        await crawl_user(user, out_path=out_dir, concurrency=1, verbose=False)

    json_file = tmp_path / "out" / "failed-user.json"
    root_json_file = tmp_path / "out" / "extraction.json"
    md_file = tmp_path / "out" / "failed-user.md"
    root_md_file = tmp_path / "out" / "extraction.md"

    assert json_file.exists()
    assert root_json_file.exists()
    assert md_file.exists()
    assert root_md_file.exists()

    with open(json_file) as f:
        data = json.load(f)
    assert "github" in data
    assert data["github"] == {
        "error": "no_result",
        "url": "https://github.com/diegobit",
    }

    md_content = md_file.read_text()
    assert "# Failed User" in md_content
    assert "## github" in md_content
    assert "- **error**: no_result" in md_content
    assert "- **url**: https://github.com/diegobit" in md_content
    assert "```json" not in md_content
