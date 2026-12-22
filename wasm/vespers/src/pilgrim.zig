const m = @import("math.zig");
const rig = @import("rig.zig");
const World = @import("duel.zig").World;
const v = m.v;
const Vec = m.Vec;
const dt = m.dt;

const leap = 4;
const dodge = 8;
const primary = 16;
const secondary = 32;
const special = 64;
const flask = 128;
pub const Action = enum { idle, charge, swing, thrust, guard, ice, thunder, cast, roll, hurt, mend };
pub const Result = enum { ignored, evaded, parried, blocked, wounded };
pub const Threat = enum { cut, ranged, magic };

pub const Player = struct {
    pos: Vec = .{ .z = 343 },
    vel: Vec = .{},
    push: Vec = .{},
    face: Vec = .{ .z = -1 },
    mage: bool = false,
    hp: f32 = 100,
    mana: f32 = 100,
    stamina: f32 = 100,
    flasks: u32 = 2,
    recovery: f32 = 0,
    spell_delay: f32 = 0,
    ice_cd: f32 = 0,
    storm_cd: f32 = 0,
    roll_cd: f32 = 0,
    counter: f32 = 0,
    invincible: f32 = 0,
    recoil: f32 = 0,
    clock: f32 = 0,
    action: Action = .idle,
    stored: u32 = 0,
    buffer: f32 = 0,
    power: f32 = 0,
    angle: f32 = -2.04,
    omega: f32 = 0,
    roll_dir: Vec = .{ .z = -1 },
    impact: bool = false,
    riposte: bool = false,
    pivoted: bool = false,
    perfect: bool = false,
    fall: f32 = 0,
    feet: rig.Feet = .{},
    body: rig.Skeleton = .{},

    fn begin(p: *Player, action: Action) void {
        p.action = action;
        p.clock = 0;
        p.impact = false;
        p.pivoted = false;
        p.riposte = false;
    }
    fn spend(p: *Player, amount: f32) void {
        p.stamina = @max(0, p.stamina - amount);
        p.recovery = 0.31;
    }
    fn channel(p: *Player, mana: f32) void {
        p.mana = @max(0, p.mana - mana);
        p.spell_delay = 0.45;
    }
    pub fn hit(p: *Player, w: *World, damage: f32, dir: Vec, threat: Threat) Result {
        if (w.outcome != .fighting) return .ignored;
        if (p.action == .roll and p.clock <= 0.275) {
            if (!p.perfect and p.clock < 0.168) {
                p.perfect = true;
                w.evades += 1;
                p.stamina = @min(100, p.stamina + 12);
                if (p.mage) p.mana = @min(100, p.mana + 22);
                w.emit(.perfect, p.body.hip, 1);
            }
            return .evaded;
        }
        if (p.invincible > 0) return .ignored;
        if (p.action == .guard and threat != .magic and dir.dot(p.face) < -0.15) {
            if (p.clock < 0.183) {
                w.emit(.parry, p.body.grip, 1);
                p.invincible = 0.29;
                p.counter = 1.75;
                p.stamina = @min(100, p.stamina + 24);
                w.deflects += 1;
                w.frozen = 0.074;
                p.begin(.idle);
                return .parried;
            }
            const cost = damage * 1.06;
            if (p.stamina >= cost) {
                p.spend(cost);
                p.invincible = 0.22;
                p.push = dir.mul(266);
                p.omega = -1.6;
                w.emit(.brace, p.body.grip, 1);
                w.frozen = 0.044;
                return .blocked;
            }
            p.spend(100);
            w.emit(.guard_break, p.body.grip, 1);
        }
        p.hp = @max(0, p.hp - damage);
        p.invincible = 0.73;
        p.push = dir.mul(410);
        p.recoil = 1;
        p.stored = 0;
        p.power = 0;
        p.omega *= 0.21;
        p.begin(.hurt);
        w.hits += 1;
        w.wound = w.boss.action;
        w.frozen = 0.064;
        w.emit(.flesh, p.body.hip, damage);
        if (p.hp <= 0) w.finish(.defeat);
        return .wounded;
    }

    fn canEvade(p: *const Player) bool {
        return switch (p.action) {
            .idle, .guard, .charge => true,
            .thrust => p.clock > 0.28,
            .cast => p.clock > 0.085,
            .ice => p.clock > 0.26,
            .thunder => p.clock > 0.36,
            .swing => p.pivoted and p.clock > 0.455,
            .mend => p.clock > 0.73,
            else => false,
        };
    }

    fn decide(p: *Player, w: *World, input: u32, pressed: u32, motion: Vec) void {
        const fresh = pressed & (primary | secondary | special | dodge | leap | flask);
        if (fresh != 0) {
            p.stored = fresh;
            p.buffer = 0.145;
        }
        const buffered = p.stored;
        p.buffer -= dt;
        if (p.buffer <= 0) p.stored = 0;
        if (buffered & dodge != 0 and p.canEvade() and p.roll_cd <= 0 and p.stamina >= 25) {
            p.begin(.roll);
            p.power = 0;
            p.spend(25);
            p.roll_cd = 0.61;
            p.perfect = false;
            p.roll_dir = if (motion.dot(motion) > 0.01) motion.unit() else p.face;
            p.stored = 0;
            w.emit(.dodge, p.pos, if (p.mage) 1 else 0);
            return;
        }
        if (p.action != .idle and p.action != .guard) return;
        if (buffered & leap != 0 and p.pos.y == 0) {
            p.vel.y = -672;
            w.emit(.jump, p.pos, 1);
            p.stored &= ~@as(u32, leap);
        }
        if (p.action == .guard) {
            if (input & special == 0 and p.clock >= 0.21) p.begin(.idle);
            return;
        }
        if (buffered == 0) return;
        if (buffered & flask != 0 and p.flasks > 0 and p.hp < 100 and p.pos.y == 0) {
            p.begin(.mend);
            w.emit(.drink, p.body.head, 1);
        } else if (buffered & special != 0 and !p.mage and p.stamina >= 7) {
            p.begin(.guard);
            p.spend(7);
            w.emit(.draw, p.body.grip, 0.55);
        } else if (buffered & special != 0 and p.mage and p.storm_cd <= 0 and p.mana >= 34) {
            p.begin(.thunder);
            p.channel(34);
            p.storm_cd = 4.6;
            w.emit(.draw, p.body.grip, 2);
        } else if (buffered & secondary != 0 and p.mage and p.ice_cd <= 0 and p.mana >= 19) {
            p.begin(.ice);
            p.channel(19);
            p.ice_cd = 2.65;
            w.emit(.draw, p.body.grip, 2);
        } else if (buffered & secondary != 0 and !p.mage and p.stamina >= 15) {
            p.begin(.thrust);
            p.spend(15);
            w.emit(.stab, p.body.grip, 1);
        } else if (buffered & primary != 0 and (p.mage or p.stamina >= 21)) {
            p.begin(.charge);
            p.power = 0;
            if (!p.mage) {
                p.spend(21);
                p.riposte = p.counter > 0;
                p.counter = 0;
            }
            w.emit(.draw, p.body.grip, 1);
        } else if (p.buffer > 0 and buffered & ~@as(u32, leap) != 0) {
            if (fresh != 0) w.emit(.empty, p.body.hip, m.num(fresh));
            return;
        }
        p.stored = 0;
    }

    fn launch(p: *Player, w: *World, ice: bool) void {
        const src = p.body.tip;
        var target = w.boss.body.hip.lerp(w.boss.body.neck, 0.26);
        target = target.add(w.boss.vel.mul(0.16).limited(54));
        // Keep a point-blank cast on the near side of the target.
        const from = if (target.sub(src).dot(p.face) < 0) p.body.grip else src;
        const speed: f32 = if (ice) 1160 else 890;
        const velocity = target.sub(from).unit().mul(speed);
        w.spawn(if (ice) .ice else .flame, from, velocity, 2.7, if (ice) 0 else p.power);
        w.emit(if (ice) .rime else .cast, from, p.power);
    }
    fn attack(p: *Player, w: *World, input: u32) void {
        switch (p.action) {
            .charge => {
                const before = p.power;
                const raw = m.sat((p.clock - 0.11) / 0.56);
                p.power = if (p.mage) @min(raw, p.mana / 18) else if (p.riposte) 1 else raw;
                if (p.power == 1 and before < 1) w.emit(.focus, p.body.grip, 1);
                const release = input & primary == 0 or p.clock > 1.35 or p.riposte;
                if (release and p.clock >= (if (p.riposte) @as(f32, 0.055) else 0.118)) {
                    if (p.mage) {
                        p.launch(w, false);
                        if (p.power > 0.04) p.channel(18 * p.power);
                        p.begin(.cast);
                    } else {
                        const counter = p.riposte;
                        p.begin(.swing);
                        p.riposte = counter;
                        p.omega = @max(0, p.omega);
                        p.push = p.face.mul(168 + 132 * p.power);
                        w.emit(.swing, p.body.grip, p.power);
                    }
                }
            },
            .swing => {
                if (!p.pivoted) {
                    // 3.8 kg two-handed blade. Integrate torques about the
                    // moving grip. Stop driving once the hips pass the edge.
                    const inertia: f32 = 2.38;
                    const drive = if (p.angle < -0.86) 84 + 36 * p.power else @as(f32, 0);
                    const brake: f32 = if (p.angle > 0.11) 134 else 0;
                    const gravity = 3.8 * 9.81 * 0.47 * @cos(p.angle);
                    p.omega += dt * (drive + gravity - brake - 1.78 * p.omega) / inertia;
                    p.angle += p.omega * dt;
                    if (p.angle >= 0.58 or p.clock > 0.54 or (p.omega <= 0 and p.angle > 0)) {
                        p.pivoted = true;
                        p.omega *= -0.13;
                        if (!p.impact) w.emit(.scrape, p.body.tip.at(-3), 1);
                    }
                }
                if (p.clock >= 0.76 + p.power * 0.09) p.begin(.idle);
            },
            .thrust => {
                if (p.clock >= 0.119 and !p.pivoted) {
                    p.pivoted = true;
                    p.push = p.face.mul(330);
                }
                if (p.clock > 0.5) p.begin(.idle);
            },
            .ice => {
                if (p.clock >= 0.21 and !p.impact) {
                    p.launch(w, true);
                    p.impact = true;
                }
                if (p.clock > 0.43) p.begin(.idle);
            },
            .thunder => {
                if (p.clock >= 0.31 and !p.impact) {
                    w.spawn(.lightning, w.boss.pos.at(-5), .{}, 0.405, 1);
                    p.impact = true;
                }
                if (p.clock > 0.53) p.begin(.idle);
            },
            .cast => if (p.clock >= 0.205) p.begin(.idle),
            .roll => if (p.clock >= 0.406) p.begin(.idle),
            .hurt => if (p.clock > 0.275) p.begin(.idle),
            .mend => {
                if (p.clock >= 0.7 and !p.impact) {
                    p.impact = true;
                    p.flasks -= 1;
                    p.hp = @min(100, p.hp + 44);
                    w.emit(.heal, p.body.hip, 1);
                }
                if (p.clock > 0.895) p.begin(.idle);
            },
            else => {},
        }
        if (p.action != .swing or p.pivoted) {
            const goal: f32 = switch (p.action) {
                .guard => -1.23,
                .charge => if (p.mage) -0.54 - p.power * 0.53 else -2.35 - p.power * 0.39,
                .thrust => -0.19,
                .roll => -2.98,
                .swing => if (p.clock < 0.49) 0.4 else -2.04,
                .thunder => -1.49,
                .cast, .ice => -0.19,
                .hurt => -2.74,
                else => if (p.mage) -1.15 else -2.04,
            };
            const spring: f32 = if (p.action == .thrust or p.action == .guard) 31 else 17;
            p.omega += dt * ((goal - p.angle) * spring * spring - 1.89 * p.omega * spring);
            p.angle += p.omega * dt;
        }
    }

    fn collision(p: *Player, w: *World) void {
        const thrust = p.action == .thrust;
        if (p.impact or p.mage) return;
        if (thrust) {
            if (p.clock < 0.138 or p.clock > 0.264) return;
        } else if (p.action != .swing or p.pivoted or p.angle < -1.32 or p.omega < 3) return;
        const body = &w.boss.body;
        const axis = body.hip.add(m.down.mul(82));
        const top = body.head.lerp(body.neck, 0.45);
        var i: usize = 0;
        while (i < 14) : (i += 1) {
            const lever = 1 - m.num(i) * 0.055;
            const at = p.body.grip.lerp(p.body.tip, lever);
            const torso = m.distance(at, axis, top);
            const shins = @min(m.distance(at, body.right_knee, body.right_foot), m.distance(at, body.left_knee, body.left_foot));
            if (torso > 56 and shins > 28) continue;
            p.impact = true;
            const edge_speed = @abs(p.omega) * (127.0 / 76.0) * lever;
            const kinetic = m.clamp(edge_speed / 16.0, 0.32, 1.38);
            const damage: f32 = if (thrust) 43 else (48 + 54 * p.power) * kinetic + (if (p.riposte) @as(f32, 49) else 0);
            const force: f32 = if (thrust) 13 else (27 + 22 * p.power) * kinetic;
            w.boss.hit(w, damage, force, at, .steel);
            if (!thrust) p.omega *= 1 - 0.42 * lever;
            w.frozen = if (thrust) 0.036 else 0.048 + p.power * 0.04;
            p.push = p.push.sub(p.face.mul(77));
            return;
        }
    }
    pub fn act(p: *Player, w: *World, input: u32, pressed: u32, stick: Vec) void {
        p.clock += dt;
        inline for (.{ &p.invincible, &p.recovery, &p.ice_cd, &p.storm_cd, &p.roll_cd, &p.spell_delay, &p.counter }) |timer| timer.* = @max(0, timer.* - dt);
        p.recoil = @max(0, p.recoil - dt * 4.2);
        if (p.recovery == 0 and p.action != .guard and p.action != .swing and p.action != .roll and (p.mage or p.action != .charge)) p.stamina = @min(100, p.stamina + 34 * dt);
        if (p.spell_delay == 0) p.mana = @min(100, p.mana + 15.5 * dt);
        const aim = w.boss.pos.sub(p.pos).flat();
        const target_dir = if (aim.length() > 2) aim.unit() else p.face;
        const motion = target_dir.mul(stick.z).add(target_dir.right().mul(stick.x));
        if (p.action != .roll and p.action != .hurt) {
            // A swing only tracks slightly after leaving the guard.
            const tracking: f32 = switch (p.action) {
                .swing, .thrust => 1.37,
                .charge, .guard => 6.2,
                else => 12,
            };
            p.face = p.face.turn(target_dir, tracking * dt);
        }
        p.decide(w, input, pressed, motion);
        p.attack(w, input);
        const mobility: f32 = switch (p.action) {
            .idle, .cast => 1,
            .charge => if (p.mage) 0.74 else 0.46,
            .guard => 0.51,
            .ice, .thunder, .thrust => 0.27,
            .swing => if (p.pivoted) 0.45 else 0.2,
            else => 0.06,
        };
        const pace: f32 = if (p.mage) 316 else 350;
        const target = motion.mul(pace * mobility);
        const limit = dt * (if (p.pos.y < 0) @as(f32, 1720) else 2720);
        var speed = p.vel.flat().add(target.sub(p.vel.flat()).limited(limit));
        if (p.action == .roll) speed = p.roll_dir.mul(740 - 496 * m.ease(p.clock / 0.405));
        p.push = p.push.mul(0.931);
        p.vel = speed.at(p.vel.y);
        p.pos = p.pos.add(speed.add(p.push).mul(dt)).inside(m.radius);
        p.vel.y += 1760 * dt;
        p.pos.y += p.vel.y * dt;
        if (p.pos.y >= 0) {
            if (p.vel.y > 188) w.emit(.land, p.pos, 1);
            p.pos.y = 0;
            p.vel.y = 0;
        }
        // Only an evade may slip through a planted opponent.
        const gap = p.pos.sub(w.boss.pos).flat();
        if (gap.length() < 112 and p.action != .roll and w.boss.pos.y > -62 and !w.boss.passing()) {
            const away = if (gap.length() < 0.1) p.face.mul(-1) else gap.unit();
            // Ease out of a crossing roll/charge instead of jumping the entire
            // overlap in one tick. Ordinary walking still stops at contact.
            p.pos = p.pos.add(away.mul(@min(112 - gap.length(), 9))).inside(m.radius);
        }
        p.pose(w);
        p.collision(w);
    }

    pub fn pose(p: *Player, w: *const World) void {
        const s = &p.body;
        const t = p.clock;
        const f = p.face;
        const breath = @sin(w.time * 2.8);
        const roll = if (p.action == .roll) m.sat(t / 0.406) else 0;
        const tuck = @sin(roll * m.pi);
        const wind = if (p.action == .charge) p.power else 0;
        const drive = if (p.action == .swing) @sin(m.sat(t / 0.59) * m.pi) else 0;
        const stab = if (p.action == .thrust) m.ease((t - 0.08) / 0.1) - m.ease((t - 0.26) / 0.17) else 0;
        const run = m.clamp(p.vel.dot(f) / 312, -1, 1);
        const lateral = m.clamp(p.vel.dot(f.right()) / 310, -1, 1);
        const crouch = m.sat(p.vel.flat().length() / 315) * (6.2 - 3.6 * @sin(p.feet.progress * m.pi)) + tuck * 19 + p.fall * 39;
        const lean = 0.15 + 0.22 * run - 0.21 * wind + drive * 0.39 + stab * 0.41 - p.recoil * 0.44 + p.fall * 1.89 + 0.48 * tuck;
        const phase = m.ease((p.angle + 2.3) / 2.91);
        const twist = if (p.mage) -0.26 + wind * 0.31 else m.mix(0.52, -0.58, phase) + wind * 0.22;
        s.face = f;
        s.chest = f.yaw(twist);
        const shift = @sin(p.feet.progress * m.pi) * 2.5 * (if (p.feet.moving_right) @as(f32, -1) else 1);
        s.hip = p.pos.local(f, shift, -69 + crouch + wind * 5 + drive * 5, -2 * wind + 3 * drive);
        s.neck = s.hip.local(f, lateral * 6, -@cos(lean) * (45 + breath * 1.5 - 9 * tuck), @sin(lean) * 45);
        s.head = s.neck.local(f, 0, -16, 4 + 10 * lean);
        s.roll = if (p.mage) 0 else m.ease(roll) * m.pi * 2;
        s.nod = lean * 0.58 - 0.22 + breath * 0.023;
        s.legs(&p.feet, p.pos, p.vel.flat(), false, tuck);
        const reach = 24 + 16 * drive + 17 * stab - 7 * wind - 9 * tuck;
        const offset = if (p.mage) @as(f32, 14) else m.mix(21, -16, phase);
        const grip = s.neck.local(f, offset, 19 + 11 * drive - 25 * wind - 7 * stab, reach);
        const angle = p.angle * (1 - p.fall) + p.fall * -3.03;
        // A diagonal cut travels across the body. The angular integration
        // drives the whole sword, including the swept tip and both wrists.
        const sweep = if (p.mage) @as(f32, 0.13) else if (p.action == .thrust) 0 else m.mix(-0.93, 0.43, phase);
        const blade = m.axis(angle, f.yaw(-sweep));
        s.edge = m.axis(angle + m.pi * 0.5, f.yaw(-sweep));
        s.arms(grip, blade, if (p.mage) 86 else 127, if (p.mage) 14 else 9.6, false);
    }
};
