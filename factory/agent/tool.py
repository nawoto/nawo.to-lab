"""Trusted, deterministic data boundary for the optional hosted author."""
from __future__ import annotations

import hashlib
import html
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time

OWNER = "nawoto"
PAGE = Path("src/pages/about.astro")
ANCHOR = re.compile(r"(?m)^([ ]*)</article>$")
ALLOWED_LABEL = re.compile(r"[\wぁ-ゖァ-ヺ一-龯ー][\wぁ-ゖァ-ヺ一-龯ー ・！？]{1,13}", re.UNICODE)


def encode(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def output(key: str, value: str) -> None:
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as fp:
        if "\n" in value or "\r" in value:
            raise ValueError("unsafe step output")
        fp.write(f"{key}={value}\n")


def decode(name: str, max_length: int = 8500) -> dict:
    raw = os.environ[name]
    if len(raw) > max_length:
        raise ValueError(f"{name} exceeds the size limit")
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError(f"{name} is not an object")
    return data


def intake() -> None:
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
    issue = event["issue"]
    if (
        event["action"] != "labeled"
        or event["label"]["name"] != "factory-run"
        or event["sender"]["login"] != OWNER
        or issue["user"]["login"] != OWNER
        or issue["state"] != "open"
        or "pull_request" in issue
        or not isinstance(issue["number"], int)
    ):
        raise ValueError("not an authorized lab issue")
    title, body = issue["title"], issue.get("body") or ""
    if not 1 <= len(title) <= 140 or not 1 <= len(body) <= 3000:
        raise ValueError("request is missing or too long")
    request = {"issue": issue["number"], "title": title, "body": body}
    output("request", encode(request))
    output("number", str(issue["number"]))
    output("started", str(int(time.time())))


def validate(phase: str) -> None:
    obj = decode("RESULT")
    fields = {
        "spec": {"eligible", "brief", "criteria"},
        "author": {"label"},
        "repair": {"label"},
        "review": {"approved", "reason"},
    }[phase]
    if set(obj) != fields:
        raise ValueError("unexpected fields")
    if phase == "spec":
        if obj["eligible"] is not True:
            raise ValueError("outside the approved static About-page link scope")
        clean_string(obj["brief"], 900)
        clean_string(obj["criteria"], 1400)
    elif phase in {"author", "repair"}:
        if not isinstance(obj["label"], str) or not ALLOWED_LABEL.fullmatch(obj["label"]):
            raise ValueError("link label not plain allowed text")
    elif phase == "review":
        if type(obj["approved"]) is not bool:
            raise ValueError("review decision must be a boolean")
        clean_string(obj["reason"], 900)
        output("approved", str(obj["approved"]).lower())
    output("data", encode(obj))


def clean_string(value: object, limit: int) -> None:
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise ValueError("missing or oversized text")
    if any(ord(c) < 32 and c not in "\n\t" for c in value):
        raise ValueError("control characters not allowed")


def render() -> None:
    obj = decode("RESULT")
    label = obj["label"]
    if set(obj) != {"label"} or not isinstance(label, str) or not ALLOWED_LABEL.fullmatch(label):
        raise ValueError("invalid author output")
    review = decode("REVIEW")
    if set(review) != {"approved", "reason"} or review["approved"] is not True:
        raise ValueError("missing positive independent review")
    request = decode("REQUEST")
    spec = decode("SPEC")
    if spec.get("eligible") is not True:
        raise ValueError("missing scoped specification")
    raw = PAGE.read_text(encoding="utf-8")
    anchors = list(ANCHOR.finditer(raw))
    if len(anchors) != 1:
        raise ValueError("no unique insertion point")
    anchor = anchors[0]
    article_start = raw.rfind("<article", 0, anchor.start())
    if article_start == -1:
        raise ValueError("no matching article")
    prior_pattern = re.compile(
        r'(?P<before><a class="link" href="(?:/|/nawo\.to-lab/)"'
        r'(?: data-factory-home-link)?>[ ]?)'
        r'(?P<label>[\wぁ-ゖァ-ヺ一-龯ー ・！？]{2,14})(?P<after>[ ]?</a>)'
    )
    prior_links = list(prior_pattern.finditer(raw, article_start, anchor.start()))
    if len(prior_links) > 1:
        raise ValueError("ambiguous existing home link")
    if prior_links:
        prior = prior_links[0]
        if prior["label"].strip() == label:
            raise ValueError("owner is already seeing that link label")
        revised = raw[: prior.start("label")] + html.escape(label) + raw[prior.end("label") :]
    else:
        article = raw[article_start : anchor.start()]
        if "data-factory-home-link" in raw or re.search(r'<a\b[^>]*href="(?:/|/nawo\.to-lab/)"', article):
            raise ValueError("existing link must not be duplicated")
        indent = anchor[1] + "  "
        fragment = (
            f'{indent}<p class="mt-6">\n'
            f'{indent}  <a class="link" href="/nawo.to-lab/" data-factory-home-link>'
            f' {html.escape(label)} </a>\n'
            f"{indent}</p>\n"
        )
        revised = raw[: anchor.start()] + fragment + raw[anchor.start() :]
    dest = Path("factory-author-evidence")
    dest.mkdir(exist_ok=False)
    PAGE.write_text(revised, encoding="utf-8")
    patch = subprocess.check_output(["git", "diff", "--no-ext-diff", "--", str(PAGE)])
    PAGE.write_text(raw, encoding="utf-8")
    if not patch or len(patch) > 3500:
        raise ValueError("empty or oversized change")
    subprocess.run(["git", "apply", "--check", "-"], input=patch, check=True)
    (dest / "proposal.patch").write_bytes(patch)
    evidence = {
        "schema": 1,
        "issue": request["issue"],
        "base_sha": os.environ["GITHUB_SHA"],
        "run_id": os.environ["GITHUB_RUN_ID"],
        "review": review,
        "spec": spec,
        "author": obj,
        "patch_sha256": hashlib.sha256(patch).hexdigest(),
        "repair_attempts": int(os.environ["REPAIR_COUNT"]),
        "authoring_elapsed_seconds": int(time.time()) - int(os.environ["STARTED"]),
        "human_interventions": None,
        "ai_cost_usd": None,
        "release_status": "not_released",
    }
    (dest / "evidence.json").write_text(encode(evidence) + "\n", encoding="utf-8")


if __name__ == "__main__":
    action, *args = sys.argv[1:]
    if action == "intake":
        intake()
    elif action == "validate":
        validate(*args)
    elif action == "render":
        render()
    else:
        raise ValueError("unknown operation")
