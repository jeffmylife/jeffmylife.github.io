const m = @import("math.zig");
const Vec = m.Vec;
const v = m.v;
const n = m.num;
const arena = @import("arena.zig");
const soft = @import("soft.zig");
const Ray = @import("hit.zig").Ray;
const fx = @import("effects.zig");
const mesh = @import("mesh.zig");
const boards = @import("boards.zig");
const flight = @import("flight.zig");
pub const capacity = boards.capacity;
pub const Phase = enum(u8) { gallery, playing, clear };
pub const Event = struct {
    pub const launch = 1;
    pub const split = 2;
    pub const hit = 4;
    pub const pop = 8;
    pub const bank = 16;
    pub const portal = 32;
    pub const start = 64;
    pub const jump = 128;
    pub const focus = 256;
    pub const gold = 512;
    pub const linked = 1024;
    pub const bumper = 2048;
    pub const empty = 4096;
    pub const buds = 8192;
    pub const finale = 16384;
    pub const boost = 32768;
};

// A child reaction inherits the shot, even if the player has landed or
// sent another ball before the fuse expires.
const Credit = struct { shot: u32 = 0, banked: bool = false, boosted: bool = false };

pub const Target = struct {
    body: soft.Body = undefined,
    active: bool = false,
    pin: boards.Pin = undefined,
    fuse: f32 = 0,
    flash: f32 = 0,
    credit: Credit = .{},

    pub fn spawn(t: *Target, pin: boards.Pin, index: usize) void {
        t.* = .{ .active = true, .pin = pin };
        t.body.create(pin.home, .{}, pin.size, @sin(n(index) * 1.9 - 0.93) * 0.67, -0.32 * @cos(n(index) * 1.3));
    }

    fn tick(t: *Target, goal: Vec, time: f32, i: usize, gallery: bool) void {
        t.flash = @max(0, t.flash - soft.dt * 3.1);
        const body = &t.body;
        const delta = goal.sub(body.center);
        const strength: f32 = if (gallery) 22 else 76;
        const damping: f32 = if (gallery) 6 else 11;
        const a = delta.mul(strength).sub(body.speed.mul(damping));
        const ripple = soft.dt * (if (gallery) @as(f32, 21) else 14) * @sin(time * 3.1 + n(i) * 2.1);
        for (&body.velocity, body.p) |*vel, p| {
            const offset = p.sub(body.center);
            vel.y += ripple * offset.y;
            vel.x -= ripple * offset.x * 0.48;
            vel.* = vel.mul(0.994);
        }
        body.integrate(if (t.fuse > 0) a.mul(0.21) else a, 0);
    }
};

pub const Game = struct {
    targets: *[capacity]Target,
    player: arena.Player = .{},
    layout: boards.Layout = undefined,
    phase: Phase = .playing,
    time: f32 = 0,
    accumulator: f32 = 0,
    score: u32 = 0,
    event: u32 = 0,
    kick: f32 = 0,
    impact: f32 = 0,
    hitstop: f32 = 0,
    alert: f32 = 0,
    chain: u8 = 0,
    best_chain: u8 = 0,
    last_points: u32 = 0,
    shots: u32 = 0,
    pops: u8 = 0,
    banks: u8 = 0,
    splits: u32 = 0,
    score_shot: u32 = 0,
    last_buttons: u32 = 0,
    hold: f32 = 0,
    focusing: bool = false,
    guiding: bool = false,
    balls: [flight.count]flight.Ball = @splat(.{}),
    newest: usize = 0,
    finish: f32 = 0,
    reward: u32 = 0,
    wave: Vec = .{},
    ripple: f32 = 0,
    ring_size: f32 = 0,

    pub fn reset(self: *Game, gallery: bool, board: boards.Board, seed: u32) void {
        self.* = .{ .targets = self.targets, .layout = boards.Layout.create(board, seed) };
        for (self.targets) |*t| t.active = false;
        fx.reset();
        if (gallery) {
            self.phase = .gallery;
            self.player = .{ .eye = v(0, 2.06, 6.4), .pitch = -0.019 };
            const pins = [_]boards.Pin{
                .{ .home = v(0.18, 1.79, 1.65), .kind = .cherry, .size = 1.06 },
                .{ .home = v(2.47, 2.96, -0.21), .kind = .jade, .size = 0.72 },
                .{ .home = v(-2.1, 2.82, -1.43), .kind = .grape, .size = 0.92 },
                .{ .home = v(-2.52, 1.15, 0.06), .kind = .gold, .size = 0.52 },
            };
            for (pins, 0..) |pin, i| self.targets[i].spawn(pin, i);
        } else {
            self.player.pitch = self.layout.pitch;
            for (self.layout.pins[0..self.layout.count], 0..) |pin, i| self.targets[i].spawn(pin, i);
        }
    }

    pub fn poke(self: *Game, x: f32, y: f32) bool {
        if (self.phase != .gallery) return false;
        const dir = v(x, y, -1).unit().rotate(self.player.yaw, self.player.pitch);
        var ray = Ray{ .origin = self.player.eye, .direction = dir, .distance = 40 };
        var closest: ?*Target = null;
        for (self.targets) |*t| if (t.active and ray.intersect(&t.body)) {
            closest = t;
        };
        const t = closest orelse return false;
        t.body.punch(ray.point(), dir.mul(27));
        t.flash = 0.43;
        fx.burst(ray.point(), dir.mul(-1), 9, n(@intFromEnum(t.pin.kind)), 0.62);
        return true;
    }

    pub fn current(self: *const Game) ?*const flight.Ball {
        if (self.phase != .playing) return null;
        const ball = &self.balls[self.newest];
        if (ball.life <= 0 or ball.shard or ball.shot != self.shots) return null;
        return ball;
    }

    pub fn nearSplit(self: *const Game) u8 {
        const ball = self.current() orelse return 0;
        var count: u8 = 0;
        for (self.targets) |*t| {
            if (t.active and t.fuse == 0 and ball.reaches(t.body.center)) count += 1;
        }
        return count;
    }

    fn launch(self: *Game) void {
        self.shots +|= 1;
        self.kick = 1;
        self.event |= Event.launch;
        // Multiple taps can stay in play together. Only the last is steerable.
        self.newest = (self.newest + 1) % 4;
        const d = self.player.forward();
        const boost = self.player.boosted();
        if (boost) self.event |= Event.boost;
        self.balls[self.newest] = .{ .pos = self.player.eye, .dir = d, .life = flight.lifetime, .shot = self.shots, .boosted = boost, .cradle = v(0.61, -0.39, 0).rotate(self.player.yaw, self.player.pitch) };
        self.hold = 0;
    }

    fn pulse(self: *Game, pos: Vec, radius: f32) void {
        self.wave = pos;
        self.ripple = 1;
        self.ring_size = radius;
        fx.shockwave(pos, radius, &self.player);
    }

    fn split(self: *Game, bumper: ?f32) void {
        const ball = self.current() orelse {
            self.event |= Event.empty;
            return;
        };
        const radius = bumper orelse ball.splitRadius();
        const pos = ball.pos;
        const dir = ball.dir;
        self.splits +|= 1;
        self.event |= Event.split;
        self.kick = 0.43;
        self.pulse(pos, radius);
        fx.burst(pos, dir.mul(2.1), 34, 4, 1);
        const u = dir.cross(if (@abs(dir.y) < 0.9) v(0, 1, 0) else v(1, 0, 0)).unit();
        const w = dir.cross(u);
        // Inside the field each intact gel catches one ray. Beyond it the
        // remaining rays spread like a wheel and bank freely off the court.
        var destinations: [capacity]Vec = undefined;
        var used: usize = 0;
        for (self.targets) |*t| {
            if (!t.active or t.fuse > 0) continue;
            const to = t.body.center.sub(pos);
            const distance = @sqrt(to.length2());
            if (distance > radius) continue;
            destinations[used] = to.add(t.body.speed.mul(distance / 27)).unit();
            if (destinations[used].length2() < 0.5) destinations[used] = dir;
            used += 1;
        }
        for (self.balls[4..], 0..) |*ray, i| {
            const angle = (n(i) - n(used)) * 6.2831853 / @max(1, n(capacity - used));
            const out = if (i < used) destinations[i] else u.mul(@cos(angle)).add(w.mul(@sin(angle))).add(dir.mul(0.076)).unit();
            ray.* = .{ .pos = pos, .dir = out, .life = 0.82, .shard = true, .boosted = ball.boosted, .banks = ball.banks, .warped = ball.warped, .shot = ball.shot };
        }
        self.balls[self.newest].life = 0;
    }

    fn ignite(self: *Game, t: *Target, hit: Vec, dir: Vec, credit: Credit, delay: f32) void {
        if (!t.active or t.fuse > 0) return;
        t.fuse = delay;
        t.credit = credit;
        t.flash = 0.92;
        t.body.punch(hit, dir.mul(31));
        self.impact = 1;
        self.event |= Event.hit;
    }

    fn pop(self: *Game, t: *Target) void {
        const center = t.body.center;
        t.active = false;
        self.pops += 1;
        self.event |= Event.pop;
        self.chain = if (self.score_shot == t.credit.shot) self.chain + 1 else 1;
        self.score_shot = t.credit.shot;
        self.best_chain = @max(self.best_chain, self.chain);
        if (t.credit.banked) self.banks += 1;
        self.last_points = 100 * @as(u32, self.chain) + @as(u32, if (t.credit.banked) 150 else 0);
        if (t.credit.boosted) self.last_points += 100;
        self.score += self.last_points;
        self.alert = 0.88;
        self.hitstop = 0.023;
        self.reward = if (t.credit.banked) Event.bank else Event.pop;
        fx.burst(center, t.body.speed.mul(0.38), 43, n(@intFromEnum(t.pin.kind)), t.pin.size * 1.32);
        if (t.pin.kind == .gold) {
            self.event |= Event.gold;
            self.reward = Event.gold;
            self.pulse(center, 4.2);
            for (self.targets) |*other| {
                if (!other.active or other.fuse > 0) continue;
                const diff = other.body.center.sub(center);
                const d = @sqrt(diff.length2());
                if (d > 4.33) continue;
                const out = diff.unit();
                self.ignite(other, other.body.center.sub(out.mul(other.pin.size)), out, t.credit, 0.054 + d * 0.024);
            }
        }
        if (t.pin.linked) |index| {
            const other = &self.targets[index];
            if (other.active and other.fuse == 0) {
                const axis = other.body.center.sub(center).unit();
                self.ignite(other, other.body.center.sub(axis.mul(other.pin.size)), axis, t.credit, 0.167);
                fx.link(center, other.body.center);
                self.event |= Event.linked;
                self.reward = Event.linked;
            }
        }
        if (t.credit.boosted) self.reward = Event.boost;
        if (t.pin.blooms) self.bloom(t, center);
    }

    fn bloom(self: *Game, parent: *Target, center: Vec) void {
        self.event |= Event.buds;
        self.reward = Event.buds;
        self.pulse(center, 2.93);
        // Reserve the parent slot for the final bud. Overwriting it early
        // would change the source color and anchor of all later children.
        var slots: [4]*Target = undefined;
        slots[3] = parent;
        var found: usize = 0;
        for (self.targets) |*t| {
            if (t.active or t == parent) continue;
            slots[found] = t;
            found += 1;
            if (found == 3) break;
        }
        for (slots, 0..) |t, born| {
            const angle = n(born) * 1.5707963 + 0.27;
            const offset = v(@cos(angle), @sin(angle), if (born % 2 == 0) 0.43 else -0.43).unit();
            const start = center.add(offset.mul(1.06));
            var end = parent.pin.home.add(offset.mul(2.05));
            end.y = @max(end.y, arena.floor(end.x) + 1.12);
            const kind = if (born == 0) boards.Kind.gold else parent.pin.kind;
            t.* = .{ .active = true, .pin = .{ .home = end, .size = 0.72, .kind = kind } };
            t.body.create(start, offset.mul(10.6), 0.72, angle, 0.55);
        }
    }

    fn strike(self: *Game, ball: *const flight.Ball, travel: f32) void {
        for (self.targets) |*t| {
            if (!t.active or t.fuse > 0) continue;
            const delta = t.body.center.sub(ball.pos);
            const extent = t.pin.size * 1.5 + 0.31;
            const along = delta.dot(ball.dir);
            if (along < -extent or along > travel + extent) continue;
            const closest = delta.sub(ball.dir.mul(m.clamp(along, 0, travel)));
            const distance = closest.length2();
            if (distance > extent * extent) continue;
            const radius: f32 = if (ball.shard) 0.16 else 0.285;
            var ray = Ray{ .origin = ball.pos, .direction = ball.dir, .distance = travel + radius };
            const direct = ray.intersect(&t.body);
            // Cover tangential contacts and a volley starting inside a gel.
            const edge = t.pin.size + radius * 0.84;
            if (!direct and distance > edge * edge) continue;
            const at = if (direct) ray.point() else t.body.center.sub(closest.unit().mul(t.pin.size));
            self.ignite(t, at, ball.dir, .{ .shot = ball.shot, .banked = ball.banks > 0 or ball.warped, .boosted = ball.boosted }, 0.103);
        }
    }

    fn advance(self: *Game, ball: *flight.Ball) void {
        ball.remember();
        ball.life -= soft.dt;
        var left = soft.dt * (if (ball.shard) @as(f32, 27) else flight.speed);
        // The lens bends whole balls. A split releases the captive rays on
        // straight tangents, so highlighted gels stay in reach.
        if (!ball.shard) ball.dir = flight.bend(self.layout.id, ball.pos, ball.dir, left);
        for (0..4) |_| {
            const track = flight.trace(self.layout.id, ball.pos, ball.dir, left);
            self.strike(ball, track.length);
            ball.pos = ball.pos.add(ball.dir.mul(track.length));
            if (track.kind == .none) break;
            left -= track.length;
            ball.remember();
            track.bounce(&ball.pos, &ball.dir);
            if (track.kind == .portal) {
                ball.warped = true;
                ball.length = 0;
                self.event |= Event.portal;
                self.pulse(ball.pos, 2.27);
            } else {
                ball.banks +|= 1;
                if (!ball.shard) {
                    self.event |= Event.bank;
                    fx.burst(ball.pos, ball.dir.mul(2), 9, 4, 0.66);
                    self.pulse(ball.pos, 1.8);
                }
                if (track.kind == .bumper) {
                    self.event |= Event.bumper;
                    if (!ball.shard and ball.shot == self.shots) {
                        // The bumper emits the volley from its centre so its own
                        // solid surface cannot reflect the rays back toward the player.
                        ball.pos = ball.pos.sub(track.normal.mul(boards.bumper_radius + 0.002));
                        // The forward bumper reaches the two outside wings.
                        // The back pair each cover one half of the court.
                        self.split(if (@abs(ball.pos.x) < 0.1) 7.68 else 6.48);
                        return;
                    }
                }
            }
        }
    }

    fn tick(self: *Game) void {
        self.time += soft.dt;
        fx.tick(soft.dt);
        if (self.phase == .gallery) {
            for (self.targets, 0..) |*t, i| {
                if (!t.active) continue;
                const a = self.time * 1.4 + n(i) * 2.35;
                t.tick(t.pin.home.add(v(0.12 * @sin(a * 0.8), 0.21 * @sin(a), 0.14 * @cos(a * 0.7))), self.time, i, true);
            }
            return;
        }
        for (&self.balls) |*ball| if (ball.life > 0) {
            self.advance(ball);
        };
        var live = false;
        for (self.targets, 0..) |*t, i| {
            if (!t.active) continue;
            const goal = self.layout.destination(i, t.pin.home, self.time);
            t.tick(goal, self.time, i, false);
            if (t.fuse > 0) {
                t.fuse -= soft.dt;
                if (t.fuse <= 0) self.pop(t);
            }
            live = live or t.active;
        }
        if (!live and self.pops > 0) {
            for (self.targets) |*t| if (t.active) return;
            self.phase = .clear;
            self.event |= Event.finale;
            self.finish = 1;
            self.focusing = false;
            self.guiding = false;
        }
    }

    pub fn pressedSinceLastFrame(self: *const Game, buttons: u32) u32 {
        // The upper byte latches taps that began and ended between frames.
        return (buttons & ~self.last_buttons) | (buttons >> 8);
    }

    pub fn step(self: *Game, elapsed: f32, x: f32, z: f32, yaw: f32, pitch: f32, buttons: u32) void {
        self.event = 0;
        var dt = m.clamp(elapsed, 0, 0.1);
        self.kick = @max(0, self.kick - dt * 6.2);
        self.impact = @max(0, self.impact - dt * 5.1);
        self.ripple = @max(0, self.ripple - dt * 2.34);
        self.alert = @max(0, self.alert - dt);
        if (self.phase == .playing) {
            const pressed = self.pressedSinceLastFrame(buttons);
            self.last_buttons = buttons;
            self.player.yaw = @mod(self.player.yaw + yaw + 3.14159265, 6.2831853) - 3.14159265;
            self.player.pitch = m.clamp(self.player.pitch + pitch, -1.49, 1.49);
            const jump = pressed & 8 != 0;
            if (jump and self.player.grounded()) self.event |= Event.jump;
            self.player.move(dt, x, z, jump);
            if (pressed & 1 != 0) self.launch();
            if (pressed & 2 != 0) self.split(null);
            self.hold = if (buttons & 1 != 0) self.hold + dt else 0;
            self.guiding = self.hold > 0.135 and self.current() != null;
            if (self.guiding) {
                // While held, drag bends the velocity. Release to let the ball
                // continue on its last tangent, including after a rebound.
                const b = &self.balls[self.newest];
                const change = v(yaw, pitch, 0).rotate(self.player.yaw, self.player.pitch);
                b.dir = b.dir.add(change.mul(2.8)).unit();
            }
            const slow = buttons & 4 != 0;
            if (slow and !self.focusing) self.event |= Event.focus;
            self.focusing = slow;
            const stop = @min(self.hitstop, dt);
            self.hitstop -= stop;
            dt -= stop;
            if (slow) dt *= 0.19 else if (self.guiding) dt *= 0.42;
        } else if (self.phase == .clear) {
            self.finish = @max(0, self.finish - dt);
            self.time += dt * 0.48;
            fx.tick(dt * 0.48);
            return;
        } else dt *= 0.66;
        self.accumulator += dt;
        while (self.accumulator >= soft.dt) {
            self.accumulator -= soft.dt;
            self.tick();
            if (self.phase == .clear) break;
        }
    }

    pub fn solids(self: *const Game, stream: *mesh.Stream) void {
        for (self.targets, 0..) |*t, i| {
            if (t.active) mesh.liquid(stream, &t.body, n(@intFromEnum(t.pin.kind)) + n(i + 1) * 10, t.flash);
        }
        if (self.phase == .gallery) {
            var rng = m.Rng{ .seed = 3721 };
            for (self.targets[0..4]) |*t| {
                for (0..19) |i| {
                    const direction = rng.direction();
                    const a = self.time * 0.84 + n(i);
                    const size = rng.random();
                    const pos = t.body.center.add(direction.mul(t.body.radius * (1.29 + 0.71 * rng.random() + 0.07 * @sin(a))));
                    if (pos.y > 0.1) fx.droplet(stream, pos, .{}, 0.015 + 0.098 * size * size, n(@intFromEnum(t.pin.kind)));
                }
            }
        }
        fx.packDrops(stream);
    }
};
