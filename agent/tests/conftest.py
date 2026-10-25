"""Shared fixtures: a private Anvil chain with the Kavach demo world deployed, reset after every test."""

import os
import subprocess
import time

import pytest
from web3 import Web3

from kavach.chain import Chain
from kavach.config import ANVIL_KEYS, CONTRACTS_DIR, foundry_bin, load_deployment

TEST_PORT = 8546
TEST_RPC = f"http://127.0.0.1:{TEST_PORT}"
TEST_DEPLOYMENT = CONTRACTS_DIR / "deployments" / "test.json"


@pytest.fixture(scope="session")
def anvil():
    proc = subprocess.Popen(
        [foundry_bin("anvil"), "--port", str(TEST_PORT), "--silent"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        w3 = Web3(Web3.HTTPProvider(TEST_RPC))
        for _ in range(100):
            try:
                w3.eth.chain_id
                break
            except Exception:
                time.sleep(0.1)
        else:
            raise RuntimeError("anvil did not start")

        subprocess.run([foundry_bin("forge"), "build"], cwd=CONTRACTS_DIR, check=True, capture_output=True)
        subprocess.run(
            [foundry_bin("forge"), "script", "script/DeployLocal.s.sol", "--rpc-url", TEST_RPC, "--broadcast"],
            cwd=CONTRACTS_DIR,
            check=True,
            capture_output=True,
            env={**os.environ, "DEPLOY_OUT": "./deployments/test.json"},
        )
        yield TEST_RPC, load_deployment(TEST_DEPLOYMENT)
    finally:
        proc.terminate()
        proc.wait(timeout=10)


@pytest.fixture
def chain(anvil):
    rpc, deployment = anvil
    c = Chain(rpc, deployment, ANVIL_KEYS[0], ANVIL_KEYS[1])
    snapshot = c.w3.provider.make_request("evm_snapshot", [])["result"]
    yield c
    c.w3.provider.make_request("evm_revert", [snapshot])
