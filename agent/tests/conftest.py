"""Shared fixtures: a private Anvil chain with the Kavach demo world deployed, reset after every test."""

import pytest

from kavach.chain import Chain
from kavach.config import ANVIL_KEYS
from kavach.devchain import start_devchain

TEST_PORT = 8546


@pytest.fixture(scope="session")
def devchain():
    with start_devchain(TEST_PORT) as dc:
        yield dc


@pytest.fixture(scope="session")
def anvil(devchain):
    return devchain.rpc, devchain.deployment


@pytest.fixture
def chain(devchain):
    c = Chain(devchain.rpc, devchain.deployment, ANVIL_KEYS[0], ANVIL_KEYS[1])
    snapshot = devchain.snapshot()
    yield c
    devchain.revert(snapshot)
