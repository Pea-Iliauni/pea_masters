"""Every message the server can show people has its Georgian in pea_masters_frontend/src/lib/i18n/ka-server.ts.
The messages are read from the code: the texts of problem(...), of the helpers that call it, and of ValueError."""

import ast
import json
import re
from pathlib import Path

APP = Path(__file__).parents[2] / "app"
GEORGIAN = Path(__file__).parents[3] / "pea_masters_frontend" / "src" / "lib" / "i18n" / "ka-server.ts"
HELPERS = {"problem", "problem_response", "invalid", "unavailable", "ValueError", "HTTPException"}
# Not shown to people: the server's settings and its own storage
INTERNAL = {"storage key outside storage"}


def texts(node: ast.AST) -> list[str]:
    """The text, with {1}, {2}… where something is filled in"""
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return [node.value]
    if isinstance(node, ast.JoinedStr):
        text, count = "", 0
        for part in node.values:
            if isinstance(part, ast.Constant):
                text += part.value
            else:
                count += 1
                text += f"{{{count}}}"
        return [text]
    if isinstance(node, ast.IfExp):
        return texts(node.body) + texts(node.orelse)
    return []


def messages() -> set[str]:
    found: set[str] = set()
    for file in APP.rglob("*.py"):
        for node in ast.walk(ast.parse(file.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Call) and node.args:
                name = getattr(node.func, "id", getattr(node.func, "attr", ""))
                if name in HELPERS:
                    found.update(texts(node.args[2] if len(node.args) > 2 else node.args[-1]))
            if isinstance(node, ast.Dict):
                for key, value in zip(node.keys, node.values, strict=True):
                    if isinstance(key, ast.Constant) and key.value == "message":
                        found.update(texts(value))
    return found - INTERNAL


def test_every_message_has_its_georgian():
    source = GEORGIAN.read_text(encoding="utf-8").split("const FILLED")[0]
    known = {json.loads(key) for key in re.findall(r'^  ("(?:[^"\\]|\\.)*"):', source, re.M)}
    found = messages()
    assert len(found) > 100  # the reading of the code works
    assert sorted(found - known) == []
