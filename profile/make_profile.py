#!/usr/bin/env python3
"""Builds t3-agent-deck.streamDeckProfile, the pre-filled pages for a 15-key Stream Deck MK.2."""
import json
import pathlib
import uuid
import zipfile

HERE = pathlib.Path(__file__).parent
PLUGIN = "com.bremade.t3agentdeck"
MODEL = "20GBA9901"  # MK.2, 5 columns x 3 rows


def uid(name):
    # stable ids, so rebuilding gives the same file
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"{PLUGIN}/{name}"))


def key(slot, action, name, settings):
    version = json.loads((HERE.parent / f"{PLUGIN}.sdPlugin/manifest.json").read_text())["Version"]
    return {
        "ActionID": uid(slot),
        "LinkedTitle": True,
        "Name": name,
        "Plugin": {"Name": "T3 Agent Deck", "UUID": PLUGIN, "Version": version},
        "Resources": None,
        "Settings": settings,
        "State": 0,
        "States": [{"FontFamily": "", "FontSize": 12, "FontStyle": "", "FontUnderline": False,
                    "OutlineThickness": 2, "ShowTitle": False, "TitleAlignment": "bottom", "TitleColor": "#ffffff"}],
        "UUID": f"{PLUGIN}.{action}",
    }


def page_key(slot, direction):
    """Stream Deck's own page switcher; direction is "previous" or "next"."""
    return {
        "ActionID": uid(f"{direction}/{slot}"),
        "LinkedTitle": True,
        "Name": f"{direction.title()} Page",
        "Plugin": {"Name": "Pages", "UUID": "com.elgato.streamdeck.page", "Version": "1.0"},
        "Resources": None,
        "Settings": {},
        "State": 0,
        "States": [{}],
        "UUID": f"com.elgato.streamdeck.page.{direction}",
    }


def layout():
    """Main page by "column,row": 9 session slots and new thread, then the switcher around overview and gauges."""
    cells = [f"{column},{row}" for row in range(2) for column in range(5)]
    keys = {slot: key(slot, "status", "T3 Agent", {}) for slot in cells[:9]}
    keys["4,1"] = key("4,1", "new", "New Thread", {})
    keys["0,2"] = page_key("0,2", "previous")
    keys["1,2"] = key("1,2", "overview", "Agent Overview", {})
    for slot, window in (("2,2", "five_hour"), ("3,2", "seven_day")):
        keys[slot] = key(slot, "usage", "AI Usage", {"provider": "claudeAgent", "window": window})
    keys["4,2"] = page_key("4,2", "next")
    return keys


def main():
    profile, page, blank = uid("profile"), uid("page"), uid("default-page")
    # empty pages on both sides, free for your own keys; each only leads back
    pages = {
        uid("page-before"): {"4,2": page_key("4,2", "next")},
        page: layout(),
        uid("page-after"): {"0,2": page_key("0,2", "previous")},
    }
    root = f"Profiles/{profile.upper()}.sdProfile"
    files = {
        "package.json": {"AppVersion": "7.6.1.23033", "DeviceModel": MODEL, "DeviceSettings": None, "FormatVersion": 1,
                         "OSType": "Windows", "OSVersion": "10.0.26200", "RequiredPlugins": [PLUGIN]},
        f"{root}/manifest.json": {"Device": {"Model": MODEL, "UUID": ""}, "Name": "T3 Agent Deck",
                                  "Pages": {"Current": page, "Default": blank, "Pages": list(pages)},
                                  "Version": "3.0"},
        **{f"{root}/Profiles/{p.upper()}/manifest.json": {
            "Controllers": [{"Actions": keys, "Type": "Keypad"}], "Icon": "", "Name": ""} for p, keys in pages.items()},
        f"{root}/Profiles/{blank.upper()}/manifest.json": {
            "Controllers": [{"Actions": None, "Type": "Keypad"}], "Icon": "", "Name": ""},
    }
    folders = ["Profiles/", f"{root}/", f"{root}/Images/", f"{root}/Profiles/"]
    for p in (*pages, blank):
        folders += [f"{root}/Profiles/{p.upper()}/", f"{root}/Profiles/{p.upper()}/Images/"]
    with zipfile.ZipFile(HERE / "t3-agent-deck.streamDeckProfile", "w") as z:
        for name in folders:
            z.writestr(zipfile.ZipInfo(name), "")
        for name, body in files.items():
            z.writestr(zipfile.ZipInfo(name), json.dumps(body, separators=(",", ":")), zipfile.ZIP_DEFLATED)


if __name__ == "__main__":
    main()
