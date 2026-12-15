// Energy ribbons, reflections, split range, and the predicted bank path.
// These occupy the tail of the one moving buffer. No per-shot allocations.
const m = @import("math.zig");
const Vec = m.Vec;
const v = m.v;
const n = m.num;
const game = @import("game.zig");
const flight = @import("flight.zig");
const boards = @import("boards.zig");
const fx = @import("effects.zig");
const Stream = @import("mesh.zig").Stream;
const tau = 6.2831853;

const Ink = enum(u8) {
    ice = 160,
    pink,
    guides,
    gold,
    violet,
    mint,
    amber,
    orb,
    wire,
    portal,
    spine,
    spark,
    sight,
    disk,
};
const x = v(1, 0, 0);
const y = v(0, 1, 0);
const z = v(0, 0, 1);
fn ink(kind: Ink) f32 {
    return n(@intFromEnum(kind));
}

const Draw = struct {
    s: *Stream,
    eye: Vec,
    right: Vec,
    up: Vec,
    time: f32,

    fn line(c: Draw, a: Vec, b: Vec, width: f32, color: Ink, alpha: f32) void {
        const segment = b.sub(a);
        const edge = segment.cross(c.eye.sub(a)).unit().mul(width);
        c.s.quad(a.sub(edge), a.add(edge), b.add(edge), b.sub(edge), ink(color), alpha);
    }
    fn quad(c: Draw, p: Vec, u: Vec, w: Vec, color: Ink, alpha: f32) void {
        c.s.quad(p.sub(u).sub(w), p.add(u).sub(w), p.add(u).add(w), p.sub(u).add(w), ink(color), alpha);
    }
    fn spark(c: Draw, p: Vec, r: f32, color: Ink, alpha: f32) void {
        c.quad(p, c.right.mul(r), c.up.mul(r), color, alpha);
    }
    fn loop(c: Draw, p: Vec, u: Vec, w: Vec, r: f32, thickness: f32, color: Ink, shift: f32, broken: bool) void {
        const slices = 48;
        var prev = u.mul(@cos(shift)).add(w.mul(@sin(shift)));
        for (1..slices + 1) |i| {
            const t = tau * n(i) / slices + shift;
            const d = u.mul(@cos(t)).add(w.mul(@sin(t)));
            if (!broken or i % 12 < 8) {
                c.s.quad(p.add(prev.mul(r - thickness)), p.add(prev.mul(r + thickness)), p.add(d.mul(r + thickness)), p.add(d.mul(r - thickness)), ink(color), if (broken) 0.81 else 0.68);
            }
            prev = d;
        }
    }
    fn filament(c: Draw, a: Vec, b: Vec, bright: f32) void {
        var last = a;
        const motion = bright * 0.19;
        const normal = b.sub(a).cross(c.eye.sub(a)).unit();
        for (1..13) |i| {
            const f = n(i) / 12;
            const flow = f * 6.28 - c.time * 4.3;
            const drift = @sin(f * 3.14159) * (0.12 * @sin(flow) + motion * @sin(flow * 7));
            const d = a.add(b.sub(a).mul(f)).add(normal.mul(drift));
            c.line(last, d, 0.046 + bright * 0.092, .wire, 0.64 + 0.3 * @cos(flow) + bright);
            last = d;
        }
    }
    fn track(c: Draw, b: *const flight.Ball) void {
        const r: f32 = if (b.shard) 0.17 else 0.31;
        const fade = m.clamp(b.life * 8, 0, 1);
        const color: Ink = if (b.boosted) .mint else if (b.shard) .pink else if (b.banks > 0 or b.warped) .gold else .ice;
        var last = b.visible();
        const len = if (b.shard) @min(b.length, 10) else b.length;
        for (0..len) |j| {
            const prev = b.past[(b.head + flight.trail - 1 - j) % flight.trail];
            const frac = 1 - n(j) / n(len);
            c.line(last, prev, r * (frac * 0.94 + 0.11), color, frac * fade);
            last = prev;
        }
        c.spark(b.visible(), r * 2.97, if (b.shard) .spark else .orb, fade);
        if (!b.shard) c.loop(b.visible(), c.right, c.up, 0.39, 0.04, color, c.time * 1.44, true);
    }
};

pub fn solids(world: *const game.Game, s: *Stream, eye: Vec) void {
    if (world.phase == .gallery) return;
    switch (world.layout.id) {
        .pinball => for (boards.bumpers) |point| {
            fx.droplet(s, point, .{}, boards.bumper_radius, 131);
        },
        .eclipse => fx.droplet(s, boards.hub, .{}, 1.29, 132),
        else => {},
    }
    if (world.phase != .playing) return;
    for (&world.balls) |*ball| {
        if (ball.life <= 0 or ball.pos.sub(eye).length2() < 0.81) continue;
        const radius: f32 = if (ball.shard) 0.154 else 0.27;
        fx.droplet(s, ball.visible(), ball.dir.mul(3), radius * m.clamp(ball.life * 7, 0, 1), if (ball.shard) 134 else 133);
    }
}

fn guide(c: Draw, world: *const game.Game) void {
    const active = if (world.guiding or world.focusing) world.current() else null;
    var pos = if (active) |ball| ball.pos else world.player.eye;
    var dir = if (active) |ball| ball.dir else world.player.forward();
    const origin = c.right.mul(0.28).add(c.up.mul(-0.236));
    var dist: f32 = 0;
    var banks: u8 = 0;
    var last: f32 = 0;
    // Same spatial step as a live launch, including the gravity lens.
    for (0..218) |_| {
        var left: f32 = flight.speed * @import("soft.zig").dt;
        dir = flight.bend(world.layout.id, pos, dir, left);
        for (0..3) |_| {
            const track = flight.trace(world.layout.id, pos, dir, left);
            pos = pos.add(dir.mul(track.length));
            dist += track.length;
            if (track.kind == .none) break;
            c.spark(pos, 0.42, .sight, 0.68);
            if (track.kind == .bumper) return;
            track.bounce(&pos, &dir);
            left -= track.length;
            banks += 1;
            if (banks >= 2) return;
        }
        if (dist - last > 0.48) {
            last = dist;
            const angle = @cos(dist * 1.13 - c.time * 6.0);
            const k = if (active != null or banks > 0) 0 else m.clamp(1 - dist / 8, 0, 1);
            const point = pos.add(origin.mul(k * k));
            const r = m.clamp(0.0078 * @sqrt(point.sub(c.eye).length2()), 0.017, 0.145);
            if (banks > 0 or active != null or k > 0.15 or world.layout.id == .eclipse)
                c.spark(point, r, if (banks > 0) .sight else .guides, (0.54 + 0.22 * angle) * (1 - dist / 60));
        }
    }
}

fn features(c: Draw, world: *const game.Game) void {
    const time = c.time;
    switch (world.layout.id) {
        .wheel => {
            const aligned = world.nearSplit() == 8;
            c.loop(boards.hub, x, y, 3.55, if (aligned) 0.097 else 0.038, if (aligned) .mint else .violet, time * 0.49, true);
            c.loop(boards.hub, x, y, 0.8, 0.058, .mint, -time * 0.54, true);
            c.spark(boards.hub, 0.39, .sight, 0.87);
        },
        .tunnel => {
            // Two small reticles in the inlet line up with the two shelves
            // downstream. The top one is offset to account for refraction.
            for ([_]f32{ -0.21, 1.61 }, 0..) |dy, i| {
                const at = boards.entrance.add(v(0, dy, 0.045));
                const color: Ink = if (i == 0) .pink else .mint;
                c.loop(at, x, y, 0.335, 0.058, color, -time, true);
                c.spark(at, 0.145, if (i == 0) .spark else .orb, 0.87);
            }
            for ([_]Vec{ boards.entrance, boards.exit }, 0..) |center, i| {
                const u = if (i == 0) x else z;
                const color: Ink = if (i == 0) .ice else .pink;
                c.quad(center, u.mul(2.52), y.mul(2.52), .portal, if (i == 0) 1 else -1);
                c.loop(center, u, y, boards.portal_radius, 0.16, color, 0, false);
                c.loop(center, u, y, boards.portal_radius + 0.28, 0.11, color, time * 0.68, true);
                c.loop(center, u, y, boards.portal_radius - 0.24, 0.063, color, -time * 0.73, true);
            }
        },
        .pinball => for (boards.bumpers, 0..) |point, i| {
            const d = v(0, @cos(time + n(i)), @sin(time + n(i)));
            c.loop(point, x, d, 1.46, 0.11, .pink, -time, true);
            c.loop(point, c.right, c.up, 1.26, 0.068, .ice, time, true);
        },
        .eclipse => {
            const tilt = v(0, 0.31, 0.95);
            c.quad(boards.hub, x.mul(3.16), tilt.mul(3.16), .disk, 1);
            c.loop(boards.hub, c.right, c.up, 1.29, 0.18, .amber, 0, false);
            c.loop(boards.hub, x, tilt, 2.28, 0.083, .gold, time, true);
        },
        .serpent => {
            // A segmented living spine. Breaking any link opens a visible gap.
            for (1..boards.capacity) |i| {
                const a = &world.targets[i - 1];
                const b = &world.targets[i];
                if (a.active and b.active) c.line(a.body.center, b.body.center, 0.21, .spine, 0.94);
            }
        },
        else => {},
    }
    for (world.targets, 0..) |*t, i| {
        if (!t.active) continue;
        if (t.pin.linked) |j| {
            if (j > i and world.targets[j].active) c.filament(t.body.center, world.targets[j].body.center, 0);
        }
        if (t.pin.kind == .gold) {
            const b = &t.body;
            const p = b.center;
            c.loop(p, c.right, c.up, b.radius * 1.34, 0.058, .gold, time * 0.93 + n(i), true);
        }
    }
}

pub fn lights(world: *const game.Game, s: *Stream, player: *const @import("arena.zig").Player, observing: bool) void {
    const c = Draw{ .s = s, .eye = player.eye, .right = x.rotate(player.yaw, player.pitch), .up = y.rotate(player.yaw, player.pitch), .time = world.time };
    if (world.phase == .gallery) {
        const hero = world.targets[0].body.center;
        // Orbiting pinball leaves a tapered wake around the menu sculpture.
        for (0..2) |i| {
            const side: f32 = if (i == 0) 1 else -1;
            const a = world.time * 1.28 + 2.35 * n(i) - 0.72;
            const axis = v(0.92, 0.39 * side, 0);
            const u = v(-0.115 * side, 0.27, 0.96);
            var previous = hero.add(axis.mul(@cos(a) * 2.24)).add(u.mul(@sin(a) * 1.6));
            c.spark(previous, 0.357, if (i == 0) .orb else .spark, 1);
            for (1..72) |j| {
                const t = 1 - n(j) / 72;
                const p = hero.add(axis.mul(@cos(a - n(j) * 0.05) * 2.24)).add(u.mul(@sin(a - n(j) * 0.05) * 1.6));
                c.line(p, previous, 0.046 * t + 0.01, if (i == 0) .ice else .gold, t);
                previous = p;
            }
        }
        return;
    }
    for (&fx.arcs) |*arc| if (arc.life > 0) {
        c.filament(arc.start, arc.end, arc.life / 0.38);
    };
    features(c, world);
    if (world.phase != .playing) return;
    if (!observing) guide(c, world);
    for (&world.balls) |*ball| {
        if (ball.life > 0) c.track(ball);
    }
    if (observing) return;
    if (world.current()) |ball| {
        if (world.focusing or world.guiding) {
            for (world.targets) |*t| {
                if (t.active and t.fuse == 0 and ball.reaches(t.body.center))
                    c.line(ball.visible(), t.body.center, 0.026, .mint, 0.47);
            }
        }
    }
}
