from unittest.mock import patch
import pytest
import requests
from browser_use import Tools
from src.crawl import create_browser
from src.customizations import (
    CodeRepo,
    CodeRepoResult,
    GitHub,
    HFResult,
    HuggingFace,
    Linkedin,
    LinkedinPersonalInfo,
    LinkedinResult,
    Website,
    WebsiteResult,
    X,
    XResult,
    to_uithub_url,
)
from src.models import Link


def test_to_uithub_url_shape(monkeypatch):
    monkeypatch.setattr(requests, "get", lambda *args, **kwargs: pytest.fail("network call in to_uithub_url"))
    raw_url = "https://github.com/diegobit/askthebio"
    expected = "https://uithub.com/diegobit/askthebio?accept=text%2Fplain&maxTokens=10000"
    assert to_uithub_url(raw_url) == expected


@pytest.mark.parametrize(
    "customization_cls,url",
    [
        (CodeRepo, "https://gitlab.com/diegobit/repo"),
        (GitHub, "https://github.com/diegobit/askthebio"),
        (HuggingFace, "https://huggingface.co/diegobit"),
        (Linkedin, "https://linkedin.com/in/diegobit"),
        (Website, "https://diegobit.com"),
        (X, "https://x.com/diegobit"),
    ],
)
def test_customization_prompt_includes_link_url(customization_cls, url):
    instance = customization_cls(link=Link(url=url))
    prompt = instance.prompt("Diego Giorgini")
    assert url in prompt


def minimal_fixtures():
    return {
        CodeRepoResult: {
            "username": "",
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
            "profile_summary": "",
        },
        LinkedinResult: {
            "personal_info": {
                "name": "",
                "job_title": "",
                "linkedin_url": "",
                "current_work_position": "",
                "sector": "",
                "user_bio": "",
                "location": "",
                "email": "",
                "phone_number": "",
                "website": "",
                "others": [],
            },
            "experience": [],
            "education": [],
            "certifications": [],
            "skills": [],
            "posts": [],
            "reposts": [],
            "interests": "",
            "profile_summary": "",
        },
        XResult: {
            "name": "",
            "x_handle": "",
            "bio": "",
            "website": "",
            "follower_count": "",
            "following_count": "",
            "posts": [],
            "repost_and_likes_summary": "",
            "profile_summary": "",
        },
        HFResult: {
            "name": "",
            "username": "",
            "url": "",
            "ai_ml_interests": "",
            "recent_activity": [],
            "organizations": [],
            "stats": {
                "followers": 0,
                "following": 0,
                "n_posts": 0,
                "n_articles": 0,
                "n_collections": 0,
                "n_papers": 0,
                "n_models": 0,
                "n_datasets": 0,
            },
            "posts": [],
            "articles": [],
            "collections": [],
            "papers": [],
            "models": [],
            "datasets": [],
            "summary": "",
        },
        WebsiteResult: {
            "root_url": "",
            "root_tag": "personal_website",
            "relevant_contents": [],
            "children": [],
            "overall_summary": "",
        },
    }


@pytest.mark.parametrize(
    "customization_cls",
    [CodeRepo, GitHub, HuggingFace, Linkedin, Website, X],
)
def test_customization_result_class_validates_minimal_fixture(customization_cls):
    model_cls = customization_cls.result_class()
    fixtures = minimal_fixtures()
    data = fixtures[model_cls]
    validated = model_cls.model_validate(data)
    assert validated is not None


@pytest.mark.parametrize(
    "customization_cls",
    [CodeRepo, GitHub, HuggingFace, Linkedin, Website, X],
)
def test_customization_tools_instantiation(customization_cls):
    tools = customization_cls.tools()
    assert isinstance(tools, Tools)


def test_github_custom_tool_registered():
    tools = GitHub.tools()
    assert "get_github_code" in tools.registry.registry.actions


def test_linkedin_prompt_mentions_experience_and_forbids_feed_ads():
    instance = Linkedin(link=Link(url="https://linkedin.com/in/diegobit"))
    prompt = instance.prompt("Diego Giorgini")
    assert "Experience" in prompt
    assert "feed ads" in prompt
    assert "home feed" in prompt


def test_linkedin_optional_contact_fields():
    info = LinkedinPersonalInfo(name="Diego")
    assert info.email is None
    assert info.phone_number is None
    assert info.website is None


def test_x_prompt_typo_fixed():
    instance = X(link=Link(url="https://x.com/diegobit"))
    prompt = instance.prompt("Diego Giorgini")
    assert "from the most recent" not in prompt
    assert "10 most recent updates" in prompt


def test_github_prompt_thin_readme_uithub():
    instance = GitHub(link=Link(url="https://github.com/diegobit"))
    prompt = instance.prompt("Diego Giorgini")
    assert "thin" in prompt
    assert "uithub" in prompt


@pytest.mark.parametrize(
    "customization_cls,url,expected_domains",
    [
        (Linkedin, "https://linkedin.com/in/diegobit", ["*.linkedin.com"]),
        (X, "https://x.com/diegobit", ["*.x.com"]),
        (HuggingFace, "https://huggingface.co/diegobit", ["*.huggingface.co"]),
        (GitHub, "https://github.com/diegobit", ["*.github.com", "*.uithub.com", "*.gitlab.com", "*.bitbucket.com"]),
        (Website, "https://diegobit.com", None),
    ],
)
def test_allowed_domains_reach_browser_constructor(customization_cls, url, expected_domains):
    builder = customization_cls(link=Link(url=url))
    with patch("src.crawl.Browser") as mock_browser_cls:
        create_browser(builder=builder)
        mock_browser_cls.assert_called_once()
        _, kwargs = mock_browser_cls.call_args
        assert kwargs.get("allowed_domains") == expected_domains
