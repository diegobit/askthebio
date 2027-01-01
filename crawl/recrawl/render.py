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
