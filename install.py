"""Install the native mod and add its sidebar to a personal Herdr layout."""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess

SOURCE = Path(__file__).resolve().parent / "mods" / "f1"
HOME = Path(os.environ.get("HERDR_APP_HOME") or Path.home() / ".config/herdr-app")
LAYOUT = "main-f1"


def herdr(*args):
    subprocess.run(["herdr-app", *args], check=True)


def nodes(node):
    yield node
    for child in node.get("children", []):
        yield from nodes(child)


def add_sidebar(path):
    layout = json.loads(path.read_text(encoding="utf-8"))
    sidebar = next((n for n in nodes(layout) if n.get("id") == "sidebar-lists"), {})
    children = sidebar.get("children", [])
    for node in nodes(layout):
        if node.get("content", {}).get("mod") == "f1":
            if (
                node in children
                and node.get("id") == "f1-race"
                and node.get("min") == 65
            ):
                node["min"] = 36
                break
            return
        if node.get("id") == "f1-race":
            raise SystemExit(f"Sidebar ID f1-race is already in use in {path}")
    else:
        for i, node in enumerate(children):
            if node.get("id") == "agents":
                children.insert(
                    i + 1,
                    {
                        "id": "f1-race",
                        "type": "block",
                        "size": {"px": 192},
                        "min": 36,
                        "content": {"mod": "f1"},
                    },
                )
                break
        else:
            raise SystemExit(
                f"Cannot find sidebar-lists/agents in {path}. See README.md."
            )
    sidebar.setdefault("divider", {"width": 1, "color": "border", "hover": "accent"})
    temp = path.with_suffix(".json.tmp")
    temp.write_text(
        json.dumps(layout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    temp.replace(path)


def install_mod(dest):
    dest.mkdir(parents=True, exist_ok=True)
    for folder in ("maps", "fonts"):
        shutil.copytree(SOURCE / folder, dest / folder, dirs_exist_ok=True)
    for pattern in ("*-LICENSE.md", "pit-lanes.json", "*.js", "mod.json"):
        for src in SOURCE.glob(pattern):
            shutil.copy2(src, dest / src.name)


def check_names(dest, path, update):
    if not update:
        for target in (dest, path):
            if target.exists() or target.is_symlink():
                raise SystemExit(
                    f"{target} already exists. See README.md for updates or manual setup."
                )
        return
    manifest = dest / "mod.json"
    if dest.is_symlink() or not manifest.is_file():
        raise SystemExit(f"Expected an existing F1 installation at {dest}")
    mod = json.loads(manifest.read_text(encoding="utf-8"))
    if mod.get("title") != "F1 Race" or not any(
        command.get("command") == "f1.show" for command in mod.get("palette", [])
    ):
        raise SystemExit(f"Unrecognized mod at {dest}")
    if path.exists() and not any(
        n.get("content", {}).get("mod") == "f1"
        for n in nodes(json.loads(path.read_text(encoding="utf-8")))
    ):
        raise SystemExit(f"Unrelated layout at {path}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--update",
        action="store_true",
        help="Replace an existing Herdr F1 installation",
    )
    args = parser.parse_args()
    dest = HOME / "mods/f1"
    path = HOME / "layouts" / (LAYOUT + ".json")
    check_names(dest, path, args.update)
    herdr("check", str(SOURCE))
    install_mod(dest)
    herdr("check", str(dest))
    if not path.exists():
        herdr("do", "layout.clone", "--name", "main", "--as", LAYOUT)
    add_sidebar(path)
    herdr("do", "layout.switch", "--name", LAYOUT)
    herdr("status")


if __name__ == "__main__":
    main()
