import inspect
from typing import Type

from pydantic import BaseModel, Field
from browser_use import Tools

from .base_customization import BaseCustomization


class HuggingFace(BaseCustomization):
    def __init__(
        self,
        name="huggingface",
        allowed_domains=["*.huggingface.co"],
        max_steps: int = 15,
        *args,
        **kwargs
    ) -> None:
        super().__init__(name=name, allowed_domains=allowed_domains, max_steps=max_steps, *args, **kwargs)

    def prompt(self, fullname: str) -> str:
        additional = ""
        if self.link.description:
            additional = f" {fullname} gave this additional information: {self.link.description}"

        return inspect.cleandoc(f"""
            Get information about {fullname} by crawling his/her huggingface repository. The URL to start is {self.link.url}.{additional}

            Extract overview information:
              - Models: extract the public models created by {fullname} (name, tag, size, updated date, downloads/hearts).
              - If datasets, spaces, papers, or posts are not present or 0 on the profile, record 0/empty and finish. Do not click around looking for them if the count is 0.
              - Complete the task as soon as the available information is gathered.

            Be concise, truthful and factual.
        """)

    @staticmethod
    def tools() -> Tools:
        return Tools()

    @staticmethod
    def result_class() -> Type[BaseModel]:
        return HFResult


# Result classes
class Activity(BaseModel):
    name: str
    date: str
    content_short_summary: str

class Reference(BaseModel):
    name: str
    url: str
    summary: str = Field(description="summary of readme/page content")

class ModelReference(BaseModel):
    name: str
    tag: str
    size: str
    updated_date: str
    downloads: int = 0
    hearts: int = 0
    summary: str = ""

class ProfileStats(BaseModel):
    followers: int = 0
    following: int = 0
    n_posts: int = 0
    n_articles: int = 0
    n_collections: int = 0
    n_papers: int = 0
    n_models: int = 0
    n_datasets: int = 0

class HFResult(BaseModel):
    name: str
    username: str
    url: str
    ai_ml_interests: str = ""
    recent_activity: list[Activity] = []
    organizations: list[str] = []
    stats: ProfileStats
    posts: list[Reference] = []
    articles: list[Reference] = []
    collections: list[Reference] = []
    papers: list[Reference] = []
    models: list[ModelReference] = []
    datasets: list[Reference] = []
    summary: str = ""
    knowledge_cutoff_date: str = ""
