import pytest
from src.crawl import slugify


def test_slugify_name():
    assert slugify("Diego Giorgini") == "diego-giorgini"


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("Diego   Giorgini", "diego-giorgini"),
        ("Diego - Giorgini!", "diego-giorgini"),
        ("Diego   Giorgini! #1", "diego-giorgini-1"),
        ("hello_world", "hello_world"),
        ("multiple---hyphens", "multiple-hyphens"),
    ],
)
def test_slugify_collapses_punctuation_and_spaces(raw, expected):
    assert slugify(raw) == expected


@pytest.mark.parametrize("empty_val", ["", "   ", "---", " - - ", "!@#$%^&*()"])
def test_slugify_emptyish_does_not_crash(empty_val):
    assert slugify(empty_val) == ""
