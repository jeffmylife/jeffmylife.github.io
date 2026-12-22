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
    gait: Vec = .{},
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
    recoil_tilt: f32 = 0,
    extension: f32 = 0,
    clock: f32 = 0,
    action: Action = .idle,
    stored: u32 = 0,
    buffer: f32 = 0,
    power: f32 = 0,
    angle: f32 = -1.86,
    bank: f32 = -0.66,
    bank_rate: f32 = 0,
    side: f32 = -1,
    wind: f32 = 0,
    drive: f32 = 0,
    brace: f32 = 0,
    omega: f32 = 0,
    roll_side: f32 = 1,
    roll_dir: Vec = .{ .z = -1 },
    impact: bool = false,
    riposte: bool = false,
    released: bool = false,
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
        p.released = false;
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
            .thrust => p.clock >= 0.219,
            .cast => p.clock > 0.085,
            .ice => p.clock > 0.26,
            .thunder => p.clock > 0.36,
            .swing => p.clock >= (if (p.impact) @as(f32, 0.215) else 0.317) + 0.082 * p.power,
            .mend => p.clock > 0.73,
            else => false,
        };
    }

    fn decide(p: *Player, w: *World, input: u32, pressed: u32, motion: Vec) void {
        const fresh = pressed & (primary | secondary | special | dodge | leap | flask);
        if (fresh != 0) {
            p.stored = fresh;
            // A deliberate second click during contact survives hit stop and
            // the follow-through. A later input always replaces the queued one.
            p.buffer = if (p.mage) 0.145 else if (fresh & (primary | secondary) != 0) switch (p.action) {
                .charge => 0.46,
                .swing => 0.365,
                else => 0.185,
            } else 0.185;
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
            p.roll_side = m.sign(p.body.tip.sub(p.body.grip).dot(p.roll_dir.right()));
            p.stored = 0;
            w.emit(.dodge, p.pos, if (p.mage) 1 else 0);
            return;
        }
        if (!p.mage) {
            const defending = buffered & special != 0 and p.stamina >= 7;
            const attack_cost: f32 = if (buffered & secondary != 0) 15 else 21;
            const link = buffered & (primary | secondary) != 0 and p.stamina >= attack_cost;
            const follow = switch (p.action) {
                .swing => p.pivoted and p.clock >= 0.343 + p.power * 0.108,
                .thrust => p.clock >= 0.295,
                .guard => p.clock >= 0.158,
                else => false,
            };
            if ((defending and p.action != .guard and p.canEvade()) or (link and follow))
                p.begin(.idle);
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
            p.power = 0;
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
            w.emit(.draw, p.body.grip, if (p.mage) 2 else 1);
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
                p.released = p.released or input & primary == 0;
                const release = p.released or p.clock > 1.35 or p.riposte;
                const minimum: f32 = if (p.mage) 0.118 else if (p.riposte) 0.039 else 0.057;
                if (release and p.clock >= minimum) {
                    if (p.mage) {
                        p.launch(w, false);
                        if (p.power > 0.04) p.channel(18 * p.power);
                        p.begin(.cast);
                    } else {
                        const counter = p.riposte;
                        p.begin(.swing);
                        p.riposte = counter;
                        p.omega = @max(0, p.omega);
                        p.push = p.face.mul(287 + 143 * p.power);
                        w.emit(.swing, p.body.grip, p.power);
                    }
                }
            },
            .swing => {
                if (!p.pivoted) {
                    // Integrate torque about the moving two-handed grip. Tilt
                    // the cutting plane as the blade is lifted for an overhand
                    // blow. Gravity only contributes in that plane.
                    const inertia: f32 = 2.38;
                    const drive: f32 = if (p.angle < -0.56) 149 + 48 * p.power else 0;
                    const gravity = 3.8 * 9.81 * 0.47 * @cos(p.angle) * @cos(p.bank);
                    const drag = 1.52 * p.omega;
                    const travel = @max(0.05, 1.07 - 0.49 * p.power - p.angle);
                    const brake: f32 = if (p.angle < 0.045) 0 else @min(366, inertia * p.omega * p.omega / (2 * travel));
                    p.omega += dt * (drive + gravity - brake - drag) / inertia;
                    p.angle += p.omega * dt;
                    if (travel < 0.31 or (p.angle >= 0.22 and p.clock > 0.344) or p.clock >= 0.433) {
                        // Carry the edge around the opposite shoulder. Changing
                        // both the pole and the signed angle preserves the blade
                        // and the crossguard exactly at the change of coordinates.
                        p.pivoted = true;
                        p.angle = -p.angle;
                        p.omega = -p.omega;
                        p.bank -= p.side * m.pi;
                        p.side = -p.side;
                        if (!p.impact and p.body.tip.y > -21) w.emit(.scrape, p.body.tip.at(-3), 1);
                    }
                }
                if (p.clock >= 0.529 + p.power * 0.158) p.begin(.idle);
            },
            .thrust => {
                if (p.clock >= 0.081 and !p.pivoted) {
                    p.pivoted = true;
                    p.push = p.face.mul(469);
                }
                if (p.clock > 0.394) p.begin(.idle);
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
        const driven = p.action == .swing and !p.pivoted;
        if (!driven) {
            const goal: f32 = switch (p.action) {
                .guard => -1.17,
                .charge => if (p.mage) -0.54 - p.power * 0.53 else -1.86 - p.power * 0.32,
                .thrust => -0.13,
                .roll => if (p.mage) -2.45 else -1.64,
                .thunder => -1.49,
                .cast, .ice => -0.19,
                .hurt => -2.46,
                else => if (p.mage) -1.15 else -1.86,
            };
            const spring: f32 = switch (p.action) {
                .thrust => 27,
                .guard => 26,
                .charge => if (p.mage) 17 else 25,
                .swing => 15 - p.power * 4,
                else => 17,
            };
            p.omega += dt * ((goal - p.angle) * spring * spring - 1.89 * p.omega * spring);
            p.angle += p.omega * dt;
            if (!p.mage) {
                const tilt: f32 = switch (p.action) {
                    .charge => 0.965 - 0.74 * p.power,
                    .thrust => 0.28,
                    .guard => -0.63,
                    .roll => 1.48,
                    else => 0.66,
                };
                const rate: f32 = if (p.action == .swing) 14 - 4 * p.power else if (p.action == .guard) 26 else 20;
                p.bank_rate += dt * ((p.side * tilt - p.bank) * rate * rate - 1.94 * p.bank_rate * rate);
                p.bank += p.bank_rate * dt;
            }
        } else p.bank_rate = 0;
        const lifted: f32 = if (p.action == .charge) p.power else 0;
        const through: f32 = if (p.action == .swing) m.ease(p.clock / 0.205) - m.ease((p.clock - 0.231) / (0.23 + 0.158 * p.power)) else 0;
        p.wind += (lifted - p.wind) * 0.145;
        p.drive += (through - p.drive) * 0.236;
        p.brace += ((if (p.action == .guard) @as(f32, 1) else 0) - p.brace) * 0.224;
    }

    fn collision(p: *Player, w: *World) void {
        const thrust = p.action == .thrust;
        if (p.impact or p.mage) return;
        if (thrust) {
            if (p.clock < 0.126 or p.clock > 0.248) return;
        } else if (p.action != .swing or p.pivoted or p.angle < -1.19 or p.omega < 4.2) return;
        const body = &w.boss.body;
        const axis = body.hip.add(m.down.mul(19));
        const top = body.head.lerp(body.neck, 0.45);
        var i: usize = 0;
        while (i < 14) : (i += 1) {
            const lever = 1 - m.num(i) * 0.055;
            const at = p.body.grip.lerp(p.body.tip, lever);
            const torso = m.distance(at, axis, top);
            const shins = @min(m.distance(at, body.right_knee, body.right_foot), m.distance(at, body.left_knee, body.left_foot));
            const thighs = @min(m.distance(at, body.right_hip, body.right_knee), m.distance(at, body.left_hip, body.left_knee));
            const arms = @min(m.distance(at, body.right_shoulder, body.right_elbow), m.distance(at, body.left_shoulder, body.left_elbow));
            if (torso > 53 and shins > 27 and thighs > 32 and arms > 26) continue;
            p.impact = true;
            const edge_speed = @abs(p.omega) * (127.0 / 76.0) * lever;
            // Contact near the forte trades tip speed for leverage. The
            // step and two arms still drive the edge at very close range.
            const kinetic = 0.44 + 0.56 * m.clamp(edge_speed / 17.4, 0.37, 1.37);
            const damage: f32 = if (thrust) 39 else (45 + 54 * p.power) * kinetic + (if (p.riposte) @as(f32, 49) else 0);
            const force: f32 = if (thrust) 12 else (23 + 23 * p.power) * kinetic;
            w.boss.hit(w, damage, force, at, .steel);
            if (!thrust) p.omega *= 1 - 0.34 * lever;
            w.frozen = if (thrust) 0.021 else 0.025 + p.power * 0.031;
            p.push = p.push.sub(p.face.mul(77));
            return;
        }
    }
    pub fn act(p: *Player, w: *World, input: u32, pressed: u32, stick: Vec) void {
        p.clock += dt;
        inline for (.{ &p.invincible, &p.recovery, &p.ice_cd, &p.storm_cd, &p.roll_cd, &p.spell_delay, &p.counter }) |timer| timer.* = @max(0, timer.* - dt);
        p.recoil = @max(0, p.recoil - dt * 4.2);
        p.recoil_tilt += (p.recoil - p.recoil_tilt) * 0.236;
        if (p.recovery == 0 and p.action != .guard and p.action != .swing and p.action != .roll and (p.mage or p.action != .charge)) p.stamina = @min(100, p.stamina + 34 * dt);
        if (p.spell_delay == 0) p.mana = @min(100, p.mana + 15.5 * dt);
        const aim = w.boss.pos.sub(p.pos).flat();
        const target_dir = if (aim.length() > 2) aim.unit() else p.face;
        const motion = target_dir.mul(stick.z).add(target_dir.right().mul(stick.x));
        if (p.action != .roll and p.action != .hurt) {
            // A swing only tracks slightly after leaving the guard.
            const tracking: f32 = switch (p.action) {
                .swing, .thrust => if (p.clock < 0.12 or p.clock > 0.32) 5.6 else 1.64,
                .charge, .guard => 6.2,
                else => 12,
            };
            p.face = p.face.turn(target_dir, tracking * dt);
        }
        p.decide(w, input, pressed, motion);
        p.attack(w, input);
        const mobility: f32 = switch (p.action) {
            .idle, .cast => 1,
            .charge => if (p.mage) 0.74 else 0.58,
            .guard => 0.64,
            .ice, .thunder, .thrust => 0.27,
            .swing => if (p.pivoted) 0.71 else 0.27,
            else => 0.06,
        };
        const pace: f32 = if (p.mage) 316 else 350;
        const target = motion.mul(pace * mobility);
        const limit = dt * (if (p.pos.y < 0) @as(f32, 1720) else 2720);
        var speed = p.vel.flat().add(target.sub(p.vel.flat()).limited(limit));
        if (p.action == .roll) speed = p.roll_dir.mul(740 - 496 * m.ease(p.clock / 0.405));
        p.push = p.push.mul(0.931);
        const before = p.pos;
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
        // Animate the distance covered, including lunges and knockback.
        // At the parapet or against a planted boss, input alone must not
        // keep cycling the feet or making step sounds.
        const stride = p.pos.sub(before).flat().mul(1 / dt).limited(410);
        p.gait = p.gait.lerp(stride, 0.265);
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
        const wind = p.wind;
        const drive = p.drive;
        const stab_goal = if (p.action == .thrust) m.ease((t - 0.051) / 0.091) - m.ease((t - 0.192) / 0.148) else 0;
        p.extension += (stab_goal - p.extension) * 0.338;
        const stab = p.extension;
        const run = m.clamp(p.gait.dot(f) / 312, -1, 1);
        const lateral = m.clamp(p.gait.dot(f.right()) / 310, -1, 1);
        const crouch = m.sat(p.gait.length() / 315) * (6.2 - 3.6 * @sin(p.feet.progress * m.pi)) + tuck * 19 + p.fall * 39;
        const lean = 0.15 + 0.22 * run - 0.21 * wind + drive * 0.39 + stab * 0.41 - p.recoil_tilt * 0.51 + p.fall * 1.89 + 0.48 * tuck;
        // The bank is the orientation of the cutting plane about the line
        // of sight. Hands, shoulders and edge all follow a single rigid blade.
        const angle = p.angle * (1 - p.fall) + p.fall * -3.03;
        const pole = m.up.mul(@cos(p.bank)).add(f.right().mul(@sin(p.bank)));
        var blade = if (p.mage) m.axis(angle, f.yaw(-0.13)) else f.mul(@cos(angle)).sub(pole.mul(@sin(angle)));
        // Tuck the sword parallel to the axis of a roll so the full-size
        // blade clears the floor. A lateral evade uses the opposite shoulder.
        if (!p.mage and roll > 0) {
            const across_roll = p.roll_dir.right().mul(p.roll_side);
            const blend = m.ease(m.sat(tuck * 1.38));
            // Interpolate on the unit sphere so a side roll does not
            // accelerate through the middle of a large angle.
            const cos = m.clamp(blade.dot(across_roll), -1, 1);
            const tangent = across_roll.sub(blade.mul(cos));
            const sin = tangent.length();
            if (sin > 0.00001) {
                const arc = @import("std").math.atan2(sin, cos) * blend;
                blade = blade.mul(@cos(arc)).add(tangent.mul(@sin(arc) / sin));
            }
        }
        const across = blade.dot(f.right());
        const twist = if (p.mage) -0.26 + wind * 0.31 else across * 0.62 + p.side * wind * 0.28 - stab * 0.48;
        s.face = f;
        s.chest = f.yaw(twist);
        const shift = @sin(p.feet.progress * m.pi) * 2.5 * (if (p.feet.moving_right) @as(f32, -1) else 1);
        s.hip = p.pos.local(f, shift, -69 + crouch + wind * 5 + drive * 5, -2 * wind + 3 * drive);
        s.neck = s.hip.local(f, lateral * 6, -@cos(lean) * (45 + breath * 1.5 - 9 * tuck), @sin(lean) * 45);
        s.head = s.neck.local(f, 0, -16, 4 + 10 * lean);
        s.roll = if (p.mage) 0 else m.ease(roll) * m.pi * 2;
        s.nod = lean * 0.58 - 0.22 + breath * 0.023;
        s.legs(&p.feet, p.pos, p.gait, false, tuck);
        const reach = 24 + 11 * drive + 14 * stab - 7 * wind - 9 * tuck + 4 * p.brace;
        const offset = if (p.mage) @as(f32, 14) else across * 20 + p.side * (wind * 14 + 25 * p.brace) + stab * 6;
        const grip = s.neck.local(f, offset, 19 + 11 * drive - 25 * wind - 7 * stab - 6 * p.brace, reach);
        s.edge = if (p.mage) m.axis(angle + m.pi * 0.5, f.yaw(-0.13)) else f.mul(-@sin(angle)).sub(pole.mul(@cos(angle))).mul(p.side);
        if (!p.mage and roll > 0) {
            const edge = s.edge.lerp(m.up, m.ease(tuck * 1.5));
            s.edge = edge.sub(blade.mul(edge.dot(blade))).unit();
        }
        s.arms(grip, blade, if (p.mage) 86 else 127, if (p.mage) 14 else 9.6, false);
    }
};
