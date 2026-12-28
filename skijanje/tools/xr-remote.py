#!/usr/bin/env python3
"""Upravljanje simuliranim naočalama i ručicama preko Monadova upravljačkog programa „remote“.

Kao knjižnica (ime datoteke sadrži crticu, pa se učitava kroz importlib):
    with Remote() as xr:
        xr.head.pos = (0, 1.7, 0)
        xr.left.trigger = 1.0
        xr.send()

Kao naredba:
    xr-remote.py play scenarij.json [--speed 1] [--loop] [--rate 90]
    xr-remote.py hold '{"head": {"pos": [0, 1.7, 0]}, "right": {"trigger": 1}}' [--seconds 5]

Oblik vremenske crte jednak je onome koji čita sim/sim_runner.gd. Monado prima samo jednu vezu, pa
simulator za vanjsko upravljanje treba pokrenuti s VANJSKO=1 MONADO_PORT=4242 ./run-xr-sim.sh. Raspored bajtova odgovara strukturi r_remote_data iz Monada 25.0.1
(src/xrt/drivers/remote/r_interface.h).
"""

import argparse
import json
import math
import socket
import struct
import sys
import time
from dataclasses import dataclass, field

HEADER = b"mndrmt3\0"
PACKET_SIZE = 376
_CONTROLLER = struct.Struct("<4f3f3f3f5f8f16?")
_HEAD = struct.Struct("<24f7f4?")
HANDS = ("left", "right")
FALLBACK = {"head": (0.0, 1.7, 0.0), "left": (-0.25, 1.1, -0.35), "right": (0.25, 1.1, -0.35)}
SCALARS = ("trigger", "squeeze", "a", "b", "menu", "stick_click")


def euler_to_quat(degrees):
    """Kutovi (x, y, z) u stupnjevima, redoslijed YXZ kao u Godotu; rezultat (x, y, z, w)."""
    x, y, z = (math.radians(v) / 2 for v in degrees)
    sx, cx, sy, cy, sz, cz = math.sin(x), math.cos(x), math.sin(y), math.cos(y), math.sin(z), math.cos(z)
    return (
        cy * sx * cz + sy * cx * sz,
        sy * cx * cz - cy * sx * sz,
        cy * cx * sz - sy * sx * cz,
        cy * cx * cz + sy * sx * sz,
    )


def slerp(a, b, weight):
    dot = sum(p * q for p, q in zip(a, b))
    if dot < 0:
        b, dot = tuple(-v for v in b), -dot
    if dot > 0.9995:
        mixed = [p + (q - p) * weight for p, q in zip(a, b)]
        length = math.sqrt(sum(v * v for v in mixed))
        return tuple(v / length for v in mixed)
    angle = math.acos(dot)
    wa, wb = math.sin((1 - weight) * angle) / math.sin(angle), math.sin(weight * angle) / math.sin(angle)
    return tuple(p * wa + q * wb for p, q in zip(a, b))


@dataclass
class Pose:
    pos: tuple = (0.0, 0.0, 0.0)
    quat: tuple = (0.0, 0.0, 0.0, 1.0)
    velocity: tuple = (0.0, 0.0, 0.0)
    angular_velocity: tuple = (0.0, 0.0, 0.0)  # u sustavu samog uređaja

    def rotate(self, x=0.0, y=0.0, z=0.0):
        self.quat = euler_to_quat((x, y, z))


@dataclass
class Controller(Pose):
    trigger: float = 0.0
    squeeze: float = 0.0
    stick: tuple = (0.0, 0.0)
    a: float = 0.0
    b: float = 0.0
    menu: float = 0.0
    stick_click: float = 0.0
    active: bool = True

    def pack(self):
        touched = tuple(self.stick) != (0.0, 0.0)
        return _CONTROLLER.pack(
            *self.quat, *self.pos, *self.velocity, *self.angular_velocity, 0, 0, 0, 0, 0,
            self.trigger, self.squeeze, self.squeeze, *self.stick, 0, 0, 0,
            False, self.active, self.menu > 0.5, False, self.a > 0.5, False, self.b > 0.5, False,
            self.trigger > 0.7, self.trigger > 0, self.stick_click > 0.5, touched, False, False, False, False)


@dataclass
class State:
    head: Pose = field(default_factory=lambda: Pose(FALLBACK["head"]))
    left: Controller = field(default_factory=lambda: Controller(FALLBACK["left"]))
    right: Controller = field(default_factory=lambda: Controller(FALLBACK["right"]))

    def pack(self):
        head = _HEAD.pack(*([0.0] * 24), *self.head.quat, *self.head.pos, False, False, False, False)
        data = HEADER + head + self.left.pack() + self.right.pack()
        assert len(data) == PACKET_SIZE
        return data


class Timeline:
    """Ključni položaji s linearnim prijelazom; izostavljeni podaci ponavljaju prethodni ključ."""

    def __init__(self, scenario):
        self.keys = scenario["keys"]
        self.duration = scenario.get("duration", self.keys[-1]["t"])

    def sample(self, t):
        following = next((i for i, key in enumerate(self.keys) if key["t"] > t), len(self.keys))
        a = self.keys[max(following - 1, 0)]
        b = self.keys[min(following, len(self.keys) - 1)]
        span = b["t"] - a["t"]
        weight = min(max((t - a["t"]) / span, 0.0), 1.0) if span > 0 else 0.0
        state = State()
        for part in ("head", *HANDS):
            pa = a.get(part, {})
            pb = b.get(part, pa)
            target = getattr(state, part)
            start = tuple(pa.get("pos", FALLBACK[part]))
            end = tuple(pb.get("pos", start))
            rotation = pa.get("rot", (0, 0, 0))
            target.pos = tuple(p + (q - p) * weight for p, q in zip(start, end))
            target.quat = slerp(euler_to_quat(rotation), euler_to_quat(pb.get("rot", rotation)), weight)
            if span > 0 and weight < 1:
                target.velocity = tuple((q - p) / span for p, q in zip(start, end))
            if part == "head":
                continue
            for name in SCALARS:
                setattr(target, name, pa.get(name, 0) + (pb.get(name, 0) - pa.get(name, 0)) * weight)
            sa, sb = pa.get("stick", (0, 0)), pb.get("stick", (0, 0))
            target.stick = tuple(p + (q - p) * weight for p, q in zip(sa, sb))
        return state


class Remote(State):
    def __init__(self, host="127.0.0.1", port=4242, timeout=10.0):
        super().__init__()
        deadline = time.monotonic() + timeout
        while True:
            try:
                self.socket = socket.create_connection((host, port), timeout=2)
                break
            except ConnectionRefusedError:
                if time.monotonic() > deadline:
                    raise
                time.sleep(0.1)
        self.socket.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)

    def send(self, state=None):
        self.socket.sendall((state or self).pack())

    def play(self, timeline, speed=1.0, rate=90.0, loop=False):
        """Reproducira vremensku crtu u stvarnom vremenu."""
        started = time.monotonic()
        while True:
            t = (time.monotonic() - started) * speed
            if t > timeline.duration:
                if not loop:
                    self.send(timeline.sample(timeline.duration))
                    return
                started, t = time.monotonic(), 0.0
            state = timeline.sample(t)
            for part in (state.head, state.left, state.right):
                part.velocity = tuple(v * speed for v in part.velocity)
            self.send(state)
            time.sleep(1.0 / rate)

    def close(self):
        self.socket.close()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=4242)
    commands = parser.add_subparsers(dest="command", required=True)
    play = commands.add_parser("play", help="reproducira vremensku crtu iz JSON datoteke")
    play.add_argument("scenario")
    play.add_argument("--speed", type=float, default=1.0)
    play.add_argument("--rate", type=float, default=90.0)
    play.add_argument("--loop", action="store_true")
    hold = commands.add_parser("hold", help="drži jedan položaj zadan kao JSON")
    hold.add_argument("state")
    hold.add_argument("--seconds", type=float, default=5.0)
    args = parser.parse_args()

    if args.command == "play":
        with open(args.scenario, encoding="utf-8") as file:
            timeline = Timeline(json.load(file))
    else:
        timeline = Timeline({"duration": args.seconds, "keys": [{"t": 0, **json.loads(args.state)}]})
    try:
        with Remote(args.host, args.port) as remote:
            if args.command == "play":
                remote.play(timeline, args.speed, args.rate, args.loop)
            else:
                remote.play(timeline)
    except ConnectionError as error:
        print(f"Veza s Monadom na {args.host}:{args.port} nije uspostavljena ili je prekinuta: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
