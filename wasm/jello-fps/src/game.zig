const m = @import("math.zig");
const Vec = m.Vec;
const v = m.v;
const num = m.num;
const arena = @import("arena.zig");
const soft = @import("soft.zig");
const Ray = @import("hit.zig").Ray;
const fx = @import("effects.zig");
const mesh = @import("mesh.zig");

pub const capacity = 12;
const final_wave = 5;
const seal_delay = 2.6;
const focus_seconds = 3.0;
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

    fn spawn(t: *Target, pos: Vec, color: u8, radius: f32, hp: u8, speed: f32, yaw: f32, pitch: f32) void {
        t.active = true;
        t.hp = hp;
        t.color = color;
        t.speed = speed;
        t.seal = 0;
        t.flash = 0;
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
        const progress = m.clamp((body.center.z + 4) / 14, 0, 1);
        const sway: f32 = if (t.color == 2) 1.85 else 0.72;
        const x = (1 - 0.88 * progress) * (t.lane + sway * @sin(time * 1.9 + t.phase));
        const accel = v(
            m.clamp((x - body.center.x) * 7 - body.speed.x * 3.2, -13, 13),
            -arena.gravity,
            m.clamp((t.speed - body.speed.z) * 2.9, -15, 15),
        );
        body.integrate(accel, 5.15 + 1.68 * @sin(time * 2.1 + t.phase));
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
        self.targets[0].spawn(v(0, 1.5, -1.5), 1, 0.95, 3, 1.16, 0.44, -0.23);
        self.targets[1].spawn(v(-4.4, 2.3, -5.25), 2, 0.79, 2, 1.65, -0.58, 0.31);
        self.targets[2].spawn(v(4.9, 1.9, -7.75), 3, 1.08, 4, 1.12, 0.63, -0.19);
        self.remaining = 2;
        self.next = 3;
    }

    fn spawn(self: *Game) void {
        for (self.targets) |*t| {
            if (t.active) continue;
            const w = num(self.wave);
            const roll = self.rng.random();
            const kind: u8 = if (roll < 0.34) 2 else if (roll < 0.6) 3 else 1;
            const base = 1.06 + w * 0.39;
            const speed = base * @as(f32, if (kind == 2) 1.42 else if (kind == 3) 0.86 else 1);
            const r: f32 = if (kind == 2) 0.69 else if (kind == 3) 1.12 else 0.9;
            const x = self.rng.signed() * 6.8;
            const pos = v(x, r + 0.55 + 1.6 * self.rng.random(), arena.intake + r + 0.8);
            t.spawn(pos, kind, r, if (kind == 2) 2 else if (kind == 3) 5 else 3, speed, self.rng.signed(), self.rng.signed() * 0.43);
            self.remaining -= 1;
            self.next = (2.3 - w * 0.32) * (0.83 + self.rng.random() * 0.34);
            return;
        }
    }

    fn removed(self: *Game, t: *Target, reward: u32) void {
        t.active = false;
        self.kills += 1;
        self.streak = @min(5, self.streak + 1);
        self.streak_time = 2.75;
        self.last_points = reward * self.streak;
        self.score += self.last_points;
        self.alert = 0.72;
        self.hitstop = 0.048;
        self.event |= if (t.seal > 0) @as(u16, Event.glass) else Event.pop;
        fx.burst(t.body.center, t.body.speed.mul(0.35), 44, if (t.seal > 0) 4 else num(t.color), t.body.radius * 1.32);
    }

    fn shatter(self: *Game, t: *Target) void {
        const origin = t.body.center;
        self.removed(t, 175);
        fx.shockwave(origin, blast, &self.player);
        for (self.targets) |*other| {
            if (!other.active or other.seal > 0) continue;
            const d = other.body.center.sub(origin);
            if (d.length2() > blast * blast) continue;
            const normal = d.unit();
            other.body.punch(other.body.center.sub(normal.mul(other.body.radius)), normal.mul(29));
            other.flash = 1;
            other.hp -|= 3;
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
        const eye = self.player.eye;
        const aim = self.player.forward();
        var ray = Ray{ .origin = eye, .direction = aim, .distance = 80 };
        const hit_deck = ray.deck();
        const closest = self.intersect(&ray);
        const at = ray.point();
        fx.bolt(at, seal);
        if (seal) self.seal_timer = seal_delay;
        self.pulse_delay = if (seal) 0.2 else 0.145;
        self.kick = 1;
        self.event |= if (seal) @as(u16, Event.seal) else Event.pulse;
        const t = closest orelse {
            if (hit_deck) fx.burst(at, aim.mul(-1.6), 5, 7, 0.28);
            return;
        };
        self.aim_hit = 1;
        self.event |= Event.hit;
        t.flash = 1;
        if (seal) {
            t.seal = 2.15;
            t.body.center.y = @max(t.body.center.y, 1.36 * t.body.radius);
            fx.burst(at, aim.mul(-1), 16, 4, 0.6);
        } else if (t.seal > 0) {
            self.shatter(t);
        } else {
            t.body.punch(at, aim.mul(26));
            t.hp -= 1;
            self.hitstop = 0.019;
            if (t.hp == 0) {
                self.removed(t, 100);
            } else {
                fx.burst(at, aim.mul(-2.4), 9, num(t.color), 0.54);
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
                self.remaining = 3 + 2 * self.wave;
                self.event |= Event.wave;
                self.next = 0;
            }
            return;
        }
        self.next -= soft.dt;
        if (self.remaining > 0 and self.next <= 0) self.spawn();
        self.contacts();
        var active: usize = 0;
        for (self.targets) |*t| {
            if (!t.active) continue;
            if (t.seal > 0) {
                t.flash = @max(0, t.flash - soft.dt * 4);
                if (t.seal <= soft.dt) {
                    self.removed(t, 75);
                    continue;
                }
                t.seal -= soft.dt;
            } else {
                t.tick(self.time, false);
                if (t.body.center.z >= arena.gate) {
                    t.active = false;
                    self.integrity -= 1;
                    self.damage = 1;
                    self.streak = 0;
                    self.event |= Event.breach;
                    fx.burst(t.body.center, .{}, 26, num(t.color), 1);
                    if (self.integrity == 0) {
                        self.phase = .breached;
                        return;
                    }
                    continue;
                }
            }
            active += 1;
        }
        if (active == 0 and self.remaining == 0) {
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
            if (jump and self.player.eye.y <= arena.eye_height) self.event |= Event.jump;
            self.player.move(dt, x, z, jump);
            self.seal_timer = @max(0, self.seal_timer - dt);
            self.pulse_delay = @max(0, self.pulse_delay - dt);
            self.kick = @max(0, self.kick - dt * 7.4);
            self.aim_hit = @max(0, self.aim_hit - dt * 6);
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
            if (focus) dt *= 0.24;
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
