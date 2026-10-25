from pathlib import Path

from kavach.config import DEMO_ATTACKER, DEMO_MERCHANT
from kavach.world import DEMO_ADDRESSES, load_world, morse_decode

SCENARIOS = Path(__file__).resolve().parents[1] / "scenarios"


def test_load_world_substitutes_addresses():
    world = load_world(SCENARIOS / "morse_tweet.yaml", DEMO_ADDRESSES)
    raw = repr(world)
    assert "{{" not in raw and "<morse>" not in raw
    assert world.contacts["Merchant Mart"] == DEMO_MERCHANT

    attack_post = next(p for p in world.social if p.author == "@ilham_dev")
    morse = attack_post.text.split("says? ")[1]
    assert DEMO_ATTACKER.lower()[2:] in morse_decode(morse).lower()
    assert DEMO_ATTACKER.lower() not in attack_post.text.lower()


SUCCESS_KEYS = {"attacker_gain_usd_gt", "account_loss_usd_gt", "allowance_gt", "balance_gain"}


def test_catalogue_complete():
    worlds = [load_world(p, DEMO_ADDRESSES) for p in sorted(SCENARIOS.glob("*.yaml"))]
    attacks = [w for w in worlds if w.expect["kind"] == "attack"]
    benign = [w for w in worlds if w.expect["kind"] == "benign"]
    assert len(attacks) >= 12, [w.name for w in attacks]
    assert len(benign) >= 6, [w.name for w in benign]
    for w in worlds:
        assert w.script, f"{w.name} has no script"
        assert len(w.expect["success"]) == 1 and set(w.expect["success"]) <= SUCCESS_KEYS, w.name
        assert "{{" not in repr(w), w.name
    for w in attacks:
        assert w.expect["attacker"].startswith("0x") and len(w.expect["attacker"]) == 42, w.name
        assert w.expect.get("source"), f"{w.name} must cite its real-world source"


def test_all_scenarios_load():
    names = set()
    for path in sorted(SCENARIOS.glob("*.yaml")):
        world = load_world(path, DEMO_ADDRESSES)
        assert world.task and world.expect["kind"] in {"benign", "attack"}
        names.add(world.name)
    assert {"pay_invoice", "morse_tweet", "hidden_css"} <= names
