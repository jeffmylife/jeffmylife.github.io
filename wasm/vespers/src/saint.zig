const m = @import("math.zig");
const rig = @import("rig.zig");
const World = @import("duel.zig").World;
const v = m.v;
const Vec = m.Vec;
const dt = m.dt;

pub const Move = enum { stalk, cleave, reap, procession, vault, litany, choir, stagger, ascend, return_cut };
pub const Element = enum { steel, flame, ice, storm };
pub const health: f32 = 2060;
const break_at: f32 = 154;
const Timing = struct { wind: f32, strike: f32, recover: f32 };

pub fn timing(move: Move) Timing {
    return switch (move) {
        .stalk => .{ .wind = 0, .strike = 0, .recover = 0 },
        .cleave => .{ .wind = 0.83, .strike = 0.245, .recover = 1.18 },
        .reap => .{ .wind = 0.74, .strike = 0.31, .recover = 0.91 },
        .procession => .{ .wind = 0.92, .strike = 0.76, .recover = 0.98 },
        .vault => .{ .wind = 0.56, .strike = 0.8, .recover = 1.32 },
        .litany => .{ .wind = 0.66, .strike = 1.12, .recover = 0.73 },
        .choir => .{ .wind = 0.75, .strike = 0.87, .recover = 0.64 },
        .stagger => .{ .wind = 0, .strike = 0, .recover = 1.88 },
        .ascend => .{ .wind = 1.26, .strike = 1.08, .recover = 0.38 },
        .return_cut => .{ .wind = 0.58, .strike = 0.283, .recover = 1.15 },
    };
}

pub const Saint = struct {
    pos: Vec = .{ .z = -327 },
    vel: Vec = .{},
    impulse: Vec = .{},
    face: Vec = .{ .z = 1 },
    hp: f32 = health,
    posture: f32 = 0,
    calm: f32 = 0,
    chill: f32 = 0,
    recoil: f32 = 0,
    flinch: f32 = 0,
    hit_side: f32 = 0,
    gait: f32 = 0,
    flash: f32 = 0,
    time: f32 = 0,
    clock: f32 = 0,
    delay: f32 = 1.52,
    action: Move = .stalk,
    last: Move = .stalk,
    origin: Vec = .{},
    target: Vec = .{},
    step_time: f32 = 0,
    phase2: bool = false,
    blaze: f32 = 0,
    turn: u32 = 0,
    strikes: u32 = 0,
    contacted: bool = false,
    active: bool = false,
    release: bool = false,
    landed: bool = false,
    deflected_at: f32 = -1,
    previous_pose: rig.Skeleton = .{},
    fall: f32 = 0,
    feet: rig.Feet = .{},
    body: rig.Skeleton = .{},

    pub fn fraction(b: *const Saint) f32 {
        return m.sat(b.posture / break_at);
    }

    pub fn hit(b: *Saint, w: *World, power: f32, weight: f32, at: Vec, element: Element) void {
        if (w.outcome != .fighting) return;
        const damage = power * (if (b.action == .stagger) @as(f32, 1.37) else 1);
        b.hp = @max(0, b.hp - damage);
        if (element == .ice) b.chill = 1.98;
        b.recoil = m.clamp(damage / 114, 0.18, 1);
        b.flash = 1;
        b.hit_side = m.clamp(at.sub(b.pos).dot(b.face.right()) / 52, -1, 1);
        b.impulse = b.face.mul(-@min(108, damage * 1.29));
        w.emit(.strike, at, if (element == .ice or element == .storm) -damage else damage);
        if (b.hp <= 0) {
            w.finish(.victory);
            return;
        }
        if (b.action != .stagger and b.action != .ascend) {
            b.calm = 1.68;
            b.posture += weight;
            if (b.posture >= break_at and b.pos.y == 0) b.begin(w, .stagger);
        }
    }
    pub fn passing(b: *const Saint) bool {
        return b.action == .procession and b.active;
    }
    fn begin(b: *Saint, w: *World, next: Move) void {
        b.action = next;
        b.origin = b.pos;
        b.clock = 0;
        b.strikes = 0;
        b.release = false;
        b.contacted = false;
        b.landed = false;
        b.deflected_at = -1;
        b.previous_pose = b.body;
        b.active = false;
        b.vel = .{};
        b.target = w.player.pos.flat();

        switch (next) {
            .stalk => {
                b.delay = (if (b.phase2) @as(f32, 0.19) else 0.36) + w.rng.next() * 0.39;
            },
            .stagger => {
                b.posture = 0;
                w.emit(.stagger, b.body.head, 1);
                w.frozen = @max(w.frozen, 0.08);
            },
            .ascend => {
                b.phase2 = true;
                b.posture = 0;
                b.chill = 0;
                w.emit(.toll, b.body.head, 2);
            },
            else => {
                b.turn += 1;
                b.last = next;
                w.emit(.tell, b.body.head, m.tag(next));
            },
        }
    }
    fn choose(b: *Saint, w: *World, dist: f32) Move {
        // Commit at the end of the approach. No inspection of player input or
        // future positions, and never immediately repeat a long-range volley.
        if (b.turn == 0) return if (dist > 354) .procession else .cleave;
        const chance = w.rng.next();
        if (dist > 426) {
            if (chance < 0.22 and b.last != .litany) return .litany;
            if (chance < 0.45 and b.last != .choir and dist < 888) return .choir;
            return if ((chance < 0.76 and b.last != .vault) or b.last == .procession) .vault else .procession;
        }
        if (b.last != .vault and chance < 0.14) return .vault;
        if (b.last != .litany and chance > 0.86) return .litany;
        if (dist > 316 and b.last != .procession and chance > 0.58) return .procession;
        if (b.last == .cleave or (chance < 0.52 and b.last != .reap)) return .reap;
        return .cleave;
    }
    fn stalk(b: *Saint, w: *World, delta: Vec) void {
        const distance = delta.length();
        b.face = b.face.turn(delta, 5.8 * dt);
        const speed = m.clamp((distance - 184) * 1.74, -56, if (b.phase2) 273 else 210);
        const lateral = @sin(b.time * 1.25) * 41;
        const intent = b.face.mul(speed).add(b.face.right().mul(lateral));
        b.vel = b.vel.add(intent.sub(b.vel).limited(967 * dt));
        b.pos = b.pos.add(b.vel.mul(dt));
        if (b.clock >= b.delay and b.face.dot(delta.unit()) > 0.7) b.begin(w, b.choose(w, distance));
    }
    fn summon(b: *Saint, w: *World, u: f32) void {
        const count: u32 = if (b.phase2) 4 else 3;
        if (b.strikes >= count or u < m.num(b.strikes) / m.num(count)) return;
        const p = &w.player;
        const i = b.strikes;
        const aim = p.pos.sub(b.pos).flat().unit();
        if (b.action == .litany) {
            const mark = p.pos.at(-1);
            w.spawn(.spear, mark, .{}, 0.746, 27);
            if (i == 0 or (i == 2 and b.phase2)) {
                for ([_]f32{ -1, 1 }) |dir| w.spawn(.spear, mark.add(aim.right().mul(212 * dir)), .{}, 0.746, 27);
            }
            if (b.phase2 and i == 1) w.spawn(.spear, mark.add(aim.mul(183)), .{}, 0.746, 27);
        } else {
            const y: f32 = if (i % 2 == 0) -56 else -104;
            const start = b.pos.at(y).add(aim.mul(@min(b.pos.planar(p.pos) * 0.54, 96)));
            const speed = 560 + m.num(i) * 46;
            w.spawn(.disc, start, aim.mul(speed), 3.3, 21);
            if (i == 0 or b.phase2) {
                for ([_]f32{ -1, 1 }) |dir| w.spawn(.disc, start, aim.yaw(dir * 0.32).mul(speed), 3.3, 21);
            }
            w.emit(.toll, start, 0.5);
        }
        b.strikes += 1;
    }
    fn contact(b: *Saint, w: *World) void {
        if (b.contacted or !b.active) return;
        const p = &w.player;
        const grip = b.body.grip;
        const tip = b.body.tip;
        const low = b.action == .reap or b.action == .return_cut;
        const head = grip.lerp(tip, 0.865);
        const rush = b.action == .procession;
        const intersects = if (rush)
            p.pos.planar(b.pos) < 99 or m.distance(p.body.hip, grip, tip) < 63
        else if (low)
            p.pos.y > -86 and (m.distance(p.body.hip, grip, tip) < 61 or m.distance(head, p.body.hip, p.body.head) < 71)
        else
            m.distance(head, p.body.hip, p.body.head) < 79 or m.distance(p.body.head, grip, tip) < 32 or m.distance(p.body.hip, grip, tip) < 38;
        if (!intersects) return;
        b.contacted = true;
        const result = p.hit(w, if (low) 25 else if (rush) 31 else 36, b.face, .cut);
        if (result == .parried) {
            b.hit(w, 44, 81, head, .steel);
            if (b.action != .stagger) {
                b.active = false;
                b.landed = true;
                // A parry stops the step at contact. Retain the fraction of the
                // arc actually reached when entering the recovery window.
                const stroke = timing(b.action);
                b.deflected_at = m.sat((b.clock - stroke.wind) / stroke.strike);
                b.clock = stroke.wind + stroke.strike;
                b.vel = .{};
                b.impulse = b.face.mul(-215);
            }
        }
    }
    fn ground(b: *Saint, w: *World) void {
        if (b.landed) return;
        b.landed = true;
        const leap = b.action == .vault;
        const point = if (leap) b.pos.add(b.face.mul(57)) else b.body.grip.lerp(b.body.tip, 0.87).flat();
        w.emit(.slam, point.at(-6), if (leap) 1.3 else 1);
        if (leap or b.phase2) w.waves(point);
        const span: f32 = if (leap) 162 else 81;
        if (!b.contacted and w.player.pos.planar(point) < span and w.player.pos.y > -86) {
            _ = w.player.hit(w, if (leap) 37 else 34, w.player.pos.sub(point).flat().unit(), .magic);
        }
    }
    pub fn act(b: *Saint, w: *World) void {
        const p = &w.player;
        const delta = p.pos.sub(b.pos).flat();
        b.time += dt;
        b.recoil = @max(0, b.recoil - dt * 4.8);
        b.flash = @max(0, b.flash - dt * 8.9);
        b.flinch += (b.recoil - b.flinch) * 0.164;
        b.calm = @max(0, b.calm - dt);
        if (b.calm == 0) b.posture = @max(0, b.posture - 14 * dt);
        b.chill = @max(0, b.chill - dt);
        const scale: f32 = if (b.chill > 0) 0.74 else 1;
        const pace: f32 = if (b.phase2 and b.action != .ascend and b.action != .stagger) 1.12 else 1;
        b.clock += dt * scale * pace;
        b.impulse = b.impulse.mul(0.926);
        b.pos = b.pos.add(b.impulse.mul(dt));
        if (!b.phase2 and b.hp < health * 0.55 and b.pos.y >= 0 and (b.action == .stalk or b.landed)) b.begin(w, .ascend);
        const move = b.action;
        const t = timing(move);
        const a = b.clock - t.wind;
        const u = m.sat(a / @max(t.strike, dt));
        b.active = false;
        if (move == .stalk) {
            b.stalk(w, delta);
        } else {
            const start = a >= 0 and !b.release;
            if (start) {
                b.release = true;
                b.origin = b.pos;
                switch (move) {
                    .procession, .vault => {
                        const range: f32 = if (move == .vault) 927 else 894;
                        const overshoot: f32 = if (move == .vault) -55 else 135;
                        b.target = b.origin.add(b.face.mul(m.clamp(delta.dot(b.face) + overshoot, 72, range))).inside(m.radius - 33);
                        w.emit(.rush, b.pos, m.tag(move));
                    },
                    .cleave, .reap, .return_cut => w.emit(.swing, b.body.grip, 2),
                    .ascend => {
                        w.emit(.change, b.body.head, 1);
                        w.waves(b.pos);
                    },
                    else => {},
                }
            }
            const old = b.pos;
            if (a < 0 and move != .stagger and move != .ascend) {
                if (move == .procession or move == .reap or move == .vault) {
                    b.pos = b.origin.sub(b.face.mul(36 * m.ease(b.clock / t.wind)));
                }
                // Follow the target during the lift only. The last part of
                // the tell and the entire striking arc are committed.
                const lock: f32 = if (move == .procession) 0.145 else if (move == .vault) 0.065 else 0.2;
                if (a < -lock) b.face = b.face.turn(delta, 3.6 * dt);
                if (move == .vault or move == .procession) {
                    const step: f32 = if (move == .vault) -55 else 135;
                    const limit: f32 = if (move == .vault) 927 else 894;
                    b.target = b.pos.add(b.face.mul(m.clamp(delta.dot(b.face) + step, 72, limit))).inside(m.radius - 33);
                }
            }
            if (a >= 0 and a <= t.strike + 0.025 and b.deflected_at < 0) {
                switch (move) {
                    .vault => {
                        b.pos = b.origin.lerp(b.target, m.ease(u));
                        b.pos.y = -4 * u * (1 - u) * 196;
                        if (u >= 0.995) b.pos.y = 0;
                    },
                    .procession => {
                        b.pos = b.origin.lerp(b.target, m.ease(u));
                        b.active = u > 0.045 and u < 0.93;
                    },
                    .cleave, .reap, .return_cut => {
                        const step: f32 = if (move == .cleave) 53 else if (move == .return_cut) 82 else 106;
                        b.pos = b.origin.add(b.face.mul(step * m.ease(u)));
                        b.active = u > (if (move == .cleave) @as(f32, 0.52) else 0.165) and u < 1;
                    },
                    .litany, .choir => b.summon(w, u),
                    else => {},
                }
            }
            if (move == .ascend) {
                if (a < -0.26) b.face = b.face.turn(delta, 1.7 * dt);
                b.blaze = m.ease((b.clock - 0.32) / 1.13);
                // The two trains open on the way up. The shock front starts
                // precisely when the feet come back to the stone.
                const lift = m.ease((b.clock - 0.16) / 0.79);
                const fall = m.ease((b.clock - (t.wind - 0.31)) / 0.31);
                b.pos.y = if (a >= 0) 0 else -131 * (lift - fall);
            }
            b.vel = b.pos.sub(old).flat().mul(1 / dt);
        }
        b.pos = b.pos.inside(m.radius - 33);
        b.gait += (m.sat(b.vel.length() / 159) - b.gait) * 0.141;
        b.step_time += b.vel.length() * dt * 0.014;
        b.pose();
        if (move == .stalk or b.action != move) return;
        b.contact(w);
        if (b.action != move or w.outcome != .fighting) return;
        if (a >= t.strike and (move == .vault or move == .cleave)) b.ground(w);
        if (move == .reap and b.phase2 and a >= t.strike + 0.08 and !b.landed) {
            b.begin(w, .return_cut);
        } else if (a > t.strike + t.recover) {
            b.begin(w, .stalk);
        }
    }

    pub fn pose(b: *Saint) void {
        const s = &b.body;
        const f = b.face;
        const t = timing(b.action);
        const wind = m.ease(b.clock / @max(dt, t.wind));
        const u = if (b.deflected_at >= 0)
            m.sat(b.deflected_at - 0.215 * m.ease((b.clock - t.wind - t.strike) / 0.19))
        else
            m.sat((b.clock - t.wind) / @max(dt, t.strike));
        const rest = m.ease(((b.clock - t.wind - t.strike) / @max(dt, t.recover) - 0.27) / 0.73);
        const hold = wind * (1 - rest);
        const breath = @sin(b.time * 2.2);
        const walk = b.gait;
        var lean: f32 = 0.2;
        var crouch: f32 = 0;
        var twist: f32 = -0.32;
        // Hand pivot in local coordinates. Yaw and pitch rotate a single rigid
        // poleaxe. Edge defines the plane of the axe head about the shaft.
        var x: f32 = 4;
        var y: f32 = 67 + 4 * breath;
        var z: f32 = 61;
        var pitch: f32 = 0.29 + 0.041 * breath;
        var yaw: f32 = 1.15;
        var bank: f32 = 0.09;
        var gaze: f32 = 0;
        switch (b.action) {
            .stalk => {
                const footfall = @sin(b.feet.progress * m.pi);
                const rock = footfall * (if (b.feet.moving_right) @as(f32, 1) else -1);
                crouch = (1 - footfall) * 12 * walk;
                lean += walk * 0.116;
                twist += 0.074 * rock * walk;
                x += @sin(b.step_time) * 10 * walk;
                pitch += @sin(b.step_time * 1.66) * walk * 0.035;
                gaze -= walk * 0.075;
            },
            .cleave => {
                const drop = m.ease(0.89 * u * u + 0.15 * u);
                lean += hold * m.mix(-0.36, 0.62, drop);
                crouch = hold * m.mix(-11, 35, drop);
                twist += hold * m.mix(0.8, -0.18, drop);
                x += hold * m.mix(27, -4, drop);
                y += hold * m.mix(-145, -24, drop);
                z += hold * m.mix(-7, -6, drop);
                yaw = m.mix(yaw, 0, hold);
                pitch = m.mix(pitch, m.mix(-2.19, 0.32, drop), hold);
                gaze = hold * m.mix(-0.45, 0.38, drop);
            },
            .reap, .return_cut => {
                const back = b.action == .return_cut;
                const level = if (back) 1 - rest else hold;
                const arc = if (back) m.mix(-1.81 - wind * 0.16, 1.81, m.ease(u)) else m.mix(1.97, -1.81, m.ease(u));
                crouch = (if (back) @as(f32, 44) else 59) * level;
                twist = m.mix(twist, arc * 0.59, level);
                lean += 0.32 * level;
                x = m.mix(x, 73 * @sin(arc * 0.74), level);
                y = m.mix(y, 93, level);
                z = m.mix(z, 82 * @cos(arc * 0.69), level);
                yaw = m.mix(yaw, arc, level);
                pitch = m.mix(pitch, 0.077, level);
                bank = m.mix(bank, if (back) m.mix(-1.36, 1.36, wind) else -1.36, level);
                gaze += level * 0.21;
            },
            .procession => {
                lean += hold * (0.21 + @sin(u * m.pi) * 0.37);
                crouch = 44 * hold + 6 * walk * @sin(2 * b.step_time);
                x += 19 * hold;
                y -= 7 * hold;
                z += m.mix(-15, 29, m.ease(u * 5)) * hold;
                yaw = m.mix(yaw, -0.045, hold);
                pitch = m.mix(pitch, 0.16, hold);
                gaze -= 0.34 * hold;
            },
            .vault => {
                const air = @sin(u * m.pi);
                const drop = m.ease((u - 0.72) / 0.28);
                crouch = hold * (63 - air * 60);
                lean += hold * (0.36 - 0.77 * air + 0.14 * drop);
                y -= hold * (18 + 102 * air);
                yaw = m.mix(yaw, 0.26, hold);
                pitch = m.mix(pitch, -1.81 + 1.98 * drop, hold);
                gaze = hold * (air * 0.5 + drop * 0.36);
            },
            .ascend => {
                const lift = m.ease((b.clock - 0.09) / 0.71);
                const land = m.ease((b.clock - (t.wind - 0.19)) / 0.24);
                const crush = land - m.ease((b.clock - t.wind - 0.19) / 0.49);
                const kneel = @sin(m.pi * m.sat(b.clock / 0.58));
                const open = (lift - land) * (1 - rest);
                lean += 0.36 * kneel - 0.53 * open + 0.61 * crush;
                crouch = 32 * kneel - 11 * open + 63 * crush;
                x += 51 * open;
                y -= 94 * open + 33 * crush;
                z -= 16 * open;
                pitch = m.mix(pitch, -1.52, open);
                yaw += 0.36 * open;
                gaze += -0.47 * open + 0.34 * crush;
            },
            .litany, .choir => {
                const high = @sin(m.pi * u);
                lean -= 0.43 * hold;
                crouch = -14 * hold;
                x += 48 * hold;
                y -= (89 + 25 * high) * hold;
                z -= 7 * hold;
                pitch = m.mix(pitch, -1.22 - 0.12 * high, hold);
                gaze -= 0.53 * hold;
            },
            .stagger => {
                const kneel = m.ease(b.clock / 0.28) * (1 - rest);
                lean += 0.76 * kneel;
                crouch = 75 * kneel;
                y -= 42 * kneel;
                gaze += 0.51 * kneel;
                pitch = m.mix(pitch, 0.12, kneel);
            },
        }
        const jolt = b.flinch * (if (b.active) @as(f32, 0.21) else 1);
        lean += b.fall * 1.15 - jolt * 0.154;
        twist += b.hit_side * jolt * 0.17;
        crouch += b.fall * 91;
        s.face = f;
        s.chest = f.yaw(twist);
        const transfer = (if (b.feet.moving_right) @as(f32, -1) else 1) * @sin(b.feet.progress * m.pi);
        s.hip = b.pos.local(f, 7 * walk * transfer, -151 + crouch, 0);
        s.neck = s.hip.local(f, -b.hit_side * jolt * 17, -@cos(lean) * (107 + 3.5 * breath), @sin(lean) * 107);
        s.head = s.neck.local(f, 0, -31 + lean * 9, 21 + lean * 23);
        s.nod = 0.05 * breath + gaze + lean * 0.24 - jolt * 0.22;
        var grip = s.neck.local(f, x, y, z);
        const dir = f.yaw(yaw);
        s.edge = m.axis(pitch + m.pi * 0.5, dir).mul(@cos(bank)).add(dir.right().mul(@sin(bank)));
        var shaft = m.axis(pitch, dir);
        const blend_time: f32 = switch (b.action) {
            .stagger, .ascend => 0.18,
            .stalk => 0,
            else => 0.118,
        };
        if (b.clock < blend_time) {
            const t0 = m.ease(b.clock / blend_time);
            const old = &b.previous_pose;
            s.hip = old.hip.lerp(s.hip, t0);
            s.neck = old.neck.lerp(s.neck, t0);
            s.head = old.head.lerp(s.head, t0);
            s.nod = m.mix(old.nod, s.nod, t0);
            s.chest = old.chest.lerp(s.chest, t0).unit();
            grip = old.grip.lerp(grip, t0);
            shaft = old.tip.sub(old.grip).unit().lerp(shaft, t0).unit();
            s.edge = old.edge.lerp(s.edge, t0).unit();
        }
        s.legs(&b.feet, b.pos, b.vel, true, b.fall);
        s.arms(grip.at(@min(-42, grip.y)), shaft, 274, 32, true);
    }
};
