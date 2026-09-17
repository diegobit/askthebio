import pytest
from src.crawl import customization_for_link
from src.customizations import CodeRepo, GitHub, HuggingFace, Linkedin, Website, X
from src.models import Link


@pytest.mark.parametrize(
    "url,expected_cls,expected_name",
    [
        ("https://github.com/diegobit", GitHub, "github"),
        ("https://www.github.com/diegobit", GitHub, "github"),
        ("https://gitlab.com/diegobit", CodeRepo, "code_repo"),
        ("https://sub.gitlab.org/diegobit", CodeRepo, "code_repo"),
        ("https://bitbucket.org/diegobit", CodeRepo, "code_repo"),
        ("https://huggingface.co/diegobit", HuggingFace, "huggingface"),
        ("https://linkedin.com/in/diegobit", Linkedin, "linkedin"),
        ("https://x.com/diegobit", X, "x"),
        ("https://diegobit.com", Website, "website"),
        ("https://www.diegobit.com", Website, "website"),
    ],
)
def test_routing_table(url, expected_cls, expected_name):
    link = Link(url=url)
    customization = customization_for_link(link)
    assert isinstance(customization, expected_cls)
    assert customization.name == expected_name
