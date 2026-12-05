#!/usr/bin/env python3
"""Builds agent-deck.streamDeckProfile, the pre-filled page for a 15-key Stream Deck MK.2."""
import json
import pathlib
import uuid
import zipfile

HERE = pathlib.Path(__file__).parent
PLUGIN = "com.bremade.agentdeck"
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
        "Plugin": {"Name": "Agent Deck", "UUID": PLUGIN, "Version": version},
        "Resources": None,
        "Settings": settings,
        "State": 0,
        "States": [{"FontFamily": "", "FontSize": 12, "FontStyle": "", "FontUnderline": False,
                    "OutlineThickness": 2, "ShowTitle": False, "TitleAlignment": "bottom", "TitleColor": "#ffffff"}],
        "UUID": f"{PLUGIN}.{action}",
    }


def layout():
    """Keys by "column,row": overview, 11 session slots, new thread, then the two usage gauges."""
    cells = [f"{column},{row}" for row in range(3) for column in range(5)]
    keys = {cells[0]: key(cells[0], "overview", "Agent Overview", {})}
    keys.update({slot: key(slot, "status", "T3 Agent", {}) for slot in cells[1:12]})
    keys["2,2"] = key("2,2", "new", "New Thread", {})
    for slot, window in (("3,2", "five_hour"), ("4,2", "seven_day")):
        keys[slot] = key(slot, "usage", "AI Usage", {"provider": "claudeAgent", "window": window})
    return keys


def main():
    profile, page, blank = uid("profile"), uid("page"), uid("default-page")
    root = f"Profiles/{profile.upper()}.sdProfile"
    files = {
        "package.json": {"AppVersion": "7.6.1.23033", "DeviceModel": MODEL, "DeviceSettings": None, "FormatVersion": 1,
                         "OSType": "Windows", "OSVersion": "10.0.26200", "RequiredPlugins": [PLUGIN]},
        f"{root}/manifest.json": {"Device": {"Model": MODEL, "UUID": ""}, "Name": "Agent Deck",
                                  "Pages": {"Current": str(uuid.UUID(int=0)), "Default": blank, "Pages": [page]},
                                  "Version": "3.0"},
        f"{root}/Profiles/{page.upper()}/manifest.json": {
            "Controllers": [{"Actions": layout(), "Type": "Keypad"}], "Icon": "", "Name": ""},
        f"{root}/Profiles/{blank.upper()}/manifest.json": {
            "Controllers": [{"Actions": None, "Type": "Keypad"}], "Icon": "", "Name": ""},
    }
    folders = ["Profiles/", f"{root}/", f"{root}/Images/", f"{root}/Profiles/"]
    for p in (page, blank):
        folders += [f"{root}/Profiles/{p.upper()}/", f"{root}/Profiles/{p.upper()}/Images/"]
    with zipfile.ZipFile(HERE / "agent-deck.streamDeckProfile", "w") as z:
        for name in folders:
            z.writestr(zipfile.ZipInfo(name), "")
        for name, body in files.items():
            z.writestr(zipfile.ZipInfo(name), json.dumps(body, separators=(",", ":")), zipfile.ZIP_DEFLATED)


if __name__ == "__main__":
    main()
