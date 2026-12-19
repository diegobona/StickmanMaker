import json
from pathlib import Path

catalog = json.loads((Path(__file__).parent / "story" / "cast.json").read_bytes())


def resolve_cast(value):
    if value is None:
        return {"version": 1, "spec": catalog["defaults"]}
    version, spec = value["version"], value["spec"]
    if type(version) is not int or version < 1 or set(spec)-{"guestVoice"} != set(catalog["defaults"]):
        raise ValueError("invalid character version")
    if spec["voice"] not in catalog["voices"] or type(spec["dialogue"]) is not bool:
        raise ValueError("invalid voice or role")
    if "guestVoice" in spec and (spec["guestVoice"] not in catalog["voices"] or spec["guestVoice"] == spec["voice"]):
        raise ValueError("invalid guest voice")
    for key in ("lead", "guest"):
        role = spec[key]
        if (set(role) != set(catalog["defaults"][key]) or role["hat"] not in catalog["hats"]
                or role["color"] not in catalog["palettes"] or type(role["glasses"]) is not bool):
            raise ValueError("invalid appearance")
    return value
