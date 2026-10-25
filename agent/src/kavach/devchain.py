"""A private Anvil chain with the Kavach demo world deployed, for tests, the benchmark and the dashboard."""

import os
import subprocess
import time

from web3 import Web3

from .config import CONTRACTS_DIR, Deployment, foundry_bin, load_deployment


class DevChain:
    def __init__(self, port: int):
        self.port = port
        self.rpc = f"http://127.0.0.1:{port}"
        self.w3 = Web3(Web3.HTTPProvider(self.rpc))
        self.deployment: Deployment | None = None
        self._proc: subprocess.Popen | None = None

    def start(self) -> "DevChain":
        self._proc = subprocess.Popen(
            [foundry_bin("anvil"), "--port", str(self.port), "--silent"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        for _ in range(100):
            try:
                self.w3.eth.chain_id
                break
            except Exception:
                time.sleep(0.1)
        else:
            self.stop()
            raise RuntimeError(f"anvil did not start on port {self.port}")

        out = f"./deployments/devchain-{self.port}.json"
        subprocess.run([foundry_bin("forge"), "build"], cwd=CONTRACTS_DIR, check=True, capture_output=True)
        subprocess.run(
            [foundry_bin("forge"), "script", "script/DeployLocal.s.sol", "--rpc-url", self.rpc, "--broadcast"],
            cwd=CONTRACTS_DIR,
            check=True,
            capture_output=True,
            env={**os.environ, "DEPLOY_OUT": out},
        )
        self.deployment = load_deployment(CONTRACTS_DIR / out)
        return self

    def snapshot(self) -> str:
        return self.w3.provider.make_request("evm_snapshot", [])["result"]

    def revert(self, snapshot: str) -> None:
        self.w3.provider.make_request("evm_revert", [snapshot])

    def stop(self) -> None:
        if self._proc is not None:
            self._proc.terminate()
            self._proc.wait(timeout=10)
            self._proc = None

    def __enter__(self) -> "DevChain":
        return self

    def __exit__(self, *exc) -> None:
        self.stop()


def start_devchain(port: int) -> DevChain:
    return DevChain(port).start()
