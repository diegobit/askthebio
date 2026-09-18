import os
import shutil
import contextlib
import asyncio
import json
from urllib.parse import urlparse
from datetime import datetime
import unicodedata
import re

from browser_use import Agent, Browser, ChatGoogle
from loguru import logger

from src.models import Link, UserInput, Text, Doc
from src.customizations import BaseCustomization, CodeRepo, GitHub, Linkedin, Website, X, HuggingFace


def slugify(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)
    text = text.lower()
    text = re.sub(r"[^\w]+", "-", text, flags=re.UNICODE)
    text = text.strip("-")
    text = re.sub(r"-{2,}", "-", text)
    return text


def detect_profile_name(chrome_user_dir: str) -> str:
    ls_path = os.path.join(chrome_user_dir, "Local State")
    try:
        with open(ls_path, "r", encoding="utf-8") as f:
            ls = json.load(f)
        return ls.get("profile", {}).get("last_used", "Default")
    except Exception:
        return "Default"


def customization_for_link(link: Link) -> BaseCustomization:
    netloc = urlparse(link.url).netloc.replace("www.", "")
    if netloc == "github.com":
        logger.info(f"Processing {link.url} as GitHub")
        return GitHub(link=link, name="github")
    elif "gitlab" in netloc or "bitbucket" in netloc:
        logger.info(f"Processing {link.url} as Other code repo")
        return CodeRepo(link=link)
    elif netloc == "huggingface.co":
        logger.info(f"Processing {link.url} as Huggingface")
        return HuggingFace(link=link)
    elif netloc == "linkedin.com":
        logger.info(f"Processing {link.url} as Linkedin")
        return Linkedin(link=link)
    elif netloc == "x.com":
        logger.info(f"Processing {link.url} as X")
        return X(link=link)
    else:
        logger.info(f"Processing {link.url} as Website")
        return Website(link=link)


def cutoff_now() -> str:
    return datetime.isoformat(datetime.now())


def format_markdown_facts(data, indent: int = 0) -> list[str]:
    lines = []
    sp = "  " * indent
    if isinstance(data, dict):
        for k, v in data.items():
            if v is None or v == "" or v == [] or v == {}:
                continue
            if isinstance(v, (dict, list)):
                lines.append(f"{sp}- **{k}**:")
                lines.extend(format_markdown_facts(v, indent + 1))
            else:
                lines.append(f"{sp}- **{k}**: {v}")
    elif isinstance(data, list):
        for item in data:
            if item is None or item == "" or item == [] or item == {}:
                continue
            if isinstance(item, dict):
                first = True
                for ik, iv in item.items():
                    if iv is None or iv == "" or iv == [] or iv == {}:
                        continue
                    if first:
                        lines.append(f"{sp}- **{ik}**: {iv}")
                        first = False
                    else:
                        if isinstance(iv, (dict, list)):
                            lines.append(f"{sp}  - **{ik}**:")
                            lines.extend(format_markdown_facts(iv, indent + 2))
                        else:
                            lines.append(f"{sp}  - **{ik}**: {iv}")
            elif isinstance(item, list):
                lines.extend(format_markdown_facts(item, indent + 1))
            else:
                lines.append(f"{sp}- {item}")
    return lines


def append_site_markdown(md: str, name: str, payload: dict) -> str:
    md += f"## {name}\n"
    lines = format_markdown_facts(payload)
    if lines:
        md += "\n".join(lines) + "\n\n"
    else:
        md += "\n"
    return md


def merge_site_result(results: dict, name: str, payload: dict) -> dict:
    results[name] = payload
    return results


def create_browser(
    builder: BaseCustomization | None = None,
    executable_path: str = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    user_data_dir: str | None = None,
    profile_directory: str = "Default",
    headless: bool = False,
) -> Browser:
    allowed_domains = builder.allowed_domains if builder else None
    return Browser(
        executable_path=executable_path,
        user_data_dir=user_data_dir,
        profile_directory=profile_directory,
        headless=headless,
        allowed_domains=allowed_domains,
    )


async def crawl_user(
    user: UserInput,
    out_path: str,
    concurrency: int = 2,
    verbose: bool = False
):
    final_result = {}
    final_md = f"# {user.name}\n\n"

    for text in user.texts:
        final_result[text.title] = text.content
        final_md += f"## {text.title}\n{text.content}\n\n"

    chrome_exec_path = os.getenv("CHROME_PATH", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    chrome_user_dir = os.getenv("CHROME_USER_DATA_DIR", os.path.expanduser("~/Library/Application Support/Google/Chrome/"))
    profile_name = os.getenv("CHROME_PROFILE") or detect_profile_name(chrome_user_dir)

    available_slots: asyncio.Queue[int] = asyncio.Queue()
    for i in range(concurrency):
        available_slots.put_nowait(i)

    chrome_tmp_dirs: list[str] = []
    active_browsers: list[Browser] = []

    logger.info("Start crawling.")

    async def run_agent_w_builder(builder: BaseCustomization):
        slot = await available_slots.get()
        chrome_tmp_dir = f"/tmp/askthebio-profiles/browser-use-user-data-dir-{slot}"
        chrome_tmp_dirs.append(chrome_tmp_dir)
        br = None
        try:
            shutil.copytree(
                src=os.path.join(chrome_user_dir, profile_name),
                dst=os.path.join(chrome_tmp_dir, profile_name),
                symlinks=True,
                copy_function=shutil.copy2,
                dirs_exist_ok=True
            )
            assert os.path.exists(os.path.join(chrome_tmp_dir, profile_name, "Bookmarks")), "Profile copy failed"

            local_state_src = os.path.join(chrome_user_dir, "Local State")
            if os.path.exists(local_state_src):
                with contextlib.suppress(Exception):
                    shutil.copy2(local_state_src, os.path.join(chrome_tmp_dir, "Local State"))

            br = create_browser(
                builder=builder,
                executable_path=chrome_exec_path,
                user_data_dir=chrome_tmp_dir,
                profile_directory=profile_name,
                headless=False,
            )
            active_browsers.append(br)
            await br.start()

            logs_path = None
            if verbose:
                logs_path = os.path.join(builder.out_path, "logs/conversation")
                os.makedirs(logs_path, exist_ok=True)

            agent = Agent(
                task=builder.prompt(user.name),
                llm=ChatGoogle(
                    model=os.environ['MODEL'],
                    temperature=0.3,
                    thinking_budget=0,
                ),
                tools=builder.tools(),
                output_model_schema=builder.result_class(),
                browser=br,
                save_conversation_path=logs_path,
            )
            history = await agent.run(max_steps=builder.max_steps)
            return history, builder
        except Exception as exc:
            logger.error(f"Agent failed for {builder.link.url}: {exc}")
            return None, builder
        finally:
            if br is not None:
                with contextlib.suppress(Exception):
                    await br.kill()
                with contextlib.suppress(Exception):
                    active_browsers.remove(br)
            available_slots.put_nowait(slot)

    running_agents = [
        run_agent_w_builder(customization_for_link(link))
        for link in user.links
    ]

    try:
        for coro_agent in asyncio.as_completed(running_agents):
            history, agent_builder = await coro_agent

            if verbose and history is not None:
                history.save_to_file(os.path.join(agent_builder.out_path, "history.json"))

            parsed = None
            if history is not None:
                if hasattr(history, "structured_output") and history.structured_output is not None:
                    parsed = history.structured_output
                elif hasattr(history, "final_result") and history.final_result():
                    try:
                        parsed = agent_builder.result_class().model_validate_json(history.final_result())
                    except Exception:
                        parsed = None

            if parsed is not None:
                parsed_j = parsed.model_dump()
                parsed_j["knowledge_cutoff_date"] = cutoff_now()
                merge_site_result(final_result, agent_builder.name, parsed_j)
                final_md = append_site_markdown(final_md, agent_builder.name, parsed_j)
                if verbose:
                    logger.info(parsed_j)
                os.makedirs(agent_builder.out_path, exist_ok=True)
                with open(os.path.join(agent_builder.out_path, "extraction.json"), "w") as f:
                    json.dump(parsed_j, f, indent=2)
            else:
                logger.warning(f"No result from {agent_builder.link.url}")
                error_payload = {"error": "no_result", "url": agent_builder.link.url}
                merge_site_result(final_result, agent_builder.name, error_payload)
                final_md = append_site_markdown(final_md, agent_builder.name, error_payload)
                os.makedirs(agent_builder.out_path, exist_ok=True)
                with open(os.path.join(agent_builder.out_path, "extraction.json"), "w") as f:
                    json.dump(error_payload, f, indent=2)

        slug_name = slugify(user.name)
        os.makedirs(out_path, exist_ok=True)
        with open(os.path.join(out_path, f"{slug_name}.json"), "w") as f:
            json.dump(final_result, f, indent=2)
        with open(os.path.join(out_path, f"{slug_name}.md"), "w") as f:
            f.write(final_md)
        with open(os.path.join(out_path, "extraction.json"), "w") as f:
            json.dump(final_result, f, indent=2)
        with open(os.path.join(out_path, "extraction.md"), "w") as f:
            f.write(final_md)
    finally:
        for br in list(active_browsers):
            with contextlib.suppress(Exception):
                await br.kill()
        for tmp in chrome_tmp_dirs:
            shutil.rmtree(tmp, ignore_errors=True)
