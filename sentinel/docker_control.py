"""Controls Blue/Green shop-app containers via the Docker SDK — the brain
runs as a plain process outside Docker, not inside it. See §8 point 5.
Mirrors the resource caps and no-restart policy from docker-compose.yml
(§2a #10, §8 point 6) since Green is created programmatically, not via compose.
"""
import docker

client = docker.from_env()

MEM_LIMIT = "150m"
NANO_CPUS = int(0.5 * 1_000_000_000)  # 0.5 CPU


def _remove_if_exists(name: str) -> None:
    try:
        client.containers.get(name).remove(force=True)
    except docker.errors.NotFound:
        pass


def run_container(name: str, image: str, host_port: int) -> "docker.models.containers.Container":
    """Start a fresh container. Used both for the Green sandbox and for
    rolling Blue back to a known-good tag (§4)."""
    _remove_if_exists(name)
    return client.containers.run(
        image,
        name=name,
        ports={"5000/tcp": host_port},
        mem_limit=MEM_LIMIT,
        nano_cpus=NANO_CPUS,
        restart_policy={"Name": "no"},  # Sentinel restarts shop containers, not Docker — §2a #10
        detach=True,
    )


def stop_container(name: str) -> None:
    try:
        client.containers.get(name).stop()
    except docker.errors.NotFound:
        pass


def container_status(name: str) -> dict:
    try:
        container = client.containers.get(name)
        container.reload()
        state = container.attrs["State"]
        return {
            "status": state.get("Status"),
            "oom_killed": state.get("OOMKilled", False),
            "exit_code": state.get("ExitCode"),
        }
    except docker.errors.NotFound:
        return {"status": "not_found", "oom_killed": False, "exit_code": None}
