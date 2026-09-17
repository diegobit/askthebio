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


def append_site_markdown(md: str, name: str, payload: dict) -> str:
    md += f"## {name}\n"
    md += "```json\n"
    md += f"{json.dumps(payload, indent=2)}\n"
    md += "```\n\n"
    return md


def merge_site_result(results: dict, name: str, payload: dict) -> dict:
    results[name] = payload
    return results


async def crawl_user(
    user: UserInput,
    out_path: str,
    concurrency: int = 5,
    verbose: bool = False
):
    final_result = {}
    final_md = f"# {user.name}\n\n"

    # ---------------------------------
    # TEXTS
    # ---------------------------------
    for text in user.texts:
        final_result[text.title] = text.content

    # ---------------------------------
    # DOCS
    # ---------------------------------
    # TODO: implement
    # for doc in user.docs:
    #     ...

    # ---------------------------------
    # START BROWSERS
    # ---------------------------------
    chrome_exec_path = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    chrome_user_dir = os.path.expanduser("~/Library/Application Support/Google/Chrome/")
    profile_name = detect_profile_name(chrome_user_dir)
    browsers: list[Browser] = []
    chrome_tmp_dirs = []

    for i in range(concurrency):
        logger.info(f"Starting browser {i+1}/{concurrency}.")
        chrome_tmp_dir = f"/tmp/askthebio-profiles/browser-use-user-data-dir-{i}"
        chrome_tmp_dirs.append(chrome_tmp_dir)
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

        br = Browser(
            executable_path=chrome_exec_path,
            user_data_dir=chrome_tmp_dir,
            profile_directory=profile_name,
            headless=False,
        )
        await br.start()
        browsers.append(br)

    browser_pool: asyncio.Queue[Browser] = asyncio.Queue()
    for br in browsers:
        await browser_pool.put(br)

    running_agents = []

    # ---------------------------------
    # Run an agent for each url
    # ---------------------------------
    logger.info("Start crawling.")

    async def run_agent_w_builder(builder: BaseCustomization, pool: asyncio.Queue[Browser]):
        window = await pool.get()
        try:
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
                browser=window,
                save_conversation_path=logs_path,
            )
            history = await agent.run(max_steps=builder.max_steps)
            return history, builder
        finally:
            await pool.put(window)

    for link in user.links:
        agent_builder = customization_for_link(link)
        running_agents.append(run_agent_w_builder(agent_builder, browser_pool))

    # Wait for agents to finish and save results to file
    for coro_agent in asyncio.as_completed(running_agents):
        history, agent_builder = await coro_agent

        if verbose:
            history.save_to_file(os.path.join(agent_builder.out_path, "history.json"))

        parsed = None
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
            logger.info(f"No result from {agent_builder.link.url}")
            merge_site_result(final_result, agent_builder.name, {})

    # Save to file
    slug_name = slugify(user.name)
    os.makedirs(out_path, exist_ok=True)
    with open(os.path.join(out_path, f"{slug_name}.json"), "w") as f:
        json.dump(final_result, f, indent=2)
    with open(os.path.join(out_path, f"{slug_name}.md"), "w") as f:
        f.write(final_md)

    # Close all the browsers
    for br in browsers:
        with contextlib.suppress(Exception):
            await br.kill()

    # Clean tmp dirs
    for tmp in chrome_tmp_dirs:
        shutil.rmtree(tmp, ignore_errors=True)
