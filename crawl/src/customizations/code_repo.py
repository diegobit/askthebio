import inspect
from typing import Type

from pydantic import BaseModel
import requests
from browser_use import Tools, ActionResult

from .base_customization import BaseCustomization


def to_uithub_url(repo_url: str) -> str:
    uithub_url = repo_url.replace("github.com", "uithub.com")
    return f"{uithub_url}?accept=text%2Fplain&maxTokens=10000"


class CodeRepo(BaseCustomization):
    def __init__(
        self,
        name: str = "code_repo",
        allowed_domains: list[str]|None = ["*.github.com", "*.uithub.com", "*.gitlab.com", "*.bitbucket.com"],
        max_steps: int = 20,
        *args,
        **kwargs
    ) -> None:
        super().__init__(name=name, allowed_domains=allowed_domains, max_steps=max_steps, *args, **kwargs)

    def prompt(self, fullname: str) -> str:
        return inspect.cleandoc(f"""
            Get information about what and how the code of {fullname} by crawling his/her repositories. The URL to start is {self.link.url}.

            About repos:
            - On the profile and repositories page, extract the list of repositories into repositories_basic.
            - Choose 3 to 5 of the main or pinned repositories (e.g. askthebio, kitty-icon, url2llm, aranet4-mcp-server) and gather detailed information into repositories_detailed. Get the overview from the README.md; if README is thin, call the uithub tool (`get_github_code`) to get the code overview and file structure.
            - Do not sort or change filter options on the repositories tab.
            - Do not create or edit local files (such as todo.md). Do not use file tools. Keep all progress and planning in memory.
            - Complete the task as soon as the detailed repos and basic list are gathered.

            Be thorough, truthful and factual.
        """)

    @staticmethod
    def tools() -> Tools:
        return Tools()

    @staticmethod
    def result_class() -> Type[BaseModel]:
        return CodeRepoResult


class GitHub(CodeRepo):
    @staticmethod
    def tools() -> Tools:
        tools = CodeRepo.tools()

        @tools.action(description='Get GitHub code summary')
        def get_github_code(repo_url: str) -> ActionResult:
            uithub_url = to_uithub_url(repo_url)
            response = requests.get(uithub_url)
            return ActionResult(extracted_content=response.text, include_in_memory=False)

        return tools


# Result classes
class Repo(BaseModel):
    name: str
    description: str
    stars: int
    languages: list[str]
    readme_summary: str
    code_overview: str
    last_update: str
    license: str
    last_commit: str
    other: str

class RepoRef(BaseModel):
    name: str
    author: str
    short_summary: str

class SponsorRef(BaseModel):
    name: str
    id: str
    currently_active_sponsorship: bool
    sponsorship_amount: int

class CodeRepoResult(BaseModel):
    username: str
    company: str
    location: str
    personal_bio: str
    email: str
    socials: str
    achievements: str
    contributions_last_year: int
    repositories_detailed: list[Repo]
    repositories_basic: list[RepoRef]
    other_people_starred_repos: list[RepoRef]
    sponsoring_projects_or_users: list[SponsorRef]
    profile_summary: str
