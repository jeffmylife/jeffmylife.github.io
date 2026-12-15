// One transport routine supplies both the HUD guide and real projectiles.
// Distances along the local ray are measured in metres. A flight can cross
// a gate or bank partway through a fixed step without losing its remainder.
const m = @import("math.zig");
const arena = @import("arena.zig");
const boards = @import("boards.zig");
const Vec = m.Vec;
const v = m.v;
pub const speed = 22.5;
pub const lifetime = 2.32;
const split_radius = 5.95;
pub const count = 16;
pub const trail = 38;

pub const Ball = struct {
    pos: Vec = .{},
    dir: Vec = .{},
    life: f32 = 0,
    shot: u32 = 0,
    banks: u8 = 0,
    shard: bool = false,
    boosted: bool = false,
    warped: bool = false,
    // Blend the cradle into the exact aim line over the first few metres.
    // Physics always starts at the eye so a near target under the cursor hits.
    cradle: Vec = .{},
    // A circular history keeps a true curved path through direction changes.
    past: [trail]Vec = undefined,
    head: usize = 0,
    length: usize = 0,

    pub fn splitRadius(self: *const Ball) f32 {
        return if (self.boosted) 6.65 else split_radius;
    }
    pub fn reaches(self: *const Ball, target: Vec) bool {
        const r = self.splitRadius();
        return target.sub(self.pos).length2() <= r * r;
    }

    pub fn visible(self: *const Ball) Vec {
        const k = @max(0, 1 - (lifetime - self.life) * 3.4);
        return self.pos.add(self.cradle.mul(k * k));
    }

    pub fn remember(self: *Ball) void {
        self.past[self.head] = self.visible();
        self.head = (self.head + 1) % trail;
        self.length = @min(self.length + 1, trail);
    }
};

pub const Kind = enum { none, bank, portal, bumper };
pub const Trace = struct {
    length: f32,
    kind: Kind = .none,
    normal: Vec = .{},

    fn plane(self: *Trace, p: Vec, dir: Vec, point: Vec, normal: Vec) void {
        const approach = -dir.dot(normal);
        if (approach < 0.0001) return;
        const t = p.sub(point).dot(normal) / approach;
        if (t >= -0.001 and t < self.length) {
            self.* = .{ .kind = .bank, .length = @max(0, t), .normal = normal };
        }
    }

    pub fn bounce(self: Trace, p: *Vec, dir: *Vec) void {
        if (self.kind == .portal) {
            const offset = p.sub(boards.entrance);
            p.* = boards.exit.add(v(0.04, offset.y, offset.x));
            // The inlet lens collimates a centred shot along the two rows.
            // Aim high or low in the aperture to select the other lane.
            const axis = boards.entrance.sub((arena.Player{}).eye).unit();
            const side = axis.cross(v(0, 1, 0)).unit();
            const up = side.cross(axis);
            dir.* = v(@max(0.32, dir.dot(axis)), dir.dot(up) * 0.36, dir.dot(side) * 0.36).unit();
        } else {
            dir.* = dir.sub(self.normal.mul(2 * dir.dot(self.normal))).unit();
            p.* = p.add(self.normal.mul(0.002));
        }
    }
};

pub fn trace(board: boards.Board, p: Vec, dir: Vec, length: f32) Trace {
    var result = Trace{ .length = length };
    result.plane(p, dir, v(0, 0, arena.intake), v(0, 0, 1));
    result.plane(p, dir, v(0, 0, arena.back), v(0, 0, -1));
    result.plane(p, dir, v(-arena.width, 0, 0), v(1, 0, 0));
    result.plane(p, dir, v(arena.width, 0, 0), v(-1, 0, 0));
    result.plane(p, dir, v(0, arena.height, 0), v(0, -1, 0));
    const slope = arena.raised / (arena.ridge - arena.bank);
    // Only the walkable section of a bank reflects. Extending the slope
    // past its lip would put an invisible wall on the flat catwalk.
    for ([_]f32{ -1, 1 }) |sign| {
        var candidate = result;
        candidate.plane(p, dir, v(sign * arena.bank, 0, 0), v(-sign * slope, 1, 0).unit());
        const x = (p.x + candidate.length * dir.x) * sign;
        if (x >= arena.bank - 0.001 and x <= arena.ridge + 0.001) result = candidate;
    }
    if (dir.y < -0.0001) {
        const top = (arena.raised - p.y) / dir.y;
        if (@abs(p.x + top * dir.x) >= arena.ridge) result.plane(p, dir, v(0, arena.raised, 0), v(0, 1, 0));
        result.plane(p, dir, .{}, v(0, 1, 0));
    }
    if (board == .tunnel and dir.z < -0.01) {
        const d = (boards.entrance.z - p.z) / dir.z;
        if (d >= 0 and d < result.length and p.add(dir.mul(d)).sub(boards.entrance).length2() < boards.portal_radius * boards.portal_radius)
            result = .{ .kind = .portal, .length = d };
    }
    if (board == .pinball) {
        for (boards.bumpers) |center| {
            const rel = center.sub(p);
            const along = dir.dot(rel);
            if (along <= 0) continue;
            const disc = boards.bumper_radius * boards.bumper_radius - rel.sub(dir.mul(along)).length2();
            if (disc < 0) continue;
            const t = along - @sqrt(disc);
            if (t <= 0 or t >= result.length) continue;
            result = .{ .kind = .bumper, .length = t, .normal = p.add(dir.mul(t)).sub(center).unit() };
        }
    }
    return result;
}

pub fn bend(board: boards.Board, p: Vec, direction: Vec, distance: f32) Vec {
    if (board != .eclipse) return direction;
    const toward = boards.hub.sub(p);
    const radial = toward.unit();
    const pull = radial.sub(direction.mul(radial.dot(direction)));
    return direction.add(pull.mul(2.42 * distance / (3.6 + toward.length2()))).unit();
}
