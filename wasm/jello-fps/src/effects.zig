// Small, bounded pools. Overwriting the oldest particle keeps even a full
// chain reaction within the draw stream budget.
const m = @import("math.zig");
const Vec = m.Vec;
const v = m.v;
const Stream = @import("mesh.zig").Stream;
const arena = @import("arena.zig");

pub const capacity = 240;
const Drop = struct {
    p: Vec = .{},
    vel: Vec = .{},
    color: f32 = 0,
    radius: f32 = 0,
    life: f32 = 0,
};
var drops: [capacity]Drop = undefined;
var cursor: usize = 0;
var seed: m.Rng = .{ .seed = 0 };
pub var arcs: [5]struct { start: Vec, end: Vec, life: f32 } = undefined;
var ring: struct { center: Vec, age: f32, power: f32, right: Vec, up: Vec } = undefined;

// Capture every mutable emitter value, including the random stream. Trails
// and surface geometry are regenerated on demand, never recorded as video.
pub const Snapshot = struct {
    particles: @TypeOf(drops),
    index: usize,
    rng: m.Rng,
    links: @TypeOf(arcs),
    pulse: @TypeOf(ring),
    pub fn capture() Snapshot {
        return .{ .particles = drops, .index = cursor, .rng = seed, .links = arcs, .pulse = ring };
    }
    pub fn apply(self: *const Snapshot) void {
        drops = self.particles;
        cursor = self.index;
        seed = self.rng;
        arcs = self.links;
        ring = self.pulse;
    }
};

pub fn reset() void {
    @memset(&drops, .{});
    cursor = 0;
    seed.seed = 28111;
    for (&arcs) |*arc| arc.life = 0;
    ring.age = 1;
}

pub fn link(start: Vec, end: Vec) void {
    for (&arcs) |*arc| {
        if (arc.life > 0) continue;
        arc.* = .{ .start = start, .end = end, .life = 0.38 };
        return;
    }
}

pub fn shockwave(center: Vec, radius: f32, player: *const arena.Player) void {
    ring = .{
        .center = center,
        .age = 0,
        .power = radius,
        .right = v(1, 0, 0).rotate(player.yaw, player.pitch),
        .up = v(0, 1, 0).rotate(player.yaw, player.pitch),
    };
}

pub fn burst(pos: Vec, axis: Vec, count: usize, color: f32, size: f32) void {
    for (0..count) |i| {
        const d = seed.direction();
        const r = seed.random();
        drops[cursor] = .{
            .p = pos.add(d.mul(size * 0.35)),
            .vel = d.mul(1.5 + 5.4 * seed.random()).add(axis).add(v(0, 2.2, 0)),
            .color = if (i % 6 == 1) 7 else if (color == 4) 9 else color,
            .radius = size * (0.024 + (if (i % 6 == 1) @as(f32, 0.031) else 0.145) * r * r),
            .life = 0.36 + seed.random() * 0.94,
        };
        cursor = (cursor + 1) % capacity;
    }
}

pub fn tick(dt: f32) void {
    for (&arcs) |*arc| arc.life -= dt;
    ring.age += dt;
    for (&drops) |*p| {
        if (p.life <= 0) continue;
        p.life -= dt;
        p.vel.y -= arena.gravity * dt;
        p.p = p.p.add(p.vel.mul(dt));
        const ground = arena.floor(p.p.x);
        if (p.p.y < ground + p.radius) {
            p.p.y = ground + p.radius;
            p.vel.y = @abs(p.vel.y) * 0.56;
            p.vel.x *= 0.8;
            p.vel.z *= 0.8;
        }
        if (@abs(p.p.x) > arena.width) p.vel.x *= -0.66;
        if (p.p.z < arena.intake or p.p.z > arena.back) p.vel.z *= -0.66;
        arena.confine(&p.p);
    }
}

const a = 0.5257311;
const b = 0.8506508;
const ico = [_]Vec{
    v(-a, b, 0), v(a, b, 0), v(-a, -b, 0), v(a, -b, 0),
    v(0, -a, b), v(0, a, b), v(0, -a, -b), v(0, a, -b),
    v(b, 0, -a), v(b, 0, a), v(-b, 0, -a), v(-b, 0, a),
};
const tris = [_][3]u16{
    .{ 0, 11, 5 }, .{ 0, 5, 1 },  .{ 0, 1, 7 },   .{ 0, 7, 10 }, .{ 0, 10, 11 },
    .{ 1, 5, 9 },  .{ 5, 11, 4 }, .{ 11, 10, 2 }, .{ 10, 7, 6 }, .{ 7, 1, 8 },
    .{ 3, 9, 4 },  .{ 3, 4, 2 },  .{ 3, 2, 6 },   .{ 3, 6, 8 },  .{ 3, 8, 9 },
    .{ 4, 9, 5 },  .{ 2, 4, 11 }, .{ 6, 2, 10 },  .{ 8, 6, 7 },  .{ 9, 8, 1 },
};

pub fn droplet(s: *Stream, pos: Vec, dir: Vec, r: f32, color: f32) void {
    const base = s.n;
    const n = dir.unit();
    const stretch = @min(1.35, dir.length2() * 0.019);
    for (ico) |q| {
        const p = q.add(n.mul(q.dot(n) * stretch));
        s.put(pos.add(p.mul(r)), q, color, q);
    }
    for (tris) |tri| s.triangle(base + tri[0], base + tri[1], base + tri[2]);
}
pub fn packDrops(s: *Stream) void {
    for (&drops) |*p| {
        if (p.life > 0) droplet(s, p.p, p.vel, p.radius * @min(1, p.life * 4), p.color);
    }
}

pub fn shadow(s: *Stream, pos: Vec, radius: f32, color: f32) void {
    const h = @max(0, pos.y - radius - arena.floor(pos.x));
    const x = pos.x + 0.22 * h;
    const z = pos.z + 0.13 * h;
    const r = radius * 1.85 + h * 0.29;
    // Split the projection at each change of grade to keep the caustic
    // attached as a body crosses between the level deck and an incline.
    var left = @max(-arena.width, x - r);
    for ([_]f32{ -arena.ridge, -arena.bank, arena.bank, arena.ridge, arena.width }) |edge| {
        const right = @min(edge, x + r);
        if (right <= left) continue;
        const ya = arena.floor(left) + 0.005;
        const yb = arena.floor(right) + 0.005;
        const base = s.n;
        s.quad(v(left, ya, z + r), v(right, yb, z + r), v(right, yb, z - r), v(left, ya, z - r), 8 + color * 0.1, 1 / (1 + 0.58 * h));
        for (s.vertices[base..s.n]) |*vertex| vertex.data.x = 0.5 + (vertex.p.x - x) / (2 * r);
        left = right;
        if (right >= x + r) break;
    }
}

pub fn packLight(s: *Stream) void {
    if (ring.age < 0.35) {
        const t = ring.age / 0.35;
        const r = ring.power * t * (2 - t);
        const c = ring.center;
        // Emit a thin, camera-facing pressure front and a second slower lip.
        var prev = ring.right;
        for (1..49) |i| {
            const angle = m.num(i) * (6.2831853 / 48.0);
            const d = ring.right.mul(@cos(angle)).add(ring.up.mul(@sin(angle)));
            const k = 1 - t;
            const lip = r * 0.91;
            s.quad(c.add(prev.mul(r - 0.13)), c.add(prev.mul(r + 0.13)), c.add(d.mul(r + 0.13)), c.add(d.mul(r - 0.13)), 6, k * k);
            s.quad(c.add(prev.mul(lip - 0.04)), c.add(prev.mul(lip + 0.04)), c.add(d.mul(lip + 0.04)), c.add(d.mul(lip - 0.04)), 6, k * k * 0.8);
            prev = d;
        }
    }
}
