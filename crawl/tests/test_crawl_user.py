import json
from unittest.mock import AsyncMock, MagicMock, patch
import pytest
from src.crawl import crawl_user
from src.customizations.code_repo import CodeRepoResult
from src.models import Link, UserInput, Text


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

    with open(md_file) as f:
        md_text = f.read()
    assert "# Diego Test" in md_text
    assert "## github" in md_text
    assert "diegobit" in md_text
    assert "knowledge_cutoff_date" in md_text

    with open(root_md_file) as f:
        root_md_text = f.read()
    assert root_md_text == md_text

    mock_browser_cls.assert_called_once()
    _, kwargs = mock_browser_cls.call_args
    assert kwargs["executable_path"] == "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    assert "browser-use-user-data-dir-0" in kwargs["user_data_dir"]
    assert kwargs["profile_directory"] == "Default"
    assert kwargs["headless"] is False


@pytest.mark.anyio
async def test_crawl_user_with_final_result_fallback(tmp_path):
    user = UserInput(
        name="Fallback User",
        texts=[],
        docs=[],
        links=[Link(url="https://github.com/diegobit")],
    )

    fallback_payload = {
        "username": "fallback_dev",
        "company": "Open Source",
        "location": "Remote",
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
    }

    mock_history = MagicMock()
    mock_history.structured_output = None
    mock_history.final_result = MagicMock(return_value=json.dumps(fallback_payload))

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


@pytest.mark.anyio
async def test_crawl_user_appends_texts_to_markdown(tmp_path):
    user = UserInput(
        name="Diego Text Test",
        texts=[
            Text(title="personal", content='{ "name": "Diego Giorgini", "birth": "25/10/1992" }'),
        ],
        docs=[],
        links=[],
    )

    out_dir = str(tmp_path / "out")
    await crawl_user(user, out_path=out_dir, concurrency=1, verbose=False)

    json_file = tmp_path / "out" / "diego-text-test.json"
    md_file = tmp_path / "out" / "diego-text-test.md"
    root_json_file = tmp_path / "out" / "extraction.json"
    root_md_file = tmp_path / "out" / "extraction.md"

    assert json_file.exists()
    assert md_file.exists()
    assert root_json_file.exists()
    assert root_md_file.exists()

    with open(json_file) as f:
        data = json.load(f)
    assert data["personal"] == '{ "name": "Diego Giorgini", "birth": "25/10/1992" }'

    md_content = md_file.read_text()
    assert "# Diego Text Test" in md_content
    assert "## personal" in md_content
    assert '{ "name": "Diego Giorgini", "birth": "25/10/1992" }' in md_content
