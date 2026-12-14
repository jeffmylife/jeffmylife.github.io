const m = @import("math.zig");
const Vec = m.Vec;
const v = m.v;
const num = m.num;
const arena = @import("arena.zig");
const soft = @import("soft.zig");
const Ray = @import("hit.zig").Ray;
const fx = @import("effects.zig");
const mesh = @import("mesh.zig");
const storm = @import("storm.zig");

pub const capacity = 12;
pub const crown_hp = 42;
pub const critical_radius = 0.405;
const final_wave = 5;
const seal_delay = 2.6;
const focus_seconds = 3.0;
const focus_rate = 0.24;
const blast = 5.5;
pub const Phase = enum(u8) { gallery, playing, breached, clear };
pub const Event = struct {
    pub const pulse = 1;
    pub const seal = 2;
    pub const hit = 4;
    pub const pop = 8;
    pub const glass = 16;
    pub const breach = 32;
    pub const wave = 64;
    pub const jump = 128;
    pub const focus = 256;
    pub const core = 512;
    pub const warning = 1024;
    pub const impact = 2048;
    pub const dodge = 4096;
    pub const sweep = 8192;
    pub const crown = 16384;
    pub const armor = 32768;
};

pub const Target = struct {
    body: soft.Body = undefined,
    active: bool = false,
    color: u8 = 1,
    hp: u8 = 0,
    seal: f32 = 0,
    flash: f32 = 0,
    speed: f32 = 0,
    phase: f32 = 0,
    lane: f32 = 0,
    anchor: Vec = .{},
    age: f32 = 0,

    pub fn core(self: *const Target) Vec {
        const center = self.body.center;
        if (self.color != 0) return center;
        // The armored carrier's core travels through its gel. This position
        // is published with the target so the shader and hit test agree.
        const a = self.age * 2.14;
        return center.add(v(0.53 * @sin(a), 0.37 * @sin(1.74 * a), 0.17 * @cos(a)).mul(self.body.radius));
    }

    fn spawn(t: *Target, pos: Vec, color: u8, radius: f32, hp: u8, speed: f32, yaw: f32, pitch: f32) void {
        t.active = true;
        t.hp = hp;
        t.color = color;
        t.speed = speed;
        t.seal = 0;
        t.flash = 0;
        t.age = 0;
        t.lane = pos.x;
        t.phase = yaw * 5;
        t.anchor = pos;
        t.body.create(pos, v(0, 0, speed), radius, yaw, pitch);
    }

    fn tick(t: *Target, time: f32, gallery: bool) void {
        const body = &t.body;
        t.flash = @max(0, t.flash - soft.dt * 4);
        if (gallery) {
            // The attract screen suspends the same bodies in three weak
            // springs. Opposing forces on the top and bottom agitate the gel.
            const a = time * 1.65 + t.phase;
            const goal = t.anchor.add(v(0.085 * @sin(a * 0.7), 0.16 * @sin(a), 0.09 * @cos(a * 0.66)));
            const force = goal.sub(body.center).mul(22).sub(body.speed.mul(6));
            const wobble = 15 * @sin(2.1 * a) * soft.dt;
            for (&body.velocity, body.p) |*vel, p| {
                const offset = p.sub(body.center);
                vel.y += wobble * offset.y;
                vel.x += 0.34 * wobble * offset.x;
                vel.* = vel.mul(0.991);
            }
            body.integrate(force, 0);
            return;
        }
        // Steering is an acceleration, so hits can knock a runner off course.
        t.age += soft.dt;
        const p = body.center;
        const boss = t.color == 0;
        const skater = t.color == 2;
        const airborne = t.color == 3;
        // Stay in the entrance channel until clear of the pylons. Beyond
        // them the skaters cut across, while the fliers bank above the deck.
        const progress = m.clamp((p.z + 0.8) / 9, 0, 1);
        const a = t.age * (if (skater) @as(f32, 3.15) else 1.93) + t.phase;
        const sway: f32 = if (boss) 0.82 else if (skater) 1.38 else 0.94;
        const x = t.lane * (1 - progress * (if (skater) @as(f32, 1.25) else 0.63)) +
            (sway + progress * 1.56) * @sin(a);
        const altitude = if (boss) 3.45 + @sin(a) * 1.02 else 3.22 + 1.46 * @sin(a * 1.3);
        const z_speed = if (skater) t.speed * (1.0 + 0.55 * @cos(a)) else t.speed;
        const accel = v(
            m.clamp((x - p.x) * 14 - body.speed.x * 4.5, -23, 23),
            if (airborne or boss)
                (altitude + arena.floor(p.x) - p.y) * 17 - 4.1 * body.speed.y
            else
                -arena.gravity,
            m.clamp((z_speed - body.speed.z) * 4.2, -22, 22),
        );
        body.integrate(accel, if (airborne or boss) 0 else if (skater) 3.6 else 5.44 + 1.67 * @sin(a));
    }
};

pub const Game = struct {
    targets: *[capacity]Target,
    player: arena.Player = .{},
    rng: m.Rng = .{ .seed = 1812 },
    phase: Phase = .playing,
    time: f32 = 0,
    accumulator: f32 = 0,
    score: u32 = 0,
    wave: u8 = 1,
    integrity: u8 = 5,
    remaining: u8 = 0,
    intermission: f32 = 0,
    next: f32 = 0,
    streak: u8 = 0,
    streak_time: f32 = 0,
    event: u16 = 0,
    pulse_delay: f32 = 0,
    seal_timer: f32 = 0,
    focus: f32 = 1,
    focusing: bool = false,
    exhausted: bool = false,
    hitstop: f32 = 0,
    aim_hit: f32 = 0,
    kick: f32 = 0,
    damage: f32 = 0,
    alert: f32 = 0,
    last_points: u32 = 0,
    kills: u8 = 0,
    storm: storm.Storm = .{},
    critical: f32 = 0,
    cores: u16 = 0,
    shots: u16 = 0,
    hits: u16 = 0,
    dodges: u16 = 0,
    evade_time: f32 = 0,
    last_damage: u8 = 0,
    deflected: f32 = 0,

    pub fn reset(self: *Game, gallery: bool) void {
        self.* = .{ .targets = self.targets };
        for (self.targets) |*t| t.active = false;
        fx.reset();
        if (gallery) {
            self.phase = .gallery;
            self.player = .{ .eye = v(0, 1.88, 6.4), .yaw = 0, .pitch = -0.026 };
            self.targets[0].spawn(v(0.1, 1.68, 1.72), 1, 1.03, 3, 0, -0.58, -0.28);
            self.targets[1].spawn(v(2.74, 1.05, -0.89), 2, 0.74, 2, 0, 0.69, 0.36);
            self.targets[2].spawn(v(-2.55, 2.75, -1.87), 3, 0.87, 4, 0, 0.42, -0.41);
            return;
        }
        self.targets[0].spawn(v(0, 1.5, -1.5), 1, 0.95, 4, 1.42, 0.44, -0.23);
        self.targets[1].spawn(v(-6.65, 2.72, -2.54), 2, 0.77, 3, 1.59, -0.58, 0.31);
        self.targets[2].spawn(v(6.32, 3.42, -4.16), 3, 0.99, 6, 1.4, 0.63, -0.19);
        self.remaining = 2;
        self.next = 4.1;
    }

    fn spawn(self: *Game) void {
        for (self.targets) |*t| {
            if (t.active) continue;
            const w = num(self.wave);
            const index = waveSize(self.wave) - self.remaining;
            // Alternating sides in volleys, with an occasional middle runner.
            const lanes = [_]f32{ -1, 1, 0, 1, -1, 0, -1, 1, 0, 1 };
            const side = lanes[(index + self.wave) % lanes.len];
            const boss = self.wave == final_wave and index == 0;
            const roll = self.rng.random();
            const kind: u8 = if (boss) 0 else if (roll < 0.37) 2 else if (roll < 0.66) 3 else 1;
            const base = 1.52 + w * 0.47;
            const speed = if (boss) 1.37 else base * @as(f32, if (kind == 2) 1.36 else if (kind == 3) 0.92 else 1);
            const r: f32 = switch (kind) {
                0 => 1.66,
                2 => 0.69,
                3 => 1.0,
                else => 0.9,
            };
            const hp: u8 = switch (kind) {
                0 => crown_hp,
                2 => 3,
                3 => 6,
                else => 4,
            };
            const x = if (boss) 0 else side * 7.25 + self.rng.signed() * 0.5;
            const y = arena.floor(x) + r + 0.54 + 1.51 * self.rng.random();
            const pos = v(x, y, arena.intake + r + 0.9);
            t.spawn(pos, kind, r, hp, speed, self.rng.signed(), self.rng.signed() * 0.43);
            if (boss) self.event |= Event.crown;
            self.remaining -= 1;
            const group: u8 = if (self.wave < 3) 2 else if (self.wave < 5) 3 else 4;
            self.next = if ((index + 1) % group == 0) 3.54 - w * 0.25 else 0.76 - w * 0.076;
            return;
        }
    }

    fn waveSize(wave: u8) u8 {
        return 2 + 3 * wave;
    }

    fn removed(self: *Game, t: *Target, reward: u32) void {
        t.active = false;
        self.kills += 1;
        self.streak = @min(5, self.streak + 1);
        self.streak_time = 2.75;
        self.last_points = (if (t.color == 0) @as(u32, 900) else reward) * self.streak;
        self.score += self.last_points;
        self.alert = 0.72;
        self.hitstop = 0.048;
        self.event |= if (t.seal > 0) @as(u16, Event.glass) else Event.pop;
        fx.burst(t.body.center, t.body.speed.mul(0.35), 44, if (t.seal > 0) 4 else num(t.color), t.body.radius * 1.32);
    }

    fn shatter(self: *Game, t: *Target) void {
        const origin = t.body.center;
        if (t.color == 0 and t.hp > 7) {
            // The Crown sheds a glass layer. A single seal can't end the fight.
            t.hp -= 7;
            t.seal = 0;
            self.event |= Event.glass;
            fx.burst(origin, .{}, 32, 4, 2.1);
        } else {
            self.removed(t, 175);
        }
        fx.shockwave(origin, blast, &self.player);
        for (self.targets) |*other| {
            if (other == t or !other.active or other.seal > 0) continue;
            const d = other.body.center.sub(origin);
            if (d.length2() > blast * blast) continue;
            const normal = d.unit();
            other.body.punch(other.body.center.sub(normal.mul(other.body.radius)), normal.mul(29));
            other.flash = 1;
            other.hp -|= 4;
            if (other.hp == 0) self.removed(other, 125);
        }
    }

    fn intersect(self: *Game, ray: *Ray) ?*Target {
        var closest: ?*Target = null;
        for (self.targets) |*t| {
            if (t.active and ray.intersect(&t.body, t.seal > 0)) closest = t;
        }
        return closest;
    }

    // The gallery camera has an off-axis projection to leave room for the
    // menu. JS undoes that projection before passing a view-space direction.
    pub fn poke(self: *Game, x: f32, y: f32) bool {
        if (self.phase != .gallery) return false;
        const aim = v(x, y, -1).unit().rotate(self.player.yaw, self.player.pitch);
        var ray = Ray{ .origin = self.player.eye, .direction = aim, .distance = 40 };
        const t = self.intersect(&ray) orelse return false;
        t.body.punch(ray.point(), aim.mul(21));
        t.flash = 0.34;
        return true;
    }

    fn fire(self: *Game, seal: bool) void {
        self.shots +|= 1;
        const eye = self.player.eye;
        const aim = self.player.forward();
        var ray = Ray{ .origin = eye, .direction = aim, .distance = 80 };
        const hit_deck = ray.deck();
        const closest = self.intersect(&ray);
        const at = ray.point();
        fx.bolt(at, seal);
        if (seal) self.seal_timer = seal_delay;
        self.pulse_delay = if (seal) 0.2 else 0.169;
        self.kick = 1;
        self.event |= if (seal) @as(u16, Event.seal) else Event.pulse;
        const t = closest orelse {
            self.streak = 0;
            if (hit_deck) fx.burst(at, aim.mul(-1.6), 5, 7, 0.28);
            return;
        };
        self.hits +|= 1;
        self.aim_hit = 1;
        self.event |= Event.hit;
        t.flash = 1;
        if (seal) {
            t.seal = 2.15;
            t.body.center.y = @max(t.body.center.y, arena.floor(t.body.center.x) + 1.36 * t.body.radius);
            fx.burst(at, aim.mul(-1), 16, 4, 0.6);
        } else if (t.seal > 0) {
            self.shatter(t);
        } else {
            // Test only after the shell intersection, so cover and foreground
            // targets still block the core. Match the luminous inner volume.
            const delta = t.core().sub(eye);
            const radius = t.body.radius * critical_radius;
            const core = delta.sub(aim.mul(@max(0, aim.dot(delta)))).length2() <= radius * radius;
            if (core) {
                self.critical = 0.37;
                self.cores +|= 1;
                self.focus = @min(1, self.focus + (if (self.focusing) @as(f32, 0.022) else 0.065));
                self.event |= Event.core;
                self.deflected = 0;
            } else if (t.color == 0) {
                t.body.punch(at, aim.mul(10));
                t.flash = 0.21;
                self.critical = 0;
                self.deflected = 0.48;
                self.event |= Event.armor;
                fx.burst(at, aim.mul(-3.8), 9, 7, 0.65);
                return;
            }
            t.body.punch(at, aim.mul(if (core) 28 else 22));
            t.hp -|= if (core) @as(u8, 3) else 1;
            self.hitstop = 0.019;
            if (t.hp == 0) {
                self.removed(t, if (core) 165 else 100);
            } else {
                fx.burst(at, aim.mul(-2.4), if (core) 14 else 8, num(t.color), 0.54);
            }
        }
    }

    // Pairwise contact forces couple the bodies when lanes converge. Their
    // deformation and rebound are still integrated at the node level.
    fn contacts(self: *Game) void {
        for (self.targets, 0..) |*a, i| {
            if (!a.active) continue;
            for (self.targets[i + 1 ..]) |*b| {
                if (!b.active) continue;
                const diff = a.body.center.sub(b.body.center);
                const r = a.body.radius + b.body.radius;
                const d2 = diff.length2();
                if (d2 >= r * r or d2 < 0.0001) continue;
                const n = diff.unit();
                const impulse = n.mul((r - @sqrt(d2)) * 2.5);
                if (a.seal == 0) a.body.punch(a.body.center.sub(n.mul(a.body.radius)), impulse);
                if (b.seal == 0) b.body.punch(b.body.center.add(n.mul(b.body.radius)), impulse.mul(-1));
            }
        }
    }

    fn damageGate(self: *Game, cause: u8, amount: u8) void {
        self.integrity -|= amount;
        self.last_damage = cause;
        self.damage = 1;
        self.streak = 0;
        self.event |= Event.breach;
        if (self.integrity == 0) self.phase = .breached;
    }

    // The player jumps in real time, even when the storm is slowed. Account
    // for the remaining focus charge and the brief pause on a hit.
    fn secondsUntil(self: *const Game, duration: f32) f32 {
        const slow = if (self.focusing) @min(self.focus * focus_seconds, duration / focus_rate) else 0;
        return self.hitstop + duration + slow * (1 - focus_rate);
    }

    pub fn arrival(self: *const Game) f32 {
        const hazard = &self.storm;
        if (!hazard.pending()) return -1;
        if (hazard.phase == .mark) return self.secondsUntil(hazard.clock);
        const start = @max(0, hazard.clock);
        const z = self.player.eye.z;
        const speed = self.player.velocity.z;
        if (@abs(speed) < 0.1)
            return self.secondsUntil(start + (z - hazard.point.z) / hazard.pace);
        // Find where the player and wave meet, including a change in speed
        // when focus expires or the player reaches either end of the deck.
        var low: f32 = start;
        var high = start + (arena.back_limit - hazard.point.z) / hazard.pace;
        for (0..10) |_| {
            const mid = (low + high) * 0.5;
            const predicted = m.clamp(z + speed * self.secondsUntil(mid), arena.front_limit, arena.back_limit);
            if (predicted > hazard.point.z + hazard.pace * (mid - start)) low = mid else high = mid;
        }
        return self.secondsUntil(high);
    }

    fn weather(self: *Game) void {
        const result = self.storm.tick(self.wave, self.player.eye);
        switch (result) {
            .none => return,
            .warning => {
                self.event |= if (self.storm.phase == .mark) @as(u16, Event.warning) else Event.sweep;
                return;
            },
            .hit => self.damageGate(if (self.storm.phase == .sweep) 2 else 1, 1),
            .evade => {
                self.dodges +|= 1;
                self.evade_time = 0.72;
                self.focus = @min(1, self.focus + 0.28);
                self.event |= Event.dodge;
            },
        }
        if (self.storm.phase != .discharge) return;
        self.event |= Event.impact;
        const point = self.storm.point;
        fx.burst(point, v(0, 3.5, 0), 38, 7, 1.32);
        if (self.integrity == 0) return;
        // The marked column also fries payloads. Lead a group into it.
        for (self.targets) |*t| {
            if (!t.active) continue;
            const d = t.body.center.sub(point);
            if (d.x * d.x + d.z * d.z > storm.radius * storm.radius) continue;
            t.hp -|= 8;
            t.flash = 1;
            if (t.hp == 0) self.removed(t, 225);
        }
    }

    fn tick(self: *Game) void {
        self.time += soft.dt;
        if (self.phase == .gallery) {
            for (self.targets[0..3]) |*t| t.tick(self.time, true);
            return;
        }
        fx.tick(soft.dt);
        if (self.intermission > 0) {
            self.intermission -= soft.dt;
            if (self.intermission <= 0) {
                self.wave += 1;
                self.remaining = waveSize(self.wave);
                self.storm = .{ .clock = if (self.wave == 2) 2.25 else 1.3 };
                self.event |= Event.wave;
                self.next = 0;
            }
            return;
        }
        self.next -= soft.dt;
        if (self.remaining > 0 and self.next <= 0) self.spawn();
        self.weather();
        if (self.phase == .breached) return;
        self.contacts();
        var active: usize = 0;
        for (self.targets) |*t| {
            if (!t.active) continue;
            if (t.seal > 0) {
                t.flash = @max(0, t.flash - soft.dt * 4);
                if (t.seal <= soft.dt and t.color == 0) {
                    t.seal = 0;
                    active += 1;
                    continue;
                } else if (t.seal <= soft.dt) {
                    self.removed(t, 75);
                    continue;
                }
                t.seal -= soft.dt;
            } else {
                t.tick(self.time, false);
                if (t.body.center.z >= arena.gate) {
                    t.active = false;
                    self.damageGate(if (t.color == 0) 3 else 0, if (t.color == 0) 5 else 1);
                    fx.burst(t.body.center, .{}, 26, num(t.color), 1);
                    if (self.phase == .breached) return;
                    continue;
                }
            }
            active += 1;
        }
        if (active == 0 and self.remaining == 0 and !self.storm.pending() and self.storm.phase != .discharge) {
            self.storm = .{};
            if (self.wave == final_wave) {
                self.phase = .clear;
            } else {
                self.intermission = 2.25;
                self.focus = 1;
            }
        }
    }

    pub fn step(self: *Game, elapsed: f32, x: f32, z: f32, yaw: f32, pitch: f32, buttons: u32) void {
        self.event = 0;
        if (self.phase == .breached or self.phase == .clear) return;
        var dt = m.clamp(elapsed, 0, 0.1);
        if (self.phase == .playing) {
            self.player.yaw = @mod(self.player.yaw + yaw + 3.14159265, 6.2831853) - 3.14159265;
            self.player.pitch = m.clamp(self.player.pitch + pitch, -1.49, 1.49);
            const jump = buttons & 8 != 0;
            if (jump and self.player.grounded()) self.event |= Event.jump;
            self.player.move(dt, x, z, jump);
            // Free look, movement and jumping on entry. The first trigger
            // pull starts the fixed clock and arms all five waves.
            if (buttons & 16 != 0 and buttons & 3 == 0 and self.shots == 0) return;
            self.seal_timer = @max(0, self.seal_timer - dt);
            self.pulse_delay = @max(0, self.pulse_delay - dt);
            self.kick = @max(0, self.kick - dt * 7.4);
            self.aim_hit = @max(0, self.aim_hit - dt * 6);
            self.critical = @max(0, self.critical - dt);
            self.deflected = @max(0, self.deflected - dt);
            self.evade_time = @max(0, self.evade_time - dt);
            self.damage = @max(0, self.damage - dt * 1.9);
            self.alert = @max(0, self.alert - dt);
            self.streak_time = @max(0, self.streak_time - dt);
            if (self.streak_time == 0) self.streak = 0;
            if (buttons & 2 != 0 and self.seal_timer == 0) {
                self.fire(true);
            } else if (buttons & 1 != 0 and self.pulse_delay == 0) self.fire(false);
            const focus = buttons & 4 != 0 and !self.exhausted and self.focus > 0;
            if (focus and !self.focusing) self.event |= Event.focus;
            self.focusing = focus;
            if (focus) {
                self.focus = @max(0, self.focus - dt / focus_seconds);
                if (self.focus == 0) self.exhausted = true;
            } else {
                self.focus = @min(1, self.focus + dt * 0.135);
                if (self.focus >= 0.33) self.exhausted = false;
            }
            const stop = @min(self.hitstop, dt);
            self.hitstop -= stop;
            dt -= stop;
            if (focus) dt *= focus_rate;
        } else dt *= 0.62;
        self.accumulator += dt;
        while (self.accumulator >= soft.dt) {
            self.accumulator -= soft.dt;
            self.tick();
            if (self.phase == .breached or self.phase == .clear) break;
        }
    }

    pub fn pack(self: *const Game, stream: *mesh.Stream) void {
        for (self.targets, 0..) |*t, i| {
            if (!t.active) continue;
            if (t.seal > 0) {
                mesh.prism(stream, &t.body, t.flash);
            } else {
                // The tens digit group addresses a luminous core. Splinters
                // use the same optical material with no core (index zero).
                mesh.liquid(stream, &t.body, num(t.color) + num(i + 1) * 10, t.flash);
            }
        }
        if (self.phase == .gallery) {
            var rng = m.Rng{ .seed = 3721 };
            for (self.targets[0..3]) |*t| {
                for (0..19) |i| {
                    const n = rng.direction();
                    const a = self.time * 0.84 + num(i);
                    const size = rng.random();
                    const pos = t.body.center.add(n.mul(t.body.radius * (1.29 + 0.71 * rng.random() + 0.07 * @sin(a))));
                    if (pos.y > 0.1) fx.droplet(stream, pos, .{}, 0.015 + 0.098 * size * size, num(t.color));
                }
            }
        } else fx.packDrops(stream);
    }
};

pub const seal_cooldown = seal_delay;
