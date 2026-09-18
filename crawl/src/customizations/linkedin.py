import inspect
from typing import Type

from pydantic import BaseModel
from browser_use import Tools

from .base_customization import BaseCustomization


class Linkedin(BaseCustomization):
    def __init__(
        self,
        name="linkedin",
        allowed_domains=["*.linkedin.com"],
        max_steps: int = 20,
        *args,
        **kwargs
    ) -> None:
        super().__init__(name=name, allowed_domains=allowed_domains, max_steps=max_steps, *args, **kwargs)

    def prompt(self, fullname: str) -> str:
        return inspect.cleandoc(f"""
            Get all information about {fullname} from his/her LinkedIn profile. Start from URL {self.link.url}.

            Instructions:
            - Open and explore the profile sections: About, Experience, Education, Certifications, and Activity.
            - Extract all visible job positions, companies, dates, and descriptions in Experience directly from the profile page.
            - Stay on the profile page. Do NOT click external links, follower links, or tabs that navigate away from the profile.
            - Check recent Activity on the profile and copy recent posts written by {fullname}. If you see a repost, make a concise summary.
            - Ignore the logged-in home feed, ads, feed ads, and "jobs you might be interested in". Do not navigate to the home feed.
            - Once personal info, experience, education, skills, and recent posts are gathered, finish immediately.

            Be thorough, truthful and factual.
        """)

    @staticmethod
    def tools() -> Tools:
        return Tools()

    @staticmethod
    def result_class() -> Type[BaseModel]:
        return LinkedinResult


class LinkedinPersonalInfo(BaseModel):
    name: str
    job_title: str = ""
    linkedin_url: str = ""
    current_work_position: str = ""
    sector: str = ""
    user_bio: str = ""
    location: str = ""
    email: str | None = None
    phone_number: str | None = None
    website: str | None = None
    others: list[str] = []


class LinkedinExperience(BaseModel):
    job_title: str
    company: str
    employment_type: str = ""
    duration_or_dates: str = ""
    summary: str = ""


class LinkedinEducation(BaseModel):
    education_title: str
    university_or_school_name: str
    course_name: str = ""
    duration_or_dates: str = ""
    activities_and_associations: str = ""
    description: str = ""


class LinkedinCertification(BaseModel):
    name: str
    emitting_organization: str = ""
    course_name: str = ""
    date_concession: str = ""
    url: str = ""
    description: str = ""


class LinkedinResult(BaseModel):
    personal_info: LinkedinPersonalInfo
    experience: list[LinkedinExperience] = []
    education: list[LinkedinEducation] = []
    certifications: list[LinkedinCertification] = []
    skills: list[str] = []
    posts: list[str] = []
    reposts: list[str] = []
    interests: str = ""
    profile_summary: str = ""
